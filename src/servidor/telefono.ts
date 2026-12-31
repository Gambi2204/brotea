import type { Context } from 'hono';
import type { Correo } from '../compartido/avisos';
import { leerNotificacion } from '../compartido/notificaciones';
import { AlmacenD1 } from './almacenD1';
import { importar } from './importar';
import { azar, sha256, usuarioDe, type Entorno } from './sesion';

type C = Context<{ Bindings: Entorno }>;
const sinIngreso = (c: C) => c.json({ error: 'Necesitas ingresar' }, 401);

export async function verTelefono(c: C) {
  const u = await usuarioDe(c);
  if (!u) return sinIngreso(c);
  const x = await c.env.BD.prepare('SELECT ultimo, resultado FROM telefono WHERE usuario_id = ?').bind(u.id).first<{ ultimo: string | null; resultado: string | null }>();
  return c.json({ conectado: Boolean(x), ultimo: x?.ultimo ?? null, resultado: x?.resultado ?? null });
}

export async function conectarTelefono(c: C) {
  const u = await usuarioDe(c);
  if (!u) return sinIngreso(c);
  const clave = azar();
  await c.env.BD.prepare(`INSERT INTO telefono (usuario_id, huella, creado) VALUES (?, ?, ?)
    ON CONFLICT (usuario_id) DO UPDATE SET huella = excluded.huella, creado = excluded.creado, ultimo = NULL, resultado = NULL`)
    .bind(u.id, await sha256(clave), new Date().toISOString()).run();
  return c.json({ clave });
}

export async function desconectarTelefono(c: C) {
  const u = await usuarioDe(c);
  if (!u) return sinIngreso(c);
  await c.env.BD.prepare('DELETE FROM telefono WHERE usuario_id = ?').bind(u.id).run();
  return c.json({});
}

/** Texto plano: la app en la primera línea; debajo, el título y el contenido. */
export async function recibirNotificacion(c: C) {
  c.header('Cache-Control', 'no-store');
  const clave = /^(?:Bearer )?([\w-]{43})$/.exec((c.req.header('Authorization') ?? '').trim())?.[1];
  const x = clave && await c.env.BD.prepare(`SELECT t.usuario_id AS id, COALESCE(c.titular, u.nombre) AS titular FROM telefono t
    JOIN usuario u ON u.id = t.usuario_id LEFT JOIN conexion c ON c.usuario_id = t.usuario_id WHERE t.huella = ?`)
    .bind(await sha256(clave)).first<{ id: string; titular: string }>();
  if (!x) return c.json({ error: 'La clave no es válida' }, 401);
  if (Number(c.req.header('Content-Length') ?? 0) > 20_000) return c.json({ error: 'Demasiado grande' }, 413);
  const [app = '', ...resto] = (await c.req.text()).slice(0, 4000).trim().split(/\r?\n/);
  const almacen = new AlmacenD1(c.env.BD, x.id), ahora = Date.now(), cuerpo = resto.join(' ');

  // Android repite una notificación cuando se actualiza: el mismo texto en el mismo par de minutos es una sola.
  const minuto = Math.floor(ahora / 60_000);
  const [id, previo] = await Promise.all([minuto, minuto - 1].map(async (n) => `app:${await sha256(`${n}|${app}|${cuerpo}`)}`)) as [string, string];
  const correo: Correo = { id, de: app, asunto: '', cuerpo, recibido: ahora };
  const resultado = (await almacen.correosVistos([previo])).length ? 'visto' : (await importar(almacen, [correo], x.titular, leerNotificacion))[0]!.resultado;
  if (resultado !== 'visto') await c.env.BD.prepare('UPDATE telefono SET ultimo = ?, resultado = ? WHERE usuario_id = ?').bind(new Date(ahora).toISOString(), resultado, x.id).run();
  return c.json({ resultado });
}
