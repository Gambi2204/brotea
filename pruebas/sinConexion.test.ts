import { beforeEach, expect, it } from 'vitest';
import { AlmacenMemoria } from '../src/servidor/almacenMemoria';
import { crearApi } from '../src/servidor/api';
import { crearConCopia, type EstadoLocal } from '../src/web/sinConexion';

let almacen: AlmacenMemoria, quien: string | null, hoy: string, datos: Map<string, string>;
/** 'sin-respuesta': el servidor lo recibe, pero la respuesta se pierde. */
let red: 'bien' | 'caida' | 'sin-respuesta' | 'portal' | 'error';
let app: ReturnType<typeof crearConCopia>;
const abrir = () => {
  const api = crearApi({ hoy: () => hoy, persona: async () => (quien ? { id: quien, nombre: quien, almacen } : null) });
  app = crearConCopia(async (ruta, o) => {
    if (red === 'caida') throw new TypeError('sin red');
    if (red === 'portal') return new Response('<html>', { headers: { 'Content-Type': 'text/html' } });
    if (red === 'error') return Response.json({ error: 'Algo falló' }, { status: 500 });
    const r = await api.request(ruta, o);
    if (red === 'sin-respuesta') throw new TypeError('se cortó');
    return r;
  }, { getItem: (k) => datos.get(k) ?? null, setItem: (k, v) => void datos.set(k, v), removeItem: (k) => void datos.delete(k) }, () => hoy);
};
const pedir = (metodo: string, ruta: string, cuerpo?: unknown) => app.pedir(ruta, { method: metodo, ...(cuerpo ? { body: JSON.stringify(cuerpo) } : {}) });
const estado = async (mes = '') => await (await pedir('GET', `/estado${mes && `?mes=${mes}`}`)).json() as EstadoLocal;
const gasto = (x = {}) => ({ sentido: 'sale', centimos: 500, fecha: hoy, detalle: 'Pan', categoria: 'comida', cuenta: null, destino: null, ...x });

beforeEach(async () => {
  almacen = new AlmacenMemoria(); quien = 'ana'; hoy = '2026-12-31'; datos = new Map(); red = 'bien';
  abrir();
  await pedir('POST', '/movimientos', gasto({ centimos: 1000, detalle: 'Cena' }));
  await estado();
});

it('sin internet abre con la copia, anota y sincroniza una sola vez', async () => {
  red = 'caida'; abrir();
  expect((await pedir('POST', '/movimientos', gasto())).status).toBe(202);
  let e = await estado();
  expect(e.local).toMatchObject({ enviados: 0, desde: expect.any(String) });
  expect(e.local!.porEnviar).toHaveLength(1);
  expect(e.movimientos).toHaveLength(2);
  expect(e.resumen.sale).toBe(1500);

  red = 'bien'; abrir();
  e = await estado();
  expect(e.local).toEqual({ desde: null, porEnviar: [], enviados: 1 });
  expect(e.movimientos).toHaveLength(2);
  expect((await estado()).local!.enviados).toBe(0);
  expect(almacen.datos.movimientos).toHaveLength(2);
});

it('si llegó pero se perdió la respuesta, el reintento no duplica', async () => {
  red = 'sin-respuesta';
  await pedir('POST', '/movimientos', gasto());
  expect(almacen.datos.movimientos).toHaveLength(2);
  red = 'bien';
  const e = await estado();
  expect(e.resumen.sale).toBe(1500);
  expect(almacen.datos.movimientos).toHaveLength(2);
});

it('editar o borrar algo en espera vale aunque el servidor ya lo tuviera', async () => {
  red = 'sin-respuesta';
  await pedir('POST', '/movimientos', gasto());
  await pedir('POST', '/movimientos', gasto({ detalle: 'Error' }));
  red = 'caida';
  const [a, b] = (await estado()).local!.porEnviar.map((p) => p.movimiento.id);
  await pedir('PUT', `/movimientos/${a}`, gasto({ centimos: 700 }));
  await pedir('DELETE', `/movimientos/${b}`);
  expect((await estado()).resumen.sale).toBe(1700);
  red = 'bien';
  await estado();
  expect(almacen.datos.movimientos.map((m) => m.centimos)).toEqual([1000, 700]);
});

it('mueve el saldo de la cuenta mientras espera y no lo descuenta dos veces', async () => {
  const c = await (await pedir('POST', '/cuentas', { nombre: 'BCP', banco: 'BCP', tipo: 'debito', monto: 15000, linea: null, terminaciones: [], yape: true })).json() as { cuenta: { id: string; desde: string } };
  almacen.datos.cuentas[0]!.desde = '2026-12-30T00:00:00.000Z';
  await estado();
  red = 'caida';
  await pedir('POST', '/movimientos', gasto({ cuenta: c.cuenta.id }));
  expect((await estado()).cuentas[0]!.actual).toBe(14500);
  red = 'bien';
  expect((await estado()).cuentas[0]!.actual).toBe(14500);
});

it('lo rechazado queda a la vista hasta que se corrige, y no frena al resto', async () => {
  red = 'caida';
  await pedir('POST', '/movimientos', gasto({ cuenta: 'borrada' }));
  await pedir('POST', '/movimientos', gasto({ detalle: 'Bus' }));
  red = 'bien';
  let e = await estado();
  expect(e.local).toMatchObject({ enviados: 1, porEnviar: [{ error: 'Esa cuenta ya no existe' }] });
  expect(e.movimientos).toHaveLength(3);
  await pedir('PUT', `/movimientos/${e.local!.porEnviar[0]!.movimiento.id}`, gasto());
  e = await estado();
  expect(e.local).toMatchObject({ enviados: 1, porEnviar: [] });
});

it('nunca envía lo de una persona a la cuenta de otra', async () => {
  red = 'caida';
  await pedir('POST', '/movimientos', gasto());
  red = 'bien'; quien = 'luis'; const deAna = almacen; almacen = new AlmacenMemoria(); abrir();
  const e = await estado();
  expect([e.movimientos, e.local!.porEnviar]).toEqual([[], []]);
  app.olvidar();
  quien = 'ana'; almacen = deAna; abrir();
  expect((await estado()).local!.enviados).toBe(1);
});

it('al salir borra todo; al vencer la sesión conserva solo lo que falta enviar', async () => {
  red = 'caida';
  await pedir('POST', '/movimientos', gasto());
  red = 'bien'; quien = null;
  expect((await pedir('GET', '/estado')).status).toBe(401);
  expect([app.hayCopia(), app.enEspera()]).toEqual([false, 1]);
  quien = 'ana'; red = 'caida'; app.olvidar();
  expect(datos.size).toBe(0);
});

it('un wifi que pide iniciar sesión cuenta como sin internet; una falla del servidor, no', async () => {
  red = 'portal';
  expect((await estado()).local!.desde).not.toBeNull();
  expect((await pedir('POST', '/movimientos', gasto())).status).toBe(202);
  red = 'error';
  expect((await pedir('GET', '/estado')).status).toBe(500);
  expect(app.enEspera()).toBe(1);
});

it('sin internet, el mes nuevo empieza vacío y el anterior se puede ver', async () => {
  red = 'caida'; hoy = '2027-01-01';
  await pedir('POST', '/movimientos', gasto());
  const enero = await estado();
  expect([enero.mes, enero.hoy, enero.resumen.sale]).toEqual(['2027-01', hoy, 500]);
  expect((await estado('2026-12')).resumen.sale).toBe(1000);
  expect((await pedir('GET', '/estado?mes=2026-11')).status).toBe(503);
});
