package com.company.inventory.valuation;

import static org.assertj.core.api.Assertions.assertThat;

import java.math.BigDecimal;
import java.time.LocalDateTime;

import org.junit.jupiter.api.Test;

class ValuationBookTest {

    private static BigDecimal d(String s) { return new BigDecimal(s); }

    @Test
    void fifoUsesOldestLayersFirst() {
        ValuationService.Book b = new ValuationService.Book();
        b.in(10, d("10"), LocalDateTime.now().minusDays(5));
        b.in(10, d("20"), LocalDateTime.now());
        BigDecimal[] cost = b.out(15);
        assertThat(cost[0]).isEqualByComparingTo("200");      // 10×10 + 5×20
        assertThat(b.fifoValue()).isEqualByComparingTo("100"); // 5 left at 20
        assertThat(b.qty).isEqualTo(5);
    }

    @Test
    void averageBlendsReceipts() {
        ValuationService.Book b = new ValuationService.Book();
        b.in(10, d("10"), LocalDateTime.now());
        b.in(10, d("20"), LocalDateTime.now());
        assertThat(b.avg).isEqualByComparingTo("15");
        BigDecimal[] cost = b.out(4);
        assertThat(cost[1]).isEqualByComparingTo("60");
        assertThat(b.avgValue).isEqualByComparingTo("240");
        b.in(4, d("30"), LocalDateTime.now());                 // (240 + 120) / 20
        assertThat(b.avg).isEqualByComparingTo("18");
    }

    @Test
    void issuingMoreThanHeldEmptiesTheBook() {
        ValuationService.Book b = new ValuationService.Book();
        b.in(3, d("5"), LocalDateTime.now());
        b.out(5);
        assertThat(b.qty).isZero();
        assertThat(b.fifoValue()).isEqualByComparingTo("0");
        assertThat(b.avgValue).isEqualByComparingTo("0");
    }
}
