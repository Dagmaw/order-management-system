package com.dagmawi.inventory.config;

import java.util.List;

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
    @Order(1) // Check operator routes before the general Inventory chain.
    SecurityFilterChain operatorSecurity(
            HttpSecurity http,
            @Value("${inventory.operator.issuer}") String issuer,
            @Value("${inventory.operator.audience}") String audience,
            @Value("${inventory.operator.jwks}") String jwks) throws Exception {

        // Use Keycloak's public signing keys to verify the token.
        var decoder = NimbusJwtDecoder.withJwkSetUri(jwks).build();

        // Verify the issuer, token timestamps, intended API, and operator subject.
        decoder.setJwtValidator(new DelegatingOAuth2TokenValidator<>(
                JwtValidators.createDefaultWithIssuer(issuer),
                new JwtClaimValidator<List<String>>("aud",
                        audiences -> audiences != null && audiences.contains(audience)),
                new JwtClaimValidator<String>("sub",
                        subject -> subject != null && !subject.isBlank())
        ));

        return http
                .securityMatcher("/api/operator/**")
                // This chain uses bearer tokens without browser sessions.
                .csrf(csrf -> csrf.disable())
                .sessionManagement(session ->
                        session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .authorizeHttpRequests(auth -> auth
                        .requestMatchers(HttpMethod.GET, "/api/operator/orders/*/reservation")
                        .hasAuthority("SCOPE_inventory.operator.read")
                        .anyRequest().denyAll())
                .oauth2ResourceServer(server -> server.jwt(jwt -> jwt.decoder(decoder)))
                .build();
    }
}