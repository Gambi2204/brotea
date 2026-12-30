import { Hono, type Context } from 'hono';
import { z } from 'zod';
import {
  CATEGORIAS, ETAPAS, PROPIA, claveDe, fechaValida, nivelDe, verMeta,
  type Estado, type Logro, type Meta, type Movimiento, type Sentido,
} from '../compartido/dominio';
import type { Almacen } from './almacen';

z.config({ jitless: true }); // sin eval: lo exigen las políticas de seguridad de contenido

export interface Persona { nombre: string; almacen: Almacen }
export interface Opciones {
  /** Quién hace la petición; null si no ha ingresado. */
  persona: (c: Context) => Promise<Persona | null>;
  hoy: () => string;
}

const centimos = z.number().int().positive().max(99_999_999_999);
const fecha = z.string().refine(fechaValida, 'La fecha no es válida');
const esCategoria = (sentido: Sentido, c: string) => Object.hasOwn(CATEGORIAS[sentido], c);

const esquemaMovimiento = z.object({
  sentido: z.enum(['entra', 'sale']), centimos, fecha,
  detalle: z.string().trim().max(120),
  categoria: z.string().nullable(),
}).refine((m) => m.categoria === null || esCategoria(m.sentido, m.categoria), 'Esa categoría no existe');
const esquemaClasificar = z.object({ categoria: z.string(), recordar: z.boolean() });
const esquemaMeta = z.object({
  nombre: z.string().trim().min(1, 'Ponle un nombre a la meta').max(60),
  objetivo: centimos, limite: fecha.nullable(),
  planta: z.enum(['flor', 'cactus', 'arbusto', 'arbol']),
});
const esquemaAporte = z.object({ centimos: z.number().int().refine((n) => n !== 0 && Math.abs(n) <= 99_999_999_999), fecha });

class ErrorApi extends Error { constructor(public estado: 400 | 401 | 404 | 409, mensaje: string) { super(mensaje); } }

async function leer<T>(c: Context, esquema: z.ZodType<T>): Promise<T> {
  const r = esquema.safeParse(await c.req.json().catch(() => null));
  if (!r.success) throw new ErrorApi(400, r.error.issues[0]?.code === 'custom' || r.error.issues[0]?.code === 'too_small' ? r.error.issues[0].message : 'Revisa los datos');
  return r.data;
}

export function crearApi({ persona, hoy }: Opciones) {
  const api = new Hono<{ Variables: { persona: Persona } }>();

  api.onError((e, c) => {
    if (e instanceof ErrorApi) return c.json({ error: e.message }, e.estado);
    console.error(e);
    return c.json({ error: 'Algo falló de nuestro lado. Inténtalo de nuevo.' }, 500);
  });
  api.use(async (c, next) => {
    const p = await persona(c);
    if (!p) throw new ErrorApi(401, 'Necesitas ingresar');
    c.set('persona', p);
    await next();
  });

  const premiar = async (a: Almacen, lista: Omit<Logro, 'fecha'>[]) => {
    const nuevos: Logro[] = [];
    for (const l of lista) {
      const logro = { ...l, fecha: hoy() };
      if (await a.otorgar(logro)) nuevos.push(logro);
    }
    return nuevos;
  };
  const premiarClasificacion = async (a: Almacen) => {
    const [n, pendientes] = await Promise.all([a.contarClasificados(), a.pendientes()]);
    return premiar(a, [
      ...(n >= 1 ? [{ clave: 'primero', texto: 'Primer movimiento con categoría', xp: 20 }] : []),
      ...(n >= 25 ? [{ clave: 'veinticinco', texto: '25 movimientos con categoría', xp: 40 }] : []),
      ...(n >= 100 ? [{ clave: 'cien', texto: '100 movimientos con categoría', xp: 80 }] : []),
      ...(n >= 5 && pendientes.length === 0 ? [{ clave: 'al-dia', texto: 'Nada por clasificar', xp: 30 }] : []),
    ]);
  };
  const premiarMeta = async (a: Almacen, id: string) => {
    const meta = (await a.metas()).find((m) => m.id === id);
    if (!meta) return [];
    const { ahorrado } = verMeta(meta, (await a.aportes()).filter((x) => x.metaId === id), hoy());
    return premiar(a, ETAPAS.filter((e) => ahorrado >= meta.objetivo * e.desde)
      .map((e) => ({ clave: `meta:${id}:${e.desde}`, texto: `«${meta.nombre}» ${e.nombre}`, xp: e.xp })));
  };
  const buscarMovimiento = async (a: Almacen, id: string) => {
    const m = await a.movimiento(id);
    if (!m) throw new ErrorApi(404, 'Ese movimiento ya no existe');
    return m;
  };
  const noFuturo = (f: string) => { if (f > hoy()) throw new ErrorApi(400, 'La fecha no puede ser futura'); };

  api.get('/estado', async (c) => {
    const { nombre, almacen: a } = c.get('persona');
    const mes = c.req.query('mes') ?? hoy().slice(0, 7);
    if (!fechaValida(`${mes}-01`)) throw new ErrorApi(400, 'El mes no es válido');
    const [movimientos, pendientes, dudosos, metas, aportes, logros] = await Promise.all([
      a.movimientosDelMes(mes), a.pendientes(), a.dudosos(), a.metas(), a.aportes(), a.logros(),
    ]);
    const cuentan = movimientos.filter((m) => m.categoria !== PROPIA);
    const total = (s: Sentido) => cuentan.filter((m) => m.sentido === s).reduce((t, m) => t + m.centimos, 0);
    const suma = new Map<string, number>();
    for (const m of cuentan) if (m.sentido === 'sale') {
      const k = m.categoria ?? 'pendiente';
      suma.set(k, (suma.get(k) ?? 0) + m.centimos);
    }
    return c.json<Estado>({
      usuario: { nombre }, mes, hoy: hoy(), movimientos, pendientes, dudosos, logros,
      resumen: {
        entra: total('entra'), sale: total('sale'),
        separado: aportes.filter((x) => x.fecha.startsWith(mes)).reduce((t, x) => t + x.centimos, 0),
        porCategoria: [...suma].map(([categoria, n]) => ({ categoria, centimos: n })).sort((x, y) => y.centimos - x.centimos),
      },
      metas: metas.map((m) => verMeta(m, aportes.filter((x) => x.metaId === m.id), hoy())),
      nivel: nivelDe(logros.reduce((s, l) => s + l.xp, 0)),
    });
  });

  api.post('/movimientos', async (c) => {
    const { almacen: a } = c.get('persona');
    const d = await leer(c, esquemaMovimiento);
    noFuturo(d.fecha);
    const clave = claveDe(d.detalle);
    const categoria = d.categoria ?? (clave ? await a.regla(d.sentido, clave) : null);
    const m: Movimiento = { ...d, clave, categoria, id: crypto.randomUUID(), origen: 'manual', creado: new Date().toISOString(), aviso: null, doble: null };
    await a.crearMovimiento(m);
    return c.json({ movimiento: m, logros: await premiarClasificacion(a) }, 201);
  });
  api.put('/movimientos/:id', async (c) => {
    const { almacen: a } = c.get('persona');
    const d = await leer(c, esquemaMovimiento);
    noFuturo(d.fecha);
    const m = { ...(await buscarMovimiento(a, c.req.param('id'))), ...d, clave: claveDe(d.detalle) };
    await a.cambiarMovimiento(m);
    return c.json({ movimiento: m, logros: await premiarClasificacion(a) });
  });
  api.delete('/movimientos/:id', async (c) => {
    if (!(await c.get('persona').almacen.borrarMovimiento(c.req.param('id')))) throw new ErrorApi(404, 'Ese movimiento ya no existe');
    return c.json({});
  });
  api.post('/movimientos/:id/clasificar', async (c) => {
    const { almacen: a } = c.get('persona');
    const d = await leer(c, esquemaClasificar);
    const m = await buscarMovimiento(a, c.req.param('id'));
    if (!esCategoria(m.sentido, d.categoria)) throw new ErrorApi(400, 'Esa categoría no existe');
    await a.cambiarMovimiento({ ...m, categoria: d.categoria });
    let otros = 0;
    if (d.recordar && m.clave) {
      await a.guardarRegla(m.sentido, m.clave, d.categoria);
      otros = await a.clasificarPendientes(m.sentido, m.clave, d.categoria);
    }
    return c.json({ otros, logros: await premiarClasificacion(a) });
  });

  api.post('/movimientos/:id/doble', async (c) => {
    const { almacen: a } = c.get('persona');
    const { mismo } = await leer(c, z.object({ mismo: z.boolean() }));
    const m = await buscarMovimiento(a, c.req.param('id'));
    if (!m.doble) throw new ErrorApi(409, 'Eso ya se resolvió');
    if (mismo) await a.borrarMovimiento(m.id);
    else await a.cambiarMovimiento({ ...m, doble: null });
    return c.json({});
  });

  api.post('/metas', async (c) => {
    const { almacen: a } = c.get('persona');
    const d = await leer(c, esquemaMeta);
    if (d.limite && d.limite <= hoy()) throw new ErrorApi(400, 'La fecha de la meta debe ser futura');
    const meta: Meta = { ...d, id: crypto.randomUUID(), creado: new Date().toISOString() };
    await a.crearMeta(meta);
    return c.json({ meta, logros: await premiar(a, [{ clave: 'primera-meta', texto: 'Primera meta sembrada', xp: 20 }]) }, 201);
  });
  api.put('/metas/:id', async (c) => {
    const { almacen: a } = c.get('persona');
    const d = await leer(c, esquemaMeta);
    const actual = (await a.metas()).find((m) => m.id === c.req.param('id'));
    if (!actual) throw new ErrorApi(404, 'Esa meta ya no existe');
    if (d.limite && d.limite !== actual.limite && d.limite <= hoy()) throw new ErrorApi(400, 'La fecha de la meta debe ser futura');
    await a.cambiarMeta({ ...actual, ...d });
    return c.json({ logros: await premiarMeta(a, actual.id) });
  });
  api.delete('/metas/:id', async (c) => {
    if (!(await c.get('persona').almacen.borrarMeta(c.req.param('id')))) throw new ErrorApi(404, 'Esa meta ya no existe');
    return c.json({});
  });
  api.post('/metas/:id/aportes', async (c) => {
    const { almacen: a } = c.get('persona');
    const d = await leer(c, esquemaAporte);
    noFuturo(d.fecha);
    const id = c.req.param('id');
    if (!(await a.metas()).some((m) => m.id === id)) throw new ErrorApi(404, 'Esa meta ya no existe');
    const ok = await a.crearAporte({ ...d, id: crypto.randomUUID(), metaId: id, creado: new Date().toISOString() });
    if (!ok) throw new ErrorApi(409, 'No puedes retirar más de lo que hay en la meta');
    return c.json({ logros: await premiarMeta(a, id) }, 201);
  });

  return api;
}
