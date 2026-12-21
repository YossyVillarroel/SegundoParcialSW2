import { config } from '../config.js';

const REQUEST_TIMEOUT_MS = 8000;

interface GraphQLResponse<T> {
  data?: T;
  errors?: Array<{ message: string }>;
}

async function fetchJson<T>(url: string, init: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
  });

  const text = await response.text();
  let parsed: unknown = null;
  if (text) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = text;
    }
  }

  if (!response.ok) {
    const detail =
      typeof parsed === 'object' && parsed !== null && 'message' in parsed
        ? String((parsed as { message: unknown }).message)
        : typeof parsed === 'string' && parsed.trim()
          ? parsed.slice(0, 240)
          : `HTTP ${response.status}`;
    throw new Error(`Error al consultar ${url} (HTTP ${response.status}): ${detail}`);
  }

  return parsed as T;
}

export async function executeMs1GraphQL<T>(
  query: string,
  variables: Record<string, unknown> | undefined,
  token: string
): Promise<T> {
  const payload = await fetchJson<GraphQLResponse<T>>(config.ms1GraphqlUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`
    },
    body: JSON.stringify({ query, variables })
  });

  if (payload.errors && payload.errors.length > 0) {
    const messages = payload.errors.map((e) => e.message).join('; ');
    throw new Error(`Error GraphQL en MS1 (biblio_back): ${messages}`);
  }

  if (!payload.data) {
    throw new Error('MS1 (biblio_back) devolvió una respuesta GraphQL vacía.');
  }

  return payload.data;
}

export interface MiembroDto {
  id: string;
  nombre: string;
  apellido: string;
  direccion: string;
  telefono: string;
  habilitado: boolean;
  fechaRegistro?: string | null;
}

export interface UsuarioDto {
  id: string;
  email: string;
  createdAt?: string | null;
}

export interface PrestamoDto {
  id: string;
  fechaPrestamo: string;
  fechaDevolucionEsperada: string;
  fechaDevolucionReal?: string | null;
  estado: boolean;
  multa?: number | null;
  libroId?: string | null;
  miembroId?: string | null;
}

export interface AccesoResumenDto {
  id: string;
  miembroId?: string | null;
  miembroNombre?: string | null;
  miembroApellido?: string | null;
  fechaEntrada: string;
  metodoAcceso: string;
  estado: boolean;
}

export async function ms1ConsultarUsuariosYMiembros(token: string) {
  return executeMs1GraphQL<{
    miembros: MiembroDto[];
    usuarios: UsuarioDto[];
    totalUsuarios: number;
  }>(
    `query ConsultarUsuariosYMiembros {
      miembros {
        id
        nombre
        apellido
        direccion
        telefono
        habilitado
        fechaRegistro
      }
      usuarios {
        id
        email
        createdAt
      }
      totalUsuarios
    }`,
    undefined,
    token
  );
}

export async function ms1ConsultarUsuario(token: string, id: string) {
  return executeMs1GraphQL<{
    miembro: MiembroDto | null;
    usuario: UsuarioDto | null;
  }>(
    `query ConsultarUsuarioPorId($id: ID!) {
      miembro(id: $id) {
        id
        nombre
        apellido
        direccion
        telefono
        habilitado
        fechaRegistro
      }
      usuario(id: $id) {
        id
        email
        createdAt
      }
    }`,
    { id },
    token
  );
}

export async function ms1ConsultarEstadisticasGestion(token: string) {
  return executeMs1GraphQL<{
    librosDisponibles: Array<{ id: string }>;
    prestamosActivos: PrestamoDto[];
    prestamosVencidos: PrestamoDto[];
    miembros: Array<{ id: string; habilitado: boolean }>;
  }>(
    `query EstadisticasSGE {
      librosDisponibles { id }
      prestamosActivos { id libroId miembroId fechaDevolucionEsperada estado }
      prestamosVencidos { id libroId miembroId fechaDevolucionEsperada multa estado }
      miembros { id habilitado }
    }`,
    undefined,
    token
  );
}

export async function ms1ConsultarMiembrosAdentro(token: string) {
  return executeMs1GraphQL<{
    miembrosAdentro: AccesoResumenDto[];
  }>(
    `query MiembrosAdentro {
      miembrosAdentro {
        id
        miembroId
        miembroNombre
        miembroApellido
        fechaEntrada
        metodoAcceso
        estado
      }
    }`,
    undefined,
    token
  );
}

export async function ms1CambiarHabilitacionMiembro(
  token: string,
  id: string,
  habilitado: boolean
) {
  return executeMs1GraphQL<{
    cambiarHabilitacionMiembro: MiembroDto;
  }>(
    `mutation CambiarHabilitacionMiembro($id: ID!, $habilitado: Boolean!) {
      cambiarHabilitacionMiembro(id: $id, habilitado: $habilitado) {
        id
        nombre
        apellido
        habilitado
      }
    }`,
    { id, habilitado },
    token
  );
}

export interface LibroDto {
  id: string;
  titulo: string;
  autor: string;
  categoria: string;
  disponible: boolean;
}

export async function ms1ConsultarCatalogoLibros(
  token: string,
  options: { categoria?: string; soloDisponibles?: boolean } = {}
) {
  if (options.categoria && options.categoria.trim()) {
    const data = await executeMs1GraphQL<{ librosPorCategoria: LibroDto[] }>(
      `query LibrosPorCategoria($categoria: String!) {
        librosPorCategoria(categoria: $categoria) {
          id
          titulo
          autor
          categoria
          disponible
        }
      }`,
      { categoria: options.categoria.trim() },
      token
    );
    const items = options.soloDisponibles
      ? data.librosPorCategoria.filter((l) => l.disponible)
      : data.librosPorCategoria;
    return items;
  }

  if (options.soloDisponibles) {
    const data = await executeMs1GraphQL<{ librosDisponibles: LibroDto[] }>(
      `query LibrosDisponibles {
        librosDisponibles {
          id
          titulo
          autor
          categoria
          disponible
        }
      }`,
      undefined,
      token
    );
    return data.librosDisponibles;
  }

  const data = await executeMs1GraphQL<{ libros: LibroDto[] }>(
    `query TodosLosLibros {
      libros {
        id
        titulo
        autor
        categoria
        disponible
      }
    }`,
    undefined,
    token
  );
  return data.libros;
}

export async function ms1ConsultarPrestamosYMorosidad(token: string) {
  return executeMs1GraphQL<{
    prestamosActivos: PrestamoDto[];
    prestamosVencidos: PrestamoDto[];
    prestamosConMulta: PrestamoDto[];
  }>(
    `query PrestamosYMorosidad {
      prestamosActivos {
        id
        fechaPrestamo
        fechaDevolucionEsperada
        estado
        multa
        libroId
        miembroId
      }
      prestamosVencidos {
        id
        fechaPrestamo
        fechaDevolucionEsperada
        estado
        multa
        libroId
        miembroId
      }
      prestamosConMulta {
        id
        fechaPrestamo
        fechaDevolucionEsperada
        fechaDevolucionReal
        estado
        multa
        libroId
        miembroId
      }
    }`,
    undefined,
    token
  );
}

export async function ms1MarcarPrestamoDevuelto(token: string, id: string) {
  return executeMs1GraphQL<{ marcarComoDevuelto: PrestamoDto }>(
    `mutation MarcarDevuelto($id: ID!) {
      marcarComoDevuelto(id: $id) {
        id
        fechaPrestamo
        fechaDevolucionEsperada
        fechaDevolucionReal
        estado
        multa
        libroId
        miembroId
      }
    }`,
    { id },
    token
  );
}

export async function ms1AplicarMultaPrestamo(token: string, id: string, montoMulta: number) {
  return executeMs1GraphQL<{ aplicarMulta: PrestamoDto }>(
    `mutation AplicarMulta($id: ID!, $montoMulta: Float!) {
      aplicarMulta(id: $id, montoMulta: $montoMulta) {
        id
        fechaPrestamo
        fechaDevolucionEsperada
        estado
        multa
        libroId
        miembroId
      }
    }`,
    { id, montoMulta },
    token
  );
}

export async function ms2ConsultarHealth(): Promise<{ status: string }> {
  return fetchJson<{ status: string }>(`${config.ms2AccessUrl}/health`, {
    method: 'GET'
  });
}

export async function ms2ConsultarQrSaga(token: string, miembroId: string, sagaId: string) {
  return fetchJson<{ sagaId: string; miembroId: string; estado: string }>(
    `${config.ms2AccessUrl}/miembros/${encodeURIComponent(miembroId)}/qr/sagas/${encodeURIComponent(sagaId)}`,
    {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${token}`
      }
    }
  );
}

export async function ms3ConsultarOcupacion(token: string): Promise<{ ocupacion: number }> {
  return fetchJson<{ ocupacion: number }>(`${config.ms3AnalyticsUrl}/ocupacion`, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${token}`
    }
  });
}

export async function ms3ConsultarPatronesVisitas(token: string): Promise<Record<string, unknown>> {
  return fetchJson<Record<string, unknown>>(`${config.ms3AnalyticsUrl}/patrones-visitas`, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${token}`
    }
  });
}

export async function ms3CrearReglaMonitoreo(
  token: string,
  payload: {
    nombre: string;
    limiteOcupacion: number;
    condicion?: string;
    canalNotificacion: string;
    destinatario: string;
    frecuenciaMinutos: number;
  }
): Promise<Record<string, unknown>> {
  return fetchJson<Record<string, unknown>>(`${config.ms3AnalyticsUrl}/monitoreos`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`
    },
    body: JSON.stringify(payload)
  });
}

export async function ms3GenerarReporte(
  token: string,
  payload: {
    tipoReporte?: string;
    fechaInicio?: string;
    fechaFin?: string;
  }
): Promise<Record<string, unknown>> {
  return fetchJson<Record<string, unknown>>(`${config.ms3AnalyticsUrl}/reportes`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`
    },
    body: JSON.stringify(payload)
  });
}

export async function intentarDispararWebhookN8n(
  payload: Record<string, unknown>
): Promise<{ disparado: boolean; detalle: string }> {
  const url = config.n8nWebhookPlaceholder;
  if (!url) {
    return { disparado: false, detalle: 'N8N_ALERT_WEBHOOK_URL no configurada.' };
  }
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(4000)
    });
    return {
      disparado: response.ok,
      detalle: response.ok
        ? `Webhook n8n respondió HTTP ${response.status}`
        : `Webhook n8n devolvió HTTP ${response.status}`
    };
  } catch (err) {
    return {
      disparado: false,
      detalle: `Webhook n8n no alcanzable en local (${err instanceof Error ? err.message : String(err)})`
    };
  }
}
