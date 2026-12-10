package com.company.inventory.dto;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

/** Reports centre (F27), ABC analysis (F28) and the dashboard charts (F30). */
public final class AnalyticsDtos {

    private AnalyticsDtos() {
    }

    public record Summary(long parts, long units, BigDecimal stockValue, long inUnits, BigDecimal inValue, long outUnits,
                          BigDecimal outValue, BigDecimal purchaseSpend, long purchases, double turnover,
                          Double daysOfCover, long deadParts, BigDecimal deadValue, long lowParts, long outOfStock) {
    }

    /** One bucket of the movement trend (a day or a week, starting {@code date}). */
    public record TrendPoint(LocalDate date, long inUnits, long outUnits, BigDecimal inValue, BigDecimal outValue) {
    }

    public record CategorySlice(String category, long parts, long units, BigDecimal value) {
    }

    /** {@code cls} is A, B or C; {@code basis} is the consumption (or, with no usage, stock) value. */
    public record AbcItem(Long componentId, String componentName, String itemCode, String category, int onHand,
                          long used, BigDecimal unitPrice, BigDecimal basis, BigDecimal stockValue, double share,
                          double cumulativeShare, String cls) {
    }

    public record AbcClass(String cls, long parts, BigDecimal basis, double partShare, double valueShare,
                           BigDecimal stockValue) {
    }

    public record Abc(String basis, List<AbcClass> classes, List<AbcItem> items) {
    }

    public record DeadItem(Long componentId, String componentName, String itemCode, String category, int onHand,
                           BigDecimal value, LocalDate lastOut) {
    }

    public record NamedValue(String name, BigDecimal value, long count) {
    }

    public record Analytics(int days, LocalDate from, LocalDate to, String bucket, Summary summary,
                            List<TrendPoint> trend, List<CategorySlice> categories, Abc abc, List<AbcItem> topConsumed,
                            List<DeadItem> deadStock, List<NamedValue> supplierSpend, List<NamedValue> monthlySpend,
                            List<NamedValue> reasons) {
    }
}
