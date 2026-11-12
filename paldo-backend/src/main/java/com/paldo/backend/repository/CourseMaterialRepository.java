package com.paldo.backend.repository;

import com.paldo.backend.entity.CourseMaterial;
import com.paldo.backend.entity.User;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;

public interface CourseMaterialRepository extends JpaRepository<CourseMaterial, Long> {
    List<CourseMaterial> findByOwner(User owner);
}
