package com.qrconnect.repository;

import com.qrconnect.entity.DeviceSession;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.UUID;

public interface DeviceSessionRepository
        extends JpaRepository<DeviceSession, UUID> {
}