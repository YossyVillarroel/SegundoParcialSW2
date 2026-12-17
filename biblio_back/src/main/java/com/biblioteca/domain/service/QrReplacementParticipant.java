package com.biblioteca.domain.service;

import java.util.UUID;
import org.springframework.context.annotation.Profile;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.http.HttpStatus;

@Service
@Profile("postgres-test & keycloak")
public class QrReplacementParticipant {
    private final JdbcTemplate jdbc;
    public QrReplacementParticipant(JdbcTemplate jdbc) { this.jdbc = jdbc; }
    public record State(UUID sagaId, Long miembroId, String estado) {}

    @Transactional(readOnly = true)
    public State status(UUID id) { return find(id, false); }

    private State find(UUID id, boolean lock) {
        return jdbc.query("SELECT saga_id, miembro_id, estado FROM qr_reemplazo_saga WHERE saga_id = ?" +
            (lock ? " FOR UPDATE" : ""), (rs, row) -> new State(rs.getObject(1, UUID.class), rs.getLong(2), rs.getString(3)), id)
            .stream().findFirst().orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
    }
    private State ensure(UUID id, Long member, String initialState) {
        if (!Boolean.TRUE.equals(jdbc.queryForObject("SELECT EXISTS(SELECT 1 FROM miembro WHERE id = ?)", Boolean.class, member)))
            throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        jdbc.update("INSERT INTO qr_reemplazo_saga(saga_id,miembro_id,estado) VALUES (?,?,?) ON CONFLICT (saga_id) DO NOTHING", id, member, initialState);
        State saved = find(id, true);
        if (!saved.miembroId().equals(member)) throw new ResponseStatusException(HttpStatus.CONFLICT);
        return saved;
    }
    @Transactional
    public State prepare(UUID id, Long member) {
        State saved = ensure(id, member, "PENDING");
        if (saved.estado().equals("CANCELLED")) throw new ResponseStatusException(HttpStatus.CONFLICT);
        return saved;
    }
    @Transactional
    public State cancel(UUID id, Long member) {
        // Tombstone si llega antes de prepare: impide un registro tardio tras cancelar.
        State saved = ensure(id, member, "CANCELLED");
        if (saved.estado().equals("CONFIRMED")) throw new ResponseStatusException(HttpStatus.CONFLICT);
        jdbc.update("UPDATE qr_reemplazo_saga SET estado='CANCELLED',updated_at=CURRENT_TIMESTAMP WHERE saga_id=? AND estado='PENDING'", id);
        return find(id, false);
    }
    @Transactional
    public State confirm(UUID id, Long member) {
        State saved = find(id, true);
        if (!saved.miembroId().equals(member) || saved.estado().equals("CANCELLED")) throw new ResponseStatusException(HttpStatus.CONFLICT);
        jdbc.update("UPDATE qr_reemplazo_saga SET estado='CONFIRMED',updated_at=CURRENT_TIMESTAMP WHERE saga_id=? AND estado='PENDING'", id);
        return find(id, false);
    }
}
