package com.biblioteca.config;

import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;
import org.springframework.core.convert.converter.Converter;
import org.springframework.security.authentication.AbstractAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;

public class KeycloakJwtAuthenticationConverter implements Converter<Jwt, AbstractAuthenticationToken> {
    @Override
    public AbstractAuthenticationToken convert(Jwt jwt) {
        Map<String, Object> realm = jwt.getClaimAsMap("realm_access");
        Object roles = realm == null ? null : realm.get("roles");
        Collection<?> values = roles instanceof Collection<?> ? (Collection<?>) roles : List.of();
        var authorities = values.stream().filter(String.class::isInstance)
            .map(String.class::cast).map(role -> new SimpleGrantedAuthority("ROLE_" + role))
            .collect(Collectors.toList());
        return new JwtAuthenticationToken(jwt, authorities);
    }
}
