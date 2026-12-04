package com.company.inventory.exception;

import java.util.List;

/**
 * A pick could not be confirmed: some parts are missing, archived or short. Nothing was
 * taken out of stock. {@link #getShortages()} lists every problem line, so the user can
 * fix them all at once instead of one error at a time.
 */
public class PickShortageException extends RuntimeException {

    public record Shortage(Long componentId, String componentName, int requested, int available, String reason) { }

    private final transient List<Shortage> shortages;

    public PickShortageException(List<Shortage> shortages) {
        super(shortages.size() == 1
                ? "Not enough stock for " + shortages.get(0).componentName() + ": nothing was taken out"
                : shortages.size() + " parts are short: nothing was taken out");
        this.shortages = List.copyOf(shortages);
    }

    public List<Shortage> getShortages() {
        return shortages;
    }
}
