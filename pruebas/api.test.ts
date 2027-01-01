import { readFileSync, readdirSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { getPlatformProxy } from 'wrangler';
import type { Estado } from '../src/compartido/dominio';
import type { Almacen } from '../src/servidor/almacen';
import { AlmacenD1 } from '../src/servidor/almacenD1';
import { AlmacenMemoria } from '../src/servidor/almacenMemoria';
import { crearApi } from '../src/servidor/api';
import { importar } from '../src/servidor/importar';
import { TITULAR, avisosDeEjemplo } from '../src/web/avisosEjemplo';

let bd: D1Database, cerrar: () => Promise<void>;
beforeAll(async () => {
  const entorno = await getPlatformProxy<{ BD: D1Database }>({ persist: false });
  bd = entorno.env.BD;
  cerrar = entorno.dispose;
  for (const f of readdirSync('migraciones').sort()) {
    const sql = readFileSync(`migraciones/${f}`, 'utf8').replace(/--.*$/gm, '');
    for (const t of sql.split(';').map((x) => x.trim()).filter(Boolean)) await bd.prepare(t).run();
  }
});
afterAll(() => cerrar());

const nuevoD1 = async () => {
  const id = crypto.randomUUID();
  await bd.prepare('INSERT INTO usuario VALUES (?1, ?1, ?1, ?1, ?1)').bind(id).run();
  return new AlmacenD1(bd, id);
};
const HOY = '2026-12-30';
const cliente = (almacen: Almacen | null) => {
  const api = crearApi({ hoy: () => HOY, persona: async () => almacen && { id: 'ana', nombre: 'Ana', almacen } });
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
  let almacen: Almacen;
  beforeEach(async () => { almacen = await nuevo(); pedir = cliente(almacen); });

  it('un envío repetido con el mismo id no duplica ni pisa lo editado', async () => {
    const id = crypto.randomUUID(), creado = '2026-12-30T15:00:00.000Z';
    const primero = await pedir('POST', '/movimientos', gasto({ id, creado }));
    expect(primero.estado).toBe(201);
    expect(primero.datos.movimiento).toMatchObject({ id, creado });
    await pedir('PUT', `/movimientos/${id}`, gasto({ centimos: 900 }));
    const otra = await pedir('POST', '/movimientos', gasto({ id, creado }));
    expect([otra.estado, otra.datos.movimiento.centimos]).toEqual([200, 900]);
    expect((await estado()).movimientos).toHaveLength(1);
  });
  it('no acepta una hora de creación futura ni un id cualquiera', async () => {
    const { datos } = await pedir('POST', '/movimientos', gasto({ creado: '2999-01-01T00:00:00.000Z' }));
    expect(datos.movimiento.creado < '2999').toBe(true);
    expect((await pedir('POST', '/movimientos', gasto({ id: 'hola' }))).estado).toBe(400);
  });

  const pago = (x = {}) => ({ nombre: 'Internet', centimos: 8000, dia: 5, categoria: 'servicios', cuenta: null, tarjeta: null, ...x });
  it('guarda el plan, crea, edita y borra pagos fijos', async () => {
    expect((await estado()).fijos).toEqual({ plan: { diasCobro: null, apartarMetas: false, descartados: [] }, pagos: [], pagados: [], sugerencias: [] });
    await pedir('PUT', '/plan', { diasCobro: [31, 15], apartarMetas: true });
    await pedir('POST', '/plan/descartar', { clave: 'mama' });
    await pedir('PUT', '/plan', { diasCobro: [], apartarMetas: false });
    expect((await estado()).fijos.plan).toEqual({ diasCobro: [], apartarMetas: false, descartados: ['mama'] });
    const { id } = (await pedir('POST', '/pagos', pago())).datos.pago;
    await pedir('PUT', `/pagos/${id}`, pago({ nombre: 'Fibra', dia: 9 }));
    expect((await estado()).fijos.pagos).toMatchObject([{ id, nombre: 'Fibra', dia: 9, clave: 'fibra' }]);
    await pedir('POST', `/pagos/${id}/hecho`, { mes: '2026-12' });
    await pedir('POST', `/pagos/${id}/hecho`, { mes: '2026-12' });
    expect((await estado()).fijos.pagados).toMatchObject([{ pago: id, mes: '2026-12', marcado: true, fecha: null }]);
    await pedir('DELETE', `/pagos/${id}/hecho/2026-12`);
    expect((await estado()).fijos.pagados).toEqual([]);
    await pedir('POST', `/pagos/${id}/hecho`, { mes: '2026-12' });
    expect((await pedir('DELETE', `/pagos/${id}`)).estado).toBe(200);
    expect((await pedir('DELETE', `/pagos/${id}`)).estado).toBe(404);
  });
  it('rechaza pagos fijos incompletos o con cuentas que no van', async () => {
    const bcp = (await pedir('POST', '/cuentas', { nombre: 'BCP', banco: 'BCP', tipo: 'debito', monto: 0, linea: null, terminaciones: [], yape: false })).datos.cuenta.id;
    for (const x of [{ centimos: null }, { dia: 32 }, { nombre: ' ' }, { categoria: 'propia' }, { cuenta: 'otra' }, { tarjeta: bcp }])
      expect((await pedir('POST', '/pagos', pago(x))).estado, JSON.stringify(x)).toBe(400);
    expect((await pedir('PUT', '/plan', { diasCobro: [0], apartarMetas: false })).estado).toBe(400);
  });
  it('guarda solo, y al cambiar, quitar o borrar la regla nadie pierde saldo', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: Date.parse('2026-12-28T15:00:00Z') });
    const base = { nombre: 'BCP', banco: 'BCP', tipo: 'debito', monto: 20000, linea: null, terminaciones: [], yape: false };
    const bcp = (await pedir('POST', '/cuentas', base)).datos.cuenta.id;
    const w = { ...base, nombre: 'Warda', monto: 5000, ahorro: true, automatico: { cuenta: bcp, diario: 100, vuelto: 100 } };
    expect((await pedir('POST', '/cuentas', { ...w, automatico: { cuenta: 'otra', diario: 100, vuelto: null } })).estado).toBe(400);
    expect((await pedir('POST', '/cuentas', { ...w, automatico: { cuenta: bcp, diario: null, vuelto: null } })).estado).toBe(400);
    const { id } = (await pedir('POST', '/cuentas', w)).datos.cuenta;
    const ver = async () => (await estado()).cuentas.map((c: { actual: number }) => c.actual);
    vi.setSystemTime(Date.parse('2026-12-30T15:00:00Z'));
    await pedir('POST', '/movimientos', gasto({ centimos: 350, cuenta: bcp, fecha: HOY }));
    const antes = await ver();
    expect(antes).toEqual([20000 - 200 - 350 - 50, 5250]);
    // Una versión anterior de la app no manda la regla: se conserva.
    await pedir('PUT', `/cuentas/${id}`, { ...w, monto: null, automatico: undefined });
    expect((await estado()).cuentas[1]!.automatico).toMatchObject({ cuenta: bcp, diario: 100, vuelto: 100 });
    await pedir('PUT', `/cuentas/${id}`, { ...w, monto: null, automatico: { cuenta: bcp, diario: 300, vuelto: null } });
    expect(await ver()).toEqual(antes);
    await pedir('PUT', `/cuentas/${id}`, { ...w, monto: null, automatico: null });
    expect(await ver()).toEqual(antes);
    await pedir('PUT', `/cuentas/${id}`, { ...w, monto: null });
    await pedir('DELETE', `/cuentas/${bcp}`);
    expect((await estado()).cuentas).toMatchObject([{ id, automatico: null, actual: antes[1] }]);
    vi.useRealTimers();
  });
  it('recuerda qué cuentas son de ahorro', async () => {
    const c = { nombre: 'Lemon', banco: 'lemon', tipo: 'debito', monto: 3000, linea: null, terminaciones: [], yape: false, ahorro: true };
    const { id } = (await pedir('POST', '/cuentas', c)).datos.cuenta;
    expect((await estado()).cuentas).toMatchObject([{ banco: 'Lemon', ahorro: true }]);
    await pedir('PUT', `/cuentas/${id}`, { ...c, monto: null, ahorro: false });
    expect((await estado()).cuentas).toMatchObject([{ ahorro: false, actual: 3000 }]);
  });
  it('al decir qué movimiento era, aprende a reconocerlo aunque se llame distinto', async () => {
    const { id } = (await pedir('POST', '/pagos', pago({ nombre: 'Alquiler', dia: 29 }))).datos.pago;
    const m = (await pedir('POST', '/movimientos', gasto({ detalle: 'Rosa Q.', centimos: 8000 }))).datos.movimiento.id;
    expect((await estado()).fijos.pagados).toEqual([]);
    await pedir('POST', `/pagos/${id}/hecho`, { mes: '2026-12', movimiento: m });
    await pedir('PUT', `/pagos/${id}`, pago({ nombre: 'Depa', dia: 29 }));
    expect((await estado()).fijos.pagos[0]!.clave).toBe('rosa q');
    await pedir('DELETE', `/pagos/${id}/hecho/2026-12`);
    expect((await estado()).fijos.pagados).toMatchObject([{ fecha: HOY, centimos: 8000, marcado: false }]);
  });
  it('al borrar una cuenta, su pago de tarjeta se va y los demás se quedan sin cuenta', async () => {
    const t = (await pedir('POST', '/cuentas', { nombre: 'Visa', banco: 'BBVA', tipo: 'credito', monto: 100, linea: null, terminaciones: [], yape: false })).datos.cuenta.id;
    await pedir('POST', '/pagos', pago({ tarjeta: t, centimos: null, categoria: null }));
    await pedir('POST', '/pagos', pago({ cuenta: t }));
    expect((await pedir('DELETE', `/cuentas/${t}`)).estado).toBe(200);
    expect((await estado()).fijos.pagos).toMatchObject([{ nombre: 'Internet', cuenta: null, tarjeta: null }]);
  });

  const cuenta = (x = {}) => ({ nombre: 'BCP', banco: 'bcp', tipo: 'debito', monto: 15000, linea: null, terminaciones: [], yape: false, ...x });
  const crear = async (x = {}) => (await pedir('POST', '/cuentas', cuenta(x))).datos.cuenta.id as string;
  const saldos = async () => Object.fromEntries((await estado()).cuentas.map((c) => [c.nombre, c.actual]));
  // Los movimientos de estas pruebas se fechan después del saldo inicial.
  const luego = async (x = {}) => {
    const m = { id: crypto.randomUUID(), sentido: 'sale', centimos: 1000, fecha: '2099-01-01', detalle: 'x', clave: 'x', categoria: null, origen: 'manual', creado: '2099-01-01T12:00:00Z', aviso: null, doble: null, cuenta: null, destino: null, terminacion: null, ...x };
    await almacen.crearMovimiento(m as never);
    return m.id;
  };

  it('el saldo de cada cuenta sigue a sus movimientos', async () => {
    const bcp = await crear(), credito = await crear({ nombre: 'Crédito', banco: 'BBVA', tipo: 'credito', monto: 90_000, linea: 100_000 });
    const vacia = await crear({ nombre: 'BBVA', banco: 'BBVA', monto: 54 });
    expect(await saldos()).toEqual({ BCP: 15000, Crédito: -90_000, BBVA: 54 });
    await luego({ cuenta: bcp });
    await luego({ cuenta: vacia, sentido: 'entra', centimos: 500 });
    await luego({ cuenta: credito, centimos: 2000 });
    await luego({ cuenta: bcp, destino: credito, categoria: 'propia', centimos: 3000 });
    // Lo anterior al saldo inicial ya estaba incluido en él.
    await luego({ cuenta: bcp, fecha: '2020-01-01', creado: '2099-01-01T12:00:00Z' });
    expect(await saldos()).toEqual({ BCP: 11000, Crédito: -89_000, BBVA: 554 });
  });
  it('un pase avisado al salir y al llegar no suma dos veces', async () => {
    const a = await crear(), b = await crear({ nombre: 'B', banco: 'BBVA', monto: 0 });
    await luego({ cuenta: a, destino: b, categoria: 'propia' });
    await luego({ cuenta: b, sentido: 'entra', categoria: 'propia' });
    expect(await saldos()).toEqual({ BCP: 14000, B: 1000 });
    await luego({ cuenta: a, destino: b, categoria: 'propia' });
    expect(await saldos()).toEqual({ BCP: 13000, B: 2000 });
  });
  it('corregir el saldo lo fija desde ahora; editar solo el nombre no lo toca', async () => {
    const id = await crear();
    await luego({ cuenta: id });
    await pedir('PUT', `/cuentas/${id}`, cuenta({ nombre: 'Sueldo', monto: null }));
    expect(await saldos()).toEqual({ Sueldo: 14000 });
    await pedir('PUT', `/cuentas/${id}`, cuenta({ monto: 0 }));
    expect((await estado()).cuentas[0]).toMatchObject({ saldo: 0, banco: 'BCP' });
    expect((await pedir('PUT', `/cuentas/${id}`, cuenta({ tipo: 'credito', monto: null }))).estado).toBe(400);
  });
  it('cuadrar anota la diferencia sin contarla dos veces', async () => {
    const id = await crear(), tarjeta = await crear({ nombre: 'Crédito', tipo: 'credito', monto: 5000 });
    await pedir('PUT', `/cuentas/${id}`, cuenta({ monto: 12000, ajustar: true }));
    await pedir('PUT', `/cuentas/${tarjeta}`, cuenta({ nombre: 'Crédito', tipo: 'credito', monto: 4000, ajustar: true }));
    expect(await saldos()).toEqual({ BCP: 12000, Crédito: -4000 });
    const { pendientes } = await estado();
    expect(pendientes.map((m) => [m.sentido, m.centimos, m.cuenta])).toEqual(expect.arrayContaining([['sale', 3000, id], ['entra', 1000, tarjeta]]));
    await pedir('PUT', `/cuentas/${id}`, cuenta({ monto: 12000, ajustar: true }));
    await pedir('PUT', `/cuentas/${id}`, cuenta({ monto: 100 }));
    expect((await estado()).pendientes).toHaveLength(2);
  });
  it('valida las cuentas', async () => {
    for (const x of [{ monto: null }, { monto: -1 }, { banco: '' }, { nombre: ' ' }, { terminaciones: ['4111111111111111'] }]) expect((await pedir('POST', '/cuentas', cuenta(x))).estado).toBe(400);
    expect((await pedir('POST', '/movimientos', gasto({ cuenta: 'ajena' }))).estado).toBe(400);
    expect((await pedir('PUT', '/cuentas/nada', cuenta())).estado).toBe(404);
  });
  it('solo una cuenta tiene Yape, y borrar una cuenta conserva sus movimientos', async () => {
    const a = await crear({ yape: true });
    await crear({ nombre: 'Otra', banco: 'Interbank', yape: true });
    expect((await estado()).cuentas.map((c) => c.yape)).toEqual([false, true]);
    const m = (await pedir('POST', '/movimientos', gasto({ cuenta: a }))).datos.movimiento;
    expect(m.cuenta).toBe(a);
    // Un cambio que no menciona la cuenta la conserva.
    expect((await pedir('PUT', `/movimientos/${m.id}`, gasto({ detalle: 'Y' }))).datos.movimiento.cuenta).toBe(a);
    await pedir('DELETE', `/cuentas/${a}`);
    expect((await estado()).movimientos[0]).toMatchObject({ id: m.id, cuenta: null });
  });
  it('pregunta por una terminación nueva y asigna sus movimientos', async () => {
    await luego({ origen: 'BBVA', terminacion: '0009' });
    expect((await estado()).sinCuenta).toEqual([]);
    const debito = await crear({ banco: 'BBVA', nombre: 'Débito', monto: 5000 });
    await crear({ banco: 'BBVA', nombre: 'Crédito', tipo: 'credito', monto: 0 });
    expect((await estado()).sinCuenta).toEqual([{ origen: 'BBVA', terminacion: '0009', n: 1 }]);
    await pedir('POST', `/cuentas/${debito}/terminaciones`, { terminacion: '0009' });
    expect((await estado()).sinCuenta).toEqual([]);
    expect(await saldos()).toEqual({ Débito: 4000, Crédito: 0 });
  });
  it('al clasificar entre mis cuentas guarda a cuál pasó, y otra categoría lo quita', async () => {
    const a = await crear(), b = await crear({ nombre: 'B', banco: 'BBVA' });
    const m = (await pedir('POST', '/movimientos', gasto({ cuenta: a }))).datos.movimiento;
    await pedir('POST', `/movimientos/${m.id}/clasificar`, { categoria: 'propia', recordar: false, destino: b });
    expect((await estado()).movimientos[0]).toMatchObject({ destino: b });
    await pedir('POST', `/movimientos/${m.id}/clasificar`, { categoria: 'comida', recordar: false });
    expect((await estado()).movimientos[0]).toMatchObject({ destino: null });
  });
  it('un ingreso entre mis cuentas descuenta de la que salió', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: Date.parse('2026-12-28T15:00:00Z') });
    const a = await crear({ monto: 1000 }), b = await crear({ nombre: 'B', banco: 'BBVA', monto: 9000 });
    vi.setSystemTime(Date.parse('2026-12-30T15:00:00Z'));
    const m = (await pedir('POST', '/movimientos', gasto({ sentido: 'entra', centimos: 500, categoria: 'propia', cuenta: a }))).datos.movimiento;
    const saldos = async () => Object.fromEntries((await estado()).cuentas.map((c) => [c.id, c.actual]));
    const antes = await saldos();
    await pedir('PUT', `/movimientos/${m.id}`, { ...gasto({ sentido: 'entra', centimos: 500, categoria: 'propia', cuenta: a }), destino: b });
    expect((await estado()).movimientos[0]).toMatchObject({ cuenta: a, destino: b });
    expect(await saldos()).toEqual({ ...antes, [b]: antes[b]! - 500 });
    vi.useRealTimers();
  });
  it('los avisos importados caen en su cuenta', async () => {
    const bcp = await crear({ yape: true }), bbva = await crear({ nombre: 'BBVA', banco: 'BBVA' });
    await importar(almacen, avisosDeEjemplo(Date.parse(`${HOY}T20:00:00Z`)), TITULAR);
    const { movimientos } = await estado();
    expect(movimientos.find((m) => m.origen === 'Yape')?.cuenta).toBe(bcp);
    expect(movimientos.find((m) => m.detalle === 'Ana M Quispe R')).toMatchObject({ cuenta: bbva, destino: bcp });
  });

  it('importa correos: une los repetidos, respeta reglas y pregunta por los dudosos', async () => {
    const correos = avisosDeEjemplo(Date.parse(`${HOY}T20:00:00Z`));
    await pedir('POST', '/movimientos', gasto({ centimos: 850, detalle: 'Kiosko', categoria: 'comida' }));
    const previo = await pedir('POST', '/movimientos', gasto({ centimos: 1, detalle: 'Rosa Flores T.' }));
    await pedir('POST', `/movimientos/${previo.datos.movimiento.id}/clasificar`, { categoria: 'familia', recordar: true });
    const r = await importar(almacen, correos, TITULAR);
    expect(r.map((x) => x.resultado)).toEqual(['nuevo', 'nuevo', 'nuevo', 'nuevo', 'nuevo', 'repetido', 'nuevo']);
    const e = await estado();
    const de = (d: string) => e.movimientos.find((m) => m.detalle === d);
    expect(de('Rosa Flores T.')).toBeTruthy();
    expect(e.movimientos.filter((m) => m.detalle === 'Rosa Flores T.').every((m) => m.categoria === 'familia')).toBe(true);
    expect(de('Spotify')).toMatchObject({ categoria: 'suscripciones', centimos: 2090, origen: 'BCP' });
    expect(de('Ana M Quispe R')?.categoria).toBe('propia');
    expect(de('Luis Alberto Mamani Soto')).toMatchObject({ sentido: 'entra', categoria: null });
    expect(e.movimientos.filter((m) => m.detalle === 'Bodega Rosita')).toHaveLength(1);
    expect(e.resumen.entra).toBe(6000);
    expect(e.dudosos).toHaveLength(1);
    expect(e.dudosos[0]).toMatchObject({ nuevo: { detalle: 'Kiosko Don Pepe' }, otro: { detalle: 'Kiosko' } });

    const ruta = `/movimientos/${e.dudosos[0]!.nuevo.id}/doble`;
    expect((await pedir('POST', ruta, { mismo: true })).estado).toBe(200);
    expect((await estado()).movimientos).toHaveLength(e.movimientos.length - 1);
    // Lo borrado no vuelve al reenviar los mismos correos.
    expect((await importar(almacen, correos, TITULAR)).every((x) => x.resultado === 'visto')).toBe(true);
    expect((await estado()).movimientos).toHaveLength(e.movimientos.length - 1);
  });

  it('si son dos pagos, quedan los dos y no vuelve a preguntar', async () => {
    await pedir('POST', '/movimientos', gasto({ centimos: 850, detalle: 'Kiosko' }));
    await importar(almacen, avisosDeEjemplo(Date.parse(`${HOY}T20:00:00Z`)), TITULAR);
    const e = await estado(), ruta = `/movimientos/${e.dudosos[0]!.nuevo.id}/doble`;
    await pedir('POST', ruta, { mismo: false });
    expect(await estado()).toMatchObject({ dudosos: [], movimientos: { length: e.movimientos.length } });
    expect((await pedir('POST', ruta, { mismo: true })).estado).toBe(409);
  });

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

it('con el id de otra persona no se ve ni se cambia su movimiento', async () => {
  const ana = cliente(await nuevoD1()), luis = cliente(await nuevoD1());
  const id = crypto.randomUUID();
  await ana('POST', '/movimientos', gasto({ id }));
  const r = await luis('POST', '/movimientos', gasto({ id, centimos: 1 }));
  expect([r.estado, r.datos.movimiento]).toEqual([409, undefined]);
  expect((await ana('GET', '/estado')).datos.movimientos[0].centimos).toBe(1500);
});

it('nadie ve, cambia ni marca los pagos fijos de otra persona', async () => {
  const ana = cliente(await nuevoD1()), luis = cliente(await nuevoD1());
  const p = { nombre: 'Luz', centimos: 100, dia: 5, categoria: null, cuenta: null, tarjeta: null };
  const { id } = (await ana('POST', '/pagos', p)).datos.pago;
  expect((await luis('PUT', `/pagos/${id}`, p)).estado).toBe(404);
  expect((await luis('DELETE', `/pagos/${id}`)).estado).toBe(404);
  expect((await luis('POST', `/pagos/${id}/hecho`, { mes: '2026-12' })).estado).toBe(404);
  expect((await luis('GET', '/estado')).datos.fijos.pagos).toEqual([]);
  expect((await ana('GET', '/estado')).datos.fijos.pagos).toHaveLength(1);
});
