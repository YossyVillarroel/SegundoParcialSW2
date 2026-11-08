// Dashboard JavaScript - Sistema Inteligente de Biblioteca
class DashboardController {
    constructor() {
        this.charts = {};
        this.autoRefreshInterval = null;
        this.baseUrl = 'http://127.0.0.1:8000'; // Default fallback
        this.init();
    }

    async init() {
        await this.loadConfig();
        await this.setupDateRangePicker();
        await this.loadInitialData();
        this.setupAutoRefresh();
        this.setupEventListeners();
    }

    async loadConfig() {
        try {
            const response = await fetch('/config');
            if (response.ok) {
                const config = await response.json();
                this.baseUrl = config.baseUrl;
            }
        } catch (error) {
            console.warn('Could not load config, using default baseUrl:', this.baseUrl);
        }
    }

    setupDateRangePicker() {
        $('#dateRange').daterangepicker({
            startDate: moment().subtract(7, 'days'),
            endDate: moment(),
            ranges: {
                'Última semana': [moment().subtract(6, 'days'), moment()],
                'Últimos 30 días': [moment().subtract(29, 'days'), moment()],
                'Este mes': [moment().startOf('month'), moment().endOf('month')],
                'Mes pasado': [moment().subtract(1, 'month').startOf('month'), moment().subtract(1, 'month').endOf('month')]
            },
            locale: {
                format: 'DD/MM/YYYY',
                separator: ' - ',
                applyLabel: 'Aplicar',
                cancelLabel: 'Cancelar',
                fromLabel: 'Desde',
                toLabel: 'Hasta',
                customRangeLabel: 'Personalizado',
                weekLabel: 'Sem',
                daysOfWeek: ['Do', 'Lu', 'Ma', 'Mi', 'Ju', 'Vi', 'Sa'],
                monthNames: ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
                    'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'],
                firstDay: 1
            }
        });

        $('#dateRange').on('apply.daterangepicker', () => {
            this.refreshDashboard();
        });
    }

    setupEventListeners() {
        $('#viewMode').on('change', () => {
            this.filterByViewMode();
        });

        $('#autoRefresh').on('change', (e) => {
            if (e.target.checked) {
                this.setupAutoRefresh();
            } else {
                this.clearAutoRefresh();
            }
        });

        // Enter key en consulta NLP
        $('#nlpQuery').on('keypress', (e) => {
            if (e.which === 13) {
                this.consultarAgente();
            }
        });
    }

    setupAutoRefresh() {
        this.clearAutoRefresh();
        this.autoRefreshInterval = setInterval(() => {
            this.refreshDashboard();
        }, 30000); // 30 segundos
    }

    clearAutoRefresh() {
        if (this.autoRefreshInterval) {
            clearInterval(this.autoRefreshInterval);
            this.autoRefreshInterval = null;
        }
    }

    async loadInitialData() {
        try {
            this.showLoading();
            
            // Cargar datos del dashboard completo
            const dashboardData = await this.fetchAPI('/dashboard/completo');
            
            // Cargar datos específicos para gráficos
            await Promise.all([
                this.loadMetricsCards(dashboardData),
                this.loadIngresosDiarios(),
                this.loadReconocimientoFacial(),
                this.loadEstadoDocumentos(),
                this.loadVidaUtil(),
                this.loadPreferencias(),
                this.loadTiempoPermanencia(),
                this.loadAlertas(),
                this.loadAnomalias(),
                this.loadPrediccionAfluencia()
            ]);
            
            this.hideLoading();
        } catch (error) {
            console.error('Error loading dashboard data:', error);
            this.showError('Error al cargar los datos del dashboard');
        }
    }

    async fetchAPI(endpoint) {
        const response = await fetch(`${this.baseUrl}${endpoint}`);
        if (!response.ok) {
            throw new Error(`HTTP error! status: ${response.status}`);
        }
        return await response.json();
    }

    async loadMetricsCards(dashboardData) {
        const metricsContainer = document.getElementById('metricsCards');
        
        if (dashboardData.resumen_ejecutivo) {
            const metrics = dashboardData.resumen_ejecutivo;
            
            metricsContainer.innerHTML = `
                <div class="col-md-2">
                    <div class="metric-card info">
                        <i class="fas fa-book fa-2x mb-2"></i>
                        <h3>${metrics.total_documentos || 0}</h3>
                        <p>Documentos</p>
                    </div>
                </div>
                <div class="col-md-2">
                    <div class="metric-card success">
                        <i class="fas fa-sign-in-alt fa-2x mb-2"></i>
                        <h3>${metrics.ingresos_hoy || 0}</h3>
                        <p>Ingresos Hoy</p>
                    </div>
                </div>
                <div class="col-md-2">
                    <div class="metric-card warning">
                        <i class="fas fa-eye fa-2x mb-2"></i>
                        <h3>${metrics.eficiencia_reconocimiento || 0}%</h3>
                        <p>Eficiencia Facial</p>
                    </div>
                </div>
                <div class="col-md-2">
                    <div class="metric-card info">
                        <i class="fas fa-clock fa-2x mb-2"></i>
                        <h3>${(metrics.tiempo_promedio_visita_horas || 0).toFixed(1)}h</h3>
                        <p>Tiempo Promedio</p>
                    </div>
                </div>
                <div class="col-md-2">
                    <div class="metric-card">
                        <i class="fas fa-exclamation-triangle fa-2x mb-2"></i>
                        <h3>${metrics.alertas_pendientes || 0}</h3>
                        <p>Alertas Pendientes</p>
                    </div>
                </div>
                <div class="col-md-2">
                    <div class="metric-card success">
                        <i class="fas fa-calendar fa-2x mb-2"></i>
                        <h3>${(metrics.promedio_vida_util_dias || 0).toFixed(0)}</h3>
                        <p>Días Vida Útil</p>
                    </div>
                </div>
            `;
        }
    }

    async loadIngresosDiarios() {
        try {
            const data = await this.fetchAPI('/kpi/ingresos-diarios');
            
            const ctx = document.getElementById('ingresosDiariosChart').getContext('2d');
            
            if (this.charts.ingresosDiarios) {
                this.charts.ingresosDiarios.destroy();
            }
            
            this.charts.ingresosDiarios = new Chart(ctx, {
                type: 'line',
                data: {
                    labels: data.ingresos_por_dia.map(item => item.fecha),
                    datasets: [{
                        label: 'Ingresos por Día',
                        data: data.ingresos_por_dia.map(item => item.total_ingresos),
                        borderColor: '#74b9ff',
                        backgroundColor: 'rgba(116, 185, 255, 0.2)',
                        fill: true,
                        tension: 0.4
                    }]
                },
                options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    plugins: {
                        legend: {
                            display: false
                        }
                    },
                    scales: {
                        y: {
                            beginAtZero: true
                        }
                    }
                }
            });
        } catch (error) {
            console.error('Error loading ingresos diarios:', error);
        }
    }

    async loadReconocimientoFacial() {
        try {
            const data = await this.fetchAPI('/kpi/reconocimiento-facial');
            
            const ctx = document.getElementById('reconocimientoChart').getContext('2d');
            
            if (this.charts.reconocimiento) {
                this.charts.reconocimiento.destroy();
            }
            
            this.charts.reconocimiento = new Chart(ctx, {
                type: 'doughnut',
                data: {
                    labels: ['Exitosos', 'Fallidos'],
                    datasets: [{
                        data: [data.exitosos, data.fallidos],
                        backgroundColor: ['#00b894', '#e17055']
                    }]
                },
                options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    plugins: {
                        legend: {
                            position: 'bottom'
                        }
                    }
                }
            });
        } catch (error) {
            console.error('Error loading reconocimiento facial:', error);
        }
    }

    async loadEstadoDocumentos() {
        try {
            const data = await this.fetchAPI('/kpi/estado-documentos');
            
            const ctx = document.getElementById('estadoDocumentosChart').getContext('2d');
            
            if (this.charts.estadoDocumentos) {
                this.charts.estadoDocumentos.destroy();
            }
            
            const estados = Object.keys(data);
            const cantidades = Object.values(data);
            
            this.charts.estadoDocumentos = new Chart(ctx, {
                type: 'pie',
                data: {
                    labels: estados,
                    datasets: [{
                        data: cantidades,
                        backgroundColor: ['#6c5ce7', '#74b9ff', '#00b894', '#fdcb6e', '#e17055']
                    }]
                },
                options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    plugins: {
                        legend: {
                            position: 'bottom'
                        }
                    }
                }
            });
        } catch (error) {
            console.error('Error loading estado documentos:', error);
        }
    }

    async loadVidaUtil() {
        try {
            const data = await this.fetchAPI('/kpi/vida-util');
            
            const ctx = document.getElementById('vidaUtilChart').getContext('2d');
            
            if (this.charts.vidaUtil) {
                this.charts.vidaUtil.destroy();
            }
            
            this.charts.vidaUtil = new Chart(ctx, {
                type: 'bar',
                data: {
                    labels: ['Promedio de Vida Útil'],
                    datasets: [{
                        label: 'Días',
                        data: [data.promedio_dias_vida_util],
                        backgroundColor: '#a29bfe'
                    }]
                },
                options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    plugins: {
                        legend: {
                            display: false
                        }
                    },
                    scales: {
                        y: {
                            beginAtZero: true
                        }
                    }
                }
            });
        } catch (error) {
            console.error('Error loading vida util:', error);
        }
    }

    async loadPreferencias() {
        try {
            const data = await this.fetchAPI('/kpi/preferencia');
            
            const ctx = document.getElementById('preferenciasChart').getContext('2d');
            
            if (this.charts.preferencias) {
                this.charts.preferencias.destroy();
            }
            
            // Agrupar por tipo_recurso y sumar total_prestamos
            const grouped = {};
            data.forEach(item => {
                const key = item.tipo_recurso || 'Otros';
                grouped[key] = (grouped[key] || 0) + (item.total_prestamos || 0);
            });
            
            this.charts.preferencias = new Chart(ctx, {
                type: 'bar',
                data: {
                    labels: Object.keys(grouped),
                    datasets: [{
                        label: 'Préstamos',
                        data: Object.values(grouped),
                        backgroundColor: ['#fd79a8', '#fdcb6e', '#e17055', '#00b894', '#74b9ff']
                    }]
                },
                options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    plugins: {
                        legend: {
                            display: false
                        }
                    },
                    scales: {
                        y: {
                            beginAtZero: true
                        }
                    }
                }
            });
        } catch (error) {
            console.error('Error loading preferencias:', error);
        }
    }

    async loadTiempoPermanencia() {
        try {
            const data = await this.fetchAPI('/kpi/tiempo-permanencia');
            
            const ctx = document.getElementById('permanenciaChart').getContext('2d');
            
            if (this.charts.permanencia) {
                this.charts.permanencia.destroy();
            }
            
            this.charts.permanencia = new Chart(ctx, {
                type: 'doughnut',
                data: {
                    labels: data.distribucion_por_tiempo.map(item => item.rango_tiempo),
                    datasets: [{
                        data: data.distribucion_por_tiempo.map(item => item.cantidad),
                        backgroundColor: ['#6c5ce7', '#74b9ff', '#00b894', '#fdcb6e', '#e17055']
                    }]
                },
                options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    plugins: {
                        legend: {
                            position: 'bottom'
                        }
                    }
                }
            });
        } catch (error) {
            console.error('Error loading tiempo permanencia:', error);
        }
    }

    async loadAlertas() {
        try {
            const data = await this.fetchAPI('/kpi/alertas-automaticas');
            
            const ctx = document.getElementById('alertasChart').getContext('2d');
            
            if (this.charts.alertas) {
                this.charts.alertas.destroy();
            }
            
            this.charts.alertas = new Chart(ctx, {
                type: 'bar',
                data: {
                    labels: data.por_tipo.map(item => item.tipo_alerta),
                    datasets: [{
                        label: 'Cantidad',
                        data: data.por_tipo.map(item => item.cantidad),
                        backgroundColor: data.por_tipo.map((_, index) => {
                            const colors = ['#e17055', '#fdcb6e', '#74b9ff', '#00b894', '#a29bfe'];
                            return colors[index % colors.length];
                        })
                    }]
                },
                options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    plugins: {
                        legend: {
                            display: false
                        }
                    },
                    scales: {
                        y: {
                            beginAtZero: true
                        }
                    }
                }
            });
        } catch (error) {
            console.error('Error loading alertas:', error);
        }
    }

    async loadAnomalias() {
        try {
            const data = await this.fetchAPI('/ia/anomalias');
            
            const container = document.getElementById('anomaliasContent');
            
            if (data.anomalias && data.anomalias.length > 0) {
                let html = `
                    <div class="alert alert-info">
                        <strong><i class="fas fa-info-circle me-2"></i>Detectadas ${data.anomalias_detectadas} anomalías</strong>
                        <small class="d-block">Confianza del modelo: ${(data.confianza * 100).toFixed(1)}%</small>
                    </div>
                `;
                
                data.anomalias.forEach(anomalia => {
                    const alertClass = anomalia.severidad === 'alta' ? 'danger' : 
                                     anomalia.severidad === 'media' ? 'warning' : 'info';
                    
                    html += `
                        <div class="alert alert-${alertClass} alert-dismissible">
                            <strong>${anomalia.tipo.replace(/_/g, ' ').toUpperCase()}</strong>
                            <p class="mb-1">${anomalia.descripcion}</p>
                            <small>Usuarios afectados: ${anomalia.usuarios_afectados ? anomalia.usuarios_afectados.length : 0}</small>
                        </div>
                    `;
                });
                
                if (data.recomendaciones && data.recomendaciones.length > 0) {
                    html += `
                        <div class="mt-3">
                            <h6><i class="fas fa-lightbulb me-2"></i>Recomendaciones:</h6>
                            <ul class="list-unstyled">
                    `;
                    data.recomendaciones.forEach(rec => {
                        html += `<li><i class="fas fa-chevron-right me-2 text-primary"></i>${rec}</li>`;
                    });
                    html += '</ul></div>';
                }
                
                container.innerHTML = html;
            } else {
                container.innerHTML = `
                    <div class="alert alert-success">
                        <i class="fas fa-check-circle me-2"></i>No se detectaron anomalías en el sistema
                    </div>
                `;
            }
        } catch (error) {
            console.error('Error loading anomalias:', error);
        }
    }

    async loadPrediccionAfluencia() {
        try {
            const data = await this.fetchAPI('/ia/prediccion-afluencia');
            
            const ctx = document.getElementById('prediccionChart').getContext('2d');
            
            if (this.charts.prediccion) {
                this.charts.prediccion.destroy();
            }
            
            this.charts.prediccion = new Chart(ctx, {
                type: 'line',
                data: {
                    labels: data.predicciones.map(pred => {
                        const fecha = new Date(pred.fecha);
                        return fecha.toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short' });
                    }),
                    datasets: [{
                        label: 'Ingresos Predichos',
                        data: data.predicciones.map(pred => pred.ingresos_predichos),
                        borderColor: '#00b894',
                        backgroundColor: 'rgba(0, 184, 148, 0.2)',
                        fill: true,
                        tension: 0.4
                    }]
                },
                options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    plugins: {
                        legend: {
                            display: false
                        }
                    },
                    scales: {
                        y: {
                            beginAtZero: true
                        }
                    }
                }
            });
        } catch (error) {
            console.error('Error loading prediccion afluencia:', error);
        }
    }

    async consultarAgente() {
        const query = document.getElementById('nlpQuery').value.trim();
        if (!query) return;
        
        const responseContainer = document.getElementById('nlpResponse');
        responseContainer.innerHTML = '<div class="loading"><i class="fas fa-spinner fa-spin me-2"></i>Procesando consulta...</div>';
        
        try {
            const response = await fetch(`${this.baseUrl}/ia/consulta`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({ mensaje: query })
            });
            
            const data = await response.json();
            
            responseContainer.innerHTML = `
                <div class="card mt-3">
                    <div class="card-header">
                        <strong>Consulta:</strong> ${data.mensaje_original}
                        <span class="badge bg-primary float-end">Confianza: ${(data.confianza * 100).toFixed(0)}%</span>
                    </div>
                    <div class="card-body">
                        <p><strong>Intención detectada:</strong> ${data.intencion_detectada.replace(/_/g, ' ')}</p>
                        <div class="alert alert-info">
                            <i class="fas fa-robot me-2"></i><strong>Respuesta del Agente:</strong><br>
                            ${data.respuesta_automatica}
                        </div>
                        ${data.requiere_intervencion_humana ? 
                            '<small class="text-warning"><i class="fas fa-exclamation-triangle me-1"></i>Esta consulta podría requerir intervención humana</small>' : 
                            ''
                        }
                    </div>
                </div>
            `;
            
            document.getElementById('nlpQuery').value = '';
            
        } catch (error) {
            console.error('Error consulting agent:', error);
            responseContainer.innerHTML = `
                <div class="alert alert-danger">
                    <i class="fas fa-exclamation-triangle me-2"></i>Error al consultar el agente
                </div>
            `;
        }
    }

    filterByViewMode() {
        const mode = document.getElementById('viewMode').value;
        const tabs = document.querySelectorAll('#dashboardTabs .nav-link');
        
        // Mostrar/ocultar pestañas según el modo
        tabs.forEach(tab => {
            const tabId = tab.getAttribute('data-bs-target');
            switch (mode) {
                case 'biblioteca':
                    tab.style.display = tabId === '#biblioteca' || tabId === '#resumen' ? 'block' : 'none';
                    break;
                case 'acceso':
                    tab.style.display = tabId === '#acceso' || tabId === '#resumen' ? 'block' : 'none';
                    break;
                case 'ia':
                    tab.style.display = tabId === '#ia' || tabId === '#resumen' ? 'block' : 'none';
                    break;
                default:
                    tab.style.display = 'block';
            }
        });
    }

    showLoading() {
        // Implementar si es necesario
    }

    hideLoading() {
        // Implementar si es necesario
    }

    showError(message) {
        console.error(message);
        // Mostrar toast o notificación de error
    }

    async refreshDashboard() {
        await this.loadInitialData();
    }
}

// Funciones globales para compatibilidad
function refreshDashboard() {
    if (window.dashboard) {
        window.dashboard.refreshDashboard();
    }
}

function consultarAgente() {
    if (window.dashboard) {
        window.dashboard.consultarAgente();
    }
}

// Inicializar dashboard cuando el DOM esté listo
$(document).ready(function() {
    window.dashboard = new DashboardController();
});