package com.biblioteca.config;

import com.biblioteca.auth.controller.AuthController;
import com.biblioteca.auth.filter.JwtAuthenticationFilter;
import com.biblioteca.auth.service.AuthService;
import com.biblioteca.auth.service.UserDetailsServiceImpl;
import com.biblioteca.web.controller.HealthController;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(controllers = {AuthController.class, HealthController.class})
@Import(SecurityConfig.class)
@TestPropertySource(properties = {
    "biblioteca.security.mode=keycloak",
    "biblioteca.security.audience=biblioteca-backend",
    "biblioteca.cors.allowed-origins=http://localhost:4200,http://localhost:9000"
})
class SecurityConfigTest {

    @Autowired
    private MockMvc mockMvc;

    @MockBean
    private JwtDecoder jwtDecoder;

    @MockBean
    private UserDetailsServiceImpl userDetailsService;

    @MockBean
    private JwtAuthenticationFilter jwtAuthenticationFilter;

    @MockBean
    private AuthService authService;

    @Test
    void graphqlSinTokenResponde401() throws Exception {
        mockMvc.perform(post("/graphql")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"query\":\"{ miembros { id } }\"}"))
            .andExpect(status().isUnauthorized());
    }

    @Test
    void authValidateSinTokenResponde401() throws Exception {
        mockMvc.perform(get("/api/auth/validate"))
            .andExpect(status().isUnauthorized());
    }

    @Test
    void healthEsPublicoYResponde200() throws Exception {
        mockMvc.perform(get("/health"))
            .andExpect(status().isOk());
    }
}
