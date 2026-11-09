-- MySQL 8. Ejecutar una vez antes de iniciar el backend actualizado.
-- Conserva tablas y datos. No ejecutar los antiguos scripts de semillas.
-- Permite repetir la migracion sin restablecer habilitaciones existentes.
SET @ddl = IF(
  (SELECT COUNT(*) FROM information_schema.columns
   WHERE table_schema = DATABASE() AND table_name = 'miembro' AND column_name = 'habilitado') = 0,
  'ALTER TABLE miembro ADD COLUMN habilitado BIT(1) NOT NULL DEFAULT 0',
  'SELECT 1');
PREPARE stmt FROM @ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;
UPDATE miembro SET habilitado = FALSE WHERE habilitado IS NULL;
ALTER TABLE miembro MODIFY COLUMN habilitado BIT(1) NOT NULL DEFAULT 0;
