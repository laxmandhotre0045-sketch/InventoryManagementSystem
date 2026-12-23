package com.company.inventory.gst;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.math.BigDecimal;
import java.time.LocalDate;

import org.junit.jupiter.api.Test;

class GstTextTest {

    @Test
    void amountsInIndianWords() {
        assertEquals("Zero", GstText.words(0));
        assertEquals("Nineteen", GstText.words(19));
        assertEquals("One Hundred Five", GstText.words(105));
        assertEquals("Twelve Lakh Thirty Four Thousand Five Hundred Sixty Seven", GstText.words(1_234_567));
        assertEquals("Two Crore Fifty Lakh", GstText.words(25_000_000));
        assertEquals("Rupees One Thousand Two Hundred Fifty and Fifty Paise Only", GstText.rupeesInWords(new BigDecimal("1250.50")));
        assertEquals("Rupees Eleven Thousand Eight Hundred Only", GstText.rupeesInWords(new BigDecimal("11800.00")));
    }

    @Test
    void financialYearStartsInApril() {
        assertEquals("26-27", GstText.financialYear(LocalDate.of(2026, 4, 1)));
        assertEquals("25-26", GstText.financialYear(LocalDate.of(2026, 3, 31)));
        assertEquals("99-00", GstText.financialYear(LocalDate.of(2099, 12, 1)));
    }

    @Test
    void statesFromGstinAndNames() {
        assertEquals("Maharashtra", GstText.stateOfGstin("27AAPFU0939F1ZV"));
        assertEquals("Karnataka", GstText.normaliseState(" karnataka "));
        assertEquals("Tamil Nadu", GstText.normaliseState("33"));
        assertEquals("27", GstText.stateCode("Maharashtra"));
        assertNull(GstText.stateOfGstin("X"));
        assertTrue(GstText.looksLikeGstin("27AAPFU0939F1ZV"));
        assertFalse(GstText.looksLikeGstin("27AAPFU0939F1V"));
    }

    @Test
    void sameStateIsIntraOtherwiseInter() {
        assertEquals("INTRA", GstService.supplyType("Maharashtra", "maharashtra"));
        assertEquals("INTER", GstService.supplyType("Maharashtra", "Karnataka"));
        assertEquals("INTRA", GstService.supplyType(null, "Karnataka"));
    }
}
