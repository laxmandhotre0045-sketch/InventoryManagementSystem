package com.company.inventory.billing;

/** Thrown when an action would take the company past its plan's limit; answered with HTTP 402. */
public class PlanLimitException extends RuntimeException {

    private final Metric metric;
    private final int limit;
    private final String plan;

    public PlanLimitException(Metric metric, int limit, String plan, String message) {
        super(message);
        this.metric = metric;
        this.limit = limit;
        this.plan = plan;
    }

    public Metric getMetric() { return metric; }
    public int getLimit() { return limit; }
    public String getPlan() { return plan; }
}
