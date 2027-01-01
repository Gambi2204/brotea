import type { Fijos } from './pagos';

export type Sentido = 'entra' | 'sale';
export type Planta = 'flor' | 'cactus' | 'arbusto' | 'arbol';

export interface Movimiento {
  id: string; sentido: Sentido; centimos: number; fecha: string;
  detalle: string; clave: string; categoria: string | null; origen: string; creado: string;
  /** Formato del correo del que salió; null si se anotó a mano. */
  aviso: string | null;
  /** Id de otro movimiento que podría ser el mismo. */
  doble: string | null;
  /** Cuenta de la que sale o a la que entra; null si no se sabe. */
  cuenta: string | null;
  /** La otra cuenta propia, cuando es "entre mis cuentas": a la que pasó o, si es un ingreso, de la que salió. */
  destino: string | null;
  /** Últimos 4 dígitos que trae el aviso. */
  terminacion: string | null;
}
/** Con un monto grande o en feriado, el banco retiene el dinero y avisa recién al procesarlo. */
export const DIAS_RETENCION = 5;
export type TipoCuenta = 'debito' | 'credito' | 'efectivo';
export interface Cuenta {
  id: string; nombre: string; banco: string; tipo: TipoCuenta;
  /** Lo que había en el momento "desde". La deuda de una tarjeta va en negativo. */
  saldo: number; linea: number | null; terminaciones: string[]; yape: boolean; desde: string; creado: string;
  /** Para ahorrar o invertir: no cuenta para el gasto por día. */
  ahorro: boolean;
  automatico: Automatico | null;
}
/** Un ahorro que se llena solo, como los Wardaditos. El banco no avisa cada vez, así que se calcula. */
export interface Automatico {
  /** La cuenta de donde sale. */
  cuenta: string;
  /** Céntimos que guarda cada día. */
  diario: number | null;
  /** Redondea cada gasto a un múltiplo de estos céntimos y guarda la diferencia. */
  vuelto: number | null;
  inicio: string;
}
export interface CuentaVista extends Cuenta { actual: number }
export interface SinCuenta { origen: string; terminacion: string; n: number }
export interface Dudoso { nuevo: Movimiento; otro: Movimiento }
export interface Meta { id: string; nombre: string; objetivo: number; limite: string | null; planta: Planta; creado: string }
export interface Aporte { id: string; metaId: string; centimos: number; fecha: string; creado: string }
export interface Logro { clave: string; texto: string; xp: number; fecha: string }

export interface MetaVista extends Meta {
  ahorrado: number; aportes: Aporte[];
  /** Céntimos al mes que viene separando; 0 si no hay ritmo. */
  ritmo: number;
  mesesRestantes: number | null;
  /** Céntimos al mes que necesita para llegar a la fecha límite. */
  necesario: number | null;
}
export interface Estado {
  usuario: { id: string; nombre: string }; mes: string; hoy: string;
  resumen: { entra: number; sale: number; separado: number; porCategoria: { categoria: string; centimos: number }[] };
  movimientos: Movimiento[]; pendientes: Movimiento[]; dudosos: Dudoso[]; metas: MetaVista[];
  cuentas: CuentaVista[]; sinCuenta: SinCuenta[];
  logros: Logro[]; nivel: Nivel; fijos: Fijos;
}
export interface Nivel { nivel: number; xp: number; desde: number; hasta: number }

/** Pasar dinero entre cuentas propias no es gasto ni ingreso: queda fuera de los totales. */
export const PROPIA = 'propia';

/** Totales de unos movimientos. Lo que falta clasificar también cuenta. */
export function resumir(movimientos: Movimiento[]) {
  const cuentan = movimientos.filter((m) => m.categoria !== PROPIA);
  const total = (s: Sentido) => cuentan.filter((m) => m.sentido === s).reduce((t, m) => t + m.centimos, 0);
  const suma = new Map<string, number>();
  for (const m of cuentan) if (m.sentido === 'sale') {
    const k = m.categoria ?? 'pendiente';
    suma.set(k, (suma.get(k) ?? 0) + m.centimos);
  }
  return {
    entra: total('entra'), sale: total('sale'),
    porCategoria: [...suma].map(([categoria, centimos]) => ({ categoria, centimos })).sort((x, y) => y.centimos - x.centimos),
  };
}

export const CATEGORIAS: Record<Sentido, Record<string, string>> = {
  sale: {
    comida: 'Comida', transporte: 'Transporte', casa: 'Casa', servicios: 'Servicios', salidas: 'Salidas',
    familia: 'Familia', salud: 'Salud', educacion: 'Educación', ropa: 'Ropa', tecnologia: 'Tecnología',
    suscripciones: 'Suscripciones', deudas: 'Deudas', otros: 'Otros', [PROPIA]: 'Entre mis cuentas',
  },
  entra: {
    sueldo: 'Sueldo', proyectos: 'Proyectos', ventas: 'Ventas', apoyo: 'Apoyo familiar', inversiones: 'Inversiones',
    devolucion: 'Devolución', otros: 'Otros', [PROPIA]: 'Entre mis cuentas',
  },
};

const soles = new Intl.NumberFormat('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const dinero = (centimos: number) => `${centimos < 0 ? '-' : ''}S/ ${soles.format(Math.abs(centimos) / 100)}`;

/** Lee lo que escribe una persona ("12.5", "12,50", "1,200", "S/ 1,200.90"). null si no se entiende. */
export function leerMonto(texto: string): number | null {
  let t = texto.replace(/s\/\.?/i, '').replace(/\s/g, '');
  t = /^\d{1,3}(,\d{3})+(\.\d{1,2})?$/.test(t) ? t.replace(/,/g, '') : t.replace(',', '.');
  const m = /^(\d{1,9})(?:\.(\d{1,2}))?$/.exec(t);
  if (!m) return null;
  const total = Number(m[1]) * 100 + Number((m[2] ?? '').padEnd(2, '0'));
  return total > 0 ? total : null;
}

/** Como leerMonto, pero acepta cero: una cuenta puede estar vacía. */
export const leerSaldo = (texto: string): number | null =>
  leerMonto(texto) ?? (/^0+(?:[.,]0{1,2})?$/.test(texto.replace(/s\/\.?/i, '').trim()) ? 0 : null);

/** Nombre del comercio sin tildes, números de local ni signos, para reconocerlo la próxima vez. */
export function claveDe(detalle: string): string {
  const limpio = detalle.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const sinNumeros = limpio.replace(/[^a-z\s]/g, ' ').replace(/\s+/g, ' ').trim();
  return sinNumeros || limpio.trim();
}

export function fechaValida(f: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(f)) return false;
  const d = new Date(`${f}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === f;
}

export const hoyEnLima = (ahora = new Date()) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima', year: 'numeric', month: '2-digit', day: '2-digit' }).format(ahora);

const DIA = 86_400_000;
export const sumarDias = (f: string, n: number) => new Date(Date.parse(`${f}T00:00:00Z`) + n * DIA).toISOString().slice(0, 10);
export const diasEntre = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DIA);
export function moverMes(mes: string, n: number): string {
  const [a, m] = mes.split('-').map(Number) as [number, number];
  return new Date(Date.UTC(a, m - 1 + n, 1)).toISOString().slice(0, 7);
}

const VENTANA = 90;
const MES = 30;

export function verMeta(meta: Meta, aportes: Aporte[], hoy: string): MetaVista {
  const ahorrado = aportes.reduce((s, a) => s + a.centimos, 0);
  const restante = Math.max(0, meta.objetivo - ahorrado);
  const recientes = aportes.filter((a) => diasEntre(a.fecha, hoy) < VENTANA);
  let ritmo = 0;
  if (recientes.length) {
    const primero = aportes.reduce((min, a) => (a.fecha < min ? a.fecha : min), hoy);
    // Con menos de un mes de historia se cuenta como un mes, para no prometer de más.
    const dias = Math.min(VENTANA, Math.max(MES, diasEntre(primero, hoy) + 1));
    ritmo = Math.max(0, Math.round((recientes.reduce((s, a) => s + a.centimos, 0) / dias) * MES));
  }
  const dias = meta.limite ? diasEntre(hoy, meta.limite) : null;
  return {
    ...meta, ahorrado, aportes, ritmo,
    mesesRestantes: restante > 0 && ritmo > 0 ? Math.ceil(restante / ritmo) : null,
    necesario: restante > 0 && dias !== null && dias > 0 ? Math.ceil(restante / Math.max(1, dias / MES)) : null,
  };
}

export const avance = (m: { ahorrado: number; objetivo: number }) => Math.max(0, Math.min(1, m.ahorrado / m.objetivo));

export const ETAPAS = [
  { desde: 0.1, nombre: 'ya brotó', xp: 20 },
  { desde: 0.25, nombre: 'llegó a la cuarta parte', xp: 30 },
  { desde: 0.5, nombre: 'llegó a la mitad', xp: 50 },
  { desde: 0.75, nombre: 'pasó las tres cuartas partes', xp: 60 },
  { desde: 1, nombre: 'está completa', xp: 120 },
] as const;

/** Nivel n empieza en 30·n·(n-1): 0, 60, 180, 360, 600... */
export function nivelDe(xp: number): Nivel {
  const inicio = (n: number) => 30 * n * (n - 1);
  let nivel = 1;
  while (xp >= inicio(nivel + 1)) nivel++;
  return { nivel, xp, desde: inicio(nivel), hasta: inicio(nivel + 1) };
}
