import type { Aporte, Cuenta, Logro, Meta, Movimiento, Sentido, SinCuenta } from '../compartido/dominio';
import { PLAN_VACIO, type Hecho, type PagoFijo, type Plan } from '../compartido/pagos';
import type { Almacen } from './almacen';

export interface Datos {
  movimientos: Movimiento[]; reglas: Record<string, string>; metas: Meta[]; aportes: Aporte[]; logros: Logro[]; vistos: string[]; cuentas: Cuenta[];
  plan: Plan; pagos: PagoFijo[]; hechos: Hecho[];
}
export const datosVacios = (): Datos => ({ movimientos: [], reglas: {}, metas: [], aportes: [], logros: [], vistos: [], cuentas: [], plan: PLAN_VACIO, pagos: [], hechos: [] });

const recientes = <T extends { fecha: string; creado: string }>(xs: T[]) =>
  [...xs].sort((a, b) => b.fecha.localeCompare(a.fecha) || b.creado.localeCompare(a.creado));

/** Para la demostración (todo ocurre en el navegador, no se envía nada) y para las pruebas. */
export class AlmacenMemoria implements Almacen {
  constructor(public datos: Datos = datosVacios(), private alCambiar: (d: Datos) => void = () => {}) {}
  private listo<T>(valor: T): Promise<T> { this.alCambiar(this.datos); return Promise.resolve(valor); }

  async movimientosDelMes(mes: string) { return recientes(this.datos.movimientos.filter((m) => m.fecha.startsWith(mes))); }
  async pendientes() { return recientes(this.datos.movimientos.filter((m) => m.categoria === null)); }
  async movimiento(id: string) { return this.datos.movimientos.find((m) => m.id === id) ?? null; }
  crearMovimiento(m: Movimiento) {
    const nuevo = !this.datos.movimientos.some((x) => x.id === m.id);
    if (nuevo) this.datos.movimientos.push(m);
    return this.listo(nuevo);
  }
  cambiarMovimiento(m: Movimiento) {
    this.datos.movimientos = this.datos.movimientos.map((x) => (x.id === m.id ? m : x));
    return this.listo(undefined);
  }
  borrarMovimiento(id: string) {
    const antes = this.datos.movimientos.length;
    this.datos.movimientos = this.datos.movimientos.filter((m) => m.id !== id);
    return this.listo(this.datos.movimientos.length < antes);
  }
  clasificarPendientes(sentido: Sentido, clave: string, categoria: string) {
    let n = 0;
    this.datos.movimientos = this.datos.movimientos.map((m) =>
      m.categoria === null && m.sentido === sentido && m.clave === clave ? (n++, { ...m, categoria }) : m);
    return this.listo(n);
  }
  async contarClasificados() { return this.datos.movimientos.filter((m) => m.categoria !== null).length; }

  async dudosos() {
    return recientes(this.datos.movimientos.filter((m) => m.doble)).flatMap((nuevo) =>
      this.datos.movimientos.filter((o) => o.id === nuevo.doble).map((otro) => ({ nuevo, otro })));
  }
  async movimientosEntre(desde: string, hasta: string) { return this.datos.movimientos.filter((m) => m.fecha >= desde && m.fecha <= hasta); }
  async correosVistos(correos: string[]) { return correos.filter((c) => this.datos.vistos.includes(c)); }
  importar(correos: string[], movimientos: { correo: string; movimiento: Movimiento }[]) {
    this.datos.movimientos.push(...movimientos.filter((x) => !this.datos.vistos.includes(x.correo)).map((x) => x.movimiento));
    this.datos.vistos = [...new Set([...this.datos.vistos, ...correos])];
    return this.listo(undefined);
  }
  async reglas() {
    return Object.entries(this.datos.reglas).map(([k, categoria]) => {
      const i = k.indexOf(':');
      return { sentido: k.slice(0, i) as Sentido, clave: k.slice(i + 1), categoria };
    });
  }

  async regla(sentido: Sentido, clave: string) { return this.datos.reglas[`${sentido}:${clave}`] ?? null; }
  guardarRegla(sentido: Sentido, clave: string, categoria: string) {
    this.datos.reglas[`${sentido}:${clave}`] = categoria;
    return this.listo(undefined);
  }

  async cuentas() { return [...this.datos.cuentas].sort((a, b) => a.creado.localeCompare(b.creado)); }
  crearCuenta(c: Cuenta) { this.datos.cuentas.push(c); return this.listo(undefined); }
  cambiarCuenta(c: Cuenta) { this.datos.cuentas = this.datos.cuentas.map((x) => (x.id === c.id ? c : x)); return this.listo(undefined); }
  borrarCuenta(id: string) {
    const antes = this.datos.cuentas.length;
    this.datos.cuentas = this.datos.cuentas.filter((c) => c.id !== id);
    this.datos.movimientos = this.datos.movimientos.map((m) => ({ ...m, cuenta: m.cuenta === id ? null : m.cuenta, destino: m.destino === id ? null : m.destino }));
    this.datos.pagos = this.datos.pagos.filter((p) => p.tarjeta !== id).map((p) => (p.cuenta === id ? { ...p, cuenta: null } : p));
    return this.listo(this.datos.cuentas.length < antes);
  }
  async movimientosConCuenta(desde: string) { return this.datos.movimientos.filter((m) => m.fecha >= desde && (m.cuenta || m.destino)); }
  async sinCuenta() {
    const grupos = new Map<string, SinCuenta>();
    for (const m of this.datos.movimientos) if (!m.cuenta && m.terminacion) {
      const k = `${m.origen}:${m.terminacion}`, g = grupos.get(k) ?? { origen: m.origen, terminacion: m.terminacion, n: 0 };
      g.n++; grupos.set(k, g);
    }
    return [...grupos.values()].sort((a, b) => b.n - a.n || a.terminacion.localeCompare(b.terminacion));
  }
  asignarTerminacion(cuenta: string, origen: string, terminacion: string) {
    this.datos.movimientos = this.datos.movimientos.map((m) => (!m.cuenta && m.origen === origen && m.terminacion === terminacion ? { ...m, cuenta } : m));
    return this.listo(undefined);
  }

  async fijos() { const { plan, pagos, hechos } = this.datos; return { plan, pagos: [...pagos], hechos }; }
  guardarPlan(p: Plan) { this.datos.plan = p; return this.listo(undefined); }
  crearPago(p: PagoFijo) { this.datos.pagos.push(p); return this.listo(undefined); }
  cambiarPago(p: PagoFijo) { this.datos.pagos = this.datos.pagos.map((x) => (x.id === p.id ? p : x)); return this.listo(undefined); }
  borrarPago(id: string) {
    const antes = this.datos.pagos.length;
    this.datos.pagos = this.datos.pagos.filter((p) => p.id !== id);
    this.datos.hechos = this.datos.hechos.filter((h) => h.pago !== id);
    return this.listo(this.datos.pagos.length < antes);
  }
  marcarPago(h: Hecho) { void this.desmarcarPago(h); this.datos.hechos.push(h); return this.listo(undefined); }
  desmarcarPago(h: Hecho) { this.datos.hechos = this.datos.hechos.filter((x) => x.pago !== h.pago || x.mes !== h.mes); return this.listo(undefined); }

  async metas() { return [...this.datos.metas].sort((a, b) => a.creado.localeCompare(b.creado)); }
  crearMeta(m: Meta) { this.datos.metas.push(m); return this.listo(undefined); }
  cambiarMeta(m: Meta) { this.datos.metas = this.datos.metas.map((x) => (x.id === m.id ? m : x)); return this.listo(undefined); }
  borrarMeta(id: string) {
    const antes = this.datos.metas.length;
    this.datos.metas = this.datos.metas.filter((m) => m.id !== id);
    this.datos.aportes = this.datos.aportes.filter((a) => a.metaId !== id);
    return this.listo(this.datos.metas.length < antes);
  }
  async aportes() { return recientes(this.datos.aportes); }
  crearAporte(a: Aporte) {
    const saldo = this.datos.aportes.filter((x) => x.metaId === a.metaId).reduce((s, x) => s + x.centimos, 0);
    if (!this.datos.metas.some((m) => m.id === a.metaId) || saldo + a.centimos < 0) return Promise.resolve(false);
    this.datos.aportes.push(a);
    return this.listo(true);
  }

  async logros() { return [...this.datos.logros].reverse().sort((a, b) => b.fecha.localeCompare(a.fecha)); }
  otorgar(l: Logro) {
    if (this.datos.logros.some((x) => x.clave === l.clave)) return Promise.resolve(false);
    this.datos.logros.push(l);
    return this.listo(true);
  }
}
