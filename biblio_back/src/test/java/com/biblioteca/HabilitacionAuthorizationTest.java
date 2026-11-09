package com.biblioteca;

import com.biblioteca.config.HabilitacionAuthorization;
import com.biblioteca.config.KeycloakJwtAuthenticationConverter;
import org.junit.jupiter.api.Test;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.oauth2.jwt.Jwt;
import java.util.List;
import java.util.Map;
import static org.assertj.core.api.Assertions.assertThat;

class HabilitacionAuthorizationTest {
    private Jwt token(String role) {
        return Jwt.withTokenValue("fixture-not-a-real-token").header("alg", "RS256")
            .subject("fixture").claim("realm_access", Map.of("roles", List.of(role))).build();
    }

    @Test
    void keycloakSoloAceptaAdministradorYRechazaAutenticacionAnterior() {
        var policy = new HabilitacionAuthorization("keycloak");
        var converter = new KeycloakJwtAuthenticationConverter();
        assertThat(policy.permitida(converter.convert(token("ADMINISTRADOR")))).isTrue();
        assertThat(policy.permitida(converter.convert(token("OPERADOR")))).isFalse();
        assertThat(policy.permitida(null)).isFalse();
        var legacy = new UsernamePasswordAuthenticationToken("fixture", null,
            List.of(new SimpleGrantedAuthority("ROLE_ADMINISTRADOR")));
        assertThat(policy.permitida(legacy)).isFalse();
        assertThat(new HabilitacionAuthorization("legacy").permitida(legacy)).isTrue();
        assertThat(new HabilitacionAuthorization("unknown").permitida(legacy)).isFalse();
    }
}
