export const environment = {
  production: false,
  shellMode: true,
  authMode: 'keycloak' as 'legacy' | 'keycloak',
  accessControlUrl: '/api/accesos',
  apiUrl: '/api/gestion',
  graphqlUrl: '/api/gestion/graphql',
  kpisUrl: 'http://localhost:8000',
  agentApiUrl: 'http://localhost:3005',
  keycloak: { url: 'http://localhost:8180', realm: 'biblioteca', clientId: 'biblioteca-shell' }
};
