package com.company.inventory.controller;

import java.time.LocalDate;
import java.util.Map;

import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.company.inventory.dto.response.ApiResponse;
import com.company.inventory.reservations.ReservationService;
import com.company.inventory.reservations.ReservationService.Draft;
import com.company.inventory.reservations.ReservationService.Reservation;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;

@RestController
@RequestMapping("/reservations")
@Tag(name = "Reservations", description = "Stock set aside for a customer, order or job (F14)")
public class ReservationController {

    public record Fulfil(Integer quantity, Long warehouseId) {}
    public record Reopen(LocalDate holdUntil) {}

    private final ReservationService reservations;

    public ReservationController(ReservationService reservations) {
        this.reservations = reservations;
    }

    @Operation(summary = "Reservations with KPIs (status ACTIVE, FULFILLED, RELEASED, EXPIRED or ALL)")
    @GetMapping
    public ResponseEntity<ApiResponse<Map<String, Object>>> list(@RequestParam(required = false) String status) {
        return ResponseEntity.ok(ApiResponse.success("Reservations", reservations.overview(status)));
    }

    @Operation(summary = "One item: on hand, held, free to use, and its reservations")
    @GetMapping("/item/{componentId}")
    public ResponseEntity<ApiResponse<Map<String, Object>>> item(@PathVariable long componentId) {
        return ResponseEntity.ok(ApiResponse.success("Reservations", reservations.forItem(componentId)));
    }

    @Operation(summary = "Reserve stock")
    @PostMapping
    public ResponseEntity<ApiResponse<Reservation>> create(@RequestBody Draft d, Authentication auth) {
        Reservation r = reservations.create(d, auth.getName());
        return ResponseEntity.ok(ApiResponse.success("Reserved as " + r.refNo(), r));
    }

    @Operation(summary = "Change quantity, dates, customer or note")
    @PutMapping("/{id}")
    public ResponseEntity<ApiResponse<Reservation>> update(@PathVariable long id, @RequestBody Draft d, Authentication auth) {
        return ResponseEntity.ok(ApiResponse.success("Saved", reservations.update(id, d, auth.getName())));
    }

    @Operation(summary = "Deliver some or all of it (takes the stock out)")
    @PostMapping("/{id}/fulfil")
    public ResponseEntity<ApiResponse<Reservation>> fulfil(@PathVariable long id, @RequestBody(required = false) Fulfil f,
                                                           Authentication auth) {
        Reservation r = reservations.fulfil(id, f == null ? null : f.quantity(), f == null ? null : f.warehouseId(), auth.getName());
        return ResponseEntity.ok(ApiResponse.success("Delivered", r));
    }

    @Operation(summary = "Let the units go without delivering")
    @PostMapping("/{id}/release")
    public ResponseEntity<ApiResponse<Reservation>> release(@PathVariable long id, Authentication auth) {
        return ResponseEntity.ok(ApiResponse.success("Released", reservations.release(id, auth.getName())));
    }

    @Operation(summary = "Bring back a released or expired hold")
    @PostMapping("/{id}/reopen")
    public ResponseEntity<ApiResponse<Reservation>> reopen(@PathVariable long id, @RequestBody(required = false) Reopen r,
                                                           Authentication auth) {
        return ResponseEntity.ok(ApiResponse.success("Reopened", reservations.reopen(id, r == null ? null : r.holdUntil(), auth.getName())));
    }
}
