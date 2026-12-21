import { randomUUID } from 'node:crypto';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
  type Tool
} from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import { config } from '../config.js';
import { AuthError, verifyKeycloakToken } from '../security/keycloak.js';
import {
  intentarDispararWebhookN8n,
  ms1AplicarMultaPrestamo,
  ms1CambiarHabilitacionMiembro,
  ms1ConsultarCatalogoLibros,
  ms1ConsultarEstadisticasGestion,
  ms1ConsultarMiembrosAdentro,
  ms1ConsultarPrestamosYMorosidad,
  ms1ConsultarUsuario,
  ms1ConsultarUsuariosYMiembros,
  ms1MarcarPrestamoDevuelto,
  ms2ConsultarHealth,
  ms2ConsultarQrSaga,
  ms3ConsultarOcupacion,
  ms3ConsultarPatronesVisitas,
  ms3CrearReglaMonitoreo,
  ms3GenerarReporte
} from './clients.js';

export interface MonitoringRuleProposal {
  ruleId: string;
  nombre: string;
  umbralOcupacionPorcentaje: number;
  canalNotificacion: 'email' | 'whatsapp' | 'webhook_n8n';
  destinatario: string;
  frecuenciaMinutos: number;
  estado: 'PREPARADA_PARA_FASE_2_N8N';
  webhookDestinoSugerido: string;
  creadaPor: string;
  creadaEn: string;
}

const preparedAlertRules: MonitoringRuleProposal[] = [];

const MCP_TOOLS: Tool[] = [
  {
    name: 'consultar_usuarios',
    description:
      'Consulta en MS1 (biblio_back GraphQL) la lista de miembros y usuarios registrados, incluyendo su estado de habilitación (habilitado/deshabilitado). Requiere rol ADMINISTRADOR.',
    inputSchema: {
      type: 'object',
      properties: {
        soloDeshabilitados: {
          type: 'boolean',
          description: 'Si es true, filtra únicamente los miembros actualmente deshabilitados.'
        }
      },
      additionalProperties: false
    }
  },
  {
    name: 'consultar_usuario',
    description:
      'Consulta en MS1 (biblio_back GraphQL) el detalle de un miembro o usuario específico por su ID. Requiere rol ADMINISTRADOR.',
    inputSchema: {
      type: 'object',
      properties: {
        id: {
          type: 'string',
          description: 'ID numérico del miembro o usuario en MS1.'
        }
      },
      required: ['id'],
      additionalProperties: false
    }
  },
  {
    name: 'consultar_ocupacion_y_estadisticas',
    description:
      'Consulta la ocupación actual en tiempo real desde MS3 (analitica-reportes GET /ocupacion) y estadísticas operativas desde MS1 (libros disponibles, préstamos activos/vencidos, miembros habilitados/deshabilitados).',
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false
    }
  },
  {
    name: 'consultar_patrones_asistencia',
    description:
      'Consulta los patrones de asistencia calculados por el modelo K-Means en MS3 (analitica-reportes GET /patrones-visitas), incluyendo clusters, días frecuentes, franjas horarias y duración mediana.',
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false
    }
  },
  {
    name: 'consultar_estado_accesos',
    description:
      'Consulta el estado operativo del microservicio MS2 (control-accesos GET /health), los miembros actualmente adentro en MS1 y opcionalmente el estado de una SAGA de reemplazo de QR en MS2.',
    inputSchema: {
      type: 'object',
      properties: {
        miembroId: {
          type: 'string',
          description: 'Opcional. ID del miembro para consultar el estado de una SAGA de QR en MS2.'
        },
        sagaId: {
          type: 'string',
          description: 'Opcional. UUIDv4 de la SAGA de QR a consultar junto con miembroId.'
        }
      },
      additionalProperties: false
    }
  },
  {
    name: 'cambiar_habilitacion_usuario',
    description:
      'ACCIÓN ADMINISTRATIVA SENSIBLE: Habilita o deshabilita a un miembro en MS1 (mutation GraphQL cambiarHabilitacionMiembro). Requiere rol ADMINISTRADOR y confirmación previa en 2 pasos.',
    inputSchema: {
      type: 'object',
      properties: {
        id: {
          type: 'string',
          description: 'ID del miembro en MS1 cuya habilitación se desea modificar.'
        },
        habilitado: {
          type: 'boolean',
          description: 'true para habilitar al miembro, false para deshabilitarlo.'
        },
        motivo: {
          type: 'string',
          description: 'Motivo administrativo opcional del cambio.'
        }
      },
      required: ['id', 'habilitado'],
      additionalProperties: false
    }
  },
  {
    name: 'proponer_alerta_ocupacion',
    description:
      'ACCIÓN ADMINISTRATIVA SENSIBLE: Crea y persiste una regla real de monitoreo de ocupación en MS3 (POST /monitoreos en DynamoDB) y opcionalmente notifica al webhook de verificación de n8n. Requiere rol ADMINISTRADOR y confirmación en 2 pasos.',
    inputSchema: {
      type: 'object',
      properties: {
        nombre: {
          type: 'string',
          description: 'Nombre descriptivo de la regla de alerta (ej. "Alerta aforo alto sala central").'
        },
        limiteOcupacion: {
          type: 'number',
          description: 'Límite absoluto de visitas abiertas que dispara la alerta (opcional si se indica umbralOcupacionPorcentaje).'
        },
        umbralOcupacionPorcentaje: {
          type: 'number',
          description: 'Porcentaje de ocupación (1-100) que se convierte a límite sobre la capacidad configurada.'
        },
        condicion: {
          type: 'string',
          enum: ['>=', '>', '<=', '<'],
          description: 'Operador de comparación (por defecto >=).'
        },
        canalNotificacion: {
          type: 'string',
          enum: ['email', 'whatsapp', 'webhook_n8n'],
          description: 'Canal previsto para despachar la alerta.'
        },
        destinatario: {
          type: 'string',
          description: 'Correo, teléfono o grupo destinatario de la alerta.'
        },
        frecuenciaMinutos: {
          type: 'number',
          description: 'Frecuencia de evaluación en minutos (por defecto 15).'
        }
      },
      required: ['canalNotificacion'],
      additionalProperties: false
    }
  },
  {
    name: 'generar_reporte_administrativo',
    description:
      'Genera un reporte administrativo con IA en MS3 (POST /reportes) calculando indicadores reales desde DynamoDB, análisis K-Means y resumen ejecutivo, dejándolo listo para exportar a Excel (.xlsx) o CSV. Requiere rol ADMINISTRADOR.',
    inputSchema: {
      type: 'object',
      properties: {
        tipoReporte: {
          type: 'string',
          enum: ['diario', 'semanal', 'mensual', 'personalizado'],
          description: 'Tipo de reporte a generar (por defecto diario).'
        },
        fechaInicio: {
          type: 'string',
          description: 'Fecha de inicio en formato YYYY-MM-DD (opcional).'
        },
        fechaFin: {
          type: 'string',
          description: 'Fecha de fin en formato YYYY-MM-DD (opcional).'
        }
      },
      additionalProperties: false
    }
  },
  {
    name: 'consultar_catalogo_libros',
    description:
      'Consulta en MS1 (biblio_back GraphQL) el catálogo de libros, permitiendo filtrar por categoría o solo libros disponibles. Usada por el Agente Bibliotecario.',
    inputSchema: {
      type: 'object',
      properties: {
        categoria: {
          type: 'string',
          description: 'Opcional. Categoría exacta del libro a filtrar.'
        },
        soloDisponibles: {
          type: 'boolean',
          description: 'Si es true, devuelve únicamente los libros disponibles para préstamo.'
        }
      },
      additionalProperties: false
    }
  },
  {
    name: 'consultar_prestamos_y_morosidad',
    description:
      'Consulta en MS1 (biblio_back GraphQL) los préstamos activos, préstamos vencidos y préstamos con multa para auditoría de morosidad. Usada por el Agente Bibliotecario.',
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false
    }
  },
  {
    name: 'registrar_devolucion_o_multa',
    description:
      'ACCIÓN ADMINISTRATIVA SENSIBLE (Agente Bibliotecario): Registra la devolución de un préstamo (marcarComoDevuelto) o aplica una multa (aplicarMulta) en MS1 GraphQL. Requiere rol ADMINISTRADOR y confirmación en 2 pasos.',
    inputSchema: {
      type: 'object',
      properties: {
        prestamoId: {
          type: 'string',
          description: 'ID del préstamo en MS1.'
        },
        accion: {
          type: 'string',
          enum: ['devolver', 'multar'],
          description: '"devolver" para marcar como devuelto, o "multar" para asignar/actualizar multa.'
        },
        montoMulta: {
          type: 'number',
          description: 'Monto de la multa en Bs (obligatorio cuando accion es "multar").'
        }
      },
      required: ['prestamoId', 'accion'],
      additionalProperties: false
    }
  }
];

const consultarUsuariosSchema = z.object({
  soloDeshabilitados: z.boolean().optional()
});

const consultarUsuarioSchema = z.object({
  id: z.string().min(1)
});

const consultarEstadoAccesosSchema = z.object({
  miembroId: z.string().optional(),
  sagaId: z.string().optional()
});

const cambiarHabilitacionSchema = z.object({
  id: z.string().min(1),
  habilitado: z.boolean(),
  motivo: z.string().optional()
});

const proponerAlertaSchema = z.object({
  nombre: z.string().min(3).optional(),
  limiteOcupacion: z.number().int().min(0).optional(),
  umbralOcupacionPorcentaje: z.number().min(1).max(100).optional(),
  condicion: z.enum(['>=', '>', '<=', '<']).optional(),
  canalNotificacion: z.enum(['email', 'whatsapp', 'webhook_n8n']),
  destinatario: z.string().min(2).optional(),
  frecuenciaMinutos: z.number().int().min(1).max(1440).optional()
});

const generarReporteSchema = z.object({
  tipoReporte: z.enum(['diario', 'semanal', 'mensual', 'personalizado']).optional(),
  fechaInicio: z.string().optional(),
  fechaFin: z.string().optional()
});

const consultarCatalogoSchema = z.object({
  categoria: z.string().optional(),
  soloDisponibles: z.boolean().optional()
});

const registrarDevolucionMultaSchema = z.object({
  prestamoId: z.string().min(1),
  accion: z.enum(['devolver', 'multar']),
  montoMulta: z.number().min(0).optional()
});

async function verifyStaffRole(token: string) {
  const actor = await verifyKeycloakToken(token);
  if (!actor.roles.includes('ADMINISTRADOR') && !actor.roles.includes('OPERADOR')) {
    throw new AuthError(403, 'Se requiere el rol ADMINISTRADOR u OPERADOR.');
  }
  return actor;
}

function extractMetaToken(meta: unknown): string {
  if (typeof meta === 'object' && meta !== null && 'authToken' in meta) {
    const token = (meta as { authToken?: unknown }).authToken;
    if (typeof token === 'string' && token.trim()) {
      return token.trim();
    }
  }
  throw new AuthError(401, 'Falta el token JWT de Keycloak en los metadatos de la invocación MCP.');
}

function okResult(data: unknown) {
  return {
    content: [
      {
        type: 'text' as const,
        text: JSON.stringify(data, null, 2)
      }
    ]
  };
}

function errorResult(message: string) {
  return {
    isError: true,
    content: [
      {
        type: 'text' as const,
        text: JSON.stringify({ error: message })
      }
    ]
  };
}

export function createMcpServer() {
  const server = new Server(
    {
      name: 'biblioteca-sge-mcp-server',
      version: '1.0.0'
    },
    {
      capabilities: {
        tools: {}
      }
    }
  );

  server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: MCP_TOOLS
  }));

  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const { name, arguments: rawArgs = {}, _meta } = request.params;

    try {
      const token = extractMetaToken(_meta);

      switch (name) {
        case 'consultar_usuarios': {
          await verifyKeycloakToken(token, 'ADMINISTRADOR');
          const args = consultarUsuariosSchema.parse(rawArgs);
          const data = await ms1ConsultarUsuariosYMiembros(token);
          const miembros = args.soloDeshabilitados
            ? data.miembros.filter((m) => !m.habilitado)
            : data.miembros;
          const totalMiembros = data.miembros.length;
          const habilitados = data.miembros.filter((m) => m.habilitado).length;
          const deshabilitados = totalMiembros - habilitados;

          return okResult({
            fuente: 'MS1 biblio_back (GraphQL)',
            resumen: {
              totalMiembros,
              miembrosHabilitados: habilitados,
              miembrosDeshabilitados: deshabilitados,
              totalUsuariosSistema: data.totalUsuarios
            },
            miembros,
            usuarios: data.usuarios
          });
        }

        case 'consultar_usuario': {
          await verifyKeycloakToken(token, 'ADMINISTRADOR');
          const args = consultarUsuarioSchema.parse(rawArgs);
          const data = await ms1ConsultarUsuario(token, args.id);
          return okResult({
            fuente: 'MS1 biblio_back (GraphQL)',
            encontrado: Boolean(data.miembro || data.usuario),
            miembro: data.miembro,
            usuario: data.usuario
          });
        }

        case 'consultar_ocupacion_y_estadisticas': {
          await verifyStaffRole(token);

          const [ocupacionRes, estadisticasRes] = await Promise.allSettled([
            ms3ConsultarOcupacion(token),
            ms1ConsultarEstadisticasGestion(token)
          ]);

          const ocupacionActual =
            ocupacionRes.status === 'fulfilled' ? ocupacionRes.value.ocupacion : null;
          const porcentajeOcupacion =
            ocupacionActual !== null
              ? Math.round((ocupacionActual / config.occupancyCapacity) * 1000) / 10
              : null;

          const stats =
            estadisticasRes.status === 'fulfilled'
              ? {
                  librosDisponibles: estadisticasRes.value.librosDisponibles.length,
                  prestamosActivos: estadisticasRes.value.prestamosActivos.length,
                  prestamosVencidos: estadisticasRes.value.prestamosVencidos.length,
                  miembrosTotales: estadisticasRes.value.miembros.length,
                  miembrosDeshabilitados: estadisticasRes.value.miembros.filter((m) => !m.habilitado)
                    .length
                }
              : null;

          return okResult({
            fuentes: {
              ms3Analitica:
                ocupacionRes.status === 'fulfilled'
                  ? 'OK'
                  : `NO_DISPONIBLE: ${ocupacionRes.reason instanceof Error ? ocupacionRes.reason.message : String(ocupacionRes.reason)}`,
              ms1Gestion:
                estadisticasRes.status === 'fulfilled'
                  ? 'OK'
                  : `NO_DISPONIBLE: ${estadisticasRes.reason instanceof Error ? estadisticasRes.reason.message : String(estadisticasRes.reason)}`
            },
            ocupacionActual,
            capacidadReferencia: config.occupancyCapacity,
            porcentajeOcupacion,
            estadisticasGestion: stats,
            reglasAlertaPreparadas: preparedAlertRules.length
          });
        }

        case 'consultar_patrones_asistencia': {
          await verifyStaffRole(token);
          const patrones = await ms3ConsultarPatronesVisitas(token);
          return okResult({
            fuente: 'MS3 analitica-reportes (GET /patrones-visitas - K-Means)',
            patrones
          });
        }

        case 'consultar_estado_accesos': {
          await verifyStaffRole(token);
          const args = consultarEstadoAccesosSchema.parse(rawArgs);

          const [healthRes, adentroRes] = await Promise.allSettled([
            ms2ConsultarHealth(),
            ms1ConsultarMiembrosAdentro(token)
          ]);

          let sagaEstado: unknown = null;
          let sagaError: string | null = null;
          if (args.miembroId && args.sagaId) {
            try {
              sagaEstado = await ms2ConsultarQrSaga(token, args.miembroId, args.sagaId);
            } catch (err) {
              sagaError = err instanceof Error ? err.message : String(err);
            }
          }

          return okResult({
            ms2ControlAccesos: {
              estado: healthRes.status === 'fulfilled' ? healthRes.value.status : 'no_disponible',
              detalle:
                healthRes.status === 'rejected'
                  ? healthRes.reason instanceof Error
                    ? healthRes.reason.message
                    : String(healthRes.reason)
                  : 'Servicio operativo con MongoDB activo'
            },
            miembrosAdentroMs1:
              adentroRes.status === 'fulfilled'
                ? {
                    cantidad: adentroRes.value.miembrosAdentro.length,
                    registros: adentroRes.value.miembrosAdentro
                  }
                : {
                    error:
                      adentroRes.reason instanceof Error
                        ? adentroRes.reason.message
                        : String(adentroRes.reason)
                  },
            ...(args.miembroId && args.sagaId
              ? { consultaSagaQr: sagaEstado ?? { error: sagaError } }
              : {})
          });
        }

        case 'cambiar_habilitacion_usuario': {
          const actor = await verifyKeycloakToken(token, 'ADMINISTRADOR');
          const args = cambiarHabilitacionSchema.parse(rawArgs);
          const result = await ms1CambiarHabilitacionMiembro(token, args.id, args.habilitado);
          return okResult({
            fuente: 'MS1 biblio_back (GraphQL cambiarHabilitacionMiembro)',
            ejecutadoPor: actor.username,
            motivo: args.motivo ?? 'Acción confirmada desde Agente SGE',
            miembroActualizado: result.cambiarHabilitacionMiembro
          });
        }

        case 'proponer_alerta_ocupacion': {
          const actor = await verifyKeycloakToken(token, 'ADMINISTRADOR');
          const args = proponerAlertaSchema.parse(rawArgs);
          const limiteCalculado =
            typeof args.limiteOcupacion === 'number'
              ? args.limiteOcupacion
              : typeof args.umbralOcupacionPorcentaje === 'number'
                ? Math.max(1, Math.round((args.umbralOcupacionPorcentaje / 100) * config.occupancyCapacity))
                : Math.round(0.8 * config.occupancyCapacity);

          const nombre =
            args.nombre ??
            (typeof args.umbralOcupacionPorcentaje === 'number'
              ? `Alerta de ocupación >= ${args.umbralOcupacionPorcentaje}% (${limiteCalculado} visitas)`
              : `Alerta de ocupación >= ${limiteCalculado} visitas`);

          const reglaCreada = await ms3CrearReglaMonitoreo(token, {
            nombre,
            limiteOcupacion: limiteCalculado,
            condicion: args.condicion ?? '>=',
            canalNotificacion: args.canalNotificacion,
            destinatario: args.destinatario ?? 'administracion@biblioteca.local',
            frecuenciaMinutos: args.frecuenciaMinutos ?? 15
          });

          const n8nResultado = await intentarDispararWebhookN8n({
            evento: 'regla_monitoreo_creada',
            creadaPor: actor.username,
            regla: reglaCreada
          });

          const ruleSnapshot: MonitoringRuleProposal = {
            ruleId: String(reglaCreada.idRegla ?? randomUUID()),
            nombre,
            umbralOcupacionPorcentaje: args.umbralOcupacionPorcentaje ?? 0,
            canalNotificacion: args.canalNotificacion,
            destinatario: args.destinatario ?? 'administracion@biblioteca.local',
            frecuenciaMinutos: args.frecuenciaMinutos ?? 15,
            estado: 'PREPARADA_PARA_FASE_2_N8N',
            webhookDestinoSugerido: config.n8nWebhookPlaceholder,
            creadaPor: actor.username,
            creadaEn: new Date().toISOString()
          };
          preparedAlertRules.push(ruleSnapshot);

          return okResult({
            fuente: 'MS3 analitica-reportes (POST /monitoreos)',
            mensaje: 'Regla de monitoreo creada y persistida en DynamoDB mediante MS3.',
            regla: reglaCreada,
            verificacionN8n: n8nResultado
          });
        }

        case 'generar_reporte_administrativo': {
          await verifyKeycloakToken(token, 'ADMINISTRADOR');
          const args = generarReporteSchema.parse(rawArgs);
          const reporte = await ms3GenerarReporte(token, {
            tipoReporte: args.tipoReporte ?? 'diario',
            fechaInicio: args.fechaInicio,
            fechaFin: args.fechaFin
          });
          const idReporte = String(reporte.idReporte ?? '');
          return okResult({
            fuente: 'MS3 analitica-reportes (POST /reportes)',
            reporte,
            enlacesExportacion: idReporte
              ? {
                  xlsx: `/api/analitica/reportes/${idReporte}/exportar?formato=xlsx`,
                  csv: `/api/analitica/reportes/${idReporte}/exportar?formato=csv`
                }
              : null
          });
        }

        case 'consultar_catalogo_libros': {
          await verifyStaffRole(token);
          const args = consultarCatalogoSchema.parse(rawArgs);
          const libros = await ms1ConsultarCatalogoLibros(token, args);
          return okResult({
            fuente: 'MS1 biblio_back (GraphQL libros)',
            total: libros.length,
            disponibles: libros.filter((l) => l.disponible).length,
            prestados: libros.filter((l) => !l.disponible).length,
            libros
          });
        }

        case 'consultar_prestamos_y_morosidad': {
          await verifyStaffRole(token);
          const data = await ms1ConsultarPrestamosYMorosidad(token);
          return okResult({
            fuente: 'MS1 biblio_back (GraphQL préstamos)',
            resumen: {
              activos: data.prestamosActivos.length,
              vencidos: data.prestamosVencidos.length,
              conMulta: data.prestamosConMulta.length
            },
            prestamosVencidos: data.prestamosVencidos,
            prestamosConMulta: data.prestamosConMulta,
            prestamosActivos: data.prestamosActivos
          });
        }

        case 'registrar_devolucion_o_multa': {
          const actor = await verifyKeycloakToken(token, 'ADMINISTRADOR');
          const args = registrarDevolucionMultaSchema.parse(rawArgs);
          if (args.accion === 'devolver') {
            const res = await ms1MarcarPrestamoDevuelto(token, args.prestamoId);
            return okResult({
              fuente: 'MS1 biblio_back (GraphQL marcarComoDevuelto)',
              ejecutadoPor: actor.username,
              prestamoActualizado: res.marcarComoDevuelto
            });
          }
          const monto = typeof args.montoMulta === 'number' && args.montoMulta > 0 ? args.montoMulta : 10;
          const res = await ms1AplicarMultaPrestamo(token, args.prestamoId, monto);
          return okResult({
            fuente: 'MS1 biblio_back (GraphQL aplicarMulta)',
            ejecutadoPor: actor.username,
            prestamoActualizado: res.aplicarMulta
          });
        }

        default:
          return errorResult(`Herramienta MCP desconocida: ${name}`);
      }
    } catch (error) {
      if (error instanceof AuthError) {
        return errorResult(`[HTTP ${error.statusCode}] ${error.message}`);
      }
      if (error instanceof z.ZodError) {
        return errorResult(`Parámetros inválidos: ${error.issues.map((i) => i.message).join('; ')}`);
      }
      const message = error instanceof Error ? error.message : String(error);
      return errorResult(message);
    }
  });

  return server;
}

async function main() {
  const server = createMcpServer();
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error('[mcp-server] Servidor MCP SGE conectado por stdio.');
}

// Ejecutar servidor stdio únicamente cuando se invoca directamente como proceso.
const isDirectExecution =
  process.argv[1] &&
  (process.argv[1].endsWith('server.ts') || process.argv[1].endsWith('server.js'));

if (isDirectExecution) {
  main().catch((err) => {
    console.error('[mcp-server] Error fatal:', err);
    process.exit(1);
  });
}
