package com.paldo.backend.repository;

import com.paldo.backend.entity.LearningActivity;
import com.paldo.backend.entity.User;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;

public interface LearningActivityRepository extends JpaRepository<LearningActivity, Long> {
    List<LearningActivity> findByUserOrderByCreatedAtDesc(User user);
}
