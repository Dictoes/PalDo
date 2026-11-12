package com.paldo.backend.repository;

import com.paldo.backend.entity.Quiz;
import com.paldo.backend.entity.User;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;

public interface QuizRepository extends JpaRepository<Quiz, Long> {
    List<Quiz> findByOwner(User owner);
}
