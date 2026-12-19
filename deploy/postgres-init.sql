-- Inicializa la base de datos adicional para Keycloak en el mismo servidor PostgreSQL 16.
-- La base de datos principal 'biblioteca' la crea POSTGRES_DB automáticamente.
SELECT 'CREATE DATABASE keycloak'
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'keycloak')\gexec
