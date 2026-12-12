package com.company.inventory.service;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

class ReorderPackTest {

    @Test
    void roundsUpToWholePacks() {
        assertThat(ReorderService.roundToPack(7000, 5000)).isEqualTo(10000);
        assertThat(ReorderService.roundToPack(5000, 5000)).isEqualTo(5000);
        assertThat(ReorderService.roundToPack(1, 100)).isEqualTo(100);
    }

    @Test
    void leavesLooseItemsAlone() {
        assertThat(ReorderService.roundToPack(7, null)).isEqualTo(7);
        assertThat(ReorderService.roundToPack(7, 1)).isEqualTo(7);
        assertThat(ReorderService.roundToPack(0, 50)).isZero();
    }
}
