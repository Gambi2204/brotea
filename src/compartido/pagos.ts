import { PROPIA, diasEntre, hoyEnLima, moverMes, sumarDias, type CuentaVista, type Movimiento } from './dominio';

export interface Plan {
  /** Días del mes en que cobra. Vacío: sin día fijo, se calcula hasta fin de mes. null: todavía no lo dijo. */
  diasCobro: number[] | null;
  /** Lo ahorrado en metas está en estas mismas cuentas: no se cuenta como disponible. */
  apartarMetas: boolean;
  descartados: string[];
}
export interface PagoFijo {
  id: string; nombre: string;
  /** null: toda la deuda de la tarjeta. */
  centimos: number | null;
  dia: number; categoria: string | null; cuenta: string | null;
  /** Tarjeta de crédito que se paga con esto. */
  tarjeta: string | null;
  clave: string; creado: string;
}
export interface Hecho { pago: string; mes: string }
export interface Pagado extends Hecho { /** Cuándo y cuánto, si se reconoció en un movimiento. */ fecha: string | null; centimos: number | null; marcado: boolean }
export interface Sugerencia { clave: string; nombre: string; centimos: number; dia: number; categoria: string | null; cuenta: string | null }
export interface Fijos { plan: Plan; pagos: PagoFijo[]; pagados: Pagado[]; sugerencias: Sugerencia[] }

export const PLAN_VACIO: Plan = { diasCobro: null, apartarMetas: false, descartados: [] };
/** Cuántos días de movimientos hacen falta para reconocer y sugerir pagos. */
export const HISTORIA = 110;
const ANTES = 10, DESPUES = 15;

/** El día 31 cae en el último día de los meses más cortos. */
export function fechaDe(mes: string, dia: number): string {
  const ultimo = Number(sumarDias(`${moverMes(mes, 1)}-01`, -1).slice(8));
  return `${mes}-${String(Math.min(dia, ultimo)).padStart(2, '0')}`;
}

export function proximoCobro(dias: number[], hoy: string): string {
  const mes = hoy.slice(0, 7);
  if (!dias.length) return `${moverMes(mes, 1)}-01`;
  return [mes, moverMes(mes, 1)].flatMap((m) => dias.map((d) => fechaDe(m, d))).filter((f) => f > hoy).sort()[0]!;
}

/** Qué pagos ya se hicieron, porque la persona lo dijo o porque llegó el movimiento. */
export function reconocer(pagos: PagoFijo[], hechos: Hecho[], movimientos: Movimiento[], hoy: string): Pagado[] {
  const mes = hoy.slice(0, 7);
  return pagos.flatMap((p) => [-1, 0, 1, 2].flatMap((n) => {
    const m = moverMes(mes, n), vence = fechaDe(m, p.dia);
    const mov = movimientos.find((x) => x.sentido === 'sale' && x.fecha >= sumarDias(vence, -ANTES) && x.fecha <= sumarDias(vence, DESPUES)
      && (p.tarjeta ? x.destino === p.tarjeta : p.clave !== '' && x.clave === p.clave && x.categoria !== PROPIA));
    const marcado = hechos.some((h) => h.pago === p.id && h.mes === m);
    return mov || marcado ? [{ pago: p.id, mes: m, fecha: mov?.fecha ?? null, centimos: mov?.centimos ?? null, marcado }] : [];
  }));
}

/** Gastos que salen una vez al mes, por un monto parecido y casi el mismo día. */
export function sugerir(movimientos: Movimiento[], pagos: PagoFijo[], descartados: string[], hoy: string): Sugerencia[] {
  const grupos = new Map<string, Movimiento[]>();
  for (const m of movimientos) if (m.sentido === 'sale' && m.clave && m.categoria !== PROPIA) grupos.set(m.clave, [...(grupos.get(m.clave) ?? []), m]);
  return [...grupos].flatMap(([clave, ms]) => {
    const ultimo = ms.reduce((a, b) => (b.fecha > a.fecha ? b : a));
    const dia = Number(ultimo.fecha.slice(8));
    const parejo = ms.every((m) => Math.abs(m.centimos - ultimo.centimos) <= ultimo.centimos * 0.15 && Math.abs(Number(m.fecha.slice(8)) - dia) <= 5);
    const unoPorMes = ms.length >= 2 && new Set(ms.map((m) => m.fecha.slice(0, 7))).size === ms.length;
    if (!parejo || !unoPorMes || diasEntre(ultimo.fecha, hoy) > 40 || descartados.includes(clave) || pagos.some((p) => p.clave === clave)) return [];
    return [{ clave, nombre: ultimo.detalle, centimos: ultimo.centimos, dia, categoria: ultimo.categoria, cuenta: ultimo.cuenta }];
  }).sort((a, b) => b.centimos - a.centimos).slice(0, 3);
}

export interface Cuota { pago: PagoFijo; mes: string; fecha: string; centimos: number; /** Se carga a una tarjeta de crédito: hoy no sale de las cuentas. */ conTarjeta: boolean; pagado?: Pagado }
export interface Calculo {
  cobro: string; dias: number; tienes: number; faltan: number; metas: number; /** Lo que se guardará solo hasta el cobro. */ automatico: number; libre: number; porDia: number;
  antes: Cuota[]; despues: Cuota[]; pagadas: Cuota[];
}

/** Cuánto queda por día hasta el próximo cobro, descontando los pagos que vencen hasta ese día. */
export function calcular(f: Fijos, cuentas: CuentaVista[], ahorrado: number, hoy: string): Calculo {
  const cobro = proximoCobro(f.plan.diasCobro ?? [], hoy), dias = diasEntre(hoy, cobro), mes = hoy.slice(0, 7);
  const antes: Cuota[] = [], despues: Cuota[] = [], pagadas: Cuota[] = [];
  for (const p of f.pagos) {
    const deuda = p.tarjeta ? Math.max(0, -(cuentas.find((c) => c.id === p.tarjeta)?.actual ?? 0)) : Infinity;
    const centimos = Math.min(p.centimos ?? deuda, deuda);
    const conTarjeta = !p.tarjeta && cuentas.some((c) => c.id === p.cuenta && c.tipo === 'credito');
    let pendiente = false;
    for (const n of [-1, 0, 1, 2]) {
      const m = moverMes(mes, n), fecha = fechaDe(m, p.dia);
      const cuota = { pago: p, mes: m, fecha, centimos, conTarjeta }, pagado = f.pagados.find((x) => x.pago === p.id && x.mes === m);
      if (pagado) { if (n === 0 || n === 1) pagadas.push({ ...cuota, centimos: pagado.centimos ?? p.centimos ?? 0, pagado }); continue; }
      // Lo que vencía antes de agregarlo, o hace mucho, se da por resuelto. La deuda de una tarjeta se cuenta una sola vez.
      if (fecha < hoyEnLima(new Date(p.creado)) || fecha < sumarDias(hoy, -DESPUES) || (p.tarjeta && (pendiente || (centimos === 0 && fecha <= cobro)))) continue;
      // Lo que vence el mismo día del cobro también se aparta: el sueldo puede demorar.
      if (fecha <= cobro) { antes.push(cuota); pendiente = true; }
      else if (!pendiente) { despues.push(cuota); pendiente = true; }
    }
  }
  const orden = (a: Cuota, b: Cuota) => a.fecha.localeCompare(b.fecha) || a.pago.nombre.localeCompare(b.pago.nombre);
  const suma = (xs: number[]) => xs.reduce((s, x) => s + x, 0);
  const tienes = suma(cuentas.filter((c) => c.tipo !== 'credito' && !c.ahorro).map((c) => c.actual));
  const faltan = suma(antes.filter((c) => !c.conTarjeta).map((c) => c.centimos)), metas = f.plan.apartarMetas ? ahorrado : 0;
  // Lo que se guardará solo hasta el cobro tampoco se puede gastar.
  const automatico = dias * suma(cuentas.filter((c) => c.automatico?.diario && cuentas.some((o) => o.id === c.automatico!.cuenta && !o.ahorro)).map((c) => c.automatico!.diario!));
  const libre = tienes - faltan - metas - automatico;
  return { cobro, dias, tienes, faltan, metas, automatico, libre, porDia: Math.max(0, Math.floor(libre / dias)), antes: antes.sort(orden), despues: despues.sort(orden), pagadas: pagadas.sort(orden) };
}
