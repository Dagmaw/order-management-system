# Section 22 · Angular dashboard and AWS dev release

[Part 6 index](README.md) · [Project README](../../README.md)

Connect the Angular dashboard and verify the complete workflow in AWS dev.

**Finish line.** A browser test, operator lookup, release revision, and rollback notes.

**In this section**

- [22.1 Build the Angular reservation dashboard](#part6-22-1)
- [22.2 Verify deployment and rollback](#part6-22-2)
- [22.3 Verify and publish](#part6-22-3)
- [22.4 LinkedIn draft](#part6-22-4)

<a name="concepts-22"></a>

<details>
<summary>Concepts and alternatives</summary>

| Concept and definition | Why it’s used here and what changes without it | Alternatives |
| --- | --- | --- |
| Angular, reactive forms, and HttpClientAngular is the framework for the operator dashboard. A reactive form models input and validation in code. HttpClient sends API requests. | Validate the order ID, look up the reservation through Java, and show clear results and errors. Without validation and state handling, operators have less feedback about failed or stale lookups. | Use a template-driven Angular form for a simpler screen, or build the dashboard with React and a typed request module. |
| RxJS and request cancellationRxJS models asynchronous work as streams. Angular’s HttpClient exposes responses through observables, which the app can unsubscribe from. | Cancel an in-flight lookup when it no longer applies. Without cancellation or a stale-result guard, a slow earlier result could overwrite a later lookup. | Use a request sequence check, fetch with AbortController, or a query library that handles stale requests. |
| Authorization Code with PKCEPKCE binds an authorization code to the browser client that initiated sign-in using a verifier. A public SPA does not hold a client secret. | Use the operator identity provider’s sign-in flow. Without PKCE, an intercepted authorization code has fewer protections against redemption by another client. | Use a backend-for-frontend that handles the authorization flow and stores tokens server-side while the browser uses a session cookie. |
| Playwright, smoke test, and release pipelinePlaywright automates browser interactions. A smoke test checks that the critical journey works after deployment. A pipeline builds and publishes a reproducible revision. | Exercise sign-in, order submission and history against AWS dev, then verify the Angular lookup. Without a deployed test, a local pass misses ingress, identity, and configuration issues. | Cypress and WebDriver can automate the same browser journey. API tests and a brief manual smoke check cover complementary layers. |
| ECS task, deployed revision, and rollbackAn ECS task runs a container workload. A deployed revision identifies the build and configuration under test. A rollback restores a known earlier revision. | Record the deployed revision and verify session continuity after task replacement. Without revision and rollback evidence, failures are harder to reproduce and recover from. | Use blue-green or canary rollout where available, or redeploy a known image and configuration through the approved workflow. |

</details>

<a name="part6-22-1"></a>

## 22.1 · Build the Angular reservation dashboard

<a name="part6-22-1-1"></a>

### 22.1.1 · Build one Angular screen

Use a reactive form for order ID, a typed `HttpClient` service, and a result view. Validate the ID and show loading, found, missing, denied, and unexpected error states. Cancel or ignore older requests when a newer lookup supersedes them.

<a name="part6-22-1-2"></a>

### 22.1.2 · Connect operator authentication

Use the approved human sign-in and gateway configuration from Section 17. Make a real call to Java and confirm the route and response. Keep machine-to-machine credentials on the server.

<a name="part6-22-1-3"></a>

### 22.1.3 · Run the browser journey locally

Sign in as a customer, browse, order, and find the result in history. Sign in separately as an operator and find the reservation for that same order. Save the test instructions and add an automated browser test for the customer journey.

<a name="section-22-angular"></a>

<details>
<summary>Code · Angular dashboard</summary>

<a name="angular-code"></a>

### Add · apps/inventory-dashboard · scaffold and proxy

**Do this in order**

1. Run the Angular scaffold from `apps`. Add `proxy.conf.json` in the dashboard directory using the example below.
2. Register the public operator client and exact requested callback URL with your dev identity provider.
3. Start Java and then run `npm start -- --proxy-config proxy.conf.json`. Open the dashboard URL printed by Angular.

Create the app under `apps`. Use an approved Angular CLI version for your environment. Add the proxy file at the app root. Set config values to the browser client registered with your identity provider. Use Authorization Code with PKCE and register the localhost and AWS dev callback URLs. The client is public.

```powershell
cd apps
# Why: Create a standalone Angular app and keep it in the parent Git repository.
npx @angular/cli new inventory-dashboard --standalone --routing=false --skip-git
cd inventory-dashboard
# Why: Use a client that handles the OIDC redirect exchange and session metadata.
npm install oidc-client-ts

// proxy.conf.json
{
  "/api/operator": {
    "target": "http://localhost:5081",
    "secure": false
  }
}
```

### Replace · apps/inventory-dashboard/src/main.ts

**Do this in order**

1. Replace the generated entry point and fill in the registered issuer and public client ID. Build with `npm run build`.
2. In the dashboard, select **Sign in as operator** and complete the provider flow. Use the order ID provisioned in Section 21.
3. Expect the reservation state and quantities. Try an unassigned order and an invalid ID. Verify the two outcomes are visible and understandable.

Use a single standalone component for the walkthrough. You can remove unused generated App component files and its generated test after moving the entry point. The provider must issue the same scope string Java checks. Update provider-specific settings if your chosen provider requires an audience parameter.

```tsx
import { Component, OnDestroy, OnInit, inject, signal } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { HttpClient, HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { Subscription } from 'rxjs';
import { UserManager } from 'oidc-client-ts';

type Reservation = {
  reservationId: string;
  status: string;
  items: { productId: number; quantity: number }[];
};

const dashboardUrl = new URL(document.baseURI);
// Why: Configure the browser as a public OIDC client using an authorization code flow.
const identity = new UserManager({
  authority: '<human-oidc-issuer>',
  client_id: '<registered-angular-client-id>',
  redirect_uri: dashboardUrl.href,
  response_type: 'code',
  scope: 'openid inventory.operator.read',
  automaticSilentRenew: false,
});

@Component({
  selector: 'app-root',
  imports: [ReactiveFormsModule],
  template: `
    <main>
      <h1>Inventory dashboard</h1>
      <button (click)="signIn()">Sign in as operator</button>
      <button (click)="signOut()">End local session</button>
      <form (ngSubmit)="lookup()">
        <label>Order ID <input type="number" [formControl]="orderId" min="1" step="1"></label>
        <button [disabled]="orderId.invalid || loading()">Find reservation</button>
      </form>
      <p role="status">{{message()}}</p>
      @if (result(); as reservation) {
        <h2>{{reservation.status}}</h2>
        <p>Reservation {{reservation.reservationId}}</p>
        <ul>
          @for (item of reservation.items; track item.productId) {
            <li>Product {{item.productId}} · quantity {{item.quantity}}</li>
          }
        </ul>
      }
    </main>
  `,
})
class App implements OnInit, OnDestroy {
  private readonly http = inject(HttpClient);
  private request?: Subscription;
  // Why: Validate the order identifier before making network calls.
  readonly orderId = new FormControl<number | null>(null, [
    Validators.required, Validators.min(1), Validators.pattern(/^\d+$/),
  ]);
  readonly result = signal<Reservation | null>(null);
  readonly message = signal('');
  readonly loading = signal(false);

  async ngOnInit() {
    const query = new URLSearchParams(location.search);
    if (!query.has('state') || (!query.has('code') && !query.has('error'))) return;
    try {
      // Complete the provider redirect before requesting protected inventory data.
      // Why: Complete sign-in before using the resulting access token.
      await identity.signinRedirectCallback();
      history.replaceState(null, '', dashboardUrl.pathname);
      this.message.set('Signed in.');
    } catch { this.message.set('Operator sign-in failed.'); }
  }

  async signIn() {
    try { await identity.signinRedirect(); }
    catch { this.message.set('Unable to start operator sign-in.'); }
  }

  async signOut() {
    // Why: Stop an in-flight lookup when leaving the operator session.
    this.request?.unsubscribe();
    this.loading.set(false);
    await identity.removeUser();
    this.result.set(null);
    this.message.set('Local operator session ended.');
  }

  async lookup() {
    const id = this.orderId.value;
    if (this.orderId.invalid || id === null || this.loading()) return;
    this.result.set(null);
    this.loading.set(true);
    try {
      // Why: Check that the browser has a valid operator session before calling Java.
      const user = await identity.getUser();
      if (!user || user.expired) {
        this.loading.set(false);
        this.message.set('Sign in as an operator first.');
        return;
      }

      this.message.set('Looking up reservation…');
      // Send the operator access token only to the configured same-origin API path.
      // Why: Request only the protected same-origin operator route.
      this.request = this.http.get<Reservation>('/api/operator/orders/' + id + '/reservation', {
        headers: { Authorization: 'Bearer ' + user.access_token },
      }).subscribe({
        next: reservation => {
          this.result.set(reservation);
          this.message.set('');
          this.loading.set(false);
        },
        error: (error: HttpErrorResponse) => {
          this.message.set(error.status === 404 ? 'No visible reservation for this order.'
            : error.status === 401 ? 'Sign in again.'
            : error.status === 403 ? 'Operator access is required.'
            : 'The lookup failed. Try again.');
          this.loading.set(false);
        },
      });
    } catch {
      this.loading.set(false);
      this.message.set('Unable to read the operator session.');
    }
  }

  ngOnDestroy() { this.request?.unsubscribe(); }
}

// Why: Register Angular’s HTTP client before creating the component.
bootstrapApplication(App, { providers: [provideHttpClient()] })
  .catch(error => console.error(error));
```

</details>

<a name="part6-22-2"></a>

## 22.2 · Verify deployment and rollback

<a name="part6-22-2-1"></a>

### 22.2.1 · Release to AWS dev

Run the approved workflow. Verify ingress routing, HTTPS cookie behavior, both auth flows, and the deployed revision. Repeat the customer browser test and the Angular lookup against dev.

<a name="part6-22-2-2"></a>

### 22.2.2 · Retest and record rollback

Target the highest-risk check, such as a lost order response, a failed operator permission check, or session survival during a task replacement. Record the expected result, observed result, deployed revision, and approved rollback procedure.

**Checkpoint.** One order created through the deployed React portal has an authorized reservation view in the deployed Angular dashboard. Record local and dev results by environment.

<a name="section-22-release"></a>

<details>
<summary>Code · Build, Playwright, and deployment</summary>

### Build, smoke test, and release

**Do this in order**

1. Run each build from its stated folder. Fix compilation or type errors before proceeding to the browser checks.
2. On the approved dev release path, record the deployed revision and confirm each frontend proxies to the intended backend.
3. Run the same customer and operator journey in dev. Record expected and observed results, and identify the earlier revision you would restore.

Run the matching command from each app directory. Use your existing database migration and approved deployment workflow. Record the actual dev hostname, application base paths, runtime identity, and rollback revision after reviewing the repository’s deployment configuration.

```powershell
# Repo root
# Why: Catch C# and project-reference failures before starting containers.
dotnet build OrderManagementSystem.sln
# Why: Run the existing regression suite after authentication changes.
dotnet test OrderManagementSystem.sln
# Why: Run both service implementations behind the local frontends.
docker compose up -d --build api inventory

# apps/customer-portal
# Why: Catch frontend type and bundle errors before deployment.
npm run build
npm run dev

# apps/inventory-dashboard
# Why: Catch frontend type and bundle errors before deployment.
npm run build
# Why: Use the local Angular proxy to reach the Java operator API.
npm start -- --proxy-config proxy.conf.json
```

<a name="ship-code"></a>

### Deployment changes to fill in

- Connect the portal’s origin to the C# `/api` target and the dashboard’s origin `/api/operator/*` to Java. Preserve the route path and forwarding headers, and configure SPA history fallback for React order details. Deploy Angular under its own origin or configure the base href and matching registered callback.
- Add the two frontend build jobs, store the lockfiles, and feed the generated build directories into your existing approved frontend hosting path. Configure the API ECS task with the mounted shared key ring, and Inventory ECS with the operator issuer, audience, and JWKS.
- Verify from AWS dev in this order: legacy Swagger bearer test, React sign-in/refresh/logout, two-customer isolation, replay of a logical order, Angular lookup by the permitted operator and a denied lookup, then API task replacement with an active browser session.

### Add · apps/customer-portal/tests/customer-order.spec.ts

**Do this in order**

1. In the React app, install the Playwright dependency and Chromium. Create `tests/customer-order.spec.ts` with the example.
2. Set the listed test environment variables. Use a unique test account and an authorized in-stock product. Run `npx playwright test tests/customer-order.spec.ts`.
3. Expect one test to pass through sign-in, submission, and history. If it fails, open the report and identify the first failing step before rerunning.

Install `@playwright/test` as a dev dependency and install its Chromium browser. Set the four test environment variables below and use a test account and an admin-created product with available stock.

```typescript
import { expect, test } from '@playwright/test';

test('customer places an order and finds it in history', async ({ page }) => {
  // Why: Run the same test against a chosen environment using a dedicated account.
  const { PORTAL_URL, TEST_CUSTOMER_EMAIL, TEST_CUSTOMER_PASSWORD, TEST_PRODUCT_NAME } = process.env;
  if (!PORTAL_URL || !TEST_CUSTOMER_EMAIL || !TEST_CUSTOMER_PASSWORD || !TEST_PRODUCT_NAME)
    throw new Error('Configure the test portal URL, customer and product.');
  // Use the deployed URL to verify the full request path through ingress.

  // Why: Start from the portal entry point so the test covers routing and sign-in.
  await page.goto(PORTAL_URL);
  await page.getByLabel('Email').fill(TEST_CUSTOMER_EMAIL);
  await page.getByLabel('Password').fill(TEST_CUSTOMER_PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  // Why: Select an identified in-stock product through the visible UI.
  await page.getByRole('spinbutton', { name: TEST_PRODUCT_NAME }).fill('1');
  await page.getByRole('button', { name: 'Place order' }).click();
  const heading = page.getByRole('heading', { name: /^Order \d+$/ });
  // Why: Allow the pending submission flow time to resolve to a committed order.
  await expect(heading).toBeVisible({ timeout: 25_000 });
  const order = await heading.innerText();
  await page.getByRole('link', { name: 'Orders', exact: true }).click();
  // Why: Verify the order reached the customer’s history after submission.
  await expect(page.getByRole('link', { name: order, exact: true })).toBeVisible();
});
```

Run `npx playwright test tests/customer-order.spec.ts`. Verify cross-account access and retry behavior separately.

**Implementation scope.** Application code examples are proposed changes to apply and test. The operator provider setup, assignment provisioning, hosted routes, and approved pipeline edits depend on your deployment configuration.

[OIDC client reference](https://authts.github.io/oidc-client-ts/classes/UserManager.html)

</details>

<a name="part6-22-3"></a>

## 22.3 · Verify and publish

<a name="part6-22-3-1"></a>

### 22.3.1 · Verification evidence

| Environment | Check | Observed result |
| --- | --- | --- |
| Local | React checkout and Angular reservation lookup | Checkout for Order Test Product A was compensated because Inventory could not reserve the requested stock. Retrying with one unit of the in-stock Day 2 Updated Product created order **24**. After assignment to the local Keycloak operator, Angular showed **RESERVED**, product ID **1**, quantity **1**. |
| AWS dev | Playwright checkout and Angular reservation lookup | Playwright reported **1 passed**, created order **7**, and found it in order history. A one-off ECS task verified the reservation and provisioned the operator assignment. Angular showed **RESERVED**, product ID **1**, quantity **1**. |
| AWS dev | Customer isolation and order replay | The owner could open order **5**. The other customer’s history omitted it, and direct lookup returned **404**. Replaying checkout for order **6** returned **201** with the original order ID, and history still showed one order after the replay. |
| AWS dev | Inventory authorization | The API returned **401** without a token, **403** for a signed-in user outside the operator group, **200** for assigned order **5**, and **404** for unassigned order **4**. The read-only ECS check confirmed that order 4 had an active reservation. |
| AWS dev | Legacy bearer and browser session | Swagger bearer login and `GET /api/orders/6` both returned **200**. After ECS replaced the Orders API task on revision **6**, the original browser session still displayed order **6** after refresh. |
| CI | Frontend builds | [PR #105](https://github.com/Dagmaw/order-management-system/pull/105) added the two frontend build jobs. Build and Test **#241** passed on `main` at commit `7651ae9`. |

The local run used `http://localhost:5174` for React, `http://localhost:4200` for Angular, and Keycloak for operator authentication. AWS dev used the [customer portal](https://portal-dev.kaddigitalsolutions.com/) and [Inventory Operator Dashboard](https://inventory-dev.kaddigitalsolutions.com/), with Cognito for operator authentication.

Verification commands used during the release:

- From `apps/customer-portal`, run `npx.cmd playwright test tests/customer-order.spec.ts --workers=1` with the dev portal URL, test customer credentials, and in-stock product configured in the test environment.
- From the repository root, use `docker compose ls` and `docker compose ps` to check the local services. Start React with `npm.cmd run dev` from `apps/customer-portal` and Angular with `npm.cmd start -- --proxy-config proxy.conf.json` from `apps/inventory-operator-ui` when they are not already running.

The verified AWS dev runtime baseline was `order-management-dev-api:6` and `order-management-dev-inventory:3`. Earlier Orders API revisions **5** and **4** were inactive. Rollback to an earlier revision remains **untested**. Use the reviewed Terraform workflow and an approved pinned image for recovery, then repeat sign-in, order read, and authorized reservation lookup.

<a name="part6-22-3-2"></a>

### 22.3.2 · Deliverable and documentation

An Angular reservation screen, React browser test, and release evidence for both approved dev routes.

Refresh the existing one-line Part 6 entry in the repository root README. Record Section 22 · Angular dashboard and AWS dev release as complete only after the verification passes. Put the commands and results in this section document.

<a name="part6-22-3-3"></a>

### 22.3.3 · Commit and push

Run on your Part 6 feature branch from the application repository root. Review staged changes and adjust the path list as needed.

```powershell
# Why: Identify unrelated edits before staging this milestone.
git status --short
# Why: Stage the listed milestone paths so the commit has a focused review boundary.
git add -- apps/inventory-dashboard apps/customer-portal docs/part-6/section-22-angular-and-release.md README.md
# Why: Inspect exactly what Git will include before committing.
git diff --cached
# Why: Record this verified milestone with a meaningful message.
git commit -m "feat: deliver the Angular inventory dashboard and frontend verification"
# Why: Publish the feature branch and configure its remote tracking branch.
git push -u origin HEAD
```

Confirm the commit appears on the remote and record its link. 

<a name="part6-22-4"></a>

## 22.4 · LinkedIn draft

Use after you verify the claims and replace the link placeholder.

> I verified both sides of an order workflow in AWS dev. A customer placed an order through React and ASP.NET Core, then an authorized operator found the reservation through Angular and Spring Boot. I also checked that unauthorized users couldn’t read it. I’m interested in backend and full-stack roles where I can build and own workflows like this. [Link to Part 6]
