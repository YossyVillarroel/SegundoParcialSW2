package com.biblioteca.domain.service;

import com.biblioteca.domain.model.Prestamo;
import com.biblioteca.domain.model.Libro;
import com.biblioteca.domain.model.Miembro;
import com.biblioteca.domain.repository.PrestamoRepository;
import com.biblioteca.domain.repository.LibroRepository;
import com.biblioteca.domain.repository.MiembroRepository;
import com.biblioteca.web.dto.PrestamoRequestDTO;
import com.biblioteca.web.dto.PrestamoResponseDTO;
import com.biblioteca.exception.EntityNotFoundException;
import com.biblioteca.service.EmailService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.time.LocalDateTime;
import java.util.List;
import java.util.stream.Collectors;

/**
 * Servicio de negocio para Prestamo
 * Generado automáticamente desde diagrama UML
 */
@Service
@RequiredArgsConstructor
@Slf4j
@Transactional
public class PrestamoService {

    private final PrestamoRepository prestamoRepository;
    private final LibroRepository libroRepository;
    private final MiembroRepository miembroRepository;
    private final EmailService emailService;

    /**
     * Crear nueva entidad Prestamo
     */
    public PrestamoResponseDTO create(PrestamoRequestDTO requestDTO) {
        log.info("Creando nueva entidad Prestamo: {}", requestDTO);

        Prestamo entity = new Prestamo();
        mapRequestToEntity(requestDTO, entity);

        Prestamo savedEntity = prestamoRepository.save(entity);

        log.info("Entidad Prestamo creada con ID: {}", savedEntity.getId());
        
        // Enviar email de confirmación al usuario
        try {
            if (savedEntity.getMiembro() != null && savedEntity.getMiembro().getUsuario() != null) {
                String emailUsuario = savedEntity.getMiembro().getUsuario().getEmail();
                String nombreUsuario = savedEntity.getMiembro().getNombre() + " " + savedEntity.getMiembro().getApellido();
                String tituloLibro = savedEntity.getLibro() != null ? savedEntity.getLibro().getTitulo() : "Libro";
                
                emailService.enviarEmailPrestamo(
                    emailUsuario,
                    nombreUsuario,
                    tituloLibro,
                    savedEntity.getFechaPrestamo(),
                    savedEntity.getFechaDevolucionEsperada()
                );
            }
        } catch (Exception e) {
            log.warn("No se pudo enviar email de préstamo: {}", e.getMessage());
            // No lanzamos excepción para no bloquear la creación del préstamo
        }
        
        return mapEntityToResponse(savedEntity);
    }

    /**
     * Obtener entidad por ID
     */
    @Transactional(readOnly = true)
    public PrestamoResponseDTO findById(Long id) {
        log.debug("Buscando Prestamo con ID: {}", id);

        Prestamo entity = prestamoRepository.findById(id)
            .orElseThrow(() -> EntityNotFoundException.notFound("Prestamo", id));

        return mapEntityToResponse(entity);
    }

    /**
     * Obtener todas las entidades
     */
    @Transactional(readOnly = true)
    public List<PrestamoResponseDTO> findAll() {
        log.debug("Obteniendo todas las entidades Prestamo");

        return prestamoRepository.findByOrderByCreatedAtDesc()
            .stream()
            .map(this::mapEntityToResponse)
            .collect(Collectors.toList());
    }

    /**
     * Actualizar entidad existente
     */
    public PrestamoResponseDTO update(Long id, PrestamoRequestDTO requestDTO) {
        log.info("Actualizando Prestamo con ID: {}", id);

        Prestamo entity = prestamoRepository.findById(id)
            .orElseThrow(() -> EntityNotFoundException.notFound("Prestamo", id));

        // Guardar estado anterior para el email
        Boolean estadoAnterior = entity.getEstado();
        LocalDateTime fechaDevolucionRealAnterior = entity.getFechaDevolucionReal();
        
        mapRequestToEntity(requestDTO, entity);
        Prestamo updatedEntity = prestamoRepository.save(entity);

        log.info("Entidad Prestamo actualizada: {}", updatedEntity.getId());
        
        // Enviar email de actualización
        try {
            if (updatedEntity.getMiembro() != null && updatedEntity.getMiembro().getUsuario() != null) {
                String emailUsuario = updatedEntity.getMiembro().getUsuario().getEmail();
                String nombreUsuario = updatedEntity.getMiembro().getNombre() + " " + updatedEntity.getMiembro().getApellido();
                String tituloLibro = updatedEntity.getLibro() != null ? updatedEntity.getLibro().getTitulo() : "Libro";
                
                // Si se registró la devolución (fechaDevolucionReal cambió de null a algún valor)
                if (fechaDevolucionRealAnterior == null && updatedEntity.getFechaDevolucionReal() != null) {
                    emailService.enviarEmailDevolucion(
                        emailUsuario,
                        nombreUsuario,
                        tituloLibro,
                        updatedEntity.getFechaDevolucionReal(),
                        updatedEntity.getMulta()
                    );
                } else {
                    // Email de actualización general
                    String estadoAnt = estadoAnterior ? "Activo" : "Inactivo";
                    String estadoNuevo = updatedEntity.getEstado() ? "Activo" : "Inactivo";
                    
                    emailService.enviarEmailActualizacionPrestamo(
                        emailUsuario,
                        nombreUsuario,
                        tituloLibro,
                        estadoAnt,
                        estadoNuevo,
                        updatedEntity.getFechaDevolucionEsperada()
                    );
                }
            }
        } catch (Exception e) {
            log.warn("No se pudo enviar email de actualización: {}", e.getMessage());
        }
        
        return mapEntityToResponse(updatedEntity);
    }

    /**
     * Eliminar entidad (soft delete)
     */
    public void delete(Long id) {
        log.info("Eliminando Prestamo con ID: {}", id);

        Prestamo entity = prestamoRepository.findById(id)
            .orElseThrow(() -> EntityNotFoundException.notFound("Prestamo", id));

        // Implementar soft delete si es necesario
        prestamoRepository.delete(entity);

        log.info("Entidad Prestamo eliminada: {}", id);
    }

    // ==================== MÉTODOS DE MAPEO ====================

    private void mapRequestToEntity(PrestamoRequestDTO requestDTO, Prestamo entity) {
        // TODO: Implementar mapeo específico de campos
        // Ejemplo básico:
                if (requestDTO.getFechaPrestamo() != null) {
            entity.setFechaPrestamo(requestDTO.getFechaPrestamo());
        }
        if (requestDTO.getFechaDevolucionEsperada() != null) {
            entity.setFechaDevolucionEsperada(requestDTO.getFechaDevolucionEsperada());
        }
        if (requestDTO.getFechaDevolucionReal() != null) {
            entity.setFechaDevolucionReal(requestDTO.getFechaDevolucionReal());
        }
        if (requestDTO.getEstado() != null) {
            entity.setEstado(requestDTO.getEstado());
        }
        if (requestDTO.getMulta() != null) {
            entity.setMulta(requestDTO.getMulta());
        }
        
        // Mapear relaciones
        if (requestDTO.getLibroId() != null) {
            Libro libro = libroRepository.findById(requestDTO.getLibroId())
                .orElseThrow(() -> EntityNotFoundException.notFound("Libro", requestDTO.getLibroId()));
            entity.setLibro(libro);
        }
        
        if (requestDTO.getMiembroId() != null) {
            Miembro miembro = miembroRepository.findById(requestDTO.getMiembroId())
                .orElseThrow(() -> EntityNotFoundException.notFound("Miembro", requestDTO.getMiembroId()));
            entity.setMiembro(miembro);
        }
    }

    private PrestamoResponseDTO mapEntityToResponse(Prestamo entity) {
        PrestamoResponseDTO responseDTO = new PrestamoResponseDTO();
        responseDTO.setId(entity.getId());
        responseDTO.setCreatedAt(entity.getCreatedAt());
        responseDTO.setUpdatedAt(entity.getUpdatedAt());

        // TODO: Implementar mapeo específico de campos
        // Ejemplo básico:
                responseDTO.setFechaPrestamo(entity.getFechaPrestamo());
        responseDTO.setFechaDevolucionEsperada(entity.getFechaDevolucionEsperada());
        responseDTO.setFechaDevolucionReal(entity.getFechaDevolucionReal());
        responseDTO.setEstado(entity.getEstado());
        responseDTO.setMulta(entity.getMulta());
        
        // Mapear IDs de las entidades relacionadas
        if (entity.getLibro() != null) {
            responseDTO.setLibroId(entity.getLibro().getId());
        }
        if (entity.getMiembro() != null) {
            responseDTO.setMiembroId(entity.getMiembro().getId());
        }

        return responseDTO;
    }
}