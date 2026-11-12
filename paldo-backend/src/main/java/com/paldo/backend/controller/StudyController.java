package com.paldo.backend.controller;

import com.paldo.backend.entity.CourseMaterial;
import com.paldo.backend.entity.FlashcardSet;
import com.paldo.backend.entity.GeneratedSummary;
import com.paldo.backend.entity.Quiz;
import com.paldo.backend.entity.User;
import com.paldo.backend.repository.CourseMaterialRepository;
import com.paldo.backend.repository.GeneratedSummaryRepository;
import com.paldo.backend.repository.FlashcardSetRepository;
import com.paldo.backend.repository.QuizRepository;
import com.paldo.backend.repository.UserRepository;
import com.paldo.backend.service.AiGenerationService;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api")
public class StudyController {
    private final UserRepository userRepository;
    private final CourseMaterialRepository materialRepository;
    private final GeneratedSummaryRepository summaryRepository;
    private final FlashcardSetRepository flashcardSetRepository;
    private final QuizRepository quizRepository;
    private final AiGenerationService aiGenerationService;

    public StudyController(UserRepository userRepository,
                          CourseMaterialRepository materialRepository,
                          GeneratedSummaryRepository summaryRepository,
                          FlashcardSetRepository flashcardSetRepository,
                          QuizRepository quizRepository,
                          AiGenerationService aiGenerationService) {
        this.userRepository = userRepository;
        this.materialRepository = materialRepository;
        this.summaryRepository = summaryRepository;
        this.flashcardSetRepository = flashcardSetRepository;
        this.quizRepository = quizRepository;
        this.aiGenerationService = aiGenerationService;
    }

    @PostMapping("/ai/summaries/generate")
    public ResponseEntity<Map<String, Object>> generateSummary(@AuthenticationPrincipal UserDetails userDetails,
                                                              @RequestBody Map<String, String> payload) {
        User user = userRepository.findByEmail(userDetails.getUsername()).orElseThrow();
        CourseMaterial material = getOwnedMaterial(user, payload.get("materialId"));
        GeneratedSummary summary = aiGenerationService.generateSummary(user, material, payload.getOrDefault("topic", "Core concepts"), payload.getOrDefault("pageRange", "Entire document"));
        return ResponseEntity.ok(Map.of("summary", summary));
    }

    @PostMapping("/ai/flashcards/generate")
    public ResponseEntity<Map<String, Object>> generateFlashcards(@AuthenticationPrincipal UserDetails userDetails,
                                                                 @RequestBody Map<String, String> payload) {
        User user = userRepository.findByEmail(userDetails.getUsername()).orElseThrow();
        CourseMaterial material = getOwnedMaterial(user, payload.get("materialId"));
        FlashcardSet set = aiGenerationService.generateFlashcards(user, material, payload.getOrDefault("difficulty", "MEDIUM"));
        return ResponseEntity.ok(Map.of("flashcardSet", set));
    }

    @PostMapping("/ai/quizzes/generate")
    public ResponseEntity<Map<String, Object>> generateQuiz(@AuthenticationPrincipal UserDetails userDetails,
                                                           @RequestBody Map<String, String> payload) {
        User user = userRepository.findByEmail(userDetails.getUsername()).orElseThrow();
        CourseMaterial material = getOwnedMaterial(user, payload.get("materialId"));
        Quiz quiz = aiGenerationService.generateQuiz(user, material, payload.getOrDefault("topic", "General review"), payload.getOrDefault("difficulty", "MEDIUM"));
        return ResponseEntity.ok(Map.of("quiz", quiz));
    }

    @GetMapping("/summaries")
    public ResponseEntity<List<GeneratedSummary>> listSummaries(@AuthenticationPrincipal UserDetails userDetails) {
        User user = userRepository.findByEmail(userDetails.getUsername()).orElseThrow();
        return ResponseEntity.ok(summaryRepository.findByOwner(user));
    }

    @GetMapping("/flashcards")
    public ResponseEntity<List<FlashcardSet>> listFlashcards(@AuthenticationPrincipal UserDetails userDetails) {
        User user = userRepository.findByEmail(userDetails.getUsername()).orElseThrow();
        return ResponseEntity.ok(flashcardSetRepository.findByOwner(user));
    }

    @GetMapping("/quizzes")
    public ResponseEntity<List<Quiz>> listQuizzes(@AuthenticationPrincipal UserDetails userDetails) {
        User user = userRepository.findByEmail(userDetails.getUsername()).orElseThrow();
        return ResponseEntity.ok(quizRepository.findByOwner(user));
    }

    private CourseMaterial getOwnedMaterial(User user, String materialId) {
        if (materialId == null || materialId.isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "A material is required");
        }
        CourseMaterial material = materialRepository.findById(Long.valueOf(materialId))
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Material not found"));
        if (!material.getOwner().getId().equals(user.getId())) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "You do not own this material");
        }
        return material;
    }
}
