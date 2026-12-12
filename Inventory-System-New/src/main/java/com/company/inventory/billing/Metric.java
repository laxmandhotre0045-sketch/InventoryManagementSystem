package com.company.inventory.billing;

/** What a plan limits. USERS, ITEMS and LOCATIONS are counts; AI_READS resets every month. */
public enum Metric {
    USERS("users"), ITEMS("items"), LOCATIONS("locations"), AI_READS("AI invoice reads this month"), CUSTOM_FIELDS("custom fields");

    private final String noun;

    Metric(String noun) {
        this.noun = noun;
    }

    public String noun() {
        return noun;
    }
}
