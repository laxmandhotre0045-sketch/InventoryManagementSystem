package com.company.inventory.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import java.nio.charset.StandardCharsets;
import java.util.List;

import org.junit.jupiter.api.Test;

import com.company.inventory.dto.response.BomCheckResponse;
import com.company.inventory.dto.response.BomLineResult;
import com.company.inventory.entity.ComponentItem;
import com.company.inventory.entity.ComponentStatus;
import com.company.inventory.repository.ComponentRepository;
import com.company.inventory.repository.EquipmentRepository;
import com.company.inventory.service.BomFileParser;
import com.company.inventory.service.BomFileParser.BomRow;
import com.company.inventory.service.BomFileParser.ParsedBom;

/**
 * The reference BOM layout (CageCtrl R4): title rows, "Item | Qty | Reference(s) | Part / value |
 * Package | Board side | Stock | Notes", section titles, not-fitted lines with Qty 0, totals and a
 * notes block. The Stock column carries our own item codes, which decide the match.
 */
class BomStockCodeTest {

    private static final String BOM = String.join("\n",
            "SOLAR CAGE CONTROLLER (Rev 4) - Bill of Materials,,,,,,,",
            "Generated from the schematic. Stock = stock-list item code; BUY = not in stock.,,,,,,,",
            "Item,Qty,Reference(s),Part / value,Package,Board side,Stock,Notes",
            "SEMICONDUCTORS AND MODULES,,,,,,,",
            "1,14,\"Q1, Q2, Q3\",BC847,SOT-23,Bottom (SMD),C0068,relay driver",
            "4,1,U1,LM2596S-3.3,TO-263-5_TabPin3,Bottom (SMD),C0289,\"3.3 V type, set to 5.24 V\"",
            "8,1,U5,RFM95W-868S2,HOPERF_RFM9XW_SMD,Bottom (SMD),BUY,LoRa module 868 MHz",
            "9,4,\"D1, D10\",SMBJ24CA,D_SMB,Bottom (SMD),C0363,clamps spikes",
            "RESISTORS,,,,,,,",
            "23,29,\"R2, R8\",10k,R_0805_2012Metric,Bottom (SMD),C0385,",
            "27,8,\"R13, R15\",4.7k,R_0805_2012Metric,Bottom (SMD),C0385,code typo: points at the 10k",
            "28,5,R21,2.2k,R_0805_2012Metric,Bottom (SMD),C9999,unknown code",
            "53,1,J5,SMA edge socket,SMA_EdgeMount,Bottom (SMD),-,not fitted when the U.FL socket is used",
            "NOT FITTED (footprint on the board, leave empty),,,,,,,",
            "52,0,D13,SUN blue 3mm,LED_D3.0mm,Top (through-hole),-,\"NOT FITTED, see R34\"",
            "Total parts fitted,147,,of which bottom side (SMD):,123,,,",
            ",,,parts to buy (BUY):,2,,,",
            "Notes,,,,,,,",
            "1. Test points TP1-TP11 are bare pads; nothing to buy or fit.,,,,,,,");

    private static ParsedBom parse() {
        return new BomFileParser().parse(BOM.getBytes(StandardCharsets.UTF_8), "CageCtrl_R4_BOM.csv");
    }

    private static ComponentItem item(long id, String code, String name, String type, String value, int qty) {
        return ComponentItem.builder().id(id).itemCode(code).componentName(name).type(type).value(value)
                .quantity(qty).status(ComponentStatus.ACTIVE).build();
    }

    private static BomCheckResponse check() {
        ComponentRepository repo = mock(ComponentRepository.class);
        when(repo.findAll()).thenReturn(List.of(
                item(1, "C0068", "BC847- NPN BJT SOT23", "SMD", "BC847", 700),
                item(2, "C0289", "LM2596S-3.3-XBLW Step-down Fixed 3.3V TO-263-5L DC-DC Converter", "THT", "LM2596S-3.3", 100),
                item(3, "C0363", "D SMBJ24C TVS DIODE", "SMD", "SMBJ24C", 100),
                item(4, "C0385", "AC0805JR-0710KL Res Thick Film 0805 10K Ohm", "SMD", "10kΩ 0805", 814),
                item(5, "C0376", "RC0805JR-132K2L Thick Film Resistor 2.2kΩ 0805", "SMD", "2.2kΩ 0805", 2000)));
        BomCheckServiceImpl svc = new BomCheckServiceImpl(new BomFileParser(), repo, mock(EquipmentRepository.class));
        return svc.check(parse(), "CageCtrl_R4_BOM.csv", 1);
    }

    private static BomLineResult line(BomCheckResponse r, String value) {
        return r.getLines().stream().filter(l -> value.equals(l.getBomValue())).findFirst().orElseThrow();
    }

    @Test
    void readsOnlyTheFittedPartLines() {
        ParsedBom p = parse();
        assertEquals(List.of("BC847", "LM2596S-3.3", "RFM95W-868S2", "SMBJ24CA", "10k", "4.7k", "2.2k", "SMA edge socket"),
                p.rows.stream().map(r -> r.value).toList(), "section titles, Qty 0, totals and notes are skipped");
        assertEquals("Part / value", p.detectedColumns.get("Value"));
        assertEquals("Stock", p.detectedColumns.get("Stock code"));
        assertFalse(p.detectedColumns.containsKey("Name"), "the Item column holds line numbers, not names");
    }

    @Test
    void keepsStockCodeSideAndNote() {
        BomRow r = parse().rows.get(0);
        assertEquals(14, r.quantity);
        assertEquals("SOT-23", r.footprint);
        assertEquals("C0068", r.stockCode);
        assertEquals("Bottom (SMD)", r.side);
        assertEquals("relay driver", r.note);
        assertNull(r.name);
    }

    @Test
    void stockCodeIsASureMatch() {
        BomLineResult l = line(check(), "BC847");
        assertEquals("STOCK_CODE", l.getMatchType());
        assertEquals("HIGH", l.getConfidence());
        assertEquals("C0068", l.getItemCode());
        assertEquals("AVAILABLE", l.getStatus());
        assertEquals("relay driver", l.getBomNote());
        assertNull(l.getNote());
    }

    @Test
    void codeWinsButContradictionsAreShown() {
        BomCheckResponse r = check();
        BomLineResult typo = line(r, "4.7k");
        assertEquals("C0385", typo.getItemCode());
        assertEquals("MEDIUM", typo.getConfidence());
        assertTrue(typo.getNote().contains("Value differs"), typo.getNote());

        BomLineResult mount = line(r, "LM2596S-3.3");
        assertEquals("MEDIUM", mount.getConfidence());
        assertTrue(mount.getNote().contains("stock item is recorded as through-hole"), mount.getNote());

        BomLineResult tvs = line(r, "SMBJ24CA");
        assertEquals("MEDIUM", tvs.getConfidence());
        assertTrue(tvs.getNote().contains("SMBJ24CA") && tvs.getNote().contains("SMBJ24C "), tvs.getNote());
    }

    @Test
    void buyLinesTakeNothing() {
        BomCheckResponse r = check();
        for (String v : List.of("RFM95W-868S2", "SMA edge socket")) {
            BomLineResult l = line(r, v);
            assertTrue(l.isBuy(), v);
            assertNull(l.getComponentId(), v);
            assertEquals("TO_ORDER", l.getStatus(), v);
        }
    }

    @Test
    void unknownCodeFallsBackToValueAndPackage() {
        BomCheckResponse r = check();
        BomLineResult l = line(r, "2.2k");
        assertEquals("C0376", l.getItemCode());
        assertTrue(l.getNote().startsWith("Stock code C9999 is not in inventory"), l.getNote());
        assertTrue(r.getWarnings().stream().anyMatch(w -> w.contains("stock code(s)")), r.getWarnings().toString());
    }

    @Test
    void stockQuantityColumnIsNotTakenAsTheCode() {
        String csv = "Part Number,Qty,Stock Qty\nLM358,2,40\n";
        ParsedBom p = new BomFileParser().parse(csv.getBytes(StandardCharsets.UTF_8), "b.csv");
        assertNull(p.rows.get(0).stockCode);
    }
}
