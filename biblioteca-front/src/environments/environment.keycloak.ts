// Cliente publico: no contiene secretos. Tokens solo en memoria del navegador.
export const environment = {
  production: false,
  authMode: 'keycloak' as 'legacy' | 'keycloak',
  accessControlUrl: 'http://localhost:3001',
  apiUrl: 'http://localhost:8082',
  graphqlUrl: 'http://localhost:8082/graphql',
  kpisUrl: 'http://localhost:8000',
  agentApiUrl: 'http://localhost:3005',
  keycloak: { url: 'http://localhost:8180', realm: 'biblioteca', clientId: 'biblioteca-angular' }
};
