-- saldo: céntimos que había en el momento "desde"; en una tarjeta de crédito la deuda va en negativo.
CREATE TABLE cuenta (
  id TEXT PRIMARY KEY,
  usuario_id TEXT NOT NULL REFERENCES usuario(id) ON DELETE CASCADE,
  nombre TEXT NOT NULL,
  banco TEXT NOT NULL,
  tipo TEXT NOT NULL CHECK (tipo IN ('debito', 'credito', 'efectivo')),
  saldo INTEGER NOT NULL,
  linea INTEGER,
  terminaciones TEXT NOT NULL,
  yape INTEGER NOT NULL,
  desde TEXT NOT NULL,
  creado TEXT NOT NULL
);
CREATE INDEX cuenta_usuario ON cuenta(usuario_id);

-- cuenta: de dónde sale o a dónde entra. destino: a qué cuenta propia pasó. terminacion: 4 dígitos que trae el aviso.
ALTER TABLE movimiento ADD COLUMN cuenta TEXT;
ALTER TABLE movimiento ADD COLUMN destino TEXT;
ALTER TABLE movimiento ADD COLUMN terminacion TEXT;
