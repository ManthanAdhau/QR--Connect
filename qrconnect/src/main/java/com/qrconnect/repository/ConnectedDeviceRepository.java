package com.qrconnect.repository;

import com.qrconnect.entity.ConnectedDevice;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.UUID;
import java.util.List;

public interface ConnectedDeviceRepository
        extends JpaRepository<ConnectedDevice, UUID> {

    List<ConnectedDevice> findBySessionId(UUID sessionId);
}