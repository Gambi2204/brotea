-- aviso: formato del correo del que salió (NULL = anotado a mano). doble: id del movimiento al que se parece.
ALTER TABLE movimiento ADD COLUMN aviso TEXT;
ALTER TABLE movimiento ADD COLUMN doble TEXT;

-- Correos ya importados. Sobrevive al movimiento: si lo borras, no vuelve a aparecer.
CREATE TABLE correo_visto (
  usuario_id TEXT NOT NULL REFERENCES usuario(id) ON DELETE CASCADE,
  correo TEXT NOT NULL,
  PRIMARY KEY (usuario_id, correo)
);

CREATE TABLE conexion (
  usuario_id TEXT PRIMARY KEY REFERENCES usuario(id) ON DELETE CASCADE,
  huella TEXT NOT NULL UNIQUE,
  titular TEXT NOT NULL,
  creado TEXT NOT NULL,
  ultimo TEXT
);
