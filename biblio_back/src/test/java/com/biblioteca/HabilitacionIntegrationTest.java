package com.biblioteca;

import com.biblioteca.config.JwtUtil;
import com.biblioteca.domain.model.Miembro;
import com.biblioteca.domain.model.Usuario;
import com.biblioteca.domain.repository.MiembroRepository;
import com.biblioteca.domain.repository.UsuarioRepository;
import com.biblioteca.domain.repository.AccesoBibliotecaRepository;
import com.fasterxml.jackson.databind.JsonNode;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.http.*;
import org.springframework.security.core.userdetails.User;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import java.time.LocalDateTime;
import java.util.Base64;
import java.util.Map;
import java.security.SecureRandom;
import static org.assertj.core.api.Assertions.assertThat;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, properties = {
    "spring.datasource.url=jdbc:h2:mem:habilitacion;MODE=MySQL;DB_CLOSE_DELAY=-1",
    "spring.datasource.driver-class-name=org.h2.Driver",
    "spring.datasource.username=sa", "spring.datasource.password=",
    "spring.jpa.database-platform=org.hibernate.dialect.H2Dialect",
    "spring.jpa.hibernate.ddl-auto=create-drop", "spring.sql.init.mode=never",
    "logging.level.com.biblioteca=WARN", "spring.jpa.show-sql=false",
    "logging.level.org.hibernate.SQL=OFF", "logging.level.org.hibernate.orm.jdbc.bind=OFF"
})
@ActiveProfiles("test")
class HabilitacionIntegrationTest {
    @Autowired TestRestTemplate http;
    @Autowired MiembroRepository miembros;
    @Autowired UsuarioRepository usuarios;
    @Autowired AccesoBibliotecaRepository visitas;
    @Autowired JwtUtil jwt;

    @DynamicPropertySource
    static void secret(DynamicPropertyRegistry registry) {
        byte[] bytes = new byte[32];
        new SecureRandom().nextBytes(bytes);
        String secret = Base64.getEncoder().encodeToString(bytes);
        registry.add("jwt.secret", () -> secret);
    }

    JsonNode graphql(String query, String token) {
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_JSON);
        if (token != null) headers.setBearerAuth(token);
        return http.postForObject("/graphql", new HttpEntity<>(Map.of("query", query), headers), JsonNode.class);
    }

    @Test
    void jwtPersistenciaIngresoYEgreso() {
        Usuario cuenta = new Usuario();
        cuenta.setEmail("habilitacion@example.invalid");
        cuenta.setPassword("not-a-login-password");
        Miembro miembro = new Miembro();
        miembro.setNombre("Prueba"); miembro.setApellido("Habilitacion");
        miembro.setDireccion("Demostracion"); miembro.setTelefono("0000000");
        miembro.setFechaRegistro(LocalDateTime.now()); miembro.setUsuario(cuenta);
        miembro = miembros.saveAndFlush(miembro);
        Long id = miembro.getId();
        assertThat(miembro.isHabilitado()).isFalse();
        String token = jwt.generateToken(User.withUsername(cuenta.getEmail()).password("unused").authorities("USER").build());
        String habilitar = "mutation { cambiarHabilitacionMiembro(id: " + id + ", habilitado: true) { id habilitado } }";
        assertThat(graphql(habilitar, null).has("errors")).isTrue();
        assertThat(miembros.findById(id).orElseThrow().isHabilitado()).isFalse();
        String ingreso = "mutation { registrarIngreso(miembroId: " + id + ", codigoQr: \"PRUEBA\") { exitoso mensaje } }";
        long antes = visitas.count();
        assertThat(graphql(ingreso, token).at("/data/registrarIngreso/exitoso").asBoolean()).isFalse();
        assertThat(visitas.count()).isEqualTo(antes);
        assertThat(graphql(habilitar, token).at("/data/cambiarHabilitacionMiembro/habilitado").asBoolean()).isTrue();
        assertThat(miembros.findById(id).orElseThrow().isHabilitado()).isTrue();
        // Nueva peticion: equivalente a recargar Angular, sin reutilizar cache.
        assertThat(graphql("{ miembro(id: " + id + ") { habilitado } }", token).at("/data/miembro/habilitado").asBoolean()).isTrue();
        assertThat(graphql(ingreso, token).at("/data/registrarIngreso/exitoso").asBoolean()).isTrue();
        assertThat(visitas.count()).isEqualTo(antes + 1);
        graphql(habilitar.replace("true", "false"), token);
        assertThat(miembros.findById(id).orElseThrow().isHabilitado()).isFalse();
        String egreso = "mutation { registrarEgreso(miembroId: " + id + ", codigoQr: \"PRUEBA\") { exitoso } }";
        assertThat(graphql(egreso, token).at("/data/registrarEgreso/exitoso").asBoolean()).isTrue();
    }
}
