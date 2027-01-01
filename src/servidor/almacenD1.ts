import type { Aporte, Cuenta, Dudoso, Logro, Meta, Movimiento, Sentido, SinCuenta } from '../compartido/dominio';
import type { Hecho, PagoFijo, Plan } from '../compartido/pagos';
import type { Almacen } from './almacen';

const MOV = 'id, sentido, centimos, fecha, detalle, clave, categoria, origen, creado, aviso, doble, cuenta, destino, terminacion';
const CUE = 'id, nombre, banco, tipo, saldo, linea, terminaciones, yape, desde, creado, ahorro, automatico';
const PAG = 'id, nombre, centimos, dia, categoria, cuenta, tarjeta, clave, creado';
type FilaCuenta = Omit<Cuenta, 'terminaciones' | 'yape' | 'ahorro' | 'automatico'> & { automatico: string | null; terminaciones: string; yape: number; ahorro: number };

export class AlmacenD1 implements Almacen {
  constructor(private bd: D1Database, private usuario: string) {}

  private sql(texto: string, ...valores: unknown[]) {
    return this.bd.prepare(texto).bind(this.usuario, ...valores);
  }
  private async todas<T>(texto: string, ...valores: unknown[]) {
    return (await this.sql(texto, ...valores).all<T>()).results;
  }
  private async cambios(texto: string, ...valores: unknown[]) {
    return (await this.sql(texto, ...valores).run()).meta.changes;
  }

  movimientosDelMes(mes: string) {
    return this.todas<Movimiento>(
      `SELECT ${MOV} FROM movimiento WHERE usuario_id = ?1 AND fecha >= ?2 AND fecha <= ?3 ORDER BY fecha DESC, creado DESC`,
      `${mes}-01`, `${mes}-31`);
  }
  pendientes() {
    return this.todas<Movimiento>(`SELECT ${MOV} FROM movimiento WHERE usuario_id = ?1 AND categoria IS NULL ORDER BY fecha DESC, creado DESC`);
  }
  movimiento(id: string) {
    return this.sql(`SELECT ${MOV} FROM movimiento WHERE usuario_id = ?1 AND id = ?2`, id).first<Movimiento>();
  }
  async crearMovimiento(m: Movimiento) {
    return (await this.cambios(`INSERT INTO movimiento (usuario_id, ${MOV}) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15) ON CONFLICT (id) DO NOTHING`,
      m.id, m.sentido, m.centimos, m.fecha, m.detalle, m.clave, m.categoria, m.origen, m.creado, m.aviso, m.doble, m.cuenta, m.destino, m.terminacion)) > 0;
  }
  async cambiarMovimiento(m: Movimiento) {
    await this.sql(`UPDATE movimiento SET sentido = ?3, centimos = ?4, fecha = ?5, detalle = ?6, clave = ?7, categoria = ?8, doble = ?9, cuenta = ?10, destino = ?11, terminacion = ?12
      WHERE usuario_id = ?1 AND id = ?2`, m.id, m.sentido, m.centimos, m.fecha, m.detalle, m.clave, m.categoria, m.doble, m.cuenta, m.destino, m.terminacion).run();
  }
  async borrarMovimiento(id: string) {
    return (await this.cambios('DELETE FROM movimiento WHERE usuario_id = ?1 AND id = ?2', id)) > 0;
  }
  clasificarPendientes(sentido: Sentido, clave: string, categoria: string) {
    return this.cambios(`UPDATE movimiento SET categoria = ?4
      WHERE usuario_id = ?1 AND sentido = ?2 AND clave = ?3 AND categoria IS NULL`, sentido, clave, categoria);
  }
  async contarClasificados() {
    return (await this.sql('SELECT COUNT(*) AS n FROM movimiento WHERE usuario_id = ?1 AND categoria IS NOT NULL').first<number>('n')) ?? 0;
  }

  async dudosos(): Promise<Dudoso[]> {
    const filas = await this.todas<Movimiento>(`SELECT ${MOV} FROM movimiento n WHERE usuario_id = ?1 AND doble IS NOT NULL
      AND EXISTS (SELECT 1 FROM movimiento o WHERE o.usuario_id = ?1 AND o.id = n.doble) ORDER BY fecha DESC, creado DESC LIMIT 50`);
    if (!filas.length) return [];
    const otros = await this.todas<Movimiento>(`SELECT ${MOV} FROM movimiento WHERE usuario_id = ?1 AND id IN (SELECT value FROM json_each(?2))`,
      JSON.stringify(filas.map((m) => m.doble)));
    return filas.flatMap((nuevo) => otros.filter((o) => o.id === nuevo.doble).map((otro) => ({ nuevo, otro })));
  }
  movimientosEntre(desde: string, hasta: string) {
    return this.todas<Movimiento>(`SELECT ${MOV} FROM movimiento WHERE usuario_id = ?1 AND fecha >= ?2 AND fecha <= ?3`, desde, hasta);
  }
  async correosVistos(correos: string[]) {
    return (await this.todas<{ correo: string }>('SELECT correo FROM correo_visto WHERE usuario_id = ?1 AND correo IN (SELECT value FROM json_each(?2))',
      JSON.stringify(correos))).map((x) => x.correo);
  }
  async importar(correos: string[], movimientos: { correo: string; movimiento: Movimiento }[]) {
    // Una sola consulta por lote: el plan gratuito limita las consultas por petición.
    const campos = MOV.split(', ').map((c) => `json_extract(value, '$.movimiento.${c}')`).join(', ');
    await this.bd.batch([
      this.sql(`INSERT INTO movimiento (usuario_id, ${MOV}) SELECT ?1, ${campos} FROM json_each(?2)
        WHERE json_extract(value, '$.correo') NOT IN (SELECT correo FROM correo_visto WHERE usuario_id = ?1)`, JSON.stringify(movimientos)),
      this.sql('INSERT OR IGNORE INTO correo_visto (usuario_id, correo) SELECT ?1, value FROM json_each(?2)', JSON.stringify(correos)),
    ]);
  }
  reglas() {
    return this.todas<{ sentido: Sentido; clave: string; categoria: string }>('SELECT sentido, clave, categoria FROM regla WHERE usuario_id = ?1');
  }

  regla(sentido: Sentido, clave: string) {
    return this.sql('SELECT categoria FROM regla WHERE usuario_id = ?1 AND sentido = ?2 AND clave = ?3', sentido, clave).first<string>('categoria');
  }
  async guardarRegla(sentido: Sentido, clave: string, categoria: string) {
    await this.sql(`INSERT INTO regla (usuario_id, sentido, clave, categoria) VALUES (?1, ?2, ?3, ?4)
      ON CONFLICT DO UPDATE SET categoria = excluded.categoria`, sentido, clave, categoria).run();
  }

  async cuentas(): Promise<Cuenta[]> {
    return (await this.todas<FilaCuenta>(`SELECT ${CUE} FROM cuenta WHERE usuario_id = ?1 ORDER BY creado`))
      .map((c) => ({ ...c, terminaciones: JSON.parse(c.terminaciones) as string[], yape: Boolean(c.yape), ahorro: Boolean(c.ahorro), automatico: c.automatico ? JSON.parse(c.automatico) as Cuenta['automatico'] : null }));
  }
  async crearCuenta(c: Cuenta) {
    await this.sql(`INSERT INTO cuenta (usuario_id, ${CUE}) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13)`,
      c.id, c.nombre, c.banco, c.tipo, c.saldo, c.linea, JSON.stringify(c.terminaciones), Number(c.yape), c.desde, c.creado, Number(c.ahorro), c.automatico && JSON.stringify(c.automatico)).run();
  }
  async cambiarCuenta(c: Cuenta) {
    await this.sql(`UPDATE cuenta SET nombre = ?3, banco = ?4, tipo = ?5, saldo = ?6, linea = ?7, terminaciones = ?8, yape = ?9, desde = ?10, ahorro = ?11, automatico = ?12
      WHERE usuario_id = ?1 AND id = ?2`, c.id, c.nombre, c.banco, c.tipo, c.saldo, c.linea, JSON.stringify(c.terminaciones), Number(c.yape), c.desde, Number(c.ahorro), c.automatico && JSON.stringify(c.automatico)).run();
  }
  async borrarCuenta(id: string) {
    const r = await this.bd.batch([
      this.sql('UPDATE movimiento SET cuenta = NULL WHERE usuario_id = ?1 AND cuenta = ?2', id),
      this.sql('UPDATE movimiento SET destino = NULL WHERE usuario_id = ?1 AND destino = ?2', id),
      this.sql('UPDATE pago SET cuenta = NULL WHERE usuario_id = ?1 AND cuenta = ?2', id),
      this.sql('DELETE FROM pago WHERE usuario_id = ?1 AND tarjeta = ?2', id),
      this.sql('DELETE FROM cuenta WHERE usuario_id = ?1 AND id = ?2', id),
    ]);
    return r.at(-1)!.meta.changes > 0;
  }
  movimientosConCuenta(desde: string) {
    return this.todas<Movimiento>(`SELECT ${MOV} FROM movimiento WHERE usuario_id = ?1 AND fecha >= ?2 AND (cuenta IS NOT NULL OR destino IS NOT NULL)`, desde);
  }
  sinCuenta() {
    return this.todas<SinCuenta>(`SELECT origen, terminacion, COUNT(*) AS n FROM movimiento
      WHERE usuario_id = ?1 AND cuenta IS NULL AND terminacion IS NOT NULL GROUP BY origen, terminacion ORDER BY n DESC, terminacion`);
  }
  async asignarTerminacion(cuenta: string, origen: string, terminacion: string) {
    await this.sql('UPDATE movimiento SET cuenta = ?2 WHERE usuario_id = ?1 AND origen = ?3 AND terminacion = ?4 AND cuenta IS NULL', cuenta, origen, terminacion).run();
  }

  async fijos() {
    const [plan, pagos, hechos] = await this.bd.batch([
      this.sql('SELECT dias_cobro, apartar_metas, descartados FROM plan WHERE usuario_id = ?1'),
      this.sql(`SELECT ${PAG} FROM pago WHERE usuario_id = ?1 ORDER BY creado`),
      this.sql('SELECT pago_id AS pago, mes FROM pago_hecho WHERE usuario_id = ?1'),
    ]) as [D1Result<{ dias_cobro: string | null; apartar_metas: number; descartados: string }>, D1Result<PagoFijo>, D1Result<Hecho>];
    const p = plan.results[0];
    return {
      plan: { diasCobro: JSON.parse(p?.dias_cobro ?? 'null') as number[] | null, apartarMetas: Boolean(p?.apartar_metas), descartados: JSON.parse(p?.descartados ?? '[]') as string[] },
      pagos: pagos.results, hechos: hechos.results,
    };
  }
  async guardarPlan(p: Plan) {
    await this.sql(`INSERT INTO plan (usuario_id, dias_cobro, apartar_metas, descartados) VALUES (?1, ?2, ?3, ?4)
      ON CONFLICT DO UPDATE SET dias_cobro = excluded.dias_cobro, apartar_metas = excluded.apartar_metas, descartados = excluded.descartados`,
      p.diasCobro && JSON.stringify(p.diasCobro), Number(p.apartarMetas), JSON.stringify(p.descartados)).run();
  }
  async crearPago(p: PagoFijo) {
    await this.sql(`INSERT INTO pago (usuario_id, ${PAG}) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)`,
      p.id, p.nombre, p.centimos, p.dia, p.categoria, p.cuenta, p.tarjeta, p.clave, p.creado).run();
  }
  async cambiarPago(p: PagoFijo) {
    await this.sql('UPDATE pago SET nombre = ?3, centimos = ?4, dia = ?5, categoria = ?6, cuenta = ?7, tarjeta = ?8, clave = ?9 WHERE usuario_id = ?1 AND id = ?2',
      p.id, p.nombre, p.centimos, p.dia, p.categoria, p.cuenta, p.tarjeta, p.clave).run();
  }
  async borrarPago(id: string) {
    return (await this.cambios('DELETE FROM pago WHERE usuario_id = ?1 AND id = ?2', id)) > 0;
  }
  async marcarPago(h: Hecho) {
    await this.sql(`INSERT OR IGNORE INTO pago_hecho (usuario_id, pago_id, mes)
      SELECT ?1, id, ?3 FROM pago WHERE usuario_id = ?1 AND id = ?2`, h.pago, h.mes).run();
  }
  async desmarcarPago(h: Hecho) {
    await this.sql('DELETE FROM pago_hecho WHERE usuario_id = ?1 AND pago_id = ?2 AND mes = ?3', h.pago, h.mes).run();
  }

  metas() {
    return this.todas<Meta>('SELECT id, nombre, objetivo, limite, planta, creado FROM meta WHERE usuario_id = ?1 ORDER BY creado');
  }
  async crearMeta(m: Meta) {
    await this.sql('INSERT INTO meta (usuario_id, id, nombre, objetivo, limite, planta, creado) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)',
      m.id, m.nombre, m.objetivo, m.limite, m.planta, m.creado).run();
  }
  async cambiarMeta(m: Meta) {
    await this.sql('UPDATE meta SET nombre = ?3, objetivo = ?4, limite = ?5, planta = ?6 WHERE usuario_id = ?1 AND id = ?2',
      m.id, m.nombre, m.objetivo, m.limite, m.planta).run();
  }
  async borrarMeta(id: string) {
    return (await this.cambios('DELETE FROM meta WHERE usuario_id = ?1 AND id = ?2', id)) > 0;
  }
  aportes() {
    return this.todas<Aporte>('SELECT id, meta_id AS metaId, centimos, fecha, creado FROM aporte WHERE usuario_id = ?1 ORDER BY fecha DESC, creado DESC');
  }
  async crearAporte(a: Aporte) {
    // La comprobación va en la misma sentencia: dos retiros a la vez no pueden pasarse del saldo.
    return (await this.cambios(`INSERT INTO aporte (usuario_id, id, meta_id, centimos, fecha, creado)
      SELECT ?1, ?2, ?3, ?4, ?5, ?6
      WHERE EXISTS (SELECT 1 FROM meta WHERE usuario_id = ?1 AND id = ?3)
        AND ?4 + (SELECT COALESCE(SUM(centimos), 0) FROM aporte WHERE usuario_id = ?1 AND meta_id = ?3) >= 0`,
      a.id, a.metaId, a.centimos, a.fecha, a.creado)) > 0;
  }

  logros() {
    return this.todas<Logro>('SELECT clave, texto, xp, fecha FROM logro WHERE usuario_id = ?1 ORDER BY fecha DESC, rowid DESC');
  }
  async otorgar(l: Logro) {
    return (await this.cambios('INSERT OR IGNORE INTO logro (usuario_id, clave, texto, xp, fecha) VALUES (?1, ?2, ?3, ?4, ?5)',
      l.clave, l.texto, l.xp, l.fecha)) > 0;
  }
}
