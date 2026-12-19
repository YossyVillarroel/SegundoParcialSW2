// Configuración de entorno para producción
// Las URLs se pueden sobrescribir con variables de entorno en tiempo de build
export const environment = {
    production: true,
    // Estas URLs se pueden reemplazar en el build con variables de entorno
    apiUrl: '${API_URL}' || 'http://localhost:8080',
    graphqlUrl: '${GRAPHQL_URL}' || 'http://localhost:8080/graphql',
    kpisUrl: '${KPIS_URL}' || 'http://localhost:8000',
    agentApiUrl: '${AGENT_API_URL}' || 'http://localhost:3005',
};
