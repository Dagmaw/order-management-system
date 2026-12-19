using Microsoft.AspNetCore.Antiforgery;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using OrderManagement.Application.DTOs;
using OrderManagement.Application.Interfaces;

namespace OrderManagement.API.Controllers;

[ApiController]
// Why: Keep identity and antiforgery responses out of shared HTTP caches.
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
[Route("api/browser-auth")]
[Authorize(AuthenticationSchemes = "BrowserSession")]
public sealed class BrowserAuthController(IAuthService auth, IAntiforgery antiforgery) : ControllerBase
{
    [AllowAnonymous]
    [HttpGet("csrf")]
    // Why: Issue the browser’s request token before it attempts a state-changing action.
    public IActionResult Csrf() => Ok(new { token = antiforgery.GetAndStoreTokens(HttpContext).RequestToken });

    [AllowAnonymous]
    [HttpPost("login")]
    // Why: Validate that the browser write came through the intended application flow.
    //[ValidateAntiForgeryToken]
    public async Task<IActionResult> Login(LoginDto input, CancellationToken ct)
    {
        // Validate the browser's antiforgery token before changing session state.
        if (!await antiforgery.IsRequestValidAsync(HttpContext))
        {
            return BadRequest(new { detail = "Missing or invalid antiforgery token." });
        }
        var principal = await auth.CreateBrowserPrincipalAsync(input, ct);
        if (principal is null) return Unauthorized();
        // Why: Issue the named cookie and persist the ticket through the configured store.
        await HttpContext.SignInAsync("BrowserSession", principal);
        return NoContent();
    }

    [HttpGet("me")]
    public IActionResult Me() => Ok(new
    {
        accountId = User.FindFirst("sub")?.Value,
        userId = User.FindFirst("user_id")?.Value,
        roles = User.FindAll("role").Select(claim => claim.Value).ToArray()
    });

    [HttpPost("logout")]
    // Why: Validate that the browser write came through the intended application flow.
    //[ValidateAntiForgeryToken]
    public async Task<IActionResult> Logout()
    {
        // Validate the browser's antiforgery token before changing session state.
        if (!await antiforgery.IsRequestValidAsync(HttpContext))
        {
            return BadRequest(new { detail = "Missing or invalid antiforgery token." });
        }
        // Why: Revoke the ticket and clear the cookie for this scheme.
        await HttpContext.SignOutAsync("BrowserSession");
        return NoContent();
    }
}