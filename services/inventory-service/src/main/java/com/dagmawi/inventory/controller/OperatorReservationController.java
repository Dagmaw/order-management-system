package com.dagmawi.inventory.controller;

import java.util.UUID;

import com.dagmawi.inventory.dto.ReservationResponse;
import com.dagmawi.inventory.service.ReservationService;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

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
        // Use the verified subject from Spring Security and the order ID from the URL.
        var reservationIds = db.query("""
                SELECT reservation_id
                FROM public.operator_reservation_access
                WHERE operator_subject = ? AND order_id = ?
                """,
                (row, index) -> row.getObject("reservation_id", UUID.class),
                operator.getSubject(), orderId);

        if (reservationIds.isEmpty()) {
            return ResponseEntity.notFound().build();
        }

        // Read the reservation through the existing Inventory service.
        return ResponseEntity.ok(reservations.get(reservationIds.get(0)));
    }
}