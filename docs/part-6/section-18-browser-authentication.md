# Section 18 · Browser authentication and React sign-in

[Part 6 index](README.md) · [Project README](../../README.md)

Add durable browser sign-in alongside the existing bearer API.

**Finish line.** A React sign-in flow with verified refresh, logout, CSRF protection, and session continuity.

**In this section**

- [18.1 Implement C# cookie authentication](#part6-18-1)
- [18.2 Wire React sign-in and verify sessions](#part6-18-2)
- [18.3 Verify and publish](#part6-18-3)
- [18.4 LinkedIn draft](#part6-18-4)

<a name="concepts-18"></a>

<details>
<summary>Concepts and alternatives</summary>

| Concept and definition | Why it’s used here and what changes without it | Alternatives |
| --- | --- | --- |
| CookieA cookie is a small browser-managed value set by a server. The browser sends it automatically on matching requests, subject to its attributes. | The React portal uses a session cookie to authenticate subsequent requests. Without a cookie or another credential, each request arrives without the signed-in identity. | Use an Authorization header with a short-lived bearer access token, or use a backend-for-frontend with its own cookie. |
| Session, ticket, and session storeA session is the server’s record of a sign-in over time. An ASP.NET Core authentication ticket contains the identity and expiry. An ITicketStore persists the ticket while the cookie carries a protected lookup reference. | PostgreSQL lets any API task retrieve the ticket and lets logout revoke it centrally by deleting the record. Process-local state disappears when that task restarts. A self-contained ticket can survive a restart with shared keys, but clearing the cookie alone cannot revoke copies of that ticket. | Redis also provides shared session state and expiry. A protected self-contained authentication cookie avoids a lookup on each request, with a separate strategy for immediate revocation. |
| Cookie attributes and HTTPSHttpOnly limits script access to the cookie. Secure restricts it to HTTPS. SameSite limits when browsers send it across sites. | These controls reduce exposure and unexpected cross-site credential use. Without the appropriate settings, scripts, insecure connections, or cross-site requests may have greater access to the credential. | An explicit bearer header changes how credentials are attached and shifts the security trade-offs to where the browser holds the token. HTTPS is needed for either approach. |
| Authentication scheme, JWT, and claimsA scheme tells ASP.NET Core how to read and validate a credential. A JWT is a signed token carrying claims such as account ID and roles. Claims are facts the application uses to make an access decision. | Keep the bearer scheme for existing clients and add a named browser cookie scheme for React. Without clear scheme selection, a valid cookie or bearer token can be ignored or evaluated by the wrong handler. | Use an existing identity provider with OpenID Connect, or use one bearer-token scheme for browser and service clients with suitable audience and scopes. |
| Data Protection key ringASP.NET Core Data Protection encrypts and authenticates protected data with keys stored in a key ring. | Share and persist the key ring across API tasks so any task can read the same cookie and protected server-side ticket. Without access to the same keys, replacement tasks may reject existing sessions. | Use a protected shared file mount or an approved shared key repository, with encryption and access controls for stored keys. |
| CSRF and antiforgery tokensCross-site request forgery occurs when a site induces a browser to send an unwanted request with credentials the browser attaches automatically. An antiforgery token gives the server another value to check before a write. | Require the token on browser sign-in, logout, and cookie-authenticated writes. Without a CSRF defense, a state-changing endpoint could accept a request the signed-in user did not intend. | SameSite cookies and origin checks can provide additional defenses. A strictly bearer-header API avoids ambient cookie credentials and brings different token-handling risks. |
| React and route protectionReact builds the customer interface from components. A protected route checks session state before showing signed-in screens. | Render sign-in after expiration and restore the view after refresh. Without a route check, users can reach a screen that immediately fails. The API still enforces access for every protected request. | Angular route guards or a server-rendered ASP.NET Core page can provide a similar navigation experience. |

</details>

<a name="part6-18-1"></a>

## 18.1 · Implement C# cookie authentication

<a name="part6-18-1-1"></a>

### 18.1.1 · Register a named browser scheme

Start from the existing bearer registration in `Program.cs`. Add `BrowserSession` alongside it and rerun bearer login and `/api/auth/me`. An explicit scheme on a browser endpoint tells ASP.NET Core which credential to read.

<a name="part6-18-1-2"></a>

### 18.1.2 · Issue a browser session

Add a browser sign-in endpoint that reuses the existing credential validation and lockout rules. Populate the same account, application user, and role claims that the order authorization code expects. Issue the cookie with `SignInAsync` using the named scheme. Use an HttpOnly cookie and secure transport for the HTTPS deployment.

<a name="part6-18-1-3"></a>

### 18.1.3 · Persist and expire the session

Back the cookie handler’s session store with shared durable storage and use a shared, protected ASP.NET Core Data Protection key ring with consistent application identity. A plain cookie registration alone does not satisfy the durable-session checkpoint. Set expiry and make logout revoke the server-side session.

<a name="part6-18-1-4"></a>

### 18.1.4 · Apply authorization and CSRF protection

Add a browser session check and logout. Put protected order operations behind policies that accept the intended bearer or browser scheme while enforcing the existing role and ownership rules. Require an antiforgery token for cookie-authenticated writes, including the browser sign-in and logout flow. Verify API clients receive status codes instead of login page redirects.

<a name="register-browser-handler"></a>

<details>
<summary>Starter exercise · Register the handler</summary>

**Do this in order**

1. In Visual Studio, open `src/OrderManagement.API/Program.cs` and search for `.AddJwtBearer();`. Locate the call chained to `AddAuthentication(JwtBearerDefaults.AuthenticationScheme)`.
2. Remove only the semicolon after `.AddJwtBearer()`. Append the starter snippet below. Its final `});` closes the cookie configuration and ends the chain. Leave the JWT options block immediately below this registration.
3. Save the file. From the repository root run `dotnet build OrderManagementSystem.sln`. If your local setup uses only the Compose SDK tooling, build the API image instead with `docker compose build api`.
4. Rebuild and start the local API with `docker compose up -d --build api`. Open [local Swagger](http://localhost:5080/swagger/index.html). Run `POST /api/auth/login` with your local test account and copy the new bearer token.
5. Authorize Swagger with that token and call `GET /api/auth/me`. Expect `200`. Clear authorization and call it again. Expect `401`. Record both results.
6. You have verified handler registration. Move to the complete `Program.cs` recipe when you also have the migration, ticket store, and persistent key directory ready.

```csharp
// Add to the existing builder after AddJwtBearer().
// Why: Register a distinct handler you can select explicitly without replacing the bearer default.
.AddCookie("BrowserSession", options =>
{
    options.Cookie.HttpOnly = true; // Browser scripts cannot read the cookie.
    // Configure the shared session store and HTTPS settings as you build.
});
```

For this starter exercise, remove the semicolon following AddJwtBearer() before appending AddCookie(). Then use the complete Program.cs registration in the code panel below as you implement the other pieces. Verify the existing bearer path after each change.

</details>

<a name="section-18-csharp"></a>

<details>
<summary>Code · PostgreSQL sessions, C# authentication, and cookie setup</summary>

<a name="cs-code"></a>

### Add · Orders database migration for browser sessions

**Do this in order**

1. Create an EF migration named `AddBrowserSessions` using your existing Orders migration command. Select `ApplicationDbContext` and the API startup project.
2. Put the table and index SQL below in `migrationBuilder.Sql` inside `Up`. Add matching table removal in `Down` and leave the generated migration metadata in place.
3. Apply the migration using your approved local database migration identity. In DataGrip confirm the table, primary key, expiry column, and index exist. Verify the API role can read, insert, update, and delete session rows.

Use your normal EF migration workflow. Put the following in Up and use `DROP TABLE browser_sessions` in Down. Run the migration as the schema owner. Grant the runtime role access to this table through your database provisioning.

```sql
-- Store the protected ticket and enforce expiry on every read.
CREATE TABLE browser_sessions (
    -- Why: Use a unique opaque identifier to look up one session ticket.
    session_key text PRIMARY KEY,
    -- Why: Store the encrypted and authenticated ticket as bytes.
    protected_ticket bytea NOT NULL,
    -- Why: Store a timezone-aware deadline so all tasks apply the same expiry.
    expires_at timestamptz NOT NULL
);
-- Why: Support periodic cleanup of expired tickets.
CREATE INDEX ix_browser_sessions_expiry ON browser_sessions (expires_at);
-- Schedule cleanup of expired rows using your database maintenance job.
-- DELETE FROM browser_sessions WHERE expires_at <= now();
```

### Add · src/OrderManagement.API/Security/PostgresBrowserTickets.cs

**Do this in order**

1. Create `PostgresBrowserTickets.cs` in the API project’s `Security` folder. Paste the full class below and confirm its namespace matches.
2. Build the API and resolve references to Npgsql and Data Protection before continuing.
3. After wiring the handler and signing in, inspect the table for an opaque key, protected bytes, and an expiry. After logout, verify that ticket row is gone.

Store one server-side record per sign-in. Reuse the existing Npgsql dependency, or add a direct Npgsql reference aligned with the infrastructure project. Fixed expiry in the handler keeps normal reads from renewing the ticket.

```csharp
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
    // Why: Give browser tickets their own protection purpose.
    private readonly IDataProtector protector = keys.CreateProtector("Orders.BrowserTicket.v1");

    public async Task<string> StoreAsync(AuthenticationTicket ticket)
    {
        // Why: Generate an unpredictable lookup key for every sign-in.
        var key = Convert.ToHexString(RandomNumberGenerator.GetBytes(32));
        await WriteAsync("""
            INSERT INTO browser_sessions VALUES (@key, @ticket, @expires)
            """, key, ticket);
        return key;
    }

    // Why: Update only an existing live session so renewal cannot recreate a revoked ticket.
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
        // Why: An absent or expired ticket means this request has no valid session.
        if (await read.ExecuteScalarAsync() is not byte[] payload) return null;
        try { return TicketSerializer.Default.Deserialize(protector.Unprotect(payload)); }
        // Why: Treat unreadable protected data as an invalid session.
        catch (CryptographicException) { return null; }
    }

    // Why: Delete the server-side ticket so a copied cookie cannot reuse that session.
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
        // Why: Protect the serialized claims before writing them to SQL.
        write.Parameters.AddWithValue("ticket", protector.Protect(TicketSerializer.Default.Serialize(ticket)));
        write.Parameters.AddWithValue("expires", ticket.Properties.ExpiresUtc
            ?? throw new InvalidOperationException("Browser ticket requires an expiry."));
        await write.ExecuteNonQueryAsync();
    }
}
```

### Modify · Program.cs authentication registration

**Do this in order**

1. Open `Program.cs`. Add the namespaces described below. Replace the full authentication builder chain from the starter exercise with the complete snippet, leaving JWT options and middleware in place.
2. Set `BrowserSession__KeyDirectory` and the Compose mount before restarting the API. Confirm the container runtime user can write to the directory.
3. Build and start the API. Repeat Swagger bearer tests. After the browser controller is ready, sign in and recreate the API task without deleting the volume. A live browser session should still work.

Replace the small AddAuthentication/AddJwtBearer registration with this block. Keep the existing JWT options configuration. Add imports for Cookies, DataProtection and the project Security namespace. Use a private persistent key directory locally and mount a shared protected directory on ECS. Supply the same application name to each task and restrict read/write access to the key ring.

```csharp
builder.Services.AddDataProtection()
    // Why: Give API replicas the same application identity for reading protected data.
    .SetApplicationName("OrderManagement")
    // Why: Use a shared persistent directory so a task replacement can read existing cookies.
    .PersistKeysToFileSystem(new DirectoryInfo(
        builder.Configuration["BrowserSession:KeyDirectory"]
        ?? throw new InvalidOperationException("Configure BrowserSession:KeyDirectory.")));

builder.Services.AddSingleton<PostgresBrowserTickets>();
// Why: Agree on the exact request header React will send for writes.
builder.Services.AddAntiforgery(options => options.HeaderName = "X-CSRF-Token");
builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
    // Why: Keep bearer support for current API clients and Swagger.
    .AddJwtBearer()
    .AddPolicyScheme("OrdersClient", "Orders caller", options =>
        // An explicit authorization header keeps existing bearer clients on their scheme.
        // Why: Use the presented bearer header when supplied and otherwise try the browser scheme.
        options.ForwardDefaultSelector = context =>
            context.Request.Headers.ContainsKey("Authorization")
                ? JwtBearerDefaults.AuthenticationScheme : "BrowserSession")
    .AddCookie("BrowserSession", options =>
    {
        options.Cookie.Name = "orders.session";
        // Why: Keep the session reference out of browser scripts.
        options.Cookie.HttpOnly = true;
        // Why: Limit cookie attachment on cross-site requests while supporting normal navigation.
        options.Cookie.SameSite = SameSiteMode.Lax;
        // Why: Require HTTPS in the deployed environment.
        options.Cookie.SecurePolicy = builder.Environment.IsDevelopment()
            ? CookieSecurePolicy.SameAsRequest : CookieSecurePolicy.Always;
        options.ExpireTimeSpan = TimeSpan.FromMinutes(30);
        // Why: Use a fixed expiry that is easier to test across replicas.
        options.SlidingExpiration = false;
        // Why: Return an API status the SPA can handle directly.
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
    // Why: Put ticket state in the shared store so requests can land on any replica.
    .Configure<PostgresBrowserTickets>((options, store) => options.SessionStore = store);
```

### Modify · IAuthService.cs and AuthService.cs

**Do this in order**

1. Open the interface in the Application project and the implementation in the Infrastructure project. Add the method declaration to the interface.
2. Move the existing credential checks into `CheckCredentialsAsync`. Keep the cancellation, account, lockout, and domain-user checks. Add the browser principal method, then call the shared helper from `LoginAsync`.
3. Run `dotnet build OrderManagementSystem.sln`. Test valid bearer credentials and invalid credentials before moving on. The bearer response should retain its existing shape.

Extract the existing credential check into a shared method. In AuthService, move the portion of LoginAsync from ThrowIfNull through the domain-user existence check into a private method returning ApplicationUser or null. Add `return account;` after that check. Replace that portion of LoginAsync with the lines below. Keep the existing token issuance and use the normalized email fallback shown here.

```csharp
// IAuthService.cs — add using System.Security.Claims and this member.
Task<ClaimsPrincipal?> CreateBrowserPrincipalAsync(LoginDto dto, CancellationToken ct);

// AuthService.cs — new helper signature around the moved password/lockout checks.
// private async Task<ApplicationUser?> CheckCredentialsAsync(LoginDto dto, CancellationToken cancellationToken)

// LoginAsync — replace the moved portion with these lines.
// Why: Reuse validation and lockout behavior so both login paths enforce the same rules.
var account = await CheckCredentialsAsync(dto, cancellationToken);
if (account is null) return null;
var email = dto.Email.Trim().ToLowerInvariant();
// Keep the existing role lookup and JWT creation below this point.

// AuthService.cs — add this method inside the class.
public async Task<ClaimsPrincipal?> CreateBrowserPrincipalAsync(LoginDto dto, CancellationToken ct)
{
    // Why: Reuse validation and lockout behavior so both login paths enforce the same rules.
    var account = await CheckCredentialsAsync(dto, ct);
    if (account is null) return null;

    // Why: Preserve the claim names the existing Orders API reads.
    var claims = new List<Claim>
    {
        new("sub", account.Id),
        new("user_id", account.UserId.ToString(CultureInfo.InvariantCulture))
    };
    foreach (var role in await _userManager.GetRolesAsync(account))
        claims.Add(new Claim("role", role));

    // Why: Label the identity as a browser session and configure its role claim type.
    return new ClaimsPrincipal(new ClaimsIdentity(claims, "BrowserSession", "sub", "role"));
}
```

### Add · Controllers/BrowserAuthController.cs

**Do this in order**

1. Create the controller under `src/OrderManagement.API/Controllers` and paste the full example.
2. Use the React flow or browser developer tools. Load `/api/browser-auth/csrf`, send its request token in the configured header on login, then call `/api/browser-auth/me` from the same browser.
3. Expect login `204` and session check `200`. Obtain a fresh token as the signed-in user, then log out. Expect `204` on logout and `401` on the next session check. A write with the token omitted should be rejected.

Keep AuthController and its bearer routes. Use this controller for React. Fetch a fresh antiforgery token after signing in because the token is associated with the current identity.

```csharp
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
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> Login(LoginDto input, CancellationToken ct)
    {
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
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> Logout()
    {
        // Why: Revoke the ticket and clear the cookie for this scheme.
        await HttpContext.SignOutAsync("BrowserSession");
        return NoContent();
    }
}
```

### Modify · Orders environment and Compose

**Do this in order**

1. In the existing excluded Orders environment file, add the key directory setting. In `compose.yaml`, add the named volume to the API service and declare it in the top-level `volumes` mapping.
2. Run `docker compose up -d --build api` and inspect the local API logs for configuration or permission errors.
3. Verify the key location persists through a container recreation. Use the approved mounted key location when repeating in AWS dev.

Store the key path in the excluded local environment file. Give the API runtime user write access to the mounted directory. For AWS dev, use the shared, protected key directory required by the C# recipe.

```dotenv
# Orders API environment
# Why: Match the path inside the container to the mounted key directory.
BrowserSession__KeyDirectory=/var/ordermanagement/session-keys

# compose.yaml — add under the api service for local use
# volumes:
#   - orders_browser_keys:/var/ordermanagement/session-keys
# Add orders_browser_keys under the top-level volumes mapping.
# Ensure the API runtime user can write there.
```

### Modify · Controllers/OrderController.cs

**Do this in order**

1. Open the C# controller. Replace the class authorization attribute and add the antiforgery service parameter before the optional idempotency header argument.
2. Paste the conditional validation as the first action statement. Preserve the existing ownership, role, and order logic.
3. Confirm a valid bearer request still works. From the portal, confirm a cookie-authenticated order request works with a fresh antiforgery token and is rejected without it.

Replace the class authorization attribute and add the check at the beginning of CreateOrderAsync before any state changes. Add the antiforgery namespace. Keep the existing role, ownership, idempotency and workflow logic.

```csharp
// Replace the class-level attribute.
// Why: Select the caller scheme while keeping role checks at the controller boundary.
[Authorize(AuthenticationSchemes = "OrdersClient", Roles = "Customer,Admin")]

// Add [FromServices] IAntiforgery antiforgery to CreateOrderAsync,
// before the optional Idempotency-Key argument.
// Add this as the first statement in the action.
// Why: Require CSRF validation when the browser automatically supplies the credential.
if (User.Identity?.AuthenticationType == "BrowserSession"
    && !await antiforgery.IsRequestValidAsync(HttpContext))
{
    return BadRequest(new { detail = "Missing or invalid antiforgery token." });
}
```

</details>

<a name="part6-18-2"></a>

## 18.2 · Wire React sign-in and verify sessions

<a name="part6-18-2-1"></a>

### 18.2.1 · Wire React sign-in

Add the sign-in page, protected routes, and a session check on initial load and refresh. Use a same-origin request so the browser sends its cookie. Handle invalid credentials, signed-out state, expired sessions, and logout. Keep the session credential out of client-side storage.

<a name="part6-18-2-2"></a>

### 18.2.2 · Debug both paths

Use your existing Swagger bearer test first. Then sign in through the browser flow and inspect the response and cookie attributes in browser developer tools. Call the browser session endpoint and inspect `User.Claims` at a breakpoint. Repeat after logout and with an expired session.

**Checkpoint.** Bearer sign-in still succeeds. Browser sign-in survives refresh, logout revokes access, a missing antiforgery token is rejected on cookie-authenticated writes, and a valid session survives a controlled ECS task replacement.

<a name="section-18-react"></a>

<details>
<summary>Code · React setup, shared API client, and portal</summary>

The full portal includes code for later milestones. For Section 18, focus on the scaffold, session endpoints, and the `Portal` sign-in flow. Sections 19–21 identify the relevant functions and the checks for each milestone.

<a name="react-code"></a>

### React customer portal

### Add · apps/customer-portal · scaffold and proxy

**Do this in order**

1. Run the scaffold commands below from the repository root. Open the generated portal and apply the Vite config example in `vite.config.ts`.
2. Start the Orders API and then run `npm run dev` in the portal directory.
3. Open the URL printed by Vite. In browser Network tools, verify the browser calls the portal origin under `/api/` and the proxy reaches Orders.

Run from the repository root. Replace the generated App.tsx and vite.config.ts with the versions below. Remove the starter logos and App.css if unused. Keep the generated main.tsx, TypeScript settings and lockfile.

```powershell
# Why: Start with a React and TypeScript scaffold that has a dev server and build scripts.
npm create vite@latest apps/customer-portal -- --template react-ts
cd apps/customer-portal
npm install
# Why: Map catalog, history, and detail URLs to React screens.
npm install react-router-dom

// vite.config.ts
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: { proxy: { '/api': 'http://localhost:5080' } },
});
```

### Add · apps/customer-portal/src/api.ts

**Do this in order**

1. Create `src/api.ts`. Compare response field names with your Section 17 Swagger notes before pasting the types.
2. Wire sign-in and session reads first. In Network tools, verify same-origin URLs and the antiforgery header on writes. Inspect the header name without sharing its value.
3. Use the order functions here in Section 20 and match polling states to responses observed from the local API.

Keep auth calls and order requests centralized. For the pending path use the Location supplied by the Orders API. Retain the same attempt object after an ambiguous failure.

```typescript
// Why: Describe the fields the portal reads from the browser session endpoint.
export type Session = { accountId: string; userId: string; roles: string[] };
export type Product = { id: number; name: string; price: number };
export type Order = { id: number; createdAt: string; totalAmount: number };
export type Submission = { id: string; state: string; orderId?: number; failureReason?: string };
export type Attempt = { key: string; body: string };

export class HttpError extends Error {
  constructor(public status: number) { super('Request failed (' + status + ').'); }
}

// Why: Centralize status handling so all screens treat failed requests consistently.
async function request(url: string, init?: RequestInit) {
  // Why: Send the server-issued browser cookie with same-origin calls.
  const response = await fetch(url, { ...init, credentials: 'same-origin' });
  if (!response.ok) throw new HttpError(response.status);
  return response;
}

export async function read<T>(url: string, signal?: AbortSignal): Promise<T> {
  return (await request(url, { signal })).json() as Promise<T>;
}

export async function write(path: string, body?: string, key?: string, signal?: AbortSignal) {
  // Fetch a token bound to the current browser identity before each write.
  // Why: Request a fresh antiforgery token bound to the current identity.
  const { token } = await read<{ token: string }>('/api/browser-auth/csrf', signal);
  const headers: Record<string, string> = { 'X-CSRF-Token': token };
  if (body) headers['Content-Type'] = 'application/json';
  // Why: Forward the same logical submission key on retries.
  if (key) headers['Idempotency-Key'] = key;
  return request(path, { method: 'POST', headers, body, signal });
}

export async function placeOrder(attempt: Attempt, signal: AbortSignal): Promise<Order | { id: number }> {
  // Why: Submit the captured request before deciding whether to poll.
  const response = await write('/api/orders', attempt.body, attempt.key, signal);
  if (response.status === 201) return response.json();
  // Why: Follow the status URL the API returned for this specific submission.
  const location = response.headers.get('Location');
  if (response.status !== 202 || !location) throw new Error('Missing submission status URL.');
  const url = new URL(location, window.location.origin);
  // Why: Keep polling inside the expected API origin and route.
  if (url.origin !== window.location.origin ||
      !url.pathname.startsWith('/api/orders/submissions/')) {
    throw new Error('Unexpected submission status URL.');
  }
  // Bound polling and stop when the server reports a terminal state.

  // Why: Limit background requests so a pending order cannot poll forever.
  for (let check = 0; check < 15; check++) {
    const submission = await read<Submission>(url.pathname + url.search, signal);
    if (submission.state === 'Completed' && submission.orderId !== undefined &&
        submission.orderId !== null) return { id: submission.orderId };
    if (['Rejected', 'Compensated'].includes(submission.state)) throw new HttpError(409);
    await new Promise<void>(resolve => window.setTimeout(resolve, 1000));
    // Why: Stop when the page or deadline cancels this attempt.
    signal.throwIfAborted();
  }
  throw new Error('Status is still unknown. Check again using the same submission.');
}
```

### Replace · apps/customer-portal/src/App.tsx

**Do this in order**

1. Replace the generated file and keep the scaffold’s entry point. Run `npm run build` to check types and imports.
2. Run `npm run dev`. Sign in with your local customer, refresh the browser, then sign out and confirm the next session check returns `401`.
3. Use the catalog, submit, and history checks in Sections 19–21 before calling those workflows verified.

This version keeps the customer journey small. Cancel in-flight submission requests on unmount. Retain the captured body and key until completion or confirmed rejection. Use your captured product and order DTOs if the configured API JSON differs.

```tsx
import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import {
  BrowserRouter, Link, Navigate, Route, Routes, useNavigate, useParams,
} from 'react-router-dom';
import { HttpError, placeOrder, read, write } from './api';
import type { Attempt, Order, Product, Session } from './api';

function useRead<T>(path: string) {
  const [data, setData] = useState<T>();
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setData(undefined);
    setError('');
    read<T>(path, controller.signal).then(setData).catch((failure: Error) => {
      if (!controller.signal.aborted) setError(failure.message);
    });
    return () => controller.abort();
  }, [path, revision]);
  return { data, error, retry: () => setRevision(value => value + 1) };
}

function Catalog() {
  // Why: Exercise the existing catalog endpoint through the typed client.
  const products = useRead<Product[]>('/api/products');
  // Why: Keep each product’s quantity keyed by its ID for predictable payload construction.
  const [quantities, setQuantities] = useState<Record<number, number>>({});
  // Why: Retain the exact key and body while the previous result is uncertain.
  const [attempt, setAttempt] = useState<Attempt>();
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const active = useRef<AbortController | null>(null);
  const navigate = useNavigate();
  useEffect(() => () => active.current?.abort(), []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (active.current) return;
    const items = Object.entries(quantities)
      .filter(([, quantity]) => quantity > 0)
      .map(([id, quantity]) => ({ productId: Number(id), quantity }));
    if (!attempt && (items.length === 0 || items.length > 10 ||
        items.some(item => !Number.isInteger(item.quantity)))) {
      setMessage('Select between 1 and 10 products with whole-number quantities.');
      return;
    }
    // Keep the exact body and UUID together when the previous result is uncertain.

    const pending = attempt ?? { key: crypto.randomUUID(), body: JSON.stringify({ items }) };
    setAttempt(pending);
    const controller = new AbortController();
    active.current = controller;
    // Why: Bound how long the browser waits before offering a retry.
    const timeout = window.setTimeout(() => controller.abort(), 25000);
    setBusy(true);
    setMessage('Submitting or checking order status…');
    try {
      const order = await placeOrder(pending, controller.signal);
      // Why: Open the committed order as soon as the API supplies its ID.
      navigate('/orders/' + order.id);
    } catch (error) {
      if (error instanceof HttpError && error.status === 409) {
        setAttempt(undefined);
        setMessage('The order was rejected or the submission conflicted.');
      } else if (error instanceof HttpError && error.status === 401) {
        setMessage('Your session expired. Sign in again before continuing.');
      } else {
        setMessage('The result is uncertain. Retry this submission to check the same order.');
      }
    } finally {
      window.clearTimeout(timeout);
      active.current = null;
      setBusy(false);
    }
  }

  // Why: Distinguish a failed request from an empty catalog.
  if (products.error) return <p role="alert">{products.error} <button onClick={products.retry}>Retry</button></p>;
  if (!products.data) return <p>Loading catalog…</p>;
  if (products.data.length === 0) return <p>No products are available.</p>;
  return <form onSubmit={submit}>
    <h2>Catalog</h2>
    {products.data.map(product => <p key={product.id}>
      <label>{product.name} · {product.price}
        <input type="number" min="0" step="1" disabled={!!attempt}
          value={quantities[product.id] ?? 0}
          onChange={event => setQuantities({ ...quantities, [product.id]: Number(event.target.value) })} />
      </label>
    </p>)}
    <button disabled={busy}>{attempt ? 'Retry same submission' : 'Place order'}</button>
    <p role="status">{message}</p>
  </form>;
}

function History() {
  // Why: Load history through the Orders API under the current identity.
  const { data, error, retry } = useRead<Order[]>('/api/orders');
  if (error) return <p role="alert">{error} <button onClick={retry}>Retry</button></p>;
  if (!data) return <p>Loading orders…</p>;
  return <><h2>Order history</h2>{data.length ? <ul>{data.map(order =>
    <li key={order.id}><Link to={'/orders/' + order.id}>Order {order.id}</Link></li>
  )}</ul> : <p>No orders yet.</p>}</>;
}

function OrderDetail() {
  const { id } = useParams();
  const { data, error } = useRead<Order>('/api/orders/' + encodeURIComponent(id ?? ''));
  if (error) return <p role="alert">Unable to open this order. {error}</p>;
  return data ? <><h2>Order {data.id}</h2><p>Total: {data.totalAmount}</p></> : <p>Loading order…</p>;
}

function Portal() {
  const [session, setSession] = useState<Session | null>();
  const [message, setMessage] = useState('');
  const navigate = useNavigate();

  // Why: Restore signed-in state from the server after a page refresh.
  async function checkSession() {
    try { setSession(await read<Session>('/api/browser-auth/me')); }
    catch (error) {
      if (error instanceof HttpError && error.status === 401) setSession(null);
      else setMessage('Unable to check session. Refresh to try again.');
    }
  }
  useEffect(() => { void checkSession(); }, []);

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setMessage('');
    try {
      await write('/api/browser-auth/login', JSON.stringify({
        email: form.get('email'), password: form.get('password'),
      }));
      await checkSession();
      navigate('/');
    } catch (error) {
      setMessage(error instanceof HttpError && error.status === 401
        ? 'Sign-in failed. Check your email and password.' : 'Unable to sign in. Try again.');
    }
  }

  // Why: Send a server logout request so the stored session is revoked.
  async function signOut() {
    try {
      await write('/api/browser-auth/logout');
      setSession(null);
      setMessage('');
      navigate('/login');
    } catch { setMessage('Unable to sign out. Try again.'); }
  }

  if (session === undefined) return <p>{message || 'Checking session…'}</p>;
  return <main>
    <h1>Customer portal</h1>
    {session ? <>
      <nav><Link to="/">Catalog</Link> · <Link to="/orders">Orders</Link> ·
        <button onClick={() => void signOut()}>Sign out</button></nav>
      <Routes>
        <Route path="/" element={<Catalog />} />
        <Route path="/orders" element={<History />} />
        <Route path="/orders/:id" element={<OrderDetail />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </> : <form onSubmit={signIn}>
      <h2>Sign in</h2>
      <p><label>Email <input name="email" type="email" autoComplete="username" required /></label></p>
      <p><label>Password <input name="password" type="password" autoComplete="current-password" required /></label></p>
      <button>Sign in</button>
    </form>}
    {message && <p role="status">{message}</p>}
  </main>;
}

export default function App() {
  // Why: Keep navigation and direct order-detail URLs consistent.
  return <BrowserRouter><Portal /></BrowserRouter>;
}
```

</details>

<a name="part6-18-3"></a>

## 18.3 · Verify and publish

<a name="part6-18-3-1"></a>

### 18.3.1 · Verification evidence

Check bearer compatibility, browser login, refresh, logout and antiforgery rejection locally. In AWS dev, verify a valid session survives an API task replacement before claiming continuity.

<a name="part6-18-3-2"></a>

### 18.3.2 · Deliverable and documentation

C# browser authentication and a React sign-in screen, with verification notes on session lifecycle.

Refresh the existing one-line Part 6 entry in the repository root README. Record Section 18 · Browser authentication and React sign-in as complete only after the verification passes. Put the commands and results in this section document.

<a name="part6-18-3-3"></a>

### 18.3.3 · Commit and push

Run on your Part 6 feature branch from the application repository root. Review staged changes and adjust the path list as needed.

```powershell
# Why: Identify unrelated edits before staging this milestone.
git status --short
# Why: Stage the listed milestone paths so the commit has a focused review boundary.
git add -- src/OrderManagement.API src/OrderManagement.Application src/OrderManagement.Infrastructure apps/customer-portal compose.yaml docs/part-6/section-18-browser-authentication.md README.md
# Why: Inspect exactly what Git will include before committing.
git diff --cached
# Why: Record this verified milestone with a meaningful message.
git commit -m "feat: add durable browser authentication and React sign-in"
# Why: Publish the feature branch and configure its remote tracking branch.
git push -u origin HEAD
```

Confirm the commit appears on the remote and record its link. 

<a name="part6-18-4"></a>

## 18.4 · LinkedIn draft

Use after you verify the claims and replace the link placeholder.

> I’ve added a browser sign-in flow to my Order Management project using React and ASP.NET Core. I verified that customers can refresh the page and stay signed in, sign out, and that the existing Swagger bearer-token workflow still works. The part I enjoyed most was tracing how the same identity reaches the API through two different client flows. [Link to Section 18]
