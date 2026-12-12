package com.company.inventory.units;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import org.junit.jupiter.api.Test;

import com.company.inventory.units.UnitService.UnitInput;

class UnitServiceTest {

    @Test
    void cleansInput() {
        UnitInput v = UnitService.validate(new UnitInput("  sq   m ", " ", "area"));
        assertThat(v.symbol()).isEqualTo("sq m");
        assertThat(v.name()).isEqualTo("sq m");
        assertThat(v.kind()).isEqualTo("AREA");
    }

    @Test
    void rejectsBadInput() {
        assertThatThrownBy(() -> UnitService.validate(new UnitInput(" ", "x", "COUNT"))).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> UnitService.validate(new UnitInput("pcs", "x", "SPEED"))).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> UnitService.validate(new UnitInput("a".repeat(21), null, null))).isInstanceOf(IllegalArgumentException.class);
    }
}
