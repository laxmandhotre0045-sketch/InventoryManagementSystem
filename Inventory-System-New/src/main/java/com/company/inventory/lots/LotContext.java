package com.company.inventory.lots;

import java.time.LocalDate;
import java.util.List;
import java.util.function.Supplier;

/**
 * What the person said about batches for the stock movement being made on this thread (F13).
 * The movement itself goes through the normal stock services; {@link LotListener} reads this
 * when the movement is saved. Without it, incoming stock stays "no batch recorded" and
 * outgoing stock is taken first-expiry-first.
 */
public final class LotContext {

    /** A batch (or serial number, quantity 1) arriving. */
    public record Incoming(String lotNo, LocalDate expiryDate, LocalDate manufacturedDate, int quantity) {}

    /** A batch chosen for stock going out. */
    public record Pick(Long lotId, int quantity) {}

    public record Directive(List<Incoming> incoming, List<Pick> picks) {}

    private static final ThreadLocal<Directive> CURRENT = new ThreadLocal<>();

    private LotContext() {
    }

    public static Directive current() {
        return CURRENT.get();
    }

    public static <T> T with(Directive d, Supplier<T> work) {
        Directive before = CURRENT.get();
        CURRENT.set(d);
        try {
            return work.get();
        } finally {
            if (before == null) CURRENT.remove(); else CURRENT.set(before);
        }
    }
}
