
package com.qrconnect.entity;

import jakarta.persistence.*;
import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "device_sessions")
public class DeviceSession {

    @Id
    private UUID id;

    @Column(nullable = false, length = 64)
    private String ownerTokenHash;

    @Column(nullable = false, length = 64)
    private String joinTokenHash;

    @Column(nullable = false)
    private Instant joinTokenExpiresAt;

    @Column(nullable = false)
    private Instant createdAt;

    @Column(nullable = false)
    private Instant expiresAt;

    @Column(nullable = false, length = 20)
    private String status;

    @PrePersist
    public void initialize() {
        if (id == null) id = UUID.randomUUID();
        if (createdAt == null) createdAt = Instant.now();
    }

    public UUID getId() { return id; }
    public void setId(UUID id) { this.id = id; }

    public String getOwnerTokenHash() { return ownerTokenHash; }
    public void setOwnerTokenHash(String value) { ownerTokenHash = value; }

    public String getJoinTokenHash() { return joinTokenHash; }
    public void setJoinTokenHash(String value) { joinTokenHash = value; }

    public Instant getJoinTokenExpiresAt() { return joinTokenExpiresAt; }
    public void setJoinTokenExpiresAt(Instant value) { joinTokenExpiresAt = value; }

 public Instant getCreatedAt() { return createdAt; }
    public void setCreatedAt(Instant value) {
        this.createdAt = value;
    }

    public Instant getExpiresAt() { return expiresAt; }
    public void setExpiresAt(Instant value) { expiresAt = value; }

    public String getStatus() { return status; }
    public void setStatus(String value) { status = value; }
}
