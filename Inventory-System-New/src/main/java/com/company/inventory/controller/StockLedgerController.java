package com.company.inventory.controller;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.format.DateTimeParseException;
import java.util.List;

import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.company.inventory.dto.StockLedgerDtos.AdjustRequest;
import com.company.inventory.dto.StockLedgerDtos.MovementPage;
import com.company.inventory.dto.StockLedgerDtos.ReasonOption;
import com.company.inventory.dto.StockLedgerDtos.Summary;
import com.company.inventory.service.StockLedgerService;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;

/**
 * Stock ledger. Reading needs Components: View; adjusting needs Stock: Adjust (SecurityConfig).
 * Dates are {@code yyyy-MM-dd} (from = start of that day, to = end of that day) or full
 * {@code yyyy-MM-ddTHH:mm} times.
 */
@RestController
@RequestMapping("/stock-ledger")
@Tag(name = "Stock ledger", description = "Every stock movement with reason, value and running balance")
public class StockLedgerController {

    private final StockLedgerService ledger;
    private final com.company.inventory.approvals.ApprovalService approvals;

    public StockLedgerController(StockLedgerService ledger, com.company.inventory.approvals.ApprovalService approvals) {
        this.ledger = ledger;
        this.approvals = approvals;
    }

    @Operation(summary = "Stock movements, newest first, with the balance after each")
    @GetMapping
    public ResponseEntity<MovementPage> movements(@RequestParam(required = false) Long componentId,
                                                  @RequestParam(required = false) Long warehouseId,
                                                  @RequestParam(required = false) String from,
                                                  @RequestParam(required = false) String to,
                                                  @RequestParam(required = false) String direction,
                                                  @RequestParam(required = false) String reason,
                                                  @RequestParam(required = false) String q,
                                                  @RequestParam(defaultValue = "0") int page,
                                                  @RequestParam(defaultValue = "50") int size) {
        return ResponseEntity.ok(ledger.movements(componentId, warehouseId, start(from), end(to), direction, reason, q, page, size));
    }

    @Operation(summary = "Opening, in, out, adjustments and closing per item for a period")
    @GetMapping("/summary")
    public ResponseEntity<Summary> summary(@RequestParam(required = false) String from,
                                           @RequestParam(required = false) String to,
                                           @RequestParam(required = false) String q) {
        return ResponseEntity.ok(ledger.summary(start(from), end(to), q));
    }

    @Operation(summary = "Movement reasons and their labels")
    @GetMapping("/reasons")
    public ResponseEntity<List<ReasonOption>> reasons() {
        return ResponseEntity.ok(ledger.reasons());
    }

    @Operation(summary = "Adjust stock: a count, damage, loss, found items...")
    @PostMapping("/adjust")
    public ResponseEntity<Object> adjust(@Valid @RequestBody AdjustRequest request,
                                         org.springframework.security.core.Authentication auth) {
        // Approval rules (F24) may hold a large adjustment until someone allowed says yes.
        return ResponseEntity.ok(approvals.adjust(request, auth.getName()));
    }

    static LocalDateTime start(String value) {
        return parse(value, false);
    }

    static LocalDateTime end(String value) {
        return parse(value, true);
    }

    private static LocalDateTime parse(String value, boolean endOfDay) {
        if (value == null || value.isBlank()) return null;
        String v = value.trim();
        try {
            if (v.length() == 10) {
                LocalDate d = LocalDate.parse(v);
                return endOfDay ? d.plusDays(1).atStartOfDay() : d.atStartOfDay();
            }
            return LocalDateTime.parse(v.length() > 19 ? v.substring(0, 19) : v);
        } catch (DateTimeParseException e) {
            throw new IllegalArgumentException("Dates must look like 2026-12-31");
        }
    }
}
