-- ahorro: 1 si es para ahorrar o invertir. Se ve en las cuentas, pero no cuenta para el gasto por día.
ALTER TABLE cuenta ADD COLUMN ahorro INTEGER NOT NULL DEFAULT 0;
