package com.paldo.backend.controller;

import com.paldo.backend.entity.Question;
import com.paldo.backend.entity.QuizAttempt;
import com.paldo.backend.entity.StudentAnswer;
import com.paldo.backend.entity.User;
import com.paldo.backend.repository.QuizAttemptRepository;
import com.paldo.backend.repository.UserRepository;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.web.bind.annotation.*;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api")
public class ReviewController {
    private final UserRepository userRepository;
    private final QuizAttemptRepository quizAttemptRepository;

    public ReviewController(UserRepository userRepository, QuizAttemptRepository quizAttemptRepository) {
        this.userRepository = userRepository;
        this.quizAttemptRepository = quizAttemptRepository;
    }

    @GetMapping("/review/incorrect-answers")
    public ResponseEntity<List<Map<String, Object>>> incorrectAnswers(@AuthenticationPrincipal UserDetails userDetails) {
        User user = userRepository.findByEmail(userDetails.getUsername()).orElseThrow();
        List<Map<String, Object>> results = new ArrayList<>();

        for (QuizAttempt attempt : quizAttemptRepository.findByUserOrderByStartedAtDesc(user)) {
            for (StudentAnswer answer : attempt.getAnswers()) {
                if (!answer.isCorrect()) {
                    Question question = answer.getQuestion();
                    results.add(Map.of(
                        "quizId", attempt.getQuiz().getId(),
                        "questionId", question.getId(),
                        "prompt", question.getPrompt(),
                        "selectedAnswer", answer.getSelectedAnswer(),
                        "correctAnswer", question.getCorrectAnswer(),
                        "explanation", question.getExplanation(),
                        "topic", question.getTopic()
                    ));
                }
            }
        }

        return ResponseEntity.ok(results);
    }

    @PostMapping("/review/{questionId}/flag")
    public ResponseEntity<Map<String, String>> flag(@AuthenticationPrincipal UserDetails userDetails,
                                                   @PathVariable Long questionId) {
        User user = userRepository.findByEmail(userDetails.getUsername()).orElseThrow();
        return ResponseEntity.ok(Map.of("message", "Question " + questionId + " flagged for review by " + user.getFullName()));
    }
}
