
package com.qrconnect.service;

import com.qrconnect.entity.DeviceSession;
import com.qrconnect.entity.Photo;
import com.qrconnect.repository.DeviceSessionRepository;
import com.qrconnect.repository.PhotoRepository;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.Resource;
import org.springframework.core.io.UrlResource;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.security.MessageDigest;
import java.time.Instant;
import java.util.HexFormat;
import java.util.List;
import java.util.UUID;

@Service
public class PhotoService {

    private static final long MAX_FILE_SIZE = 20L * 1024 * 1024;

    private final PhotoRepository photoRepository;
    private final DeviceSessionRepository sessionRepository;
    private final Path storagePath;

    public PhotoService(
            PhotoRepository photoRepository,
            DeviceSessionRepository sessionRepository,
            @Value("${app.storage.location:uploads/photos}") String storageLocation) {

        this.photoRepository = photoRepository;
        this.sessionRepository = sessionRepository;
        this.storagePath = Paths.get(storageLocation).toAbsolutePath().normalize();

        try {
            Files.createDirectories(storagePath);
        } catch (IOException e) {
            throw new IllegalStateException("Could not create photo storage directory", e);
        }
    }

    @Transactional
    public PhotoResponse upload(UUID sessionId, String token, MultipartFile file) {

        DeviceSession session = authorizeSession(sessionId, token);

        if (!"CONNECTED".equals(session.getStatus())) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                    "Connect a device before uploading");
        }

        if (file == null || file.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "Please select an image");
        }

        if (file.getSize() > MAX_FILE_SIZE) {
            throw new ResponseStatusException(HttpStatus.PAYLOAD_TOO_LARGE,
                    "Image must be 20 MB or smaller");
        }

        String contentType = file.getContentType();

        List<String> allowedTypes = List.of(
                "image/jpeg", "image/png", "image/webp", "image/heic"
        );

        if (contentType == null || !allowedTypes.contains(contentType)) {
            throw new ResponseStatusException(HttpStatus.UNSUPPORTED_MEDIA_TYPE,
                    "Only JPEG, PNG, WEBP and HEIC images are supported");
        }

        String extension = switch (contentType) {
            case "image/jpeg" -> ".jpg";
            case "image/png" -> ".png";
            case "image/webp" -> ".webp";
            case "image/heic" -> ".heic";
            default -> throw new IllegalStateException("Unsupported image");
        };

        String storedFilename = UUID.randomUUID() + extension;
        Path destination = storagePath.resolve(storedFilename).normalize();

        if (!destination.startsWith(storagePath)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "Invalid file path");
        }

        try {
            Files.copy(file.getInputStream(), destination);

            Photo photo = new Photo();
            photo.setSession(session);
            photo.setOriginalFilename(
                    file.getOriginalFilename() == null
                            ? "photo"
                            : Path.of(file.getOriginalFilename()).getFileName().toString());
            photo.setStoredFilename(storedFilename);
            photo.setContentType(contentType);
            photo.setFileSize(file.getSize());

            Photo saved = photoRepository.save(photo);

            return toResponse(saved);

        } catch (IOException e) {
            try {
                Files.deleteIfExists(destination);
            } catch (IOException ignored) {
                // Preserve original error.
            }

            throw new ResponseStatusException(HttpStatus.INTERNAL_SERVER_ERROR,
                    "Could not store image");
        }
    }

    @Transactional(readOnly = true)
    public List<PhotoResponse> listPhotos(UUID sessionId, String token) {

        authorizeSession(sessionId, token);

        return photoRepository
                .findBySession_IdOrderByUploadedAtDesc(sessionId)
                .stream()
                .map(this::toResponse)
                .toList();
    }

    // NEW: Retrieve an actual image
    @Transactional(readOnly = true)
    public ResponseEntity<Resource> getPhotoImage(
            UUID sessionId, UUID photoId, String token) {

        authorizeSession(sessionId, token);

        Photo photo = photoRepository.findById(photoId)
                .orElseThrow(() -> new ResponseStatusException(
                        HttpStatus.NOT_FOUND, "Photo not found"));

        if (!photo.getSession().getId().equals(sessionId)) {
            throw new ResponseStatusException(
                    HttpStatus.NOT_FOUND, "Photo not found in this session");
        }

        Path imagePath = storagePath.resolve(photo.getStoredFilename()).normalize();

        if (!imagePath.startsWith(storagePath)) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST, "Invalid image path");
        }

        try {
            Resource resource = new UrlResource(imagePath.toUri());

            if (!resource.exists() || !resource.isReadable()) {
                throw new ResponseStatusException(
                        HttpStatus.NOT_FOUND, "Image file not found");
            }

            MediaType mediaType = MediaType.parseMediaType(photo.getContentType());

            return ResponseEntity.ok()
                    .contentType(mediaType)
                    .header(HttpHeaders.CACHE_CONTROL, "no-store")
                    .body(resource);

        } catch (IOException e) {
            throw new ResponseStatusException(
                    HttpStatus.INTERNAL_SERVER_ERROR, "Could not read image");
        }
    }

    private DeviceSession authorizeSession(UUID sessionId, String token) {

        if (token == null || token.isBlank()) {
            throw new ResponseStatusException(
                    HttpStatus.UNAUTHORIZED, "Session token is required");
        }

        DeviceSession session = sessionRepository.findById(sessionId)
                .orElseThrow(() -> new ResponseStatusException(
                        HttpStatus.NOT_FOUND, "Session not found"));

        if (!session.getExpiresAt().isAfter(Instant.now())) {
            throw new ResponseStatusException(
                    HttpStatus.GONE, "Session has expired");
        }

        String suppliedHash = hashToken(token);

        boolean ownerMatches = safeEquals(
                suppliedHash, session.getOwnerTokenHash());

        boolean joinMatches = safeEquals(
                suppliedHash, session.getJoinTokenHash());

        if (!ownerMatches && !joinMatches) {
            throw new ResponseStatusException(
                    HttpStatus.UNAUTHORIZED, "Invalid session token");
        }

        return session;
    }

    private boolean safeEquals(String first, String second) {
        if (first == null || second == null) return false;

        return MessageDigest.isEqual(
                first.getBytes(StandardCharsets.US_ASCII),
                second.getBytes(StandardCharsets.US_ASCII));
    }

    private String hashToken(String token) {
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            byte[] hash = digest.digest(token.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(hash);
        } catch (Exception e) {
            throw new IllegalStateException("Could not hash token", e);
        }
    }

    private PhotoResponse toResponse(Photo photo) {
        return new PhotoResponse(
                photo.getId(),
                photo.getOriginalFilename(),
                photo.getContentType(),
                photo.getFileSize(),
                photo.getUploadedAt()
        );
    }

    public record PhotoResponse(
            UUID id,
            String originalFilename,
            String contentType,
            long fileSize,
            Instant uploadedAt
    ) {}
}
