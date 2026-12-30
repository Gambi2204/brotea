import type { Context } from 'hono';
import { azar, usuarioDe, type Entorno } from './sesion';

type C = Context<{ Bindings: Entorno }>;

/** Organiza quien tiene la cuenta más antigua: en una instalación nueva, la primera persona que entra. */
const organiza = async (c: C) => {
  const u = await usuarioDe(c);
  return Boolean(u) && u!.id === await c.env.BD.prepare('SELECT id FROM usuario ORDER BY creado, id LIMIT 1').first<string>('id');
};
const vigente = (c: C) => c.env.BD.prepare('SELECT codigo FROM invitacion').first<string>('codigo');

export async function verInvitacion(c: C) {
  if (!(await organiza(c))) return c.json({ organiza: false, codigo: null });
  return c.json({ organiza: true, codigo: await vigente(c) });
}

export async function crearInvitacion(c: C) {
  if (!(await organiza(c))) return c.json({ error: 'Solo quien organiza puede invitar' }, 403);
  const codigo = azar();
  await c.env.BD.prepare('INSERT INTO invitacion (unica, codigo) VALUES (1, ?) ON CONFLICT (unica) DO UPDATE SET codigo = excluded.codigo').bind(codigo).run();
  return c.json({ organiza: true, codigo });
}

export async function quitarInvitacion(c: C) {
  if (!(await organiza(c))) return c.json({ error: 'Solo quien organiza puede invitar' }, 403);
  await c.env.BD.prepare('DELETE FROM invitacion').run();
  return c.json({ organiza: true, codigo: null });
}
