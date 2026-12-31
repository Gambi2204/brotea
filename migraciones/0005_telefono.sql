-- Clave con la que el celular envía notificaciones. resultado: qué pasó con la última, sin guardar su texto.
CREATE TABLE telefono (
  usuario_id TEXT PRIMARY KEY REFERENCES usuario(id) ON DELETE CASCADE,
  huella TEXT NOT NULL UNIQUE,
  creado TEXT NOT NULL,
  ultimo TEXT,
  resultado TEXT
);
