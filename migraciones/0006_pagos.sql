-- dias_cobro: JSON con los días del mes en que cobra. descartados: JSON con los comercios que no quiso como pago fijo.
CREATE TABLE plan (
  usuario_id TEXT PRIMARY KEY REFERENCES usuario(id) ON DELETE CASCADE,
  dias_cobro TEXT,
  apartar_metas INTEGER NOT NULL,
  descartados TEXT NOT NULL
);

-- centimos NULL: toda la deuda de la tarjeta. clave: comercio con el que se reconoce el pago al llegar.
CREATE TABLE pago (
  id TEXT PRIMARY KEY,
  usuario_id TEXT NOT NULL REFERENCES usuario(id) ON DELETE CASCADE,
  nombre TEXT NOT NULL,
  centimos INTEGER,
  dia INTEGER NOT NULL,
  categoria TEXT,
  cuenta TEXT,
  tarjeta TEXT,
  clave TEXT NOT NULL,
  creado TEXT NOT NULL
);
CREATE INDEX pago_usuario ON pago(usuario_id);

-- Pagos que la persona marcó como hechos, por mes de vencimiento.
CREATE TABLE pago_hecho (
  usuario_id TEXT NOT NULL REFERENCES usuario(id) ON DELETE CASCADE,
  pago_id TEXT NOT NULL REFERENCES pago(id) ON DELETE CASCADE,
  mes TEXT NOT NULL,
  PRIMARY KEY (pago_id, mes)
);
CREATE INDEX pago_hecho_usuario ON pago_hecho(usuario_id);
