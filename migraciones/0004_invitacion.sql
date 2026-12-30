-- Un solo enlace vigente. Al crear otro, el anterior deja de servir.
CREATE TABLE invitacion (
  unica INTEGER PRIMARY KEY CHECK (unica = 1),
  codigo TEXT NOT NULL
);
