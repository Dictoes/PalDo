package com.paldo.backend.repository;

import com.paldo.backend.entity.StudyRecommendation;
import com.paldo.backend.entity.User;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;

public interface StudyRecommendationRepository extends JpaRepository<StudyRecommendation, Long> {
    List<StudyRecommendation> findByUserOrderByCreatedAtDesc(User user);
}
