import type { Aporte, Logro, Meta, Movimiento, Sentido } from '../compartido/dominio';
import type { Almacen } from './almacen';

export interface Datos {
  movimientos: Movimiento[]; reglas: Record<string, string>; metas: Meta[]; aportes: Aporte[]; logros: Logro[];
}
export const datosVacios = (): Datos => ({ movimientos: [], reglas: {}, metas: [], aportes: [], logros: [] });

const recientes = <T extends { fecha: string; creado: string }>(xs: T[]) =>
  [...xs].sort((a, b) => b.fecha.localeCompare(a.fecha) || b.creado.localeCompare(a.creado));

/** Para la demostración (todo ocurre en el navegador, no se envía nada) y para las pruebas. */
export class AlmacenMemoria implements Almacen {
  constructor(public datos: Datos = datosVacios(), private alCambiar: (d: Datos) => void = () => {}) {}
  private listo<T>(valor: T): Promise<T> { this.alCambiar(this.datos); return Promise.resolve(valor); }

  async movimientosDelMes(mes: string) { return recientes(this.datos.movimientos.filter((m) => m.fecha.startsWith(mes))); }
  async pendientes() { return recientes(this.datos.movimientos.filter((m) => m.categoria === null)); }
  async movimiento(id: string) { return this.datos.movimientos.find((m) => m.id === id) ?? null; }
  crearMovimiento(m: Movimiento) { this.datos.movimientos.push(m); return this.listo(undefined); }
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

  async regla(sentido: Sentido, clave: string) { return this.datos.reglas[`${sentido}:${clave}`] ?? null; }
  guardarRegla(sentido: Sentido, clave: string, categoria: string) {
    this.datos.reglas[`${sentido}:${clave}`] = categoria;
    return this.listo(undefined);
  }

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
