
package com.qrconnect.controller;

import com.qrconnect.service.PhotoService;
import org.springframework.core.io.Resource;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/sessions/{sessionId}/photos")
public class PhotoController {

    private final PhotoService photoService;

    public PhotoController(PhotoService photoService) {
        this.photoService = photoService;
    }

    @PostMapping(consumes = "multipart/form-data")
    @ResponseStatus(HttpStatus.CREATED)
    public PhotoService.PhotoResponse uploadPhoto(
            @PathVariable UUID sessionId,
            @RequestHeader("X-Session-Token") String token,
            @RequestParam("file") MultipartFile file) {

        return photoService.upload(sessionId, token, file);
    }

    @GetMapping
    public List<PhotoService.PhotoResponse> getPhotos(
            @PathVariable UUID sessionId,
            @RequestHeader("X-Session-Token") String token) {

        return photoService.listPhotos(sessionId, token);
    }

    @GetMapping("/{photoId}/image")
    public ResponseEntity<Resource> getPhotoImage(
            @PathVariable UUID sessionId,
            @PathVariable UUID photoId,
            @RequestHeader("X-Session-Token") String token) {

        return photoService.getPhotoImage(sessionId, photoId, token);
    }
}
