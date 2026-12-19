import { h, ref, onMounted } from 'vue';

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

export const GenerativeReports = {
  props: ['session'],
  setup(props) {
    const tipoReporte = ref('diario');
    const fechaInicio = ref(todayIso());
    const fechaFin = ref(todayIso());
    const reports = ref([]);
    const selected = ref(null);
    const loading = ref(false);
    const generating = ref(false);
    const downloadingId = ref('');
    const error = ref('');
    const forbidden = ref(false);

    async function authHeaders(extra = {}) {
      const token = await props.session.accessToken();
      return { Authorization: 'Bearer ' + token, ...extra };
    }

    async function loadReports() {
      loading.value = true;
      error.value = '';
      forbidden.value = false;
      try {
        const res = await fetch('/api/analitica/reportes', {
          headers: await authHeaders(),
          cache: 'no-store'
        });
        if (res.status === 403) {
          forbidden.value = true;
          return;
        }
        if (!res.ok) throw new Error();
        const body = await res.json();
        reports.value = Array.isArray(body.reportes) ? body.reportes : [];
        if (!selected.value && reports.value.length > 0) {
          selected.value = reports.value[0];
        }
      } catch {
        error.value = 'No se pudo cargar el historial de reportes.';
      } finally {
        loading.value = false;
      }
    }

    async function generateReport(ev) {
      ev.preventDefault();
      if (generating.value) return;
      generating.value = true;
      error.value = '';
      try {
        const res = await fetch('/api/analitica/reportes', {
          method: 'POST',
          headers: await authHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({
            tipoReporte: tipoReporte.value,
            fechaInicio: fechaInicio.value,
            fechaFin: fechaFin.value
          })
        });
        if (res.status === 403) {
          forbidden.value = true;
          return;
        }
        if (!res.ok) throw new Error();
        const created = await res.json();
        selected.value = created;
        reports.value = [created, ...reports.value];
      } catch {
        error.value = 'No se pudo generar el reporte con IA. Verifica que MS3 y DynamoDB estén activos.';
      } finally {
        generating.value = false;
      }
    }

    async function downloadReport(reportId, formato) {
      downloadingId.value = `${reportId}:${formato}`;
      error.value = '';
      try {
        const res = await fetch(
          `/api/analitica/reportes/${encodeURIComponent(reportId)}/exportar?formato=${formato}`,
          { headers: await authHeaders() }
        );
        if (!res.ok) throw new Error();
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `reporte-${reportId}.${formato}`;
        document.body.appendChild(link);
        link.click();
        link.remove();
        URL.revokeObjectURL(url);
      } catch {
        error.value = `No se pudo descargar el archivo .${formato}.`;
      } finally {
        downloadingId.value = '';
      }
    }

    onMounted(() => {
      void loadReports();
    });

    return () =>
      h('section', { class: 'analytics-section', 'aria-label': 'Reportes Generativos' }, [
        h('div', { class: 'section-header' }, [
          h('div', [
            h('h2', 'Reportes Generativos con IA'),
            h('p', 'Genera resúmenes ejecutivos desde indicadores reales de DynamoDB y expórtalos a Excel (.xlsx) o CSV.')
          ]),
          h('button', { type: 'button', onClick: loadReports, disabled: loading.value }, 'Actualizar historial')
        ]),
        forbidden.value
          ? h('p', { class: 'analytics-notice' }, 'Esta sección requiere el rol ADMINISTRADOR.')
          : h('div', [
              h('form', { class: 'report-form', onSubmit: generateReport }, [
                h('label', [
                  'Tipo de reporte',
                  h(
                    'select',
                    {
                      value: tipoReporte.value,
                      onChange: (e) => {
                        tipoReporte.value = e.target.value;
                      }
                    },
                    [
                      h('option', { value: 'diario' }, 'Diario'),
                      h('option', { value: 'semanal' }, 'Semanal'),
                      h('option', { value: 'mensual' }, 'Mensual'),
                      h('option', { value: 'personalizado' }, 'Personalizado')
                    ]
                  )
                ]),
                h('label', [
                  'Fecha inicio',
                  h('input', {
                    type: 'date',
                    value: fechaInicio.value,
                    onInput: (e) => {
                      fechaInicio.value = e.target.value;
                    }
                  })
                ]),
                h('label', [
                  'Fecha fin',
                  h('input', {
                    type: 'date',
                    value: fechaFin.value,
                    onInput: (e) => {
                      fechaFin.value = e.target.value;
                    }
                  })
                ]),
                h(
                  'button',
                  { type: 'submit', disabled: generating.value },
                  generating.value ? 'Generando reporte…' : 'Generar reporte con IA'
                )
              ]),
              error.value ? h('p', { role: 'alert', class: 'analytics-error' }, error.value) : null,
              selected.value
                ? h('article', { class: 'report-preview' }, [
                    h('div', { class: 'report-preview-header' }, [
                      h('div', [
                        h('h3', `Reporte ${selected.value.tipoReporte} (${selected.value.fechaInicio} → ${selected.value.fechaFin})`),
                        h(
                          'span',
                          { class: selected.value.iaUsada ? 'badge badge-ok' : 'badge badge-muted' },
                          selected.value.iaUsada ? 'Resumen IA (Gemini)' : 'Modo respaldo'
                        )
                      ]),
                      h('div', { class: 'export-actions' }, [
                        h(
                          'button',
                          {
                            type: 'button',
                            disabled: downloadingId.value === `${selected.value.idReporte}:xlsx`,
                            onClick: () => downloadReport(selected.value.idReporte, 'xlsx')
                          },
                          'Exportar Excel (.xlsx)'
                        ),
                        h(
                          'button',
                          {
                            type: 'button',
                            class: 'btn-secondary',
                            disabled: downloadingId.value === `${selected.value.idReporte}:csv`,
                            onClick: () => downloadReport(selected.value.idReporte, 'csv')
                          },
                          'Exportar CSV'
                        )
                      ])
                    ]),
                    h('p', { class: 'report-summary' }, selected.value.resumenDescriptivo),
                    h('div', { class: 'kpi-grid' }, [
                      h('div', { class: 'kpi-box' }, [
                        h('span', 'Ingresos'),
                        h('strong', String(selected.value.indicadores?.ingresos ?? 0))
                      ]),
                      h('div', { class: 'kpi-box' }, [
                        h('span', 'Egresos'),
                        h('strong', String(selected.value.indicadores?.egresos ?? 0))
                      ]),
                      h('div', { class: 'kpi-box' }, [
                        h('span', 'Ocupación actual'),
                        h('strong', String(selected.value.indicadores?.ocupacionActual ?? 0))
                      ]),
                      h('div', { class: 'kpi-box' }, [
                        h('span', 'Visitas cerradas'),
                        h('strong', String(selected.value.indicadores?.visitasCerradas ?? 0))
                      ]),
                      h('div', { class: 'kpi-box' }, [
                        h('span', 'Permanencia prom. (min)'),
                        h('strong', String(selected.value.indicadores?.permanenciaPromedioMinutos ?? 0))
                      ])
                    ])
                  ])
                : null,
              h('h3', { class: 'sub-heading' }, `Historial de reportes (${reports.value.length})`),
              reports.value.length === 0
                ? h('p', { class: 'patterns-source' }, 'Aún no hay reportes generados.')
                : h('table', { class: 'analytics-table' }, [
                    h('thead', [
                      h('tr', [
                        h('th', 'Fecha generación'),
                        h('th', 'Tipo'),
                        h('th', 'Período'),
                        h('th', 'IA'),
                        h('th', 'Acciones')
                      ])
                    ]),
                    h(
                      'tbody',
                      reports.value.map((rep) =>
                        h('tr', { key: rep.idReporte }, [
                          h('td', rep.fechaGeneracion),
                          h('td', rep.tipoReporte),
                          h('td', `${rep.fechaInicio} / ${rep.fechaFin}`),
                          h('td', rep.iaUsada ? 'Gemini' : 'Respaldo'),
                          h('td', { class: 'table-actions' }, [
                            h(
                              'button',
                              {
                                type: 'button',
                                class: 'btn-sm',
                                onClick: () => {
                                  selected.value = rep;
                                }
                              },
                              'Ver'
                            ),
                            h(
                              'button',
                              {
                                type: 'button',
                                class: 'btn-sm',
                                onClick: () => downloadReport(rep.idReporte, 'xlsx')
                              },
                              '.xlsx'
                            ),
                            h(
                              'button',
                              {
                                type: 'button',
                                class: 'btn-sm btn-secondary',
                                onClick: () => downloadReport(rep.idReporte, 'csv')
                              },
                              '.csv'
                            )
                          ])
                        ])
                      )
                    )
                  ])
            ])
      ]);
  }
};
