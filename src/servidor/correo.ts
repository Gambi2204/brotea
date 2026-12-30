import type { Context } from 'hono';
import { z } from 'zod';
import { AlmacenD1 } from './almacenD1';
import { importar } from './importar';
import { azar, sha256, usuarioDe, type Entorno } from './sesion';

type C = Context<{ Bindings: Entorno }>;
const sinIngreso = (c: C) => c.json({ error: 'Necesitas ingresar' }, 401);

export async function verConexion(c: C) {
  const u = await usuarioDe(c);
  if (!u) return sinIngreso(c);
  const x = await c.env.BD.prepare('SELECT titular, ultimo FROM conexion WHERE usuario_id = ?').bind(u.id).first<{ titular: string; ultimo: string | null }>();
  return c.json({ conectado: Boolean(x), titular: x?.titular ?? u.nombre, ultimo: x?.ultimo ?? null });
}

/** Entrega una clave nueva, una sola vez. La anterior deja de servir. */
export async function conectar(c: C) {
  const u = await usuarioDe(c);
  if (!u) return sinIngreso(c);
  const d = z.object({ titular: z.string().trim().min(1).max(80) }).safeParse(await c.req.json().catch(() => null));
  if (!d.success) return c.json({ error: 'Escribe tu nombre como figura en el banco' }, 400);
  const clave = azar();
  await c.env.BD.prepare(`INSERT INTO conexion (usuario_id, huella, titular, creado) VALUES (?, ?, ?, ?)
    ON CONFLICT (usuario_id) DO UPDATE SET huella = excluded.huella, titular = excluded.titular, creado = excluded.creado, ultimo = NULL`)
    .bind(u.id, await sha256(clave), d.data.titular, new Date().toISOString()).run();
  return c.json({ clave });
}

export async function desconectar(c: C) {
  const u = await usuarioDe(c);
  if (!u) return sinIngreso(c);
  await c.env.BD.prepare('DELETE FROM conexion WHERE usuario_id = ?').bind(u.id).run();
  return c.json({});
}

const esquema = z.object({ avisos: z.array(z.object({
  id: z.string().min(1).max(64), de: z.string().max(320), asunto: z.string().max(400),
  cuerpo: z.string().max(4000), recibido: z.number().int().min(1.5e12).max(4e12),
})).max(20) });

export async function recibirAvisos(c: C) {
  c.header('Cache-Control', 'no-store');
  const clave = /^Bearer ([\w-]{43})$/.exec(c.req.header('Authorization') ?? '')?.[1];
  const x = clave && await c.env.BD.prepare('UPDATE conexion SET ultimo = ? WHERE huella = ? RETURNING usuario_id, titular')
    .bind(new Date().toISOString(), await sha256(clave)).first<{ usuario_id: string; titular: string }>();
  if (!x) return c.json({ error: 'La clave no es válida' }, 401);
  if (Number(c.req.header('Content-Length') ?? 0) > 500_000) return c.json({ error: 'Demasiado grande' }, 413);
  const d = esquema.safeParse(await c.req.json().catch(() => null));
  if (!d.success) return c.json({ error: 'Revisa los datos' }, 400);
  return c.json({ resultados: await importar(new AlmacenD1(c.env.BD, x.usuario_id), d.data.avisos, x.titular) });
}
