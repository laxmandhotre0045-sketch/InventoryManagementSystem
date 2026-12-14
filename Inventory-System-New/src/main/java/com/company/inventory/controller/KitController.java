package com.company.inventory.controller;

import java.util.List;
import java.util.Map;

import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

import com.company.inventory.dto.response.ApiResponse;
import com.company.inventory.kits.KitService;
import com.company.inventory.kits.KitService.GroupDraft;
import com.company.inventory.kits.KitService.KitDraft;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;

@RestController
@Tag(name = "Variants & kits", description = "Item groups with variants, and kits built from parts (F18)")
public class KitController {

    public record Assign(Long componentId, Map<String, String> values) {}
    public record Generate(Long templateId, List<Map<String, String>> combos) {}
    public record Build(Integer quantity, String note) {}

    private final KitService kits;

    public KitController(KitService kits) {
        this.kits = kits;
    }

    // ---- item groups ----
    @Operation(summary = "Item groups with their variants")
    @GetMapping("/item-groups")
    public ResponseEntity<ApiResponse<List<Map<String, Object>>>> groups() {
        return ResponseEntity.ok(ApiResponse.success("Groups", kits.groups()));
    }

    @PostMapping("/item-groups")
    public ResponseEntity<ApiResponse<Map<String, Object>>> createGroup(@RequestBody GroupDraft d, Authentication auth) {
        return ResponseEntity.ok(ApiResponse.success("Group created", kits.createGroup(d, auth.getName())));
    }

    @PutMapping("/item-groups/{id}")
    public ResponseEntity<ApiResponse<Map<String, Object>>> updateGroup(@PathVariable long id, @RequestBody GroupDraft d) {
        return ResponseEntity.ok(ApiResponse.success("Group saved", kits.updateGroup(id, d)));
    }

    @DeleteMapping("/item-groups/{id}")
    public ResponseEntity<ApiResponse<Void>> deleteGroup(@PathVariable long id) {
        kits.deleteGroup(id);
        return ResponseEntity.ok(ApiResponse.success("Group removed — its items stay", null));
    }

    @Operation(summary = "Put an existing item into the group")
    @PostMapping("/item-groups/{id}/variants")
    public ResponseEntity<ApiResponse<Map<String, Object>>> assign(@PathVariable long id, @RequestBody Assign a) {
        if (a.componentId() == null) throw new IllegalArgumentException("Choose an item");
        return ResponseEntity.ok(ApiResponse.success("Variant added", kits.assign(id, a.componentId(), a.values())));
    }

    @Operation(summary = "Create new items for attribute combinations, copied from a template item")
    @PostMapping("/item-groups/{id}/generate")
    public ResponseEntity<ApiResponse<Map<String, Object>>> generate(@PathVariable long id, @RequestBody Generate g) {
        if (g.templateId() == null) throw new IllegalArgumentException("Choose an item to copy settings from");
        Map<String, Object> out = kits.generate(id, g.templateId(), g.combos());
        return ResponseEntity.ok(ApiResponse.success("Created " + g.combos().size() + " variants", out));
    }

    @DeleteMapping("/item-groups/variants/{componentId}")
    public ResponseEntity<ApiResponse<Void>> unassign(@PathVariable long componentId) {
        kits.unassign(componentId);
        return ResponseEntity.ok(ApiResponse.success("Removed from group", null));
    }

    // ---- kits ----
    @Operation(summary = "Kits with parts, how many can be built, and recent builds")
    @GetMapping("/kits")
    public ResponseEntity<ApiResponse<List<Map<String, Object>>>> list() {
        return ResponseEntity.ok(ApiResponse.success("Kits", kits.kits()));
    }

    @Operation(summary = "Is this item a kit, and which kits use it")
    @GetMapping("/kits/item/{componentId}")
    public ResponseEntity<ApiResponse<Map<String, Object>>> forItem(@PathVariable long componentId) {
        return ResponseEntity.ok(ApiResponse.success("Kit", kits.kitForItem(componentId)));
    }

    @PostMapping("/kits")
    public ResponseEntity<ApiResponse<Map<String, Object>>> create(@RequestBody KitDraft d, Authentication auth) {
        return ResponseEntity.ok(ApiResponse.success("Kit created", kits.createKit(d, auth.getName())));
    }

    @PutMapping("/kits/{id}")
    public ResponseEntity<ApiResponse<Map<String, Object>>> update(@PathVariable long id, @RequestBody KitDraft d) {
        return ResponseEntity.ok(ApiResponse.success("Kit saved", kits.updateKit(id, d)));
    }

    @DeleteMapping("/kits/{id}")
    public ResponseEntity<ApiResponse<Void>> delete(@PathVariable long id) {
        kits.deleteKit(id);
        return ResponseEntity.ok(ApiResponse.success("Kit removed — the item stays", null));
    }

    @Operation(summary = "Build kits: parts out, kits in")
    @PostMapping("/kits/{id}/build")
    public ResponseEntity<ApiResponse<Map<String, Object>>> build(@PathVariable long id, @RequestBody Build b, Authentication auth) {
        int q = b.quantity() == null ? 0 : b.quantity();
        return ResponseEntity.ok(ApiResponse.success("Built " + q, kits.build(id, q, b.note(), auth.getName())));
    }

    @Operation(summary = "Break kits down: kits out, parts back in")
    @PostMapping("/kits/{id}/break")
    public ResponseEntity<ApiResponse<Map<String, Object>>> breakDown(@PathVariable long id, @RequestBody Build b, Authentication auth) {
        int q = b.quantity() == null ? 0 : b.quantity();
        return ResponseEntity.ok(ApiResponse.success("Broke down " + q, kits.breakDown(id, q, b.note(), auth.getName())));
    }
}
