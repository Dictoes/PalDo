package com.paldo.backend.repository;

import com.paldo.backend.entity.TopicProgress;
import com.paldo.backend.entity.User;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;

public interface TopicProgressRepository extends JpaRepository<TopicProgress, Long> {
    List<TopicProgress> findByUser(User user);
}
