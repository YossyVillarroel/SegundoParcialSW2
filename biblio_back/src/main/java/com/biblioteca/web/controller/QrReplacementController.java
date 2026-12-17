package com.biblioteca.web.controller;

import com.biblioteca.domain.service.QrReplacementParticipant;
import java.util.UUID;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import org.springframework.context.annotation.Profile;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.AccessDeniedException;
import java.util.Map;

@RestController
@Profile("postgres-test & keycloak")
@RequestMapping("/api/qr-replacements")
@PreAuthorize("hasRole('ADMINISTRADOR')")
public class QrReplacementController {
    private final QrReplacementParticipant participant;
    public QrReplacementController(QrReplacementParticipant participant) { this.participant = participant; }
    public record Input(@NotNull @Positive Long miembroId) {}
    @ExceptionHandler(ResponseStatusException.class)
    public ResponseEntity<Map<String,String>> statusError(ResponseStatusException exception) {
        return ResponseEntity.status(exception.getStatusCode()).body(Map.of("error", "Operacion de SAGA no disponible para ese estado o miembro"));
    }
    @ExceptionHandler(AccessDeniedException.class)
    public ResponseEntity<Map<String,String>> denied(AccessDeniedException exception) {
        return ResponseEntity.status(403).body(Map.of("error", "Se requiere ADMINISTRADOR"));
    }
    @GetMapping("/{sagaId}")
    public QrReplacementParticipant.State status(@PathVariable UUID sagaId) { return participant.status(sagaId); }
    @PutMapping("/{sagaId}")
    public QrReplacementParticipant.State prepare(@PathVariable UUID sagaId, @Valid @RequestBody Input input) { return participant.prepare(sagaId, input.miembroId()); }
    @PostMapping("/{sagaId}/cancel")
    public QrReplacementParticipant.State cancel(@PathVariable UUID sagaId, @Valid @RequestBody Input input) { return participant.cancel(sagaId, input.miembroId()); }
    @PostMapping("/{sagaId}/confirm")
    public QrReplacementParticipant.State confirm(@PathVariable UUID sagaId, @Valid @RequestBody Input input) { return participant.confirm(sagaId, input.miembroId()); }
}
