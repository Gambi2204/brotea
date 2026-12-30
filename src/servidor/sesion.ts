import type { Context } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';

export interface Entorno {
  BD: D1Database;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  /** "1" permite entrar sin Google, y solo desde localhost. */
  INGRESO_LOCAL?: string;
}
type C = Context<{ Bindings: Entorno }>;
interface PerfilGoogle { sub: string; email: string; name?: string }

const DIAS = 30;
const base64url = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');
export const azar = () => base64url(crypto.getRandomValues(new Uint8Array(32)));
export const sha256 = async (t: string) => base64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t))));
const opciones = (c: C, segundos: number) => ({
  httpOnly: true, sameSite: 'Lax' as const, path: '/', maxAge: segundos, secure: new URL(c.req.url).protocol === 'https:',
});
const esLocal = (c: C) => c.env.INGRESO_LOCAL === '1' && ['localhost', '127.0.0.1'].includes(new URL(c.req.url).hostname);

export async function usuarioDe(c: C): Promise<{ id: string; nombre: string } | null> {
  const token = getCookie(c, 'sesion');
  if (!token) return null;
  return c.env.BD.prepare('SELECT u.id, u.nombre FROM sesion s JOIN usuario u ON u.id = s.usuario_id WHERE s.huella = ? AND s.expira > ?')
    .bind(await sha256(token), Date.now()).first();
}

/** Quien ya tiene cuenta siempre entra. Para crear una hace falta la invitación vigente, salvo la primera de todas. */
async function puedeEntrar(c: C, sub: string, invitacion: string | undefined) {
  const r = await c.env.BD.prepare(`SELECT EXISTS (SELECT 1 FROM usuario WHERE google_sub = ?1) OR NOT EXISTS (SELECT 1 FROM usuario)
    OR EXISTS (SELECT 1 FROM invitacion WHERE codigo = ?2) AS puede`).bind(sub, invitacion ?? '').first<number>('puede');
  return Boolean(r);
}

async function abrirSesion(c: C, p: PerfilGoogle) {
  const nombre = (p.name ?? p.email.split('@')[0] ?? '').slice(0, 60);
  const id = await c.env.BD.prepare(`INSERT INTO usuario (id, google_sub, correo, nombre, creado) VALUES (?, ?, ?, ?, ?)
    ON CONFLICT (google_sub) DO UPDATE SET correo = excluded.correo, nombre = excluded.nombre RETURNING id`)
    .bind(crypto.randomUUID(), p.sub, p.email, nombre, new Date().toISOString()).first<string>('id');
  const token = azar();
  await c.env.BD.batch([
    c.env.BD.prepare('DELETE FROM sesion WHERE expira <= ?').bind(Date.now()),
    c.env.BD.prepare('INSERT INTO sesion (huella, usuario_id, expira) VALUES (?, ?, ?)').bind(await sha256(token), id, Date.now() + DIAS * 86_400_000),
  ]);
  setCookie(c, 'sesion', token, opciones(c, DIAS * 86_400));
}

export const formasDeIngreso = (c: C) => ({ google: Boolean(c.env.GOOGLE_CLIENT_ID && c.env.GOOGLE_CLIENT_SECRET), local: esLocal(c) });

export async function ingresoLocal(c: C) {
  if (!esLocal(c)) return c.notFound();
  await abrirSesion(c, { sub: 'local', email: 'local@localhost', name: 'Prueba local' });
  return c.json({});
}

const destino = (c: C) => `${new URL(c.req.url).origin}/auth/google/vuelta`;

export async function irAGoogle(c: C) {
  if (!formasDeIngreso(c).google) return c.notFound();
  const estado = azar(), verificador = azar();
  const invitacion = /^[\w-]{43}$/.exec(c.req.query('invitacion') ?? '')?.[0] ?? '';
  setCookie(c, 'ingreso', `${estado}.${verificador}.${invitacion}`, opciones(c, 600));
  return c.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${new URLSearchParams({
    client_id: c.env.GOOGLE_CLIENT_ID!, redirect_uri: destino(c), response_type: 'code', scope: 'openid email profile',
    state: estado, code_challenge: await sha256(verificador), code_challenge_method: 'S256', prompt: 'select_account',
  })}`);
}

export async function volverDeGoogle(c: C) {
  const [estado, verificador, invitacion] = (getCookie(c, 'ingreso') ?? '').split('.');
  const fallo = `/?ingreso=fallo${invitacion ? `&invitacion=${invitacion}` : ''}`;
  deleteCookie(c, 'ingreso', { path: '/' });
  const codigo = c.req.query('code');
  if (!formasDeIngreso(c).google || !codigo || !estado || !verificador || c.req.query('state') !== estado) return c.redirect(fallo);
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    body: new URLSearchParams({
      client_id: c.env.GOOGLE_CLIENT_ID!, client_secret: c.env.GOOGLE_CLIENT_SECRET!, code: codigo,
      code_verifier: verificador, grant_type: 'authorization_code', redirect_uri: destino(c),
    }),
  });
  if (!r.ok) return c.redirect(fallo);
  const { access_token } = await r.json<{ access_token: string }>();
  const perfil = await fetch('https://openidconnect.googleapis.com/v1/userinfo', { headers: { Authorization: `Bearer ${access_token}` } });
  if (!perfil.ok) return c.redirect(fallo);
  const p = await perfil.json<PerfilGoogle>();
  if (!(await puedeEntrar(c, p.sub, invitacion))) return c.redirect('/?ingreso=invitacion');
  await abrirSesion(c, p);
  return c.redirect('/');
}

export async function salir(c: C) {
  const token = getCookie(c, 'sesion');
  if (token) await c.env.BD.prepare('DELETE FROM sesion WHERE huella = ?').bind(await sha256(token)).run();
  deleteCookie(c, 'sesion', { path: '/' });
  return c.json({});
}

export async function borrarCuenta(c: C) {
  const u = await usuarioDe(c);
  if (!u) return c.json({ error: 'Necesitas ingresar' }, 401);
  await c.env.BD.prepare('DELETE FROM usuario WHERE id = ?').bind(u.id).run();
  deleteCookie(c, 'sesion', { path: '/' });
  return c.json({});
}
