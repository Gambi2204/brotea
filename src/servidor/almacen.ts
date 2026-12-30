import type { Aporte, Logro, Meta, Movimiento, Sentido } from '../compartido/dominio';

/** Datos de UNA persona. Quien lo construye fija a quién pertenece; las rutas no pueden pedir los de otra. */
export interface Almacen {
  movimientosDelMes(mes: string): Promise<Movimiento[]>;
  pendientes(): Promise<Movimiento[]>;
  movimiento(id: string): Promise<Movimiento | null>;
  crearMovimiento(m: Movimiento): Promise<void>;
  cambiarMovimiento(m: Movimiento): Promise<void>;
  borrarMovimiento(id: string): Promise<boolean>;
  /** Clasifica los pendientes de ese comercio y dice cuántos fueron. */
  clasificarPendientes(sentido: Sentido, clave: string, categoria: string): Promise<number>;
  contarClasificados(): Promise<number>;

  regla(sentido: Sentido, clave: string): Promise<string | null>;
  guardarRegla(sentido: Sentido, clave: string, categoria: string): Promise<void>;

  metas(): Promise<Meta[]>;
  crearMeta(m: Meta): Promise<void>;
  cambiarMeta(m: Meta): Promise<void>;
  borrarMeta(id: string): Promise<boolean>;
  aportes(): Promise<Aporte[]>;
  /** false si el retiro dejaría la meta en negativo. */
  crearAporte(a: Aporte): Promise<boolean>;

  logros(): Promise<Logro[]>;
  /** true solo la primera vez. */
  otorgar(l: Logro): Promise<boolean>;
}
