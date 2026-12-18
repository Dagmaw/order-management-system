# Section 21 · Order history and Java operator access

[Part 6 index](README.md) · [Project README](../../README.md)

Deliver React order history and Java reservation lookup with separate permission checks.

**Finish line.** Two-customer ownership evidence and an authorized operator lookup.

**In this section**

- [21.1 Verify customer ownership](#part6-21-1)
- [21.2 Implement and verify Spring Boot operator access](#part6-21-2)
- [21.3 Verify and publish](#part6-21-3)

<a name="concepts-21"></a>

<details>
<summary>Concepts and alternatives</summary>

| Concept and definition | Why it’s used here and what changes without it | Alternatives |
| --- | --- | --- |
| Java, Spring Boot, and Spring SecurityJava is the Inventory service language. Spring Boot hosts the API and Spring Security authenticates requests and applies access rules. | Add an operator-facing read route while preserving the existing service-token path. Without API-side enforcement, a user could bypass restrictions in Angular by calling the endpoint directly. | Use an identity-aware gateway for initial authentication and preserve per-resource authorization in the service, or use a dedicated Inventory backend-for-frontend. |
| OIDC, access token, and scopeOpenID Connect describes user sign-in over OAuth 2.0. An access token is presented to the API. A scope identifies granted permissions for that token. | Give the operator lookup its own permission and validate the token issuer and audience. Without those checks, the API cannot establish that the token is intended for Inventory and grants lookup access. | Use a server-side operator session with federated sign-in, or use an existing enterprise gateway that securely forwards a verified operator identity. |
| Ownership, assignments, and reservation mappingOwnership connects a customer to an order. An operator assignment connects a verified operator to an allowed order. The reservation UUID points to the Inventory record. | Check both general permission and access to the specific order. Without the per-order check, a person with lookup permission could read another operator’s reservation by guessing an order ID. | Use centrally managed assignments, verified team or tenant membership, or a policy engine backed by the same business access rules. |
| Flyway migrationA migration is a versioned database schema change. Flyway records which changes the Java database already applied. | Create the operator assignment table consistently across environments. Manual schema changes can leave dev and deployment out of sync. | Liquibase provides versioned Java database migrations. EF Core migrations serve the C# database in this system. |

</details>

<a name="part6-21-1"></a>

## 21.1 · Verify customer ownership

<a name="part6-21-1-1"></a>

### 21.1.1 · Build React history and details

Load history after authentication. Link the completed order to its detail view and refresh history after submission completes. Show a useful message for missing or inaccessible orders.

<a name="part6-21-1-2"></a>

### 21.1.2 · Test ownership with two accounts

Create an order as customer A. Sign in as customer B and check both history and a direct lookup by A’s order ID. Verify the API denies the lookup and reveals no order details.

<a name="section-21-history"></a>

<details>
<summary>Code · React history and order details</summary>

**Do this in order**

1. Place an order as customer A and copy its detail URL. Verify it appears in A’s history.
2. Sign out and sign in as customer B. Check that the order is absent from B’s history and open A’s URL directly.
3. Read the API status in Network tools. Expect access to be denied and no order details in the response.

Add or review these functions in `apps/customer-portal/src/App.tsx`. Their routes are in the [shared portal file](section-18-browser-authentication.md#section-18-react). Run the two-customer check against both routes.

```tsx
function History() {
  // Why: Fetch history for the signed-in account through the API’s ownership check.
  const { data, error, retry } = useRead<Order[]>('/api/orders');
  if (error) return <p role="alert">{error} <button onClick={retry}>Retry</button></p>;
  if (!data) return <p>Loading orders…</p>;
  return <><h2>Order history</h2>{data.length ? <ul>{data.map(order =>
    <li key={order.id}><Link to={'/orders/' + order.id}>Order {order.id}</Link></li>
  )}</ul> : <p>No orders yet.</p>}</>;
}

function OrderDetail() {
  // Why: Read the requested order from the route and let the API authorize it.
  const { id } = useParams();
  const { data, error } = useRead<Order>('/api/orders/' + encodeURIComponent(id ?? ''));
  if (error) return <p role="alert">Unable to open this order. {error}</p>;
  return data ? <><h2>Order {data.id}</h2><p>Total: {data.totalAmount}</p></> : <p>Loading order…</p>;
}
```

</details>

<a name="part6-21-2"></a>

## 21.2 · Implement and verify Spring Boot operator access

<a name="part6-21-2-1"></a>

### 21.2.1 · Find the reservation identifier

Trace how the C# workflow chooses the reservation UUID and where the order-to-reservation relationship is durably recorded. Confirm how Java can resolve the order ID. If the mapping is missing from the operator lookup path, define and test an explicit mapping before wiring Angular.

<a name="part6-21-2-2"></a>

### 21.2.2 · Add the protected Java lookup

Define the operator route and a minimal response containing the reservation state and permitted quantities. Validate the human operator identity and enforce both the operator authority and applicable reservation access rules. Keep the existing scoped C# service call on its separate path.

<a name="part6-21-2-3"></a>

### 21.2.3 · Test the distinction

Try an authorized human operator, a user without operator permissions, and the existing service identity through its own reservation endpoint. Record the results and exercise a missing order or reservation.

**Checkpoint.** React isolates customer orders, and Java returns reservation details only to an authorized operator.

<a name="section-21-java"></a>

<details>
<summary>Code · Protected Java reservation lookup</summary>

<a name="java-code"></a>

The checkout already uses the submission UUID to reserve inventory and stores it on the committed order as `InventorySubmissionId`. Java owns reservations by that UUID. For the first thin release, use an operations-managed assignment table keyed by operator subject and order ID. Provision rows from verified Orders data through your approved dev procedure. This is a manual handoff for Part 6. Automated assignment needs a defined business ownership policy.

### Add · services/inventory-service/src/main/resources/db/migration/V3__operator_reservation_access.sql

**Do this in order**

1. Check the existing Flyway versions and create the SQL file using the next free migration number. Apply it via the normal Inventory startup.
2. Place an actual local customer order. Read its `InventorySubmissionId` from Orders and confirm its reservation exists in Inventory.
3. Provision one dev assignment for an approved operator and that order. Verify the row contains the provider’s subject and reservation UUID.

Use the next free Flyway version if V3 is occupied when you implement. Only the provisioning identity should manage assignments where separate database grants are available.

```sql
CREATE TABLE operator_reservation_access (
    -- Why: Link permissions to the authenticated operator’s stable identity.
    operator_subject text NOT NULL,
    order_id integer NOT NULL CHECK (order_id > 0),
    -- Why: Store the Java reservation reference resolved from verified Orders data.
    reservation_id uuid NOT NULL,
    -- Why: Allow one assignment per operator and order.
    PRIMARY KEY (operator_subject, order_id)
);

-- First verify the link in the Orders database using the order you actually placed.
-- SELECT "Id", "InventorySubmissionId" FROM "Orders" WHERE "Id" = :order_id;
-- Then provision the verified order/UUID pair for the permitted operator in Inventory.
-- INSERT INTO operator_reservation_access VALUES (:provider_subject, :order_id, :reservation_uuid);
```

### Add · .../inventory/config/OperatorSecurityConfiguration.java

**Do this in order**

1. Create the file in the Inventory `config` package and retain the service authentication chain.
2. Configure trusted operator issuer, audience, JWKS, and scope. Run `.\mvnw.cmd clean verify` from the Inventory project and restart it.
3. Check anonymous access is rejected. Check a valid operator token without the required scope is denied. Verify the existing service reservation flow separately.

Place under `services/inventory-service/src/main/java/com/dagmawi/inventory/config`. The operator provider must issue a human access token for the configured issuer and audience. Grant the lookup permission through the provider’s human role policy. Leave the existing Inventory service-token chain in place.

```java
package com.dagmawi.inventory.config;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.annotation.Order;
import org.springframework.http.HttpMethod;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.oauth2.core.DelegatingOAuth2TokenValidator;
import org.springframework.security.oauth2.jwt.JwtClaimValidator;
import org.springframework.security.oauth2.jwt.JwtValidators;
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder;
import org.springframework.security.web.SecurityFilterChain;

@Configuration
@ConditionalOnProperty(name = "inventory.operator.enabled", havingValue = "true")
public class OperatorSecurityConfiguration {
    @Bean
    // Why: Evaluate this narrow route-specific chain before the general Inventory chain.
    @Order(1)
    SecurityFilterChain operatorSecurity(HttpSecurity http,
            @Value("${inventory.operator.issuer}") String issuer,
            @Value("${inventory.operator.audience}") String audience,
            @Value("${inventory.operator.jwks}") String jwks) throws Exception {
        // Why: Use the trusted issuer’s keys to validate operator access tokens.
        var decoder = NimbusJwtDecoder.withJwkSetUri(jwks).build();
        // Why: Check who issued the token and whether it is intended for Inventory.
        decoder.setJwtValidator(new DelegatingOAuth2TokenValidator<>(
            JwtValidators.createDefaultWithIssuer(issuer),
            new JwtClaimValidator<java.util.List<String>>("aud",
                audiences -> audiences != null && audiences.contains(audience)),
            new JwtClaimValidator<String>("sub", subject -> subject != null && !subject.isBlank())
        ));
        // Scope this filter chain to operator endpoints and leave the service chain intact.
        return http.securityMatcher("/api/operator/**")
            .csrf(csrf -> csrf.disable()) // This chain accepts bearer credentials.
            .sessionManagement(sessions -> sessions.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
            .authorizeHttpRequests(auth -> auth
                .requestMatchers(HttpMethod.GET, "/api/operator/orders/*/reservation")
                // Why: Require the operator lookup permission before reaching the controller.
                .hasAuthority("SCOPE_inventory.operator.read")
                .anyRequest().denyAll())
            .oauth2ResourceServer(server -> server.jwt(jwt -> jwt.decoder(decoder)))
            .build();
    }
}
```

### Add · .../inventory/controller/OperatorReservationController.java

**Do this in order**

1. Create the file in the Inventory `controller` package. Confirm the route uses the authenticated subject from Spring Security.
2. Call the new route for an order assigned to the signed-in operator and expect `200` with the reservation and items.
3. Use the same operator on an unassigned order. Expect `404` and verify the response contains no reservation details.

Place under `services/inventory-service/src/main/java/com/dagmawi/inventory/controller`. Reuse ReservationService. The Spring security chain checks the scope first. This query checks access to the specific order.

```java
package com.dagmawi.inventory.controller;

import java.util.UUID;
import com.dagmawi.inventory.dto.ReservationResponse;
import com.dagmawi.inventory.service.ReservationService;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/operator/orders")
@ConditionalOnProperty(name = "inventory.operator.enabled", havingValue = "true")
public class OperatorReservationController {
    private final JdbcTemplate db;
    private final ReservationService reservations;

    public OperatorReservationController(JdbcTemplate db, ReservationService reservations) {
        this.db = db;
        this.reservations = reservations;
    }

    @GetMapping("/{orderId}/reservation")
    public ResponseEntity<ReservationResponse> get(
            @PathVariable int orderId, @AuthenticationPrincipal Jwt operator) {
        // Both the authenticated subject and the requested order must match.
        // Why: Resolve the reservation only when the subject has an assignment for this order.
        var ids = db.query("""
            SELECT reservation_id FROM operator_reservation_access
            WHERE operator_subject = ? AND order_id = ?
            """, (row, index) -> row.getObject("reservation_id", UUID.class),
            operator.getSubject(), orderId);

        // Why: Return no reservation details for an unassigned lookup.
        if (ids.isEmpty()) return ResponseEntity.notFound().build();
        // Why: Use the existing Inventory service for the authoritative reservation result.
        return ResponseEntity.ok(reservations.get(ids.get(0)));
    }
}
```

### Modify · Inventory environment

**Do this in order**

1. Add these settings to the existing excluded Inventory environment file. Use the configured human sign-in provider’s values.
2. Recreate the local Inventory service so Compose reads the updated configuration.
3. Check startup logs and compare a test token’s intended issuer, audience, and scope against your configuration. Keep the token private.

Set these values in the existing excluded Inventory environment file and the approved dev configuration. Use settings for the human operator identity provider.

```dotenv
# Inventory environment
# Why: Enable the operator endpoint only where its identity configuration is ready.
INVENTORY_OPERATOR_ENABLED=true
# Why: Accept access tokens from the configured human identity provider.
INVENTORY_OPERATOR_ISSUER=<human-oidc-issuer>
# Why: Restrict the expected token audience to the Inventory operator API.
INVENTORY_OPERATOR_AUDIENCE=<inventory-operator-access-token-audience>
# Why: Locate the trusted public signing keys used to verify operator tokens.
INVENTORY_OPERATOR_JWKS=<trusted-issuer-jwks-endpoint>
```

</details>

<a name="part6-21-3"></a>

## 21.3 · Verify and publish

<a name="part6-21-3-1"></a>

### 21.3.1 · Verification evidence

Use two customers to verify ownership on history and detail. Verify a scoped operator succeeds only for an assigned order, and independently check the existing service reservation path.

<a name="part6-21-3-2"></a>

### 21.3.2 · Deliverable and documentation

Order history and details plus protected Java reservation lookup, with customer and operator access results.

Refresh the existing one-line Part 6 entry in the repository root README. Record Section 21 · Order history and Java operator access as complete only after the verification passes. Put the commands and results in this section document.

<a name="part6-21-3-3"></a>

### 21.3.3 · Commit and push

Run on your Part 6 feature branch from the application repository root. Review staged changes and adjust the path list as needed.

```powershell
# Why: Identify unrelated edits before staging this milestone.
git status --short
# Why: Stage the listed milestone paths so the commit has a focused review boundary.
git add -- apps/customer-portal services/inventory-service docs/part-6/section-21-history-and-operator-access.md README.md
# Why: Inspect exactly what Git will include before committing.
git diff --cached
# Why: Record this verified milestone with a meaningful message.
git commit -m "feat: add order history and protected reservation lookup"
# Why: Publish the feature branch and configure its remote tracking branch.
git push -u origin HEAD
```

Confirm the commit appears on the remote and record its link.
