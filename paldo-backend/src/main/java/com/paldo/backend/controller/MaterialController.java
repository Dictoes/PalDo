package com.paldo.backend.controller;

import com.paldo.backend.dto.MaterialResponse;
import com.paldo.backend.entity.CourseMaterial;
import com.paldo.backend.entity.User;
import com.paldo.backend.repository.UserRepository;
import com.paldo.backend.service.MaterialService;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api")
public class MaterialController {
    private final MaterialService materialService;
    private final UserRepository userRepository;

    public MaterialController(MaterialService materialService, UserRepository userRepository) {
        this.materialService = materialService;
        this.userRepository = userRepository;
    }

    @PostMapping("/materials/upload")
    public ResponseEntity<Map<String, Object>> upload(@AuthenticationPrincipal UserDetails userDetails,
                                                     @RequestParam("file") MultipartFile file) {
        User user = userRepository.findByEmail(userDetails.getUsername()).orElseThrow();
        CourseMaterial material = materialService.uploadMaterial(user, file);
        return ResponseEntity.ok(Map.of(
            "id", material.getId(),
            "title", material.getTitle(),
            "fileName", material.getFileName(),
            "fileSize", material.getFileSize(),
            "contentType", material.getContentType()
        ));
    }

    @GetMapping("/materials")
    public ResponseEntity<List<MaterialResponse>> listMaterials(@AuthenticationPrincipal UserDetails userDetails) {
        User user = userRepository.findByEmail(userDetails.getUsername()).orElseThrow();
        return ResponseEntity.ok(materialService.getMaterialsForUser(user).stream()
            .map(MaterialResponse::from)
            .toList());
    }

    @GetMapping("/materials/{id}")
    public ResponseEntity<MaterialResponse> getMaterial(@AuthenticationPrincipal UserDetails userDetails, @PathVariable Long id) {
        User user = userRepository.findByEmail(userDetails.getUsername()).orElseThrow();
        return ResponseEntity.ok(MaterialResponse.from(materialService.getById(id, user)));
    }

    @DeleteMapping("/materials/{id}")
    public ResponseEntity<Map<String, String>> delete(@AuthenticationPrincipal UserDetails userDetails, @PathVariable Long id) {
        User user = userRepository.findByEmail(userDetails.getUsername()).orElseThrow();
        materialService.deleteMaterial(id, user);
        return ResponseEntity.ok(Map.of("message", "Material deleted successfully"));
    }
}
