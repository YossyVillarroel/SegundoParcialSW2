import { h, ref, onMounted } from 'vue';

export const MonitoringAlerts = {
  props: ['session'],
  setup(props) {
    const rules = ref([]);
    const alerts = ref([]);
    const loading = ref(false);
    const evaluating = ref(false);
    const error = ref('');
    const info = ref('');
    const forbidden = ref(false);

    async function authHeaders(extra = {}) {
      const token = await props.session.accessToken();
      return { Authorization: 'Bearer ' + token, ...extra };
    }

    async function refreshAll() {
      loading.value = true;
      error.value = '';
      forbidden.value = false;
      try {
        const headers = await authHeaders();
        const [rRes, aRes] = await Promise.all([
          fetch('/api/analitica/monitoreos', { headers, cache: 'no-store' }),
          fetch('/api/analitica/alertas', { headers, cache: 'no-store' })
        ]);
        if (rRes.status === 403 || aRes.status === 403) {
          forbidden.value = true;
          return;
        }
        if (!rRes.ok || !aRes.ok) throw new Error();
        const rBody = await rRes.json();
        const aBody = await aRes.json();
        rules.value = Array.isArray(rBody.monitoreos) ? rBody.monitoreos : [];
        alerts.value = Array.isArray(aBody.alertas) ? aBody.alertas : [];
      } catch {
        error.value = 'No se pudieron cargar las reglas de monitoreo y alertas.';
      } finally {
        loading.value = false;
      }
    }

    async function toggleRule(rule) {
      const nuevoEstado = rule.estado === 'activa' ? 'inactiva' : 'activa';
      try {
        const res = await fetch(`/api/analitica/monitoreos/${encodeURIComponent(rule.idRegla)}`, {
          method: 'PATCH',
          headers: await authHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({ estado: nuevoEstado })
        });
        if (!res.ok) throw new Error();
        const updated = await res.json();
        rules.value = rules.value.map((r) => (r.idRegla === updated.idRegla ? updated : r));
      } catch {
        error.value = 'No se pudo actualizar el estado de la regla.';
      }
    }

    async function evaluateNow() {
      if (evaluating.value) return;
      evaluating.value = true;
      error.value = '';
      info.value = '';
      try {
        const res = await fetch('/api/analitica/alertas/evaluar', {
          method: 'POST',
          headers: await authHeaders()
        });
        if (!res.ok) throw new Error();
        const body = await res.json();
        info.value = `Evaluación completada: ocupación actual ${body.ocupacionActual}, alertas disparadas: ${body.alertasDisparadasCount}.`;
        await refreshAll();
      } catch {
        error.value = 'No se pudo ejecutar la evaluación de alertas.';
      } finally {
        evaluating.value = false;
      }
    }

    onMounted(() => {
      void refreshAll();
    });

    return () =>
      h('section', { class: 'analytics-section', 'aria-label': 'Monitoreo y Alertas' }, [
        h('div', { class: 'section-header' }, [
          h('div', [
            h('h2', 'Monitoreo y Alertas (n8n + Agente MCP)'),
            h('p', 'Reglas de ocupación activas (incluyendo las creadas desde el Agente MCP) y alertas disparadas.')
          ]),
          h('div', { class: 'export-actions' }, [
            h('button', { type: 'button', onClick: evaluateNow, disabled: evaluating.value || forbidden.value }, evaluating.value ? 'Evaluando…' : 'Evaluar reglas ahora'),
            h('button', { type: 'button', class: 'btn-secondary', onClick: refreshAll, disabled: loading.value }, 'Actualizar')
          ])
        ]),
        forbidden.value
          ? h('p', { class: 'analytics-notice' }, 'Esta sección requiere el rol ADMINISTRADOR.')
          : h('div', [
              error.value ? h('p', { role: 'alert', class: 'analytics-error' }, error.value) : null,
              info.value ? h('p', { class: 'analytics-info' }, info.value) : null,
              h('h3', { class: 'sub-heading' }, `Reglas de monitoreo configuradas (${rules.value.length})`),
              rules.value.length === 0
                ? h('p', { class: 'patterns-source' }, 'No hay reglas registradas todavía. Puedes crearlas desde el Agente Inteligente MCP o vía POST /monitoreos.')
                : h('table', { class: 'analytics-table' }, [
                    h('thead', [
                      h('tr', [
                        h('th', 'Nombre'),
                        h('th', 'Umbral'),
                        h('th', 'Canal'),
                        h('th', 'Destinatario'),
                        h('th', 'Estado'),
                        h('th', 'Acción')
                      ])
                    ]),
                    h(
                      'tbody',
                      rules.value.map((rule) =>
                        h('tr', { key: rule.idRegla }, [
                          h('td', rule.nombre),
                          h('td', `${rule.condicion} ${rule.limiteOcupacion}`),
                          h('td', rule.canalNotificacion),
                          h('td', rule.destinatario),
                          h('td', [
                            h(
                              'span',
                              { class: rule.estado === 'activa' ? 'badge badge-ok' : 'badge badge-muted' },
                              rule.estado
                            )
                          ]),
                          h('td', [
                            h(
                              'button',
                              { type: 'button', class: 'btn-sm btn-secondary', onClick: () => toggleRule(rule) },
                              rule.estado === 'activa' ? 'Pausar' : 'Activar'
                            )
                          ])
                        ])
                      )
                    )
                  ]),
              h('h3', { class: 'sub-heading' }, `Alertas disparadas (${alerts.value.length})`),
              alerts.value.length === 0
                ? h('p', { class: 'patterns-source' }, 'No se han disparado alertas todavía.')
                : h('table', { class: 'analytics-table' }, [
                    h('thead', [
                      h('tr', [
                        h('th', 'Fecha (UTC)'),
                        h('th', 'Regla'),
                        h('th', 'Detectado / Límite'),
                        h('th', 'Mensaje'),
                        h('th', 'Estado')
                      ])
                    ]),
                    h(
                      'tbody',
                      alerts.value.map((alert) =>
                        h('tr', { key: alert.idAlerta }, [
                          h('td', alert.fechaGeneracion),
                          h('td', alert.nombreRegla),
                          h('td', `${alert.valorDetectado} / ${alert.limiteOcupacion}`),
                          h('td', alert.mensaje),
                          h('td', alert.estado)
                        ])
                      )
                    )
                  ])
            ])
      ]);
  }
};
