const axios = require('axios');

class AgenteService {
    constructor() {
        this.graphqlUrl = process.env.BIBLIO_BACK_URL || 'http://biblio-back:8080';
        this.graphqlEndpoint = `${this.graphqlUrl}/graphql`;
        this.biblioKPIsUrl = process.env.BIBLIO_KPIs_URL || 'http://biblio-kpis:8000';
        this.agentName = process.env.AGENT_NAME || 'BiblioBot';
    }

    async procesarConsulta(mensaje, usuario, canal = 'whatsapp') {
        console.log(`🤖 Procesando consulta de ${usuario} (${canal}): ${mensaje}`);

        // Detectar intención
        const intencion = this.detectarIntencion(mensaje);

        let respuesta;

        try {
            switch (intencion.tipo) {
                case 'consulta_libro':
                    respuesta = await this.consultarLibro(intencion.parametros);
                    break;

                case 'historial_accesos':
                    respuesta = await this.consultarHistorialAccesos(usuario);
                    break;

                case 'prestamos_activos':
                    respuesta = await this.consultarPrestamosActivos(usuario);
                    break;

                case 'horario':
                    respuesta = this.responderHorario();
                    break;

                case 'ayuda':
                    respuesta = this.responderAyuda();
                    break;

                default:
                    respuesta = this.respuestaGenerica();
            }

            // Guardar interacción en log
            await this.guardarInteraccion(usuario, mensaje, respuesta, canal);

            return {
                mensaje: respuesta,
                intencion: intencion.tipo,
                confianza: intencion.confianza,
                timestamp: new Date().toISOString()
            };

        } catch (error) {
            console.error('Error procesando consulta:', error);
            return {
                mensaje: 'Lo siento, ocurrió un error procesando tu consulta. Por favor intenta de nuevo más tarde.',
                intencion: 'error',
                error: error.message
            };
        }
    }

    detectarIntencion(mensaje) {
        const mensajeLower = mensaje.toLowerCase();

        // Patrones de intención
        const patrones = {
            consulta_libro: [
                'libro', 'buscar', 'disponible', 'autor', 'título', 'categoria',
                'tengo', 'hay', 'existe', 'encontrar', 'busco'
            ],
            historial_accesos: [
                'historial', 'accesos', 'visitas', 'cuando', 'asistencia',
                'ingreso', 'entrada', 'salida', 'permanencia'
            ],
            prestamos_activos: [
                'prestamo', 'prestado', 'devolución', 'devolver', 'tengo prestado',
                'mis libros', 'libros prestados'
            ],
            horario: [
                'horario', 'hora', 'abierto', 'cerrado', 'atiende', 'abre', 'cierra'
            ],
            ayuda: [
                'ayuda', 'help', 'que puedes', 'comandos', 'opciones', 'como'
            ]
        };

        let mejorCoincidencia = { tipo: 'general', confianza: 0.3, parametros: {} };

        for (const [tipo, palabrasClave] of Object.entries(patrones)) {
            const coincidencias = palabrasClave.filter(palabra =>
                mensajeLower.includes(palabra)
            ).length;

            const confianza = Math.min(0.95, 0.5 + (coincidencias * 0.15));

            if (coincidencias > 0 && confianza > mejorCoincidencia.confianza) {
                mejorCoincidencia = {
                    tipo,
                    confianza,
                    parametros: this.extraerParametros(tipo, mensaje)
                };
            }
        }

        return mejorCoincidencia;
    }

    extraerParametros(tipo, mensaje) {
        const parametros = {};

        if (tipo === 'consulta_libro') {
            // Intentar extraer título o autor
            const palabras = mensaje.split(' ');
            parametros.busqueda = palabras.slice(1).join(' '); // Todo después de la primera palabra
        }

        return parametros;
    }

    async consultarLibro(parametros) {
        try {
            // Query GraphQL para obtener libros
            const query = `
                query {
                    libros {
                        id
                        titulo
                        autor
                        categoria
                        disponible
                    }
                }
            `;

            const response = await axios.post(this.graphqlEndpoint, {
                query: query
            }, {
                headers: { 'Content-Type': 'application/json' },
                timeout: 15000  // Aumentado a 15 segundos para la primera consulta
            });

            if (response.data.errors) {
                console.error('GraphQL errors:', response.data.errors);
                return '❌ Error consultando libros. Por favor intenta más tarde.';
            }

            const libros = response.data.data.libros;

            if (!parametros.busqueda) {
                return `📚 Tenemos ${libros.length} libros en total. ¿Qué libro específico buscas?`;
            }

            // Buscar por título o autor
            const busqueda = parametros.busqueda.toLowerCase();
            const encontrados = libros.filter(libro =>
                libro.titulo?.toLowerCase().includes(busqueda) ||
                libro.autor?.toLowerCase().includes(busqueda)
            );

            if (encontrados.length === 0) {
                return `❌ No encontré libros con "${parametros.busqueda}". ¿Quieres buscar algo diferente?`;
            }

            if (encontrados.length === 1) {
                const libro = encontrados[0];
                return `📖 *${libro.titulo}*\n` +
                    `👤 Autor: ${libro.autor}\n` +
                    `📂 Categoría: ${libro.categoria || 'N/A'}\n` +
                    `✅ Estado: ${libro.disponible ? 'Disponible' : 'Prestado'}`;
            }

            // Múltiples resultados
            let respuesta = `📚 Encontré ${encontrados.length} libros:\n\n`;
            encontrados.slice(0, 5).forEach((libro, i) => {
                respuesta += `${i + 1}. *${libro.titulo}* - ${libro.autor}\n`;
            });

            if (encontrados.length > 5) {
                respuesta += `\n... y ${encontrados.length - 5} más.`;
            }

            return respuesta;

        } catch (error) {
            console.error('Error consultando libros:', error.message);
            return '❌ No pude conectar con el sistema de libros. Por favor intenta más tarde.';
        }
    }

    async consultarHistorialAccesos(usuario) {
        try {
            // Query GraphQL para accesos
            const query = `
                query {
                    accesos {
                        id
                        fechaIngreso
                        horaIngreso
                        horaSalida
                        tiempoPermanencia
                    }
                }
            `;

            const response = await axios.post(this.graphqlEndpoint, {
                query: query
            }, {
                headers: { 'Content-Type': 'application/json' },
                timeout: 10000  // Aumentado timeout
            });

            if (response.data.errors) {
                console.error('GraphQL errors:', response.data.errors);
                return '❌ Error consultando historial.';
            }

            const accesos = response.data.data.accesos || [];

            if (accesos.length === 0) {
                return '📊 No hay registros de acceso en el sistema.';
            }

            let respuesta = `📊 *Historial de Accesos Recientes*\n\n`;
            respuesta += `Total de registros: ${accesos.length}\n\n`;

            accesos.slice(0, 5).forEach((acceso, i) => {
                const fecha = new Date(acceso.fechaIngreso);
                respuesta += `${i + 1}. ${fecha.toLocaleDateString()}\n`;
                respuesta += `   ⏰ ${acceso.horaIngreso || 'N/A'} - ${acceso.horaSalida || 'N/A'}\n`;
                if (acceso.tiempoPermanencia) {
                    respuesta += `   ⏱️ ${acceso.tiempoPermanencia} minutos\n`;
                }
                respuesta += `\n`;
            });

            return respuesta;

        } catch (error) {
            console.error('Error consultando historial:', error.message);
            return '❌ No pude obtener el historial de accesos. Intenta más tarde.';
        }
    }

    async consultarPrestamosActivos(usuario) {
        try {
            // Query GraphQL para préstamos activos
            const query = `
                query {
                    prestamosActivos {
                        id
                        fechaPrestamo
                        fechaDevolucionEsperada
                        fechaDevolucionReal
                        estado
                    }
                }
            `;

            const response = await axios.post(this.graphqlEndpoint, {
                query: query
            }, {
                headers: { 'Content-Type': 'application/json' },
                timeout: 10000  // Aumentado timeout
            });

            if (response.data.errors) {
                console.error('GraphQL errors:', response.data.errors);
                return '❌ Error consultando préstamos.';
            }

            const prestamosActivos = response.data.data.prestamosActivos || [];

            if (prestamosActivos.length === 0) {
                return '✅ No hay préstamos activos en el sistema en este momento.';
            }

            let respuesta = `📚 *Préstamos Activos en el Sistema*\n\n`;
            respuesta += `Total: ${prestamosActivos.length}\n\n`;

            for (const prestamo of prestamosActivos.slice(0, 5)) {
                const fechaPrestamo = new Date(prestamo.fechaPrestamo);
                const fechaDevolucion = new Date(prestamo.fechaDevolucionEsperada);
                const diasRestantes = Math.floor((fechaDevolucion - new Date()) / (1000 * 60 * 60 * 24));

                respuesta += `📖 Préstamo #${prestamo.id}\n`;
                respuesta += `   📅 Prestado: ${fechaPrestamo.toLocaleDateString()}\n`;
                respuesta += `   📅 Devolución: ${fechaDevolucion.toLocaleDateString()}\n`;
                
                if (diasRestantes < 0) {
                    respuesta += `   ⚠️ *¡VENCIDO hace ${Math.abs(diasRestantes)} días!*\n`;
                } else if (diasRestantes <= 3) {
                    respuesta += `   ⚠️ *¡Vence en ${diasRestantes} días!*\n`;
                } else {
                    respuesta += `   ✅ Quedan ${diasRestantes} días\n`;
                }
                respuesta += `\n`;
            }

            return respuesta;

        } catch (error) {
            console.error('Error consultando préstamos:', error.message);
            return '❌ No pude consultar los préstamos. Intenta más tarde.';
        }
    }

    responderHorario() {
        return `🕐 *Horario de Atención*\n\n` +
            `📅 Lunes a Viernes: 7:00 AM - 8:00 PM\n` +
            `📅 Sábados: 9:00 AM - 5:00 PM\n` +
            `📅 Domingos: Cerrado\n\n` +
            `¡Te esperamos! 📚`;
    }

    responderAyuda() {
        return `🤖 *${this.agentName} - Comandos Disponibles*\n\n` +
            `📚 *Consultar libros:*\n` +
            `   "Buscar libro [título/autor]"\n` +
            `   "¿Tienen el libro...?"\n\n` +
            `📊 *Historial:*\n` +
            `   "Historial de accesos"\n` +
            `   "Visitas"\n\n` +
            `📖 *Préstamos:*\n` +
            `   "Préstamos activos"\n` +
            `   "Libros prestados"\n\n` +
            `🕐 *Horarios:*\n` +
            `   "Horario de atención"\n` +
            `   "¿Cuándo abren?"\n\n` +
            `¿En qué puedo ayudarte? 😊`;
    }

    respuestaGenerica() {
        return `Hola, soy ${this.agentName} 🤖\n\n` +
            `Puedo ayudarte con:\n` +
            `• Buscar libros 📚\n` +
            `• Ver historial de accesos 📊\n` +
            `• Consultar préstamos activos 📖\n` +
            `• Información de horarios 🕐\n\n` +
            `Escribe "ayuda" para ver todos los comandos.`;
    }

    async guardarInteraccion(usuario, consulta, respuesta, canal) {
        try {
            // Guardar en MongoDB a través del servicio de KPIs
            await axios.post(`${this.biblioKPIsUrl}/api/log/interaccion`, {
                usuario,
                consulta,
                respuesta,
                canal,
                timestamp: new Date()
            }, {
                timeout: 3000
            });
        } catch (error) {
            // No es crítico si falla el log
            console.error('Error guardando interacción:', error.message);
        }
    }
}

module.exports = new AgenteService();
