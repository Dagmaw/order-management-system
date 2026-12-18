# Section 22 · Angular, tests, and deployment code

[Part 6](README.md)

### Add · apps/inventory-dashboard · scaffold and proxy
Create the app under `apps`. Use an approved Angular CLI version for your environment. Add the proxy file at the app root. Set config values to the browser client registered with your identity provider. Use Authorization Code with PKCE and register the localhost and AWS dev callback URLs. The client is public.

```text
cd apps
npx @angular/cli new inventory-dashboard --standalone --routing=false --skip-git
cd inventory-dashboard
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
Use a single standalone component for the walkthrough. You can remove unused generated App component files and its generated test after moving the entry point. The provider must issue the same scope string Java checks. Update provider-specific settings if your chosen provider requires an audience parameter.

```text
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
      const user = await identity.getUser();
      if (!user || user.expired) {
        this.loading.set(false);
        this.message.set('Sign in as an operator first.');
        return;
      }

      this.message.set('Looking up reservation…');
      // Send the operator access token only to the configured same-origin API path.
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

bootstrapApplication(App, { providers: [provideHttpClient()] })
  .catch(error => console.error(error));
```

### Build, smoke test, and release
Run the matching command from each app directory. Use your existing database migration and approved deployment workflow. Record the actual dev hostname, application base paths, runtime identity, and rollback revision after reviewing the repository’s deployment configuration.

```text
# Repo root
dotnet build OrderManagementSystem.sln
dotnet test OrderManagementSystem.sln
docker compose up -d --build api inventory

# apps/customer-portal
npm run build
npm run dev

# apps/inventory-dashboard
npm run build
npm start -- --proxy-config proxy.conf.json
```

### Deployment changes to fill in

- Connect the portal’s origin to the C# `/api` target and the dashboard’s origin `/api/operator/*` to Java. Preserve the route path and forwarding headers, and configure SPA history fallback for React order details. Deploy Angular under its own origin or configure the base href and matching registered callback.
- Add the two frontend build jobs, store the lockfiles, and feed the generated build directories into your existing approved frontend hosting path. Configure the API ECS task with the mounted shared key ring, and Inventory ECS with the operator issuer, audience, and JWKS.
- Verify from AWS dev in this order: legacy Swagger bearer test, React sign-in/refresh/logout, two-customer isolation, replay of a logical order, Angular lookup by the permitted operator and a denied lookup, then API task replacement with an active browser session.

### Add · apps/customer-portal/tests/customer-order.spec.ts

Install `@playwright/test` as a dev dependency and install its Chromium browser. Set the four test environment variables below and use a test account and an admin-created product with available stock.

```text
import { expect, test } from '@playwright/test';

test('customer places an order and finds it in history', async ({ page }) => {
  const { PORTAL_URL, TEST_CUSTOMER_EMAIL, TEST_CUSTOMER_PASSWORD, TEST_PRODUCT_NAME } = process.env;
  if (!PORTAL_URL || !TEST_CUSTOMER_EMAIL || !TEST_CUSTOMER_PASSWORD || !TEST_PRODUCT_NAME)
    throw new Error('Configure the test portal URL, customer and product.');
  // Use the deployed URL to verify the full request path through ingress.

  await page.goto(PORTAL_URL);
  await page.getByLabel('Email').fill(TEST_CUSTOMER_EMAIL);
  await page.getByLabel('Password').fill(TEST_CUSTOMER_PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.getByRole('spinbutton', { name: TEST_PRODUCT_NAME }).fill('1');
  await page.getByRole('button', { name: 'Place order' }).click();
  const heading = page.getByRole('heading', { name: /^Order \d+$/ });
  await expect(heading).toBeVisible({ timeout: 25_000 });
  const order = await heading.innerText();
  await page.getByRole('link', { name: 'Orders', exact: true }).click();
  await expect(page.getByRole('link', { name: order, exact: true })).toBeVisible();
});
```

Run `npx playwright test tests/customer-order.spec.ts`. Verify cross-account access and retry behavior separately.

**Implementation scope.** Application code examples are proposed changes to apply and test. The operator provider setup, assignment provisioning, hosted routes, and approved pipeline edits depend on your deployment configuration.

[OIDC client reference](https://authts.github.io/oidc-client-ts/classes/UserManager.html)
