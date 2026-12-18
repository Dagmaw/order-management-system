# Section 18 · Browser authentication and React sign-in

[Part 6](README.md)

[Code and inline comments](section-18-code.md) · [React sign-in and portal scaffold](section-19-code.md)

### 18.1 · Implement C# cookie authentication

- **Register a named browser scheme.** Start from the existing bearer registration in `Program.cs`. Add `BrowserSession` alongside it and rerun bearer login and `/api/auth/me`. An explicit scheme on a browser endpoint tells ASP.NET Core which credential to read.
- **Issue a browser session.** Add a browser sign-in endpoint that reuses the existing credential validation and lockout rules. Populate the same account, application user, and role claims that the order authorization code expects. Issue the cookie with `SignInAsync` using the named scheme. Use an HttpOnly cookie and secure transport for the HTTPS deployment.
- **Persist and expire the session.** Back the cookie handler’s session store with shared durable storage and use a shared, protected ASP.NET Core Data Protection key ring with consistent application identity. A plain cookie registration alone does not satisfy the durable-session checkpoint. Set expiry and make logout revoke the server-side session.
- **Apply authorization and CSRF protection.** Add a browser session check and logout. Put protected order operations behind policies that accept the intended bearer or browser scheme while enforcing the existing role and ownership rules. Require an antiforgery token for cookie-authenticated writes, including the browser sign-in and logout flow. Verify API clients receive status codes instead of login page redirects.

### 18.2 · Wire React sign-in and verify sessions

- **Wire React sign-in.** Add the sign-in page, protected routes, and a session check on initial load and refresh. Use a same-origin request so the browser sends its cookie. Handle invalid credentials, signed-out state, expired sessions, and logout. Keep the session credential out of client-side storage.
- **Debug both paths.** Use your existing Swagger bearer test first. Then sign in through the browser flow and inspect the response and cookie attributes in browser developer tools. Call the browser session endpoint and inspect `User.Claims` at a breakpoint. Repeat after logout and with an expired session.

**Starter exercise · Register the handler**

```text
// Add to the existing builder after AddJwtBearer().
.AddCookie("BrowserSession", options =>
{
    options.Cookie.HttpOnly = true; // Browser scripts cannot read the cookie.
    // Configure the shared session store and HTTPS settings as you build.
});
```

After this first change, verify the existing bearer path. Then work on issuing the browser cookie and reading it on the next request.

**Checkpoint.** Bearer sign-in still succeeds. Browser sign-in survives refresh, logout revokes access, a missing antiforgery token is rejected on cookie-authenticated writes, and a valid session survives a controlled ECS task replacement.

## 18.3 · Verify and publish

Check bearer compatibility, browser login, refresh, logout and antiforgery rejection locally. In AWS dev, verify a valid session survives an API task replacement before claiming continuity.

**Deliverable.** C# browser authentication and a React sign-in screen, with verification notes on session lifecycle.

Refresh the existing one-line Part 6 entry in the repository root README. Record Section 18 · Browser authentication and React sign-in as complete only after the verification passes. Put the commands and results in this section document.

Run from the application repository root on your Part 6 feature branch. Review staged changes before committing. Adjust the path list to the files you edited.

```powershell
git status --short
git add -- src/OrderManagement.API src/OrderManagement.Application src/OrderManagement.Infrastructure apps/customer-portal compose.yaml docs/part-6/section-18-browser-authentication.md README.md
git diff --cached
git commit -m "feat: add durable browser authentication and React sign-in"
git push -u origin HEAD
```

Confirm the commit appears on the remote feature branch. Add the commit link and verification evidence to the milestone record.

## 18.4 · LinkedIn draft

Use after the milestone assertions in the draft are verified. Replace the link placeholder with the published documentation URL.

I’ve added a browser sign-in flow to my Order Management project using React and ASP.NET Core. I verified that customers can refresh the page and stay signed in, sign out, and that the existing Swagger bearer-token workflow still works. The part I enjoyed most was tracing how the same identity reaches the API through two different client flows. [Link to Section 18]
