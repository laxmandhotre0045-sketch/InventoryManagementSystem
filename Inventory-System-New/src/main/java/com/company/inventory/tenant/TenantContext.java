package com.company.inventory.tenant;

import java.util.function.Supplier;

/**
 * The company (tenant) the current thread is working for.
 *
 * <p>Every business row carries a {@code company_id}; Hibernate's {@code @TenantId} reads the
 * value from here (through {@link TenantIdentifierResolver}) to filter every query and to stamp
 * every insert, so a signed-in user only ever sees and writes their own company's data.</p>
 *
 * <ul>
 *   <li><b>Web requests</b> — {@link TenantRequestFilter} sets {@link #NO_COMPANY} for every
 *       request, and the JWT filter replaces it with the signed-in user's company. A request
 *       that is not signed in therefore sees no business data at all.</li>
 *   <li><b>Startup / background work</b> — nothing is set, so {@link #current()} falls back to
 *       {@link #DEFAULT_COMPANY_ID}, the company that owned all data before multi-company
 *       existed. Work for another company must use {@link #runAs}/{@link #callAs}.</li>
 * </ul>
 */
public final class TenantContext {

    /** The original company: every row that existed before multi-company belongs to it. */
    public static final long DEFAULT_COMPANY_ID = 1L;

    /** Matches no company — used for requests that are not signed in. */
    public static final long NO_COMPANY = 0L;

    private static final ThreadLocal<Long> CURRENT = new ThreadLocal<>();

    private TenantContext() {
    }

    public static long current() {
        Long id = CURRENT.get();
        return id != null ? id : DEFAULT_COMPANY_ID;
    }

    public static void set(long companyId) {
        CURRENT.set(companyId);
    }

    public static void clear() {
        CURRENT.remove();
    }

    /** Runs {@code work} as {@code companyId}, then restores whatever was set before. */
    public static <T> T callAs(long companyId, Supplier<T> work) {
        Long previous = CURRENT.get();
        CURRENT.set(companyId);
        try {
            return work.get();
        } finally {
            if (previous == null) {
                CURRENT.remove();
            } else {
                CURRENT.set(previous);
            }
        }
    }

    public static void runAs(long companyId, Runnable work) {
        callAs(companyId, () -> {
            work.run();
            return null;
        });
    }
}
