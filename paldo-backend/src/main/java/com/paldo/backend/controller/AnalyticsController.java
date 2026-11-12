package com.paldo.backend.controller;

import com.paldo.backend.entity.QuizAttempt;
import com.paldo.backend.entity.TopicProgress;
import com.paldo.backend.entity.User;
import com.paldo.backend.repository.QuizAttemptRepository;
import com.paldo.backend.repository.TopicProgressRepository;
import com.paldo.backend.repository.UserRepository;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.HashMap;
import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api")
public class AnalyticsController {
    private final UserRepository userRepository;
    private final QuizAttemptRepository quizAttemptRepository;
    private final TopicProgressRepository topicProgressRepository;

    public AnalyticsController(UserRepository userRepository,
                             QuizAttemptRepository quizAttemptRepository,
                             TopicProgressRepository topicProgressRepository) {
        this.userRepository = userRepository;
        this.quizAttemptRepository = quizAttemptRepository;
        this.topicProgressRepository = topicProgressRepository;
    }

    @GetMapping("/progress/overview")
    public ResponseEntity<Map<String, Object>> overview(@AuthenticationPrincipal UserDetails userDetails) {
        User user = userRepository.findByEmail(userDetails.getUsername()).orElseThrow();
        List<QuizAttempt> attempts = quizAttemptRepository.findByUserOrderByStartedAtDesc(user);

        int completed = (int) attempts.stream().filter(QuizAttempt::isCompleted).count();
        double avg = attempts.stream().filter(QuizAttempt::isCompleted).mapToInt(QuizAttempt::getScore).average().orElse(0.0);

        Map<String, Object> result = new HashMap<>();
        result.put("totalAttempts", attempts.size());
        result.put("completedAttempts", completed);
        result.put("averageScore", Math.round(avg * 100.0) / 100.0);
        result.put("overallProgress", Math.min(100, Math.round(avg)));
        result.put("weakTopics", List.of("Database normalization", "Research methods"));
        return ResponseEntity.ok(result);
    }

    @GetMapping("/progress/topics")
    public ResponseEntity<List<TopicProgress>> topics(@AuthenticationPrincipal UserDetails userDetails) {
        User user = userRepository.findByEmail(userDetails.getUsername()).orElseThrow();
        return ResponseEntity.ok(topicProgressRepository.findByUser(user));
    }

    @GetMapping("/progress/history")
    public ResponseEntity<List<QuizAttempt>> history(@AuthenticationPrincipal UserDetails userDetails) {
        User user = userRepository.findByEmail(userDetails.getUsername()).orElseThrow();
        return ResponseEntity.ok(quizAttemptRepository.findByUserOrderByStartedAtDesc(user));
    }
}
