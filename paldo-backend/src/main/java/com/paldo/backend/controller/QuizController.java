package com.paldo.backend.controller;

import com.paldo.backend.entity.*;
import com.paldo.backend.repository.*;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.web.bind.annotation.*;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api")
public class QuizController {
    private final UserRepository userRepository;
    private final QuizRepository quizRepository;
    private final QuizAttemptRepository quizAttemptRepository;

    public QuizController(UserRepository userRepository,
                         QuizRepository quizRepository,
                         QuizAttemptRepository quizAttemptRepository) {
        this.userRepository = userRepository;
        this.quizRepository = quizRepository;
        this.quizAttemptRepository = quizAttemptRepository;
    }

    @PostMapping("/quizzes/{id}/attempts")
    public ResponseEntity<Map<String, Object>> startAttempt(@AuthenticationPrincipal UserDetails userDetails,
                                                          @PathVariable Long id) {
        User user = userRepository.findByEmail(userDetails.getUsername()).orElseThrow();
        Quiz quiz = quizRepository.findById(id).orElseThrow();
        QuizAttempt attempt = new QuizAttempt();
        attempt.setUser(user);
        attempt.setQuiz(quiz);
        attempt.setTotalQuestions(quiz.getQuestions().size());
        attempt.setCompleted(false);
        quizAttemptRepository.save(attempt);
        return ResponseEntity.ok(Map.of("attemptId", attempt.getId(), "quizId", quiz.getId(), "questions", quiz.getQuestions()));
    }

    @PostMapping("/attempts/{id}/submit")
    public ResponseEntity<Map<String, Object>> submitAttempt(@AuthenticationPrincipal UserDetails userDetails,
                                                            @PathVariable Long id,
                                                            @RequestBody List<Map<String, String>> answers) {
        User user = userRepository.findByEmail(userDetails.getUsername()).orElseThrow();
        QuizAttempt attempt = quizAttemptRepository.findById(id).orElseThrow();
        if (!attempt.getUser().getId().equals(user.getId())) {
            throw new SecurityException("You cannot submit another student's attempt");
        }

        int score = 0;
        List<StudentAnswer> studentAnswers = new ArrayList<>();
        for (Map<String, String> answer : answers) {
            Long questionId = Long.valueOf(answer.get("questionId"));
            Question question = attempt.getQuiz().getQuestions().stream()
                .filter(q -> q.getId().equals(questionId))
                .findFirst()
                .orElseThrow();

            String selectedAnswer = answer.get("selectedAnswer");
            boolean correct = question.getCorrectAnswer().equals(selectedAnswer);
            if (correct) score++;

            StudentAnswer studentAnswer = new StudentAnswer();
            studentAnswer.setAttempt(attempt);
            studentAnswer.setQuestion(question);
            studentAnswer.setSelectedAnswer(selectedAnswer);
            studentAnswer.setCorrect(correct);
            studentAnswer.setExplanation(question.getExplanation());
            studentAnswers.add(studentAnswer);
        }

        attempt.setAnswers(studentAnswers);
        attempt.setScore(score);
        attempt.setTotalQuestions(attempt.getQuiz().getQuestions().size());
        attempt.setCompleted(true);
        attempt.setCompletedAt(LocalDateTime.now());
        quizAttemptRepository.save(attempt);

        return ResponseEntity.ok(Map.of(
            "attemptId", attempt.getId(),
            "score", score,
            "totalQuestions", attempt.getQuiz().getQuestions().size(),
            "percent", Math.round((score * 100.0) / Math.max(1, attempt.getQuiz().getQuestions().size())),
            "answers", studentAnswers
        ));
    }

    @GetMapping("/attempts/{id}/results")
    public ResponseEntity<Map<String, Object>> getResults(@AuthenticationPrincipal UserDetails userDetails, @PathVariable Long id) {
        User user = userRepository.findByEmail(userDetails.getUsername()).orElseThrow();
        QuizAttempt attempt = quizAttemptRepository.findById(id).orElseThrow();
        if (!attempt.getUser().getId().equals(user.getId())) {
            throw new SecurityException("You cannot view another student's results");
        }
        return ResponseEntity.ok(Map.of("attempt", attempt, "score", attempt.getScore(), "totalQuestions", attempt.getTotalQuestions()));
    }

    @GetMapping("/attempts/history")
    public ResponseEntity<List<QuizAttempt>> getHistory(@AuthenticationPrincipal UserDetails userDetails) {
        User user = userRepository.findByEmail(userDetails.getUsername()).orElseThrow();
        return ResponseEntity.ok(quizAttemptRepository.findByUserOrderByStartedAtDesc(user));
    }
}
