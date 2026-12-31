import type { Aporte, Cuenta, Dudoso, Logro, Meta, Movimiento, Sentido, SinCuenta } from '../compartido/dominio';
import type { Hecho, PagoFijo, Plan } from '../compartido/pagos';

/** Datos de UNA persona. Quien lo construye fija a quién pertenece; las rutas no pueden pedir los de otra. */
export interface Almacen {
  movimientosDelMes(mes: string): Promise<Movimiento[]>;
  pendientes(): Promise<Movimiento[]>;
  movimiento(id: string): Promise<Movimiento | null>;
  /** false si ya existe uno con ese id. */
  crearMovimiento(m: Movimiento): Promise<boolean>;
  cambiarMovimiento(m: Movimiento): Promise<void>;
  borrarMovimiento(id: string): Promise<boolean>;
  /** Clasifica los pendientes de ese comercio y dice cuántos fueron. */
  clasificarPendientes(sentido: Sentido, clave: string, categoria: string): Promise<number>;
  contarClasificados(): Promise<number>;

  /** Los que podrían estar repetidos, junto al movimiento al que se parecen. */
  dudosos(): Promise<Dudoso[]>;
  movimientosEntre(desde: string, hasta: string): Promise<Movimiento[]>;
  /** De esos correos, cuáles ya se importaron. */
  correosVistos(correos: string[]): Promise<string[]>;
  /** Marca los correos como vistos y guarda sus movimientos, todo o nada. */
  importar(correos: string[], movimientos: { correo: string; movimiento: Movimiento }[]): Promise<void>;
  reglas(): Promise<{ sentido: Sentido; clave: string; categoria: string }[]>;

  regla(sentido: Sentido, clave: string): Promise<string | null>;
  guardarRegla(sentido: Sentido, clave: string, categoria: string): Promise<void>;

  cuentas(): Promise<Cuenta[]>;
  crearCuenta(c: Cuenta): Promise<void>;
  cambiarCuenta(c: Cuenta): Promise<void>;
  /** Sus movimientos se conservan, sin cuenta. */
  borrarCuenta(id: string): Promise<boolean>;
  /** Movimientos con alguna cuenta, desde ese día: los que hacen falta para los saldos. */
  movimientosConCuenta(desde: string): Promise<Movimiento[]>;
  /** Terminaciones que llegaron en avisos y todavía no tienen cuenta. */
  sinCuenta(): Promise<SinCuenta[]>;
  asignarTerminacion(cuenta: string, origen: string, terminacion: string): Promise<void>;

  fijos(): Promise<{ plan: Plan; pagos: PagoFijo[]; hechos: Hecho[] }>;
  guardarPlan(p: Plan): Promise<void>;
  crearPago(p: PagoFijo): Promise<void>;
  cambiarPago(p: PagoFijo): Promise<void>;
  borrarPago(id: string): Promise<boolean>;
  marcarPago(h: Hecho): Promise<void>;
  desmarcarPago(h: Hecho): Promise<void>;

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
