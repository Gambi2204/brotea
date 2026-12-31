import { readFileSync, readdirSync } from 'node:fs';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { getPlatformProxy } from 'wrangler';
import app from '../src/servidor/worker';
import { sha256 } from '../src/servidor/sesion';

const SITIO = 'https://brotea.prueba';
let entorno: { BD: D1Database }, cerrar: () => Promise<void>;
beforeAll(async () => {
  const p = await getPlatformProxy<{ BD: D1Database }>({ persist: false });
  entorno = { BD: p.env.BD }; cerrar = p.dispose;
  for (const f of readdirSync('migraciones').sort())
    for (const t of readFileSync(`migraciones/${f}`, 'utf8').replace(/--.*$/gm, '').split(';').map((x) => x.trim()).filter(Boolean)) await p.env.BD.prepare(t).run();
  for (const u of ['ana', 'luis']) {
    await p.env.BD.prepare('INSERT INTO usuario (id, google_sub, correo, nombre, creado) VALUES (?1, ?1, ?1, ?1, ?2)').bind(u, `2026-01-0${u.length}`).run();
    await p.env.BD.prepare('INSERT INTO sesion (huella, usuario_id, expira) VALUES (?, ?, ?)').bind(await sha256(u), u, Date.now() + 1e6).run();
  }
});
afterAll(() => cerrar());

const pedir = async (quien: string | null, method: string, ruta: string, cuerpo?: unknown, origen = SITIO) => {
  const r = await app.request(SITIO + ruta, { method, headers: { ...(quien && { Cookie: `sesion=${quien}` }), Origin: origen, 'Content-Type': 'application/json' }, body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo) }, entorno);
  return { r, estado: r.status, datos: await r.json().catch(() => null) as any };
};
const gasto = { sentido: 'sale', centimos: 500, fecha: '2026-12-30', detalle: 'Secreto de Ana', categoria: null, cuenta: null, destino: null };
const cuenta = { nombre: 'BCP', banco: 'BCP', tipo: 'debito', monto: 777, linea: null, terminaciones: ['1234'], yape: false };
const meta = { nombre: 'Viaje', objetivo: 10_000, limite: null, planta: 'cactus' };
const pago = { nombre: 'Luz', centimos: 100, dia: 5, categoria: null, cuenta: null, tarjeta: null };

it('sin sesión, o con una vencida o inventada, no se llega a ningún dato', async () => {
  await entorno.BD.prepare('INSERT INTO sesion (huella, usuario_id, expira) VALUES (?, ?, ?)').bind(await sha256('vieja'), 'ana', Date.now() - 1).run();
  const rutas = app.routes.filter((x) => x.method !== 'ALL' && x.path.startsWith('/api/'));
  expect(rutas.length).toBeGreaterThan(15);
  for (const quien of [null, 'vieja', 'inventada'])
    for (const x of rutas) expect((await pedir(quien, x.method, x.path.replace(/:\w+/g, 'x'), x.method === 'GET' ? undefined : {})).estado, `${x.method} ${x.path}`).toBe(401);
  for (const x of ['correo', 'telefono']) expect((await pedir(null, 'GET', `/auth/${x}`)).estado).toBe(401);
  expect((await pedir(null, 'POST', '/auth/local')).estado).toBe(404);
});

it('una persona no ve ni toca nada de otra', async () => {
  const m = (await pedir('ana', 'POST', '/api/movimientos', gasto)).datos.movimiento.id;
  const c = (await pedir('ana', 'POST', '/api/cuentas', cuenta)).datos.cuenta.id;
  const g = (await pedir('ana', 'POST', '/api/metas', meta)).datos.meta.id;
  const p = (await pedir('ana', 'POST', '/api/pagos', pago)).datos.pago.id;
  const antes = JSON.stringify((await pedir('ana', 'GET', '/api/estado?mes=2026-12')).datos);
  expect(antes).toContain('Secreto de Ana');

  const suyo = JSON.stringify((await pedir('luis', 'GET', '/api/estado?mes=2026-12')).datos);
  for (const x of ['Secreto', '777', '1234', 'Viaje', 'Luz', m, c, g, p]) expect(suyo).not.toContain(x);
  for (const [metodo, ruta, cuerpo] of [
    ['PUT', `/api/movimientos/${m}`, gasto], ['DELETE', `/api/movimientos/${m}`], ['PUT', `/api/cuentas/${c}`, { ...cuenta, ajustar: false }], ['DELETE', `/api/cuentas/${c}`],
    ['PUT', `/api/metas/${g}`, meta], ['DELETE', `/api/metas/${g}`], ['PUT', `/api/pagos/${p}`, pago], ['DELETE', `/api/pagos/${p}`],
    ['POST', '/api/movimientos', { ...gasto, cuenta: c }], ['POST', '/api/pagos', { ...pago, cuenta: c }],
  ] as const) expect([400, 404], `${metodo} ${ruta}`).toContain((await pedir('luis', metodo, ruta, cuerpo)).estado);
  expect(JSON.stringify((await pedir('ana', 'GET', '/api/estado?mes=2026-12')).datos)).toBe(antes);
});

it('rechaza escrituras desde otro sitio y cuerpos enormes aunque no declaren su tamaño', async () => {
  expect((await pedir('ana', 'POST', '/api/movimientos', gasto, 'https://otro.pe')).estado).toBe(403);
  expect((await pedir('ana', 'DELETE', '/auth/cuenta', undefined, 'https://otro.pe')).estado).toBe(403);
  for (const ruta of ['/api/movimientos', '/entrada/avisos', '/entrada/notificaciones', '/auth/correo']) {
    const body = new ReadableStream({ start(x) { for (let i = 0; i < 10; i++) x.enqueue(new Uint8Array(100_000)); x.close(); } });
    const r = await app.request(new Request(SITIO + ruta, { method: 'POST', headers: { Origin: SITIO, Cookie: 'sesion=ana' }, body, duplex: 'half' } as RequestInit), undefined, entorno);
    expect(r.status, ruta).toBe(413);
  }
});

it('toda respuesta va sin caché y con sus cabeceras', async () => {
  for (const [q, ruta] of [['ana', '/api/estado?mes=2026-12'], [null, '/api/estado'], [null, '/auth/formas']] as const) {
    const { r } = await pedir(q, 'GET', ruta);
    expect([r.headers.get('Cache-Control'), r.headers.get('X-Content-Type-Options')]).toEqual(['no-store', 'nosniff']);
    expect(r.headers.get('Strict-Transport-Security')).toBeTruthy();
  }
});

it('la base guarda huellas de las claves, y al borrar la cuenta no queda nada', async () => {
  const claves = [(await pedir('ana', 'POST', '/auth/correo', { titular: 'Ana' })).datos.clave, (await pedir('ana', 'POST', '/auth/telefono')).datos.clave] as string[];
  await pedir('ana', 'PUT', '/api/plan', { diasCobro: [15], apartarMetas: false });
  const tablas = (await entorno.BD.prepare("SELECT m.name FROM sqlite_master m JOIN pragma_table_info(m.name) i WHERE m.type = 'table' AND i.name = 'usuario_id'").all<{ name: string }>()).results.map((x) => x.name);
  expect(tablas).toEqual(expect.arrayContaining(['movimiento', 'cuenta', 'meta', 'pago', 'plan', 'conexion', 'telefono', 'sesion']));
  const todo = async () => JSON.stringify(await Promise.all(tablas.map(async (t) => (await entorno.BD.prepare(`SELECT * FROM ${t} WHERE usuario_id = 'ana'`).all()).results)));
  const lleno = await todo();
  expect(claves.every((x) => x.length === 43 && !lleno.includes(x))).toBe(true);
  expect((await pedir('ana', 'DELETE', '/auth/cuenta')).estado).toBe(200);
  expect(JSON.parse(await todo()).flat()).toEqual([]);
  expect((await pedir('ana', 'GET', '/api/estado')).estado).toBe(401);
});
