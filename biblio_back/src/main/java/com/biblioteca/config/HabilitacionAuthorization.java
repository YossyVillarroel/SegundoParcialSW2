package com.biblioteca.config;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;
import org.springframework.stereotype.Component;

@Component("habilitacionAuthorization")
public class HabilitacionAuthorization {
    private final String mode;

    public HabilitacionAuthorization(@Value("${biblioteca.security.mode:keycloak}") String mode) {
        this.mode = mode;
    }

    public boolean permitida(Authentication authentication) {
        if (authentication == null || !authentication.isAuthenticated()) return false;
        if ("keycloak".equals(mode)) {
            return authentication instanceof JwtAuthenticationToken && authentication.getAuthorities().stream()
                .anyMatch(a -> "ROLE_ADMINISTRADOR".equals(a.getAuthority()));
        }
        return "legacy".equals(mode) && authentication instanceof UsernamePasswordAuthenticationToken;
    }
}
