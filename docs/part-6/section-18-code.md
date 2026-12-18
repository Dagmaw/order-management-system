# Section 18 · C# and PostgreSQL code

[Part 6](README.md)

### Add · Orders database migration for browser sessions
Use your normal EF migration workflow. Put the following in Up and use `DROP TABLE browser_sessions` in Down. Run the migration as the schema owner. Grant the runtime role access to this table through your database provisioning.

```text
-- Store the protected ticket and enforce expiry on every read.
CREATE TABLE browser_sessions (
    session_key text PRIMARY KEY,
    protected_ticket bytea NOT NULL,
    expires_at timestamptz NOT NULL
);
CREATE INDEX ix_browser_sessions_expiry ON browser_sessions (expires_at);
-- Schedule cleanup of expired rows using your database maintenance job.
-- DELETE FROM browser_sessions WHERE expires_at <= now();
```

### Add · src/OrderManagement.API/Security/PostgresBrowserTickets.cs
Store one server-side record per sign-in. Reuse the existing Npgsql dependency, or add a direct Npgsql reference aligned with the infrastructure project. Fixed expiry in the handler keeps normal reads from renewing the ticket.

```text
using System.Security.Cryptography;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.DataProtection;
using Npgsql;

namespace OrderManagement.API.Security;

public sealed class PostgresBrowserTickets(
    IConfiguration configuration, IDataProtectionProvider keys) : ITicketStore
{
    private readonly string connectionString = configuration.GetConnectionString("DefaultConnection")
        ?? throw new InvalidOperationException("Missing Orders database connection.");
    private readonly IDataProtector protector = keys.CreateProtector("Orders.BrowserTicket.v1");

    public async Task<string> StoreAsync(AuthenticationTicket ticket)
    {
        var key = Convert.ToHexString(RandomNumberGenerator.GetBytes(32));
        await WriteAsync("""
            INSERT INTO browser_sessions VALUES (@key, @ticket, @expires)
            """, key, ticket);
        return key;
    }

    public Task RenewAsync(string key, AuthenticationTicket ticket) => WriteAsync("""
        UPDATE browser_sessions SET protected_ticket = @ticket, expires_at = @expires
        WHERE session_key = @key AND expires_at > now()
        """, key, ticket);

    public async Task<AuthenticationTicket?> RetrieveAsync(string key)
    {
        await using var connection = new NpgsqlConnection(connectionString);
        await connection.OpenAsync();
        await using var read = new NpgsqlCommand("""
            SELECT protected_ticket FROM browser_sessions
            WHERE session_key = @key AND expires_at > now()
            """, connection);
        read.Parameters.AddWithValue("key", key);
        if (await read.ExecuteScalarAsync() is not byte[] payload) return null;
        try { return TicketSerializer.Default.Deserialize(protector.Unprotect(payload)); }
        catch (CryptographicException) { return null; }
    }

    public async Task RemoveAsync(string key)
    {
        await using var connection = new NpgsqlConnection(connectionString);
        await connection.OpenAsync();
        await using var delete = new NpgsqlCommand(
            "DELETE FROM browser_sessions WHERE session_key = @key", connection);
        delete.Parameters.AddWithValue("key", key);
        await delete.ExecuteNonQueryAsync();
    }

    private async Task WriteAsync(string sql, string key, AuthenticationTicket ticket)
    {
        await using var connection = new NpgsqlConnection(connectionString);
        await connection.OpenAsync();
        await using var write = new NpgsqlCommand(sql, connection);
        write.Parameters.AddWithValue("key", key);
        write.Parameters.AddWithValue("ticket", protector.Protect(TicketSerializer.Default.Serialize(ticket)));
        write.Parameters.AddWithValue("expires", ticket.Properties.ExpiresUtc
            ?? throw new InvalidOperationException("Browser ticket requires an expiry."));
        await write.ExecuteNonQueryAsync();
    }
}
```

### Modify · Program.cs authentication registration
Replace the small AddAuthentication/AddJwtBearer registration with this block. Keep the existing JWT options configuration. Add imports for Cookies, DataProtection and the project Security namespace. Use a private persistent key directory locally and mount a shared protected directory on ECS. Supply the same application name to each task and restrict read/write access to the key ring.

```text
builder.Services.AddDataProtection()
    .SetApplicationName("OrderManagement")
    .PersistKeysToFileSystem(new DirectoryInfo(
        builder.Configuration["BrowserSession:KeyDirectory"]
        ?? throw new InvalidOperationException("Configure BrowserSession:KeyDirectory.")));

builder.Services.AddSingleton<PostgresBrowserTickets>();
builder.Services.AddAntiforgery(options => options.HeaderName = "X-CSRF-Token");
builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
    .AddJwtBearer()
    .AddPolicyScheme("OrdersClient", "Orders caller", options =>
        // An explicit authorization header keeps existing bearer clients on their scheme.
        options.ForwardDefaultSelector = context =>
            context.Request.Headers.ContainsKey("Authorization")
                ? JwtBearerDefaults.AuthenticationScheme : "BrowserSession")
    .AddCookie("BrowserSession", options =>
    {
        options.Cookie.Name = "orders.session";
        options.Cookie.HttpOnly = true;
        options.Cookie.SameSite = SameSiteMode.Lax;
        options.Cookie.SecurePolicy = builder.Environment.IsDevelopment()
            ? CookieSecurePolicy.SameAsRequest : CookieSecurePolicy.Always;
        options.ExpireTimeSpan = TimeSpan.FromMinutes(30);
        options.SlidingExpiration = false;
        options.Events.OnRedirectToLogin = context =>
        {
            context.Response.StatusCode = StatusCodes.Status401Unauthorized;
            return Task.CompletedTask;
        };
        options.Events.OnRedirectToAccessDenied = context =>
        {
            context.Response.StatusCode = StatusCodes.Status403Forbidden;
            return Task.CompletedTask;
        };
    });

builder.Services.AddOptions<CookieAuthenticationOptions>("BrowserSession")
    .Configure<PostgresBrowserTickets>((options, store) => options.SessionStore = store);
```

### Modify · IAuthService.cs and AuthService.cs
Extract the existing credential check into a shared method. In AuthService, move the portion of LoginAsync from ThrowIfNull through the domain-user existence check into a private method returning ApplicationUser or null. Add `return account;` after that check. Replace that portion of LoginAsync with the lines below. Keep the existing token issuance and use the normalized email fallback shown here.

```text
// IAuthService.cs — add using System.Security.Claims and this member.
Task<ClaimsPrincipal?> CreateBrowserPrincipalAsync(LoginDto dto, CancellationToken ct);

// AuthService.cs — new helper signature around the moved password/lockout checks.
// private async Task<ApplicationUser?> CheckCredentialsAsync(LoginDto dto, CancellationToken cancellationToken)

// LoginAsync — replace the moved portion with these lines.
var account = await CheckCredentialsAsync(dto, cancellationToken);
if (account is null) return null;
var email = dto.Email.Trim().ToLowerInvariant();
// Keep the existing role lookup and JWT creation below this point.

// AuthService.cs — add this method inside the class.
public async Task<ClaimsPrincipal?> CreateBrowserPrincipalAsync(LoginDto dto, CancellationToken ct)
{
    var account = await CheckCredentialsAsync(dto, ct);
    if (account is null) return null;

    var claims = new List<Claim>
    {
        new("sub", account.Id),
        new("user_id", account.UserId.ToString(CultureInfo.InvariantCulture))
    };
    foreach (var role in await _userManager.GetRolesAsync(account))
        claims.Add(new Claim("role", role));

    return new ClaimsPrincipal(new ClaimsIdentity(claims, "BrowserSession", "sub", "role"));
}
```

### Add · Controllers/BrowserAuthController.cs
Keep AuthController and its bearer routes. Use this controller for React. Fetch a fresh antiforgery token after signing in because the token is associated with the current identity.

```text
using Microsoft.AspNetCore.Antiforgery;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using OrderManagement.Application.DTOs;
using OrderManagement.Application.Interfaces;

namespace OrderManagement.API.Controllers;

[ApiController]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
[Route("api/browser-auth")]
[Authorize(AuthenticationSchemes = "BrowserSession")]
public sealed class BrowserAuthController(IAuthService auth, IAntiforgery antiforgery) : ControllerBase
{
    [AllowAnonymous]
    [HttpGet("csrf")]
    public IActionResult Csrf() => Ok(new { token = antiforgery.GetAndStoreTokens(HttpContext).RequestToken });

    [AllowAnonymous]
    [HttpPost("login")]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> Login(LoginDto input, CancellationToken ct)
    {
        var principal = await auth.CreateBrowserPrincipalAsync(input, ct);
        if (principal is null) return Unauthorized();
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
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> Logout()
    {
        await HttpContext.SignOutAsync("BrowserSession");
        return NoContent();
    }
}
```

### Modify · Controllers/OrderController.cs
Replace the class authorization attribute and add the check at the beginning of CreateOrderAsync before any state changes. Add the antiforgery namespace. Keep the existing role, ownership, idempotency and workflow logic.

```text
// Replace the class-level attribute.
[Authorize(AuthenticationSchemes = "OrdersClient", Roles = "Customer,Admin")]

// Add [FromServices] IAntiforgery antiforgery to CreateOrderAsync,
// before the optional Idempotency-Key argument.
// Add this as the first statement in the action.
if (User.Identity?.AuthenticationType == "BrowserSession"
    && !await antiforgery.IsRequestValidAsync(HttpContext))
{
    return BadRequest(new { detail = "Missing or invalid antiforgery token." });
}
```
