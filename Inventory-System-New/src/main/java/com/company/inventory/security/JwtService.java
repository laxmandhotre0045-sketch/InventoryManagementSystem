package com.company.inventory.security;

import io.jsonwebtoken.Claims;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.SignatureAlgorithm;
import io.jsonwebtoken.security.Keys;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.nio.charset.StandardCharsets;
import java.security.Key;
import java.util.Date;
import java.util.HashMap;
import java.util.Map;
import java.util.function.Function;

@Service
public class JwtService {

    /** Claim holding the account's token version; a mismatch means "signed out everywhere". */
    public static final String TOKEN_VERSION = "tv";
    /** Claim marking a non-session token (the two-step sign-in challenge). */
    public static final String PURPOSE = "purpose";
    public static final String PURPOSE_TWO_FACTOR = "2fa";
    private static final long CHALLENGE_TTL_MS = 5 * 60 * 1000L;

    @Value("${inventory.jwt.secret}")
    private String jwtSecret;

    @Value("${inventory.jwt.expiration-ms}")
    private long jwtExpirationMs;

    public String extractUsername(String token) {
        return extractClaim(token, Claims::getSubject);
    }

    public <T> T extractClaim(String token, Function<Claims, T> claimsResolver) {
        final Claims claims = extractAllClaims(token);
        return claimsResolver.apply(claims);
    }

    public String generateToken(String email, String role) {
        return generateToken(email, role, 0);
    }

    public String generateToken(String email, String role, int tokenVersion) {
        Map<String, Object> claims = new HashMap<>();
        claims.put("role", role);
        claims.put(TOKEN_VERSION, tokenVersion);
        return buildToken(claims, email, jwtExpirationMs);
    }

    /** Short-lived proof that the password was right; exchanged for a session with the 2FA code. */
    public String generateTwoFactorChallenge(String email, int tokenVersion) {
        Map<String, Object> claims = new HashMap<>();
        claims.put(PURPOSE, PURPOSE_TWO_FACTOR);
        claims.put(TOKEN_VERSION, tokenVersion);
        return buildToken(claims, email, CHALLENGE_TTL_MS);
    }

    /** Claims of a valid, unexpired token; throws if the token is forged or expired. */
    public Claims parse(String token) {
        return extractAllClaims(token);
    }

    public static int tokenVersionOf(Claims claims) {
        Object v = claims.get(TOKEN_VERSION);
        return v instanceof Number n ? n.intValue() : 0;
    }

    private String buildToken(Map<String, Object> claims, String subject, long ttlMs) {
        return Jwts.builder()
                .setClaims(claims)
                .setSubject(subject)
                .setIssuedAt(new Date(System.currentTimeMillis()))
                .setExpiration(new Date(System.currentTimeMillis() + ttlMs))
                .signWith(getSigningKey(), SignatureAlgorithm.HS256)
                .compact();
    }

    private Claims extractAllClaims(String token) {
        return Jwts.parserBuilder()
                .setSigningKey(getSigningKey())
                .build()
                .parseClaimsJws(token)
                .getBody();
    }

    private Key getSigningKey() {
        byte[] keyBytes = jwtSecret.getBytes(StandardCharsets.UTF_8);
        return Keys.hmacShaKeyFor(keyBytes);
    }

    public boolean isTokenValid(String token, String email) {
        final String extractedEmail = extractUsername(token);
        return extractedEmail.equals(email) && !isTokenExpired(token);
    }

    private boolean isTokenExpired(String token) {
        return extractExpiration(token).before(new Date());
    }

    private Date extractExpiration(String token) {
        return extractClaim(token, Claims::getExpiration);
    }
}
