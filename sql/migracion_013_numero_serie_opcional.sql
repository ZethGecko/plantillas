-- ============================================================
-- Migración 013: numero_serie opcional (DEFAULT '')
-- ============================================================
-- Cambia numero_serie de NOT NULL sin default a permitir cadena vacía,
-- evitando errores de integridad cuando el bien no tiene número de serie.
-- ============================================================

ALTER TABLE fichas_tecnicas
    ALTER COLUMN numero_serie TYPE VARCHAR(100),
    ALTER COLUMN numero_serie SET DEFAULT '',
    ALTER COLUMN numero_serie DROP NOT NULL;

-- Actualizar registros existentes que tengan NULL a cadena vacía
UPDATE fichas_tecnicas
SET numero_serie = ''
WHERE numero_serie IS NULL;

-- Comentario para documentar el cambio
COMMENT ON COLUMN fichas_tecnicas.numero_serie IS
    'Número de serie del bien físico. Puede estar vacío si el bien no tiene serie.';
