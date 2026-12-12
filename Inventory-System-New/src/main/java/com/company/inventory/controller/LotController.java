package com.company.inventory.controller;

import java.time.LocalDate;
import java.util.List;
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

import com.company.inventory.dto.StockLedgerDtos.AdjustRequest;
import com.company.inventory.dto.request.StockInRequest;
import com.company.inventory.dto.request.StockOutRequest;
import com.company.inventory.dto.response.ApiResponse;
import com.company.inventory.lots.LotContext;
import com.company.inventory.lots.LotContext.Directive;
import com.company.inventory.lots.LotContext.Incoming;
import com.company.inventory.lots.LotContext.Pick;
import com.company.inventory.lots.LotService;
import com.company.inventory.lots.LotService.Lot;
import com.company.inventory.service.InventoryTransactionService;
import com.company.inventory.service.StockLedgerService;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;

@RestController
@RequestMapping("/lots")
@Tag(name = "Batches & serials", description = "Batch / serial numbers and expiry dates (F13)")
public class LotController {

    public record LotLine(String lotNo, LocalDate expiryDate, LocalDate manufacturedDate, Integer quantity) {}
    public record ReceiveRequest(Long componentId, Long warehouseId, List<LotLine> lots, String remarks) {}
    public record LabelRequest(Long componentId, List<LotLine> lots) {}
    public record IssueRequest(Long componentId, Long warehouseId, List<Pick> picks, String remarks) {}
    public record LotUpdate(String lotNo, LocalDate expiryDate, LocalDate manufacturedDate, String status, String note) {}
    public record WriteOff(Integer quantity, String reason, String note) {}

    private final LotService lots;
    private final InventoryTransactionService transactions;
    private final StockLedgerService ledger;

    public LotController(LotService lots, InventoryTransactionService transactions, StockLedgerService ledger) {
        this.lots = lots;
        this.transactions = transactions;
        this.ledger = ledger;
    }

    @Operation(summary = "Expiry overview: KPIs, months ahead, every batch in stock, tracked items")
    @GetMapping
    public ResponseEntity<ApiResponse<Map<String, Object>>> overview() {
        return ResponseEntity.ok(ApiResponse.success("Batches", lots.overview()));
    }

    @Operation(summary = "One item's batches, unlabelled stock and batch history")
    @GetMapping("/item/{componentId}")
    public ResponseEntity<ApiResponse<Map<String, Object>>> item(@PathVariable long componentId) {
        return ResponseEntity.ok(ApiResponse.success("Batches", lots.forItem(componentId)));
    }

    @Operation(summary = "Find a serial or batch number")
    @GetMapping("/find")
    public ResponseEntity<ApiResponse<List<Map<String, Object>>>> find(@RequestParam String q) {
        return ResponseEntity.ok(ApiResponse.success("Found", lots.find(q)));
    }

    @Operation(summary = "Receive stock in named batches / serial numbers")
    @PostMapping("/receive")
    public ResponseEntity<ApiResponse<Map<String, Object>>> receive(@RequestBody ReceiveRequest r, Authentication auth) {
        List<Incoming> in = incoming(r.lots());
        int total = in.stream().mapToInt(Incoming::quantity).sum();
        if (total <= 0) throw new IllegalArgumentException("Enter at least one batch with a quantity");
        lots.precheck(r.componentId(), in, null);
        StockInRequest req = new StockInRequest();
        req.setComponentId(r.componentId());
        req.setQuantity(total);
        req.setWarehouseId(r.warehouseId());
        req.setRemarks(r.remarks());
        LotContext.with(new Directive(in, null), () -> transactions.stockIn(req, auth.getName()));
        return ResponseEntity.ok(ApiResponse.success("Received " + total, lots.forItem(r.componentId())));
    }

    @Operation(summary = "Label stock that has no batch yet (no stock moves)")
    @PostMapping("/label")
    public ResponseEntity<ApiResponse<Map<String, Object>>> label(@RequestBody LabelRequest r, Authentication auth) {
        lots.label(r.componentId(), incoming(r.lots()), auth.getName());
        return ResponseEntity.ok(ApiResponse.success("Labelled", lots.forItem(r.componentId())));
    }

    @Operation(summary = "Take stock out of chosen batches")
    @PostMapping("/issue")
    public ResponseEntity<ApiResponse<Map<String, Object>>> issue(@RequestBody IssueRequest r, Authentication auth) {
        int total = r.picks() == null ? 0 : r.picks().stream().mapToInt(Pick::quantity).sum();
        if (total <= 0) throw new IllegalArgumentException("Choose a batch and a quantity");
        lots.precheck(r.componentId(), null, r.picks());
        StockOutRequest req = new StockOutRequest();
        req.setComponentId(r.componentId());
        req.setQuantity(total);
        req.setWarehouseId(r.warehouseId());
        req.setRemarks(r.remarks());
        LotContext.with(new Directive(null, r.picks()), () -> transactions.stockOut(req, auth.getName()));
        return ResponseEntity.ok(ApiResponse.success("Issued " + total, lots.forItem(r.componentId())));
    }

    @Operation(summary = "Change a batch's number, dates, note or quarantine status")
    @PutMapping("/{id}")
    public ResponseEntity<ApiResponse<Lot>> update(@PathVariable long id, @RequestBody LotUpdate u, Authentication auth) {
        return ResponseEntity.ok(ApiResponse.success("Batch saved",
                lots.update(id, u.lotNo(), u.expiryDate(), u.manufacturedDate(), u.status(), u.note(), auth.getName())));
    }

    @Operation(summary = "Write off a batch (expired or damaged) through the stock ledger")
    @PostMapping("/{id}/write-off")
    public ResponseEntity<ApiResponse<Map<String, Object>>> writeOff(@PathVariable long id, @RequestBody WriteOff w) {
        Lot l = lots.lot(lots.company(), id);
        int qty = w.quantity() == null ? l.quantity() : w.quantity();
        if (qty <= 0 || qty > l.quantity()) throw new IllegalArgumentException("Enter between 1 and " + l.quantity());
        String reason = "DAMAGED".equalsIgnoreCase(w.reason()) ? "ADJUST_DAMAGED" : "ADJUST_EXPIRED";
        String note = "Batch " + l.lotNo() + (w.note() == null || w.note().isBlank() ? "" : " — " + w.note().trim());
        LotContext.with(new Directive(null, List.of(new Pick(id, qty))),
                () -> ledger.adjust(new AdjustRequest(l.componentId(), "DELTA", -qty, reason, note, null)));
        return ResponseEntity.ok(ApiResponse.success("Written off " + qty, lots.forItem(l.componentId())));
    }

    private static List<Incoming> incoming(List<LotLine> lines) {
        if (lines == null || lines.isEmpty()) throw new IllegalArgumentException("Enter at least one batch");
        return lines.stream().map(l -> new Incoming(l.lotNo(), l.expiryDate(), l.manufacturedDate(),
                l.quantity() == null ? 1 : l.quantity())).toList();
    }
}
