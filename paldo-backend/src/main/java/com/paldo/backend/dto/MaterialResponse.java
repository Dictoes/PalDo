package com.paldo.backend.dto;

import com.paldo.backend.entity.CourseMaterial;
import java.time.LocalDateTime;

public record MaterialResponse(
    Long id,
    String title,
    String fileName,
    String contentType,
    Long fileSize,
    LocalDateTime createdAt
) {
    public static MaterialResponse from(CourseMaterial material) {
        return new MaterialResponse(
            material.getId(),
            material.getTitle(),
            material.getFileName(),
            material.getContentType(),
            material.getFileSize(),
            material.getCreatedAt()
        );
    }
}
