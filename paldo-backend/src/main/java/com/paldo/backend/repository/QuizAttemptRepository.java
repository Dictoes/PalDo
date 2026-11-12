package com.paldo.backend.repository;

import com.paldo.backend.entity.QuizAttempt;
import com.paldo.backend.entity.User;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;

public interface QuizAttemptRepository extends JpaRepository<QuizAttempt, Long> {
    List<QuizAttempt> findByUserOrderByStartedAtDesc(User user);
}
