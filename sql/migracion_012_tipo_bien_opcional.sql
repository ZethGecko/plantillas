-- Migración 012: Hacer tipo_bien_id opcional en items_especificacion
-- El tipo de bien ahora se determina automáticamente en la Ficha Técnica,
-- no es necesario seleccionarlo al registrar la ET recibida.
-- También elimina la columna clasificador de items_especificacion ya que
-- no se usa más en el flujo de ET.

-- Hacer tipo_bien_id nullable
ALTER TABLE items_especificacion ALTER COLUMN tipo_bien_id DROP NOT NULL;

-- Crear un tipo de bien genérico por defecto si no existe
INSERT INTO tipos_bien (nombre, caracteristicas_tipicas, requiere_serie)
SELECT 'BIEN GENERAL', '[]'::jsonb, TRUE
WHERE NOT EXISTS (SELECT 1 FROM tipos_bien WHERE nombre = 'BIEN GENERAL');
