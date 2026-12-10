package com.company.inventory.dto.response;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;

import lombok.Data;

/** Faulty parts and replacements at a glance, for the dashboard. */
@Data
public class FaultSummaryResponse {
    /** Reported and nothing done yet. */
    private long open;
    /** Replacement taken, faulty unit not dealt with yet. */
    private long awaitingClose;
    private long totalReports;

    /** The last 30 days. */
    private int reports30d;
    private int faultyUnits30d;
    private int replacementUnits30d;
    private BigDecimal replacementValue30d = BigDecimal.ZERO;

    private List<FaultReportResponse> recent = new ArrayList<>();
    /** Items reported most often in the last 90 days. */
    private List<TopItem> topItems = new ArrayList<>();
    /** Who reported faults in the last 90 days. */
    private List<Person> people = new ArrayList<>();

    @Data
    public static class TopItem {
        private String itemType;
        private Long itemId;
        private String itemName;
        private String itemCode;
        private int reports;
        private int units;
    }

    @Data
    public static class Person {
        private String user;
        private String name;
        private int reports;
        private int replacements;
    }
}
