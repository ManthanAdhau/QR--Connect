
package com.qrconnect.controller;

import com.google.zxing.WriterException;
import com.qrconnect.service.QrCodeService;
import com.qrconnect.service.SessionService;
import org.springframework.http.CacheControl;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.io.IOException;
import java.util.UUID;

@RestController
@RequestMapping("/api")
public class SessionController {

    private final SessionService sessionService;
    private final QrCodeService qrCodeService;

    public SessionController(
            SessionService sessionService,
            QrCodeService qrCodeService) {
        this.sessionService = sessionService;
        this.qrCodeService = qrCodeService;
    }

    @PostMapping("/sessions")
    public SessionService.SessionResult createSession() {
        return sessionService.createSession();
    }

    @PostMapping("/sessions/{sessionId}/join")
    public SessionService.JoinResult joinSession(
            @PathVariable UUID sessionId,
            @RequestBody JoinRequest request) {

        return sessionService.joinSession(
                sessionId,
                request == null ? null : request.token()
        );
    }

    @PostMapping(
            value = "/qr",
            consumes = MediaType.APPLICATION_JSON_VALUE,
            produces = MediaType.IMAGE_PNG_VALUE
    )
    public ResponseEntity<byte[]> generateQr(
            @RequestBody QrRequest request)
            throws WriterException, IOException {

        if (request == null || request.payload() == null
                || request.payload().isBlank()
                || request.payload().length() > 2048) {
            return ResponseEntity.badRequest().build();
        }

        byte[] image = qrCodeService.generateQrCode(request.payload());

        return ResponseEntity.ok()
                .contentType(MediaType.IMAGE_PNG)
                .cacheControl(CacheControl.noStore())
                .body(image);
    }

    public record QrRequest(String payload) {}

    public record JoinRequest(String token) {}
}
