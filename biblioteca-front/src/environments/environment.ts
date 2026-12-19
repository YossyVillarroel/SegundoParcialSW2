// Configuración de entorno para desarrollo local
export const environment = {
    production: false,
    authMode: 'legacy' as 'legacy' | 'keycloak',
    keycloak: { url: 'http://localhost:8180', realm: 'biblioteca', clientId: 'biblioteca-angular' },
    accessControlUrl: 'http://localhost:3001',
    apiUrl: 'http://localhost:8080',
    graphqlUrl: 'http://localhost:8080/graphql',
    kpisUrl: 'http://localhost:8000',
    agentApiUrl: 'http://localhost:3005',
};
