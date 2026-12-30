import { readFileSync, readdirSync } from 'node:fs';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { getPlatformProxy } from 'wrangler';
import app from '../src/servidor/worker';

const SITIO = 'https://brotea.prueba';
let entorno: { BD: D1Database; GOOGLE_CLIENT_ID: string; GOOGLE_CLIENT_SECRET: string }, cerrar: () => Promise<void>;
beforeAll(async () => {
  const p = await getPlatformProxy<{ BD: D1Database }>({ persist: false });
  entorno = { BD: p.env.BD, GOOGLE_CLIENT_ID: 'id', GOOGLE_CLIENT_SECRET: 'secreto' };
  cerrar = p.dispose;
  for (const f of readdirSync('migraciones').sort())
    for (const t of readFileSync(`migraciones/${f}`, 'utf8').replace(/--.*$/gm, '').split(';').map((x) => x.trim()).filter(Boolean)) await p.env.BD.prepare(t).run();
});
afterAll(async () => { vi.unstubAllGlobals(); await cerrar(); });

const galleta = (r: Response, nombre: string) => r.headers.getSetCookie().map((x) => x.split(';')[0]!).find((x) => x.startsWith(`${nombre}=`) && x.length > nombre.length + 1);
/** Recorre el ingreso completo con un Google simulado. */
async function entrar(sub: string, invitacion = '') {
  vi.stubGlobal('fetch', async (u: string) => Response.json(u.includes('token') ? { access_token: 'x' } : { sub, email: `${sub}@ejemplo.pe`, name: sub }));
  const ida = await app.request(`${SITIO}/auth/google${invitacion && `?invitacion=${invitacion}`}`, {}, entorno);
  const estado = new URL(ida.headers.get('Location')!).searchParams.get('state');
  const vuelta = await app.request(`${SITIO}/auth/google/vuelta?code=c&state=${estado}`, { headers: { Cookie: galleta(ida, 'ingreso')! } }, entorno);
  return { va: vuelta.headers.get('Location'), sesion: galleta(vuelta, 'sesion') };
}
const pedir = async (metodo: string, sesion = '') => {
  const r = await app.request(`${SITIO}/auth/invitacion`, { method: metodo, headers: { Cookie: sesion, Origin: SITIO } }, entorno);
  return { estado: r.status, datos: await r.json() as { organiza: boolean; codigo: string } };
};

it('solo entra quien tiene cuenta o una invitación vigente', async () => {
  const ana = await entrar('ana');
  expect(ana.va).toBe('/');
  const sinInvitacion = await entrar('luis');
  expect(sinInvitacion).toEqual({ va: '/?ingreso=invitacion', sesion: undefined });
  expect((await entrar('luis', 'x'.repeat(43))).sesion).toBeUndefined();

  const { codigo } = (await pedir('POST', ana.sesion)).datos;
  const luis = await entrar('luis', codigo);
  expect(luis.va).toBe('/');

  // Quien fue invitado no ve el código ni puede invitar.
  expect((await pedir('GET', luis.sesion)).datos).toEqual({ organiza: false, codigo: null });
  expect((await pedir('POST', luis.sesion)).estado).toBe(403);
  expect((await pedir('DELETE', luis.sesion)).estado).toBe(403);
  expect((await pedir('POST')).estado).toBe(403);

  // Al cambiar el enlace, el anterior deja de servir y las cuentas siguen.
  const otro = (await pedir('POST', ana.sesion)).datos.codigo;
  expect((await entrar('rosa', codigo)).sesion).toBeUndefined();
  expect((await entrar('luis')).va).toBe('/');
  expect((await entrar('rosa', otro)).va).toBe('/');
  await pedir('DELETE', ana.sesion);
  expect((await entrar('jorge', otro)).sesion).toBeUndefined();
  expect((await entrar('jorge')).sesion).toBeUndefined();
  expect((await entrar('ana')).va).toBe('/');
});
