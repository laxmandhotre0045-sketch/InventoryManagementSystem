package com.company.inventory.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.List;

import org.junit.jupiter.api.Test;

import com.company.inventory.entity.ComponentItem;
import com.company.inventory.entity.ComponentStatus;
import com.company.inventory.service.BomFileParser.BomRow;

/** BOM lines are matched by type, value and package — not by their reference designators. */
class BomPackageMatchTest {

    private static BomMatcher.Indexed stock(long id, String name, String type) {
        return new BomMatcher.Indexed(ComponentItem.builder().id(id).componentName(name).type(type)
                .quantity(100).status(ComponentStatus.ACTIVE).build());
    }

    private static BomRow kicad(String value, String footprint, String refs) {
        BomRow r = new BomRow();
        r.rowNumber = 1;
        r.value = value;
        r.footprint = footprint;
        r.designators = refs;
        r.quantity = 1;
        return r;
    }

    private static BomMatcher.Match best(BomRow row, BomMatcher.Indexed... inv) {
        return BomMatcher.match(new BomMatcher.Line(row), List.of(inv)).best();
    }

    @Test
    void samePackagePartWinsAndIsSure() {
        BomMatcher.Match m = best(kicad("330R", "R_0603_1608Metric", "R7"),
                stock(1, "RES 330R", "THT"), stock(2, "RES 330R 0603 1%", "SMD"));
        assertEquals(2L, m.target().c.getId());
        assertEquals("HIGH", m.confidence());
    }

    @Test
    void throughHoleStockForAnSmdLineMustBeChecked() {
        BomMatcher.Match m = best(kicad("330R", "R_0603_1608Metric", "R7"), stock(1, "RES 330R", "THT"));
        assertEquals("LOW", m.confidence());
        assertTrue(m.note().contains("Package differs"), m.note());
        assertTrue(m.note().contains("0603"), m.note());
    }

    @Test
    void stockWithoutPackageStaysLikelyWithANote() {
        BomMatcher.Match m = best(kicad("10k", "R_0603_1608Metric", "R1"), stock(1, "RES 10K", null));
        assertEquals("MEDIUM", m.confidence());
        assertTrue(m.note().contains("no package recorded"), m.note());
    }

    @Test
    void differentSizeIsNotAMatch() {
        assertEquals(null, best(kicad("10k", "R_0805_2012Metric", "R1"), stock(1, "RES 10K 0603", "SMD")));
    }

    @Test
    void typeComesFromTheFootprintWhenTheReferenceSaysNothing() {
        assertEquals(BomMatcher.Kind.SWITCH, BomMatcher.bomKind(kicad("SW_Push", "SW_Push_6x6mm", "BOOT1")));
        assertEquals(BomMatcher.Kind.CONN, BomMatcher.bomKind(kicad("CR2032", "BatteryHolder_Keystone_3034_1x20mm", "BT1")));
        assertEquals(BomMatcher.Kind.CAP, BomMatcher.bomKind(kicad("100uF", "CP_Elec_8x10", "X3")));
    }

    @Test
    void smdCrystalFootprintIsReadAsSmd() {
        BomMatcher.Match m = best(kicad("25MHz", "Crystal_SMD_3225-4Pin_3.2x2.5mm", "Y1"), stock(1, "25 Mhz", "THT"));
        assertEquals("LOW", m.confidence());
    }

    @Test
    void packageLabelsForTheScreen() {
        assertEquals("0603", BomMatcher.packageLabel("C_0603_1608Metric", "0603"));
        assertEquals("SOD-323", BomMatcher.packageLabel("D_SOD-323", null));
        assertEquals("Elec 8x10", BomMatcher.packageLabel("CP_Elec_8x10", null));
        assertEquals("1x04", BomMatcher.packageLabel("PinHeader_1x04_P2.54mm_Vertical", null).substring(0, 4));
        assertEquals("Capacitor", BomMatcher.kindLabel(BomMatcher.Kind.CAP));
    }
}
