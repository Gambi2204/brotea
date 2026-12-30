import type { Aporte, Dudoso, Logro, Meta, Movimiento, Sentido } from '../compartido/dominio';
import type { Almacen } from './almacen';

const MOV = 'id, sentido, centimos, fecha, detalle, clave, categoria, origen, creado, aviso, doble';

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
    await this.sql(`INSERT INTO movimiento (usuario_id, ${MOV}) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)`,
      m.id, m.sentido, m.centimos, m.fecha, m.detalle, m.clave, m.categoria, m.origen, m.creado, m.aviso, m.doble).run();
  }
  async cambiarMovimiento(m: Movimiento) {
    await this.sql(`UPDATE movimiento SET sentido = ?3, centimos = ?4, fecha = ?5, detalle = ?6, clave = ?7, categoria = ?8, doble = ?9
      WHERE usuario_id = ?1 AND id = ?2`, m.id, m.sentido, m.centimos, m.fecha, m.detalle, m.clave, m.categoria, m.doble).run();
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
