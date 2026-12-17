-- Participante PostgreSQL de la SAGA. Migracion aditiva, sin tocar tablas existentes.
CREATE TABLE qr_reemplazo_saga (
    saga_id UUID PRIMARY KEY,
    miembro_id BIGINT NOT NULL REFERENCES miembro(id) ON DELETE CASCADE,
    estado VARCHAR(16) NOT NULL CHECK (estado IN ('PENDING','CONFIRMED','CANCELLED')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX qr_reemplazo_miembro ON qr_reemplazo_saga(miembro_id);
