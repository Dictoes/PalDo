package com.paldo.backend.repository;

import com.paldo.backend.entity.FlashcardSet;
import com.paldo.backend.entity.User;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;

public interface FlashcardSetRepository extends JpaRepository<FlashcardSet, Long> {
    List<FlashcardSet> findByOwner(User owner);
}
