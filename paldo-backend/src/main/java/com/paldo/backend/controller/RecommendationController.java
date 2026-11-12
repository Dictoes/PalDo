package com.paldo.backend.controller;

import com.paldo.backend.entity.StudyRecommendation;
import com.paldo.backend.entity.User;
import com.paldo.backend.repository.StudyRecommendationRepository;
import com.paldo.backend.repository.UserRepository;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api")
public class RecommendationController {
    private final UserRepository userRepository;
    private final StudyRecommendationRepository recommendationRepository;

    public RecommendationController(UserRepository userRepository, StudyRecommendationRepository recommendationRepository) {
        this.userRepository = userRepository;
        this.recommendationRepository = recommendationRepository;
    }

    @GetMapping("/recommendations")
    public ResponseEntity<List<StudyRecommendation>> list(@AuthenticationPrincipal UserDetails userDetails) {
        User user = userRepository.findByEmail(userDetails.getUsername()).orElseThrow();
        return ResponseEntity.ok(recommendationRepository.findByUserOrderByCreatedAtDesc(user));
    }

    @PostMapping("/recommendations/{id}/accept")
    public ResponseEntity<Map<String, String>> accept(@AuthenticationPrincipal UserDetails userDetails, @PathVariable Long id) {
        User user = userRepository.findByEmail(userDetails.getUsername()).orElseThrow();
        StudyRecommendation recommendation = recommendationRepository.findById(id).orElseThrow();
        if (!recommendation.getUser().getId().equals(user.getId())) {
            throw new SecurityException("You cannot manipulate another student's recommendation");
        }
        recommendation.setStatus("ACCEPTED");
        recommendationRepository.save(recommendation);
        return ResponseEntity.ok(Map.of("message", "Recommendation accepted"));
    }

    @PostMapping("/recommendations/{id}/dismiss")
    public ResponseEntity<Map<String, String>> dismiss(@AuthenticationPrincipal UserDetails userDetails, @PathVariable Long id) {
        User user = userRepository.findByEmail(userDetails.getUsername()).orElseThrow();
        StudyRecommendation recommendation = recommendationRepository.findById(id).orElseThrow();
        if (!recommendation.getUser().getId().equals(user.getId())) {
            throw new SecurityException("You cannot manipulate another student's recommendation");
        }
        recommendation.setStatus("DISMISSED");
        recommendationRepository.save(recommendation);
        return ResponseEntity.ok(Map.of("message", "Recommendation dismissed"));
    }

    @PostMapping("/recommendations/{id}/feedback")
    public ResponseEntity<Map<String, String>> feedback(@AuthenticationPrincipal UserDetails userDetails,
                                                      @PathVariable Long id,
                                                      @RequestBody Map<String, String> payload) {
        User user = userRepository.findByEmail(userDetails.getUsername()).orElseThrow();
        StudyRecommendation recommendation = recommendationRepository.findById(id).orElseThrow();
        if (!recommendation.getUser().getId().equals(user.getId())) {
            throw new SecurityException("You cannot manipulate another student's recommendation");
        }
        recommendation.setDescription(payload.getOrDefault("feedback", recommendation.getDescription()));
        recommendationRepository.save(recommendation);
        return ResponseEntity.ok(Map.of("message", "Feedback saved"));
    }
}
