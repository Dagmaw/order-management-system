# Section 21 · Spring Boot operator lookup code

[Part 6](README.md)

The checkout already uses the submission UUID to reserve inventory and stores it on the committed order as `InventorySubmissionId`. Java owns reservations by that UUID. For the first thin release, use an operations-managed assignment table keyed by operator subject and order ID. Provision rows from verified Orders data through your approved dev procedure. This is a manual handoff for Phase 1. Automated assignment needs a defined business ownership policy.

### Add · services/inventory-service/src/main/resources/db/migration/V3__operator_reservation_access.sql
Use the next free Flyway version if V3 is occupied when you implement. Only the provisioning identity should manage assignments where separate database grants are available.

```text
CREATE TABLE operator_reservation_access (
    operator_subject text NOT NULL,
    order_id integer NOT NULL CHECK (order_id > 0),
    reservation_id uuid NOT NULL,
    PRIMARY KEY (operator_subject, order_id)
);

-- First verify the link in the Orders database using the order you actually placed.
-- SELECT "Id", "InventorySubmissionId" FROM "Orders" WHERE "Id" = :order_id;
-- Then provision the verified order/UUID pair for the permitted operator in Inventory.
-- INSERT INTO operator_reservation_access VALUES (:provider_subject, :order_id, :reservation_uuid);
```

### Add · .../inventory/config/OperatorSecurityConfiguration.java
Place under `services/inventory-service/src/main/java/com/dagmawi/inventory/config`. The operator provider must issue a human access token for the configured issuer and audience. Grant the lookup permission through the provider’s human role policy. Leave the existing Inventory service-token chain in place.

```text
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
    @Order(1)
    SecurityFilterChain operatorSecurity(HttpSecurity http,
            @Value("${inventory.operator.issuer}") String issuer,
            @Value("${inventory.operator.audience}") String audience,
            @Value("${inventory.operator.jwks}") String jwks) throws Exception {
        var decoder = NimbusJwtDecoder.withJwkSetUri(jwks).build();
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
                .hasAuthority("SCOPE_inventory.operator.read")
                .anyRequest().denyAll())
            .oauth2ResourceServer(server -> server.jwt(jwt -> jwt.decoder(decoder)))
            .build();
    }
}
```

### Add · .../inventory/controller/OperatorReservationController.java
Place under `services/inventory-service/src/main/java/com/dagmawi/inventory/controller`. Reuse ReservationService. The Spring security chain checks the scope first. This query checks access to the specific order.

```text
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
        var ids = db.query("""
            SELECT reservation_id FROM operator_reservation_access
            WHERE operator_subject = ? AND order_id = ?
            """, (row, index) -> row.getObject("reservation_id", UUID.class),
            operator.getSubject(), orderId);

        if (ids.isEmpty()) return ResponseEntity.notFound().build();
        return ResponseEntity.ok(reservations.get(ids.get(0)));
    }
}
```

### Modify · local environment files and ECS settings
Set these values in the existing excluded local Compose input and equivalent approved ECS configuration. The key directory must persist inside the API container via a local mount, and ECS needs a shared mount with encryption and restricted access. Place operator runtime configuration in the Inventory environment.

```text
# Orders API environment
BrowserSession__KeyDirectory=/var/ordermanagement/session-keys

# Inventory environment
INVENTORY_OPERATOR_ENABLED=true
INVENTORY_OPERATOR_ISSUER=<human-oidc-issuer>
INVENTORY_OPERATOR_AUDIENCE=<inventory-operator-access-token-audience>
INVENTORY_OPERATOR_JWKS=<trusted-issuer-jwks-endpoint>

# compose.yaml — add under the api service for local use
# volumes:
#   - orders_browser_keys:/var/ordermanagement/session-keys
# Add orders_browser_keys under the top-level volumes mapping.
# Ensure the API runtime user can write there.
```
