CREATE TABLE usuario (
  id TEXT PRIMARY KEY,
  google_sub TEXT NOT NULL UNIQUE,
  correo TEXT NOT NULL,
  nombre TEXT NOT NULL,
  creado TEXT NOT NULL
);

-- Se guarda solo la huella del token: quien lea la base no puede entrar con ella.
CREATE TABLE sesion (
  huella TEXT PRIMARY KEY,
  usuario_id TEXT NOT NULL REFERENCES usuario(id) ON DELETE CASCADE,
  expira INTEGER NOT NULL
);
CREATE INDEX sesion_usuario ON sesion(usuario_id);

-- El dinero va siempre en céntimos enteros. categoria NULL = por clasificar.
CREATE TABLE movimiento (
  id TEXT PRIMARY KEY,
  usuario_id TEXT NOT NULL REFERENCES usuario(id) ON DELETE CASCADE,
  sentido TEXT NOT NULL CHECK (sentido IN ('entra', 'sale')),
  centimos INTEGER NOT NULL CHECK (centimos > 0),
  fecha TEXT NOT NULL,
  detalle TEXT NOT NULL,
  clave TEXT NOT NULL,
  categoria TEXT,
  origen TEXT NOT NULL,
  creado TEXT NOT NULL
);
CREATE INDEX movimiento_fecha ON movimiento(usuario_id, fecha);
CREATE INDEX movimiento_pendiente ON movimiento(usuario_id) WHERE categoria IS NULL;

CREATE TABLE regla (
  usuario_id TEXT NOT NULL REFERENCES usuario(id) ON DELETE CASCADE,
  sentido TEXT NOT NULL,
  clave TEXT NOT NULL,
  categoria TEXT NOT NULL,
  PRIMARY KEY (usuario_id, sentido, clave)
);

CREATE TABLE meta (
  id TEXT PRIMARY KEY,
  usuario_id TEXT NOT NULL REFERENCES usuario(id) ON DELETE CASCADE,
  nombre TEXT NOT NULL,
  objetivo INTEGER NOT NULL CHECK (objetivo > 0),
  limite TEXT,
  planta TEXT NOT NULL,
  creado TEXT NOT NULL
);
CREATE INDEX meta_usuario ON meta(usuario_id);

-- Positivo: aporte. Negativo: retiro.
CREATE TABLE aporte (
  id TEXT PRIMARY KEY,
  usuario_id TEXT NOT NULL REFERENCES usuario(id) ON DELETE CASCADE,
  meta_id TEXT NOT NULL REFERENCES meta(id) ON DELETE CASCADE,
  centimos INTEGER NOT NULL CHECK (centimos <> 0),
  fecha TEXT NOT NULL,
  creado TEXT NOT NULL
);
CREATE INDEX aporte_meta ON aporte(usuario_id, meta_id);

-- Solo se agregan filas: lo ganado no se pierde aunque baje una meta.
CREATE TABLE logro (
  usuario_id TEXT NOT NULL REFERENCES usuario(id) ON DELETE CASCADE,
  clave TEXT NOT NULL,
  texto TEXT NOT NULL,
  xp INTEGER NOT NULL,
  fecha TEXT NOT NULL,
  PRIMARY KEY (usuario_id, clave)
);
