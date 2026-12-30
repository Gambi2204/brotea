import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { getPlatformProxy } from 'wrangler';
import type { Estado } from '../src/compartido/dominio';
import type { Almacen } from '../src/servidor/almacen';
import { AlmacenD1 } from '../src/servidor/almacenD1';
import { AlmacenMemoria } from '../src/servidor/almacenMemoria';
import { crearApi } from '../src/servidor/api';

let bd: D1Database, cerrar: () => Promise<void>;
beforeAll(async () => {
  const entorno = await getPlatformProxy<{ BD: D1Database }>({ persist: false });
  bd = entorno.env.BD;
  cerrar = entorno.dispose;
  const sql = readFileSync('migraciones/0001_inicio.sql', 'utf8').replace(/--.*$/gm, '');
  for (const s of sql.split(';').map((x) => x.trim()).filter(Boolean)) await bd.prepare(s).run();
});
afterAll(() => cerrar());

const nuevoD1 = async () => {
  const id = crypto.randomUUID();
  await bd.prepare('INSERT INTO usuario VALUES (?1, ?1, ?1, ?1, ?1)').bind(id).run();
  return new AlmacenD1(bd, id);
};
const HOY = '2026-12-30';
const cliente = (almacen: Almacen | null) => {
  const api = crearApi({ hoy: () => HOY, persona: async () => almacen && { nombre: 'Ana', almacen } });
  return async (metodo: string, ruta: string, cuerpo?: unknown) => {
    const r = await api.request(ruta, { method: metodo, body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo) });
    return { estado: r.status, datos: (await r.json()) as any };
  };
};
const gasto = (x = {}) => ({ sentido: 'sale', centimos: 1500, fecha: HOY, detalle: 'Tambo 12', categoria: null, ...x });
const meta = (x = {}) => ({ nombre: 'Teléfono', objetivo: 100_000, limite: null, planta: 'cactus', ...x });

describe.each([['D1', nuevoD1], ['memoria', async () => new AlmacenMemoria()]] as const)('API con %s', (_, nuevo) => {
  let pedir: ReturnType<typeof cliente>;
  const estado = async (mes = '') => (await pedir('GET', `/estado${mes && `?mes=${mes}`}`)).datos as Estado;
  beforeEach(async () => { pedir = cliente(await nuevo()); });

  it('clasifica, recuerda y aplica a los demás pendientes del mismo comercio', async () => {
    const a = await pedir('POST', '/movimientos', gasto());
    await pedir('POST', '/movimientos', gasto({ detalle: 'TAMBO 99' }));
    await pedir('POST', '/movimientos', gasto({ detalle: 'Otro' }));
    expect((await estado()).pendientes).toHaveLength(3);
    const r = await pedir('POST', `/movimientos/${a.datos.movimiento.id}/clasificar`, { categoria: 'comida', recordar: true });
    expect(r.datos.otros).toBe(1);
    expect(r.datos.logros).toHaveLength(1);
    expect((await estado()).pendientes.map((p) => p.detalle)).toEqual(['Otro']);
    expect((await pedir('POST', '/movimientos', gasto({ detalle: 'tambo' }))).datos.movimiento.categoria).toBe('comida');
    // Un ingreso del mismo nombre no hereda la regla del gasto.
    expect((await pedir('POST', '/movimientos', gasto({ detalle: 'tambo', sentido: 'entra' }))).datos.movimiento.categoria).toBeNull();
  });

  it('sin "recordar" solo cambia ese movimiento', async () => {
    const a = await pedir('POST', '/movimientos', gasto());
    await pedir('POST', '/movimientos', gasto());
    const r = await pedir('POST', `/movimientos/${a.datos.movimiento.id}/clasificar`, { categoria: 'comida', recordar: false });
    expect(r.datos.otros).toBe(0);
    expect((await estado()).pendientes).toHaveLength(1);
  });

  it('un movimiento sin detalle no crea reglas que atrapen a otros', async () => {
    const a = await pedir('POST', '/movimientos', gasto({ detalle: '' }));
    await pedir('POST', '/movimientos', gasto({ detalle: '' }));
    await pedir('POST', `/movimientos/${a.datos.movimiento.id}/clasificar`, { categoria: 'comida', recordar: true });
    expect((await estado()).pendientes).toHaveLength(1);
  });

  it('los pases entre cuentas propias no cuentan en los totales', async () => {
    await pedir('POST', '/movimientos', gasto({ sentido: 'entra', centimos: 500_00, categoria: 'sueldo' }));
    await pedir('POST', '/movimientos', gasto({ centimos: 200_00, categoria: 'propia' }));
    await pedir('POST', '/movimientos', gasto({ centimos: 30_00, categoria: 'comida' }));
    await pedir('POST', '/movimientos', gasto({ fecha: '2026-11-30', categoria: 'comida' }));
    expect((await estado()).resumen).toMatchObject({ entra: 500_00, sale: 30_00, porCategoria: [{ categoria: 'comida', centimos: 30_00 }] });
    expect((await estado('2026-11')).resumen.sale).toBe(1500);
  });

  it('edita y borra', async () => {
    const { id } = (await pedir('POST', '/movimientos', gasto())).datos.movimiento;
    expect((await pedir('PUT', `/movimientos/${id}`, gasto({ centimos: 900, categoria: 'salud' }))).estado).toBe(200);
    expect((await estado()).movimientos[0]).toMatchObject({ centimos: 900, categoria: 'salud', origen: 'manual' });
    expect((await pedir('DELETE', `/movimientos/${id}`)).estado).toBe(200);
    expect((await pedir('DELETE', `/movimientos/${id}`)).estado).toBe(404);
  });

  it('la experiencia no baja al retirar ni se gana dos veces', async () => {
    const { id } = (await pedir('POST', '/metas', meta())).datos.meta;
    const primero = await pedir('POST', `/metas/${id}/aportes`, { centimos: 50_000, fecha: HOY });
    expect(primero.datos.logros).toHaveLength(3);
    const { xp } = (await estado()).nivel;
    expect((await pedir('POST', `/metas/${id}/aportes`, { centimos: -40_000, fecha: HOY })).estado).toBe(201);
    expect((await pedir('POST', `/metas/${id}/aportes`, { centimos: 40_000, fecha: HOY })).datos.logros).toEqual([]);
    const e = await estado();
    expect(e.nivel.xp).toBe(xp);
    expect(e.metas[0]).toMatchObject({ ahorrado: 50_000 });
    expect(e.resumen.separado).toBe(50_000);
  });

  it('no deja retirar más de lo ahorrado, ni con dos retiros a la vez', async () => {
    const { id } = (await pedir('POST', '/metas', meta())).datos.meta;
    await pedir('POST', `/metas/${id}/aportes`, { centimos: 10_000, fecha: HOY });
    const r = await Promise.all([1, 2].map(() => pedir('POST', `/metas/${id}/aportes`, { centimos: -7_000, fecha: HOY })));
    expect(r.map((x) => x.estado).sort()).toEqual([201, 409]);
    expect((await estado()).metas[0]!.ahorrado).toBe(3_000);
  });

  it('borrar una meta borra sus aportes y conserva la experiencia', async () => {
    const { id } = (await pedir('POST', '/metas', meta())).datos.meta;
    await pedir('POST', `/metas/${id}/aportes`, { centimos: 100_000, fecha: HOY });
    const { xp } = (await estado()).nivel;
    await pedir('DELETE', `/metas/${id}`);
    const e = await estado();
    expect(e.metas).toEqual([]);
    expect(e.resumen.separado).toBe(0);
    expect(e.nivel.xp).toBe(xp);
  });

  it.each([
    ['monto cero', '/movimientos', gasto({ centimos: 0 })],
    ['monto con decimales', '/movimientos', gasto({ centimos: 1.5 })],
    ['fecha futura', '/movimientos', gasto({ fecha: '2026-12-31' })],
    ['fecha inexistente', '/movimientos', gasto({ fecha: '2026-02-30' })],
    ['categoría ajena', '/movimientos', gasto({ categoria: 'sueldo' })],
    ['categoría del prototipo', '/movimientos', gasto({ categoria: 'toString' })],
    ['meta sin nombre', '/metas', meta({ nombre: '  ' })],
    ['meta con fecha pasada', '/metas', meta({ limite: '2026-01-01' })],
    ['cuerpo vacío', '/metas', undefined],
  ])('rechaza %s', async (_n, ruta, cuerpo) => {
    const r = await pedir('POST', ruta, cuerpo);
    expect(r.estado).toBe(400);
    expect(r.datos.error).toEqual(expect.any(String));
  });
});

it('nadie ve ni toca lo de otra persona', async () => {
  const [ana, beto] = [cliente(await nuevoD1()), cliente(await nuevoD1())];
  const { id } = (await ana('POST', '/movimientos', gasto())).datos.movimiento;
  const m = (await ana('POST', '/metas', meta())).datos.meta.id;
  expect((await beto('GET', '/estado')).datos).toMatchObject({ movimientos: [], pendientes: [], metas: [], logros: [] });
  for (const [metodo, ruta, cuerpo] of [
    ['PUT', `/movimientos/${id}`, gasto()], ['DELETE', `/movimientos/${id}`, undefined],
    ['POST', `/movimientos/${id}/clasificar`, { categoria: 'comida', recordar: true }],
    ['PUT', `/metas/${m}`, meta()], ['DELETE', `/metas/${m}`, undefined], ['POST', `/metas/${m}/aportes`, { centimos: 100, fecha: HOY }],
  ] as const) expect((await beto(metodo, ruta, cuerpo)).estado).toBe(404);
  expect((await ana('GET', '/estado')).datos.pendientes).toHaveLength(1);
});

it('sin ingresar responde 401', async () => expect((await cliente(null)('GET', '/estado')).estado).toBe(401));
