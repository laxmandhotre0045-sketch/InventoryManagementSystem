package com.company.inventory.security;

import java.time.Duration;
import java.util.ArrayDeque;
import java.util.Deque;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicInteger;

import org.springframework.stereotype.Component;

import com.company.inventory.exception.TooManyRequestsException;

/**
 * Brute-force protection for sign-in and the other public auth endpoints.
 *
 * <ul>
 *   <li>An account locks for 15 minutes after 5 wrong passwords / codes within 15 minutes.</li>
 *   <li>One IP address may make at most 30 failed sign-ins in 15 minutes (password spraying).</li>
 *   <li>{@link #throttle} caps sign-up and password-reset requests.</li>
 * </ul>
 *
 * Counters are in memory (sliding windows), so they reset on restart and are per instance;
 * that is enough for a single server and can move to Redis when the app runs on several.
 */
@Component
public class LoginGuard {

    static final int MAX_ACCOUNT_FAILURES = 5;
    static final int MAX_IP_FAILURES = 30;
    static final Duration WINDOW = Duration.ofMinutes(15);

    private final Map<String, Deque<Long>> hits = new ConcurrentHashMap<>();
    private final AtomicInteger calls = new AtomicInteger();

    /** Throws 429 when the account or the address is currently locked out. */
    public void checkLogin(String email, String ip) {
        long accountWait = waitMs(accountKey(email), MAX_ACCOUNT_FAILURES, WINDOW);
        if (accountWait > 0) {
            throw new TooManyRequestsException(
                    "Too many failed sign-in attempts. Try again in " + minutes(accountWait) + ".",
                    accountWait / 1000);
        }
        long ipWait = waitMs(ipKey(ip), MAX_IP_FAILURES, WINDOW);
        if (ipWait > 0) {
            throw new TooManyRequestsException(
                    "Too many failed sign-in attempts from this network. Try again in " + minutes(ipWait) + ".",
                    ipWait / 1000);
        }
    }

    /** Records a wrong password or code. Returns how many attempts are left before the lock. */
    public int recordFailure(String email, String ip) {
        int count = record(accountKey(email), WINDOW);
        record(ipKey(ip), WINDOW);
        return Math.max(0, MAX_ACCOUNT_FAILURES - count);
    }

    /** Correct password and code: the account's failure count starts again. */
    public void recordSuccess(String email) {
        hits.remove(accountKey(email));
    }

    /** Generic limiter: at most {@code max} calls of {@code action} per key per window. */
    public void throttle(String action, String key, int max, Duration window, String message) {
        String k = action + ":" + key;
        long wait = waitMs(k, max, window);
        if (wait > 0) {
            throw new TooManyRequestsException(message + " Try again in " + minutes(wait) + ".", wait / 1000);
        }
        record(k, window);
    }

    // ---- sliding windows ------------------------------------------------------------

    private long waitMs(String key, int max, Duration window) {
        Deque<Long> times = hits.get(key);
        if (times == null) return 0;
        synchronized (times) {
            prune(times, window);
            if (times.size() < max) return 0;
            return times.peekFirst() + window.toMillis() - System.currentTimeMillis();
        }
    }

    private int record(String key, Duration window) {
        if (calls.incrementAndGet() % 1000 == 0) cleanUp(window);
        Deque<Long> times = hits.computeIfAbsent(key, k -> new ArrayDeque<>());
        synchronized (times) {
            prune(times, window);
            times.addLast(System.currentTimeMillis());
            return times.size();
        }
    }

    private static void prune(Deque<Long> times, Duration window) {
        long cutoff = System.currentTimeMillis() - window.toMillis();
        while (!times.isEmpty() && times.peekFirst() < cutoff) times.removeFirst();
    }

    /** Drops idle keys so the map does not grow without bound. */
    private void cleanUp(Duration window) {
        long cutoff = System.currentTimeMillis() - Math.max(window.toMillis(), Duration.ofHours(1).toMillis());
        hits.entrySet().removeIf(e -> {
            synchronized (e.getValue()) {
                Long last = e.getValue().peekLast();
                return last == null || last < cutoff;
            }
        });
    }

    private static String accountKey(String email) {
        return "login:" + (email == null ? "" : email.trim().toLowerCase(Locale.ROOT));
    }

    private static String ipKey(String ip) {
        return "login-ip:" + ip;
    }

    private static String minutes(long ms) {
        long m = Math.max(1, (ms + 59_999) / 60_000);
        return m == 1 ? "1 minute" : m + " minutes";
    }
}
