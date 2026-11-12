package com.paldo.backend.repository;

import com.paldo.backend.entity.GeneratedSummary;
import com.paldo.backend.entity.User;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;

public interface GeneratedSummaryRepository extends JpaRepository<GeneratedSummary, Long> {
    List<GeneratedSummary> findByOwner(User owner);
}
