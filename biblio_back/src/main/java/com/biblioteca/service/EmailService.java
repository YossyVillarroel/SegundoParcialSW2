package com.biblioteca.service;

import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestTemplate;

import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.HashMap;
import java.util.Map;

/**
 * Servicio para enviar emails a través del microservicio de notificaciones
 */
@Service
@Slf4j
public class EmailService {

    @Value("${notificaciones.service.url:http://notificaciones-service:8001}")
    private String notificacionesServiceUrl;

    private final RestTemplate restTemplate;
    private final DateTimeFormatter formatter = DateTimeFormatter.ofPattern("dd/MM/yyyy HH:mm");

    public EmailService() {
        this.restTemplate = new RestTemplate();
    }

    /**
     * Envía email de confirmación de préstamo
     */
    public void enviarEmailPrestamo(String emailUsuario, String nombreUsuario, 
                                    String tituloLibro, LocalDateTime fechaPrestamo, 
                                    LocalDateTime fechaDevolucion) {
        try {
            String asunto = "📚 Confirmación de Préstamo - " + tituloLibro;
            String mensaje = generarMensajePrestamo(nombreUsuario, tituloLibro, 
                                                    fechaPrestamo, fechaDevolucion);
            
            enviarEmail(emailUsuario, asunto, mensaje);
            log.info("✅ Email de préstamo enviado a: {}", emailUsuario);
            
        } catch (Exception e) {
            log.error("❌ Error enviando email de préstamo: {}", e.getMessage());
            // No lanzamos excepción para no bloquear el préstamo
        }
    }

    /**
     * Envía email de actualización de préstamo
     */
    public void enviarEmailActualizacionPrestamo(String emailUsuario, String nombreUsuario,
                                                String tituloLibro, String estadoAnterior,
                                                String estadoNuevo, LocalDateTime fechaDevolucion) {
        try {
            String asunto = "🔄 Actualización de Préstamo - " + tituloLibro;
            String mensaje = generarMensajeActualizacion(nombreUsuario, tituloLibro,
                                                        estadoAnterior, estadoNuevo, fechaDevolucion);
            
            enviarEmail(emailUsuario, asunto, mensaje);
            log.info("✅ Email de actualización enviado a: {}", emailUsuario);
            
        } catch (Exception e) {
            log.error("❌ Error enviando email de actualización: {}", e.getMessage());
        }
    }

    /**
     * Envía email de devolución de préstamo
     */
    public void enviarEmailDevolucion(String emailUsuario, String nombreUsuario,
                                     String tituloLibro, LocalDateTime fechaDevolucion,
                                     Double multa) {
        try {
            String asunto = "✅ Devolución Registrada - " + tituloLibro;
            String mensaje = generarMensajeDevolucion(nombreUsuario, tituloLibro,
                                                     fechaDevolucion, multa);
            
            enviarEmail(emailUsuario, asunto, mensaje);
            log.info("✅ Email de devolución enviado a: {}", emailUsuario);
            
        } catch (Exception e) {
            log.error("❌ Error enviando email de devolución: {}", e.getMessage());
        }
    }

    /**
     * Método privado para enviar email al microservicio
     */
    private void enviarEmail(String destinatario, String asunto, String mensaje) {
        try {
            String url = notificacionesServiceUrl + "/api/email/enviar";
            
            HttpHeaders headers = new HttpHeaders();
            headers.setContentType(MediaType.APPLICATION_JSON);
            
            Map<String, String> emailData = new HashMap<>();
            emailData.put("destinatario", destinatario);
            emailData.put("asunto", asunto);
            emailData.put("mensaje", mensaje);
            
            HttpEntity<Map<String, String>> request = new HttpEntity<>(emailData, headers);
            
            ResponseEntity<String> response = restTemplate.postForEntity(url, request, String.class);
            
            if (response.getStatusCode().is2xxSuccessful()) {
                log.debug("Email enviado exitosamente a: {}", destinatario);
            } else {
                log.warn("Respuesta no exitosa del servicio de email: {}", response.getStatusCode());
            }
            
        } catch (Exception e) {
            log.error("Error al comunicarse con el servicio de notificaciones: {}", e.getMessage());
            throw new RuntimeException("No se pudo enviar el email", e);
        }
    }

    /**
     * Genera HTML para email de préstamo
     */
    private String generarMensajePrestamo(String nombreUsuario, String tituloLibro,
                                         LocalDateTime fechaPrestamo, LocalDateTime fechaDevolucion) {
        return String.format("""
            <h2>¡Préstamo Confirmado!</h2>
            <p>Estimado/a <strong>%s</strong>,</p>
            <p>Se ha registrado exitosamente el préstamo del siguiente libro:</p>
            <div style="background: #f0f8ff; padding: 15px; border-left: 4px solid #667eea; margin: 20px 0;">
                <h3 style="margin-top: 0;">📖 %s</h3>
                <ul style="list-style: none; padding: 0;">
                    <li>📅 <strong>Fecha de préstamo:</strong> %s</li>
                    <li>⏰ <strong>Fecha de devolución:</strong> %s</li>
                    <li>⚠️ <strong>Importante:</strong> Recuerda devolver el libro a tiempo para evitar multas</li>
                </ul>
            </div>
            <p>Gracias por usar nuestro sistema de biblioteca.</p>
            <p><small>Este es un mensaje automático, por favor no responder.</small></p>
            """,
            nombreUsuario,
            tituloLibro,
            fechaPrestamo.format(formatter),
            fechaDevolucion.format(formatter)
        );
    }

    /**
     * Genera HTML para email de actualización
     */
    private String generarMensajeActualizacion(String nombreUsuario, String tituloLibro,
                                              String estadoAnterior, String estadoNuevo,
                                              LocalDateTime fechaDevolucion) {
        return String.format("""
            <h2>Actualización de Préstamo</h2>
            <p>Estimado/a <strong>%s</strong>,</p>
            <p>Se ha actualizado el estado de tu préstamo:</p>
            <div style="background: #fff3cd; padding: 15px; border-left: 4px solid #ffc107; margin: 20px 0;">
                <h3 style="margin-top: 0;">📖 %s</h3>
                <ul style="list-style: none; padding: 0;">
                    <li>🔄 <strong>Estado anterior:</strong> %s</li>
                    <li>✅ <strong>Estado nuevo:</strong> %s</li>
                    <li>📅 <strong>Fecha de devolución:</strong> %s</li>
                </ul>
            </div>
            <p>Si tienes alguna duda, por favor contacta con la biblioteca.</p>
            """,
            nombreUsuario,
            tituloLibro,
            estadoAnterior,
            estadoNuevo,
            fechaDevolucion.format(formatter)
        );
    }

    /**
     * Genera HTML para email de devolución
     */
    private String generarMensajeDevolucion(String nombreUsuario, String tituloLibro,
                                           LocalDateTime fechaDevolucion, Double multa) {
        String multaInfo = (multa != null && multa > 0) 
            ? String.format("<li>💰 <strong>Multa:</strong> Bs. %.2f (por devolución tardía)</li>", multa)
            : "<li>✅ <strong>Sin multa</strong> - Devolución a tiempo</li>";
            
        return String.format("""
            <h2>Devolución Registrada</h2>
            <p>Estimado/a <strong>%s</strong>,</p>
            <p>Se ha registrado la devolución del siguiente libro:</p>
            <div style="background: #d4edda; padding: 15px; border-left: 4px solid #28a745; margin: 20px 0;">
                <h3 style="margin-top: 0;">📖 %s</h3>
                <ul style="list-style: none; padding: 0;">
                    <li>📅 <strong>Fecha de devolución:</strong> %s</li>
                    %s
                </ul>
            </div>
            <p>Gracias por devolver el libro. ¡Esperamos verte pronto!</p>
            """,
            nombreUsuario,
            tituloLibro,
            fechaDevolucion.format(formatter),
            multaInfo
        );
    }
}
