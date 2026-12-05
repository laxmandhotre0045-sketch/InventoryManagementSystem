package com.company.inventory.security;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.HashSet;
import java.util.List;

import org.junit.jupiter.api.Test;

import com.company.inventory.exception.TooManyRequestsException;

class SecureLoginTest {

    private final TotpService totp = new TotpService();

    @Test
    void hotpMatchesRfc6238TestVector() {
        byte[] key = "12345678901234567890".getBytes(StandardCharsets.US_ASCII);
        // RFC 6238 appendix B, SHA-1: T = 59 s -> 94287082; T = 1111111109 -> 07081804 (last 6 digits).
        assertEquals("287082", TotpService.hotp(key, 59 / 30));
        assertEquals("081804", TotpService.hotp(key, 1111111109L / 30));
    }

    @Test
    void base32RoundTripsAndCurrentCodeVerifies() {
        String secret = totp.newSecret();
        assertEquals(32, secret.length());
        assertEquals(secret, TotpService.base32(TotpService.unbase32(secret)));
        assertTrue(totp.verify(secret, totp.currentCode(secret)));
        assertFalse(totp.verify(secret, "12345"));
        assertFalse(totp.verify(secret, null));
    }

    @Test
    void backupCodesAreUniqueAndHashIgnoresFormatting() {
        List<String> codes = totp.newBackupCodes(8);
        assertEquals(8, new HashSet<>(codes).size());
        String code = codes.get(0);
        assertTrue(TotpService.looksLikeBackupCode(code));
        assertEquals(TotpService.hashBackupCode(code),
                TotpService.hashBackupCode(code.replace("-", "").toLowerCase()));
    }

    @Test
    void accountLocksAfterFiveFailuresAndUnlocksOnSuccess() {
        LoginGuard guard = new LoginGuard();
        for (int i = 0; i < LoginGuard.MAX_ACCOUNT_FAILURES - 1; i++) {
            guard.checkLogin("a@x.com", "1.1.1.1");
            guard.recordFailure("A@x.com", "1.1.1.1");
        }
        guard.checkLogin("a@x.com", "1.1.1.1");
        assertEquals(0, guard.recordFailure("a@x.com", "1.1.1.1"));
        TooManyRequestsException locked = assertThrows(TooManyRequestsException.class,
                () -> guard.checkLogin("a@x.com", "2.2.2.2"));
        assertTrue(locked.getRetryAfterSeconds() > 0);

        guard.recordSuccess("a@x.com");
        guard.checkLogin("a@x.com", "2.2.2.2");
    }

    @Test
    void throttleCapsCallsPerKey() {
        LoginGuard guard = new LoginGuard();
        for (int i = 0; i < 3; i++) {
            guard.throttle("signup", "9.9.9.9", 3, Duration.ofHours(1), "Slow down.");
        }
        assertThrows(TooManyRequestsException.class,
                () -> guard.throttle("signup", "9.9.9.9", 3, Duration.ofHours(1), "Slow down."));
        guard.throttle("signup", "8.8.8.8", 3, Duration.ofHours(1), "Slow down.");
    }
}
