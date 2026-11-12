package com.paldo.backend.service;

import com.paldo.backend.entity.CourseMaterial;
import com.paldo.backend.entity.User;
import com.paldo.backend.repository.CourseMaterialRepository;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.List;
import java.util.UUID;

@Service
public class MaterialService {
    private final CourseMaterialRepository courseMaterialRepository;
    private final PdfTextExtractionService pdfTextExtractionService;

    @Value("${app.upload-dir}")
    private String uploadDir;

    public MaterialService(CourseMaterialRepository courseMaterialRepository,
                          PdfTextExtractionService pdfTextExtractionService) {
        this.courseMaterialRepository = courseMaterialRepository;
        this.pdfTextExtractionService = pdfTextExtractionService;
    }

    public CourseMaterial uploadMaterial(User user, MultipartFile file) {
        if (file == null || file.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "No file selected");
        }
        if (!"application/pdf".equalsIgnoreCase(file.getContentType())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Only PDF files are supported");
        }

        try {
            Path dir = Paths.get(uploadDir);
            Files.createDirectories(dir);

            String originalName = file.getOriginalFilename() == null ? "material.pdf" : file.getOriginalFilename();
            String safeName = UUID.randomUUID() + "_" + originalName.replaceAll("[^a-zA-Z0-9._-]", "_");
            Path target = dir.resolve(safeName);
            Files.write(target, file.getBytes());

            String extractedText = pdfTextExtractionService.extractText(target.toString());

            CourseMaterial material = new CourseMaterial();
            material.setOwner(user);
            material.setTitle(originalName);
            material.setFileName(safeName);
            material.setFilePath(target.toString());
            material.setContentType(file.getContentType());
            material.setFileSize(file.getSize());
            material.setExtractedText(extractedText);

            return courseMaterialRepository.save(material);
        } catch (IOException e) {
            throw new ResponseStatusException(HttpStatus.INTERNAL_SERVER_ERROR, "Could not store PDF", e);
        }
    }

    public List<CourseMaterial> getMaterialsForUser(User user) {
        return courseMaterialRepository.findByOwner(user);
    }

    public CourseMaterial getById(Long id, User user) {
        CourseMaterial material = courseMaterialRepository.findById(id)
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Material not found"));
        if (!material.getOwner().getId().equals(user.getId())) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "You do not own this material");
        }
        return material;
    }

    public void deleteMaterial(Long id, User user) {
        CourseMaterial material = getById(id, user);
        courseMaterialRepository.delete(material);
    }
}
