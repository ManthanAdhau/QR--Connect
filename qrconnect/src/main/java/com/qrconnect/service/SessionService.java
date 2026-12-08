
package com.qrconnect.service;

import com.qrconnect.entity.DeviceSession;
import com.qrconnect.repository.DeviceSessionRepository;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.Instant;
import java.util.Base64;
import java.util.HexFormat;
import java.util.UUID;

@Service
public class SessionService {

    private final DeviceSessionRepository repository;
    private final SecureRandom secureRandom = new SecureRandom();

    public SessionService(DeviceSessionRepository repository) {
        this.repository = repository;
    }

    @Transactional
    public SessionResult createSession() {
        String ownerToken = generateToken();
        String joinToken = generateToken();

        Instant now = Instant.now();

        DeviceSession session = new DeviceSession();
        session.setId(UUID.randomUUID());
        session.setOwnerTokenHash(hashToken(ownerToken));
        session.setJoinTokenHash(hashToken(joinToken));
        session.setCreatedAt(now);
        session.setExpiresAt(now.plusSeconds(30 * 60));
        session.setJoinTokenExpiresAt(now.plusSeconds(2 * 60));
        session.setStatus("WAITING");

        repository.save(session);

        String qrPayload = "http://192.168.1.2:5173/join?session="
                + session.getId()
                + "&token=" + joinToken;

        return new SessionResult(
                session.getId(),
                ownerToken,
                qrPayload,
                session.getExpiresAt(),
                session.getJoinTokenExpiresAt()
        );
    }

    @Transactional
    public JoinResult joinSession(UUID sessionId, String token) {

        if (token == null || token.isBlank()) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST, "QR token is required");
        }

        DeviceSession session = repository.findById(sessionId)
                .orElseThrow(() -> new ResponseStatusException(
                        HttpStatus.NOT_FOUND, "Session not found"));

        Instant now = Instant.now();

        if (!session.getExpiresAt().isAfter(now)) {
            session.setStatus("EXPIRED");
            throw new ResponseStatusException(
                    HttpStatus.GONE, "Session has expired");
        }

        if (!session.getJoinTokenExpiresAt().isAfter(now)) {
            throw new ResponseStatusException(
                    HttpStatus.GONE, "QR code has expired. Generate a new one.");
        }

        if (!"WAITING".equals(session.getStatus())) {
            throw new ResponseStatusException(
                    HttpStatus.CONFLICT, "Session is not available for joining");
        }

        String suppliedHash = hashToken(token);

        boolean validToken = MessageDigest.isEqual(
                suppliedHash.getBytes(StandardCharsets.US_ASCII),
                session.getJoinTokenHash().getBytes(StandardCharsets.US_ASCII)
        );

        if (!validToken) {
            throw new ResponseStatusException(
                    HttpStatus.UNAUTHORIZED, "Invalid QR token");
        }

        session.setStatus("CONNECTED");

        repository.save(session);

        return new JoinResult(
                session.getId(),
                session.getStatus(),
                "iPhone connected successfully"
        );
    }

    private String generateToken() {
        byte[] bytes = new byte[32];
        secureRandom.nextBytes(bytes);

        return Base64.getUrlEncoder()
                .withoutPadding()
                .encodeToString(bytes);
    }

    private String hashToken(String token) {
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");

            byte[] hash = digest.digest(
                    token.getBytes(StandardCharsets.UTF_8)
            );

            return HexFormat.of().formatHex(hash);

        } catch (Exception e) {
            throw new IllegalStateException("Could not hash token", e);
        }
    }

    public record SessionResult(
            UUID sessionId,
            String ownerToken,
            String qrPayload,
            Instant sessionExpiresAt,
            Instant qrTokenExpiresAt
    ) {}

    public record JoinResult(
            UUID sessionId,
            String status,
            String message
    ) {}
}
