package com.paldo.backend.config;

import org.junit.jupiter.api.Test;
import org.springframework.security.core.userdetails.User;
import org.springframework.security.core.userdetails.UserDetails;

import java.lang.reflect.Field;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

class JwtServiceTest {

    @Test
    void generateTokenWorksWithShortSecrets() throws Exception {
        JwtService jwtService = new JwtService();

        Field secretField = JwtService.class.getDeclaredField("secretKey");
        secretField.setAccessible(true);
        secretField.set(jwtService, "short-secret");

        Field expirationField = JwtService.class.getDeclaredField("expirationMs");
        expirationField.setAccessible(true);
        expirationField.setLong(jwtService, 60_000L);

        UserDetails user = User.withUsername("student@example.com")
            .password("password123")
            .authorities("ROLE_STUDENT")
            .build();

        String token = jwtService.generateToken(user);

        assertNotNull(token);
        assertEquals("student@example.com", jwtService.extractUsername(token));
        assertTrue(jwtService.isTokenValid(token, user));
    }
}
