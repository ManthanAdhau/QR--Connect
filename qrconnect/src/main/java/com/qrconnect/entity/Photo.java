
package com.qrconnect.entity;

import jakarta.persistence.*;
import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "photos")
public class Photo {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "session_id", nullable = false)
    private DeviceSession session;

    @Column(nullable = false)
    private String originalFilename;

    @Column(nullable = false, unique = true)
    private String storedFilename;

    @Column(nullable = false)
    private String contentType;

    @Column(nullable = false)
    private long fileSize;

    @Column(nullable = false)
    private Instant uploadedAt;

    @PrePersist
    public void initialize() {
        if (uploadedAt == null) {
            uploadedAt = Instant.now();
        }
    }

    public UUID getId() { return id; }

    public DeviceSession getSession() { return session; }
    public void setSession(DeviceSession session) {
        this.session = session;
    }

    public String getOriginalFilename() { return originalFilename; }
    public void setOriginalFilename(String value) {
        this.originalFilename = value;
    }

    public String getStoredFilename() { return storedFilename; }
    public void setStoredFilename(String value) {
        this.storedFilename = value;
    }

    public String getContentType() { return contentType; }
    public void setContentType(String value) {
        this.contentType = value;
    }

    public long getFileSize() { return fileSize; }
    public void setFileSize(long value) {
        this.fileSize = value;
    }

    public Instant getUploadedAt() { return uploadedAt; }
}
