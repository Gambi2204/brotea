import { Hono, type Context } from 'hono';
import { z } from 'zod';
import {
  CATEGORIAS, ETAPAS, PROPIA, claveDe, fechaValida, hoyEnLima, nivelDe, resumir, sumarDias, verMeta,
  type Automatico, type Cuenta, type CuentaVista, type Estado, type Logro, type Meta, type Movimiento, type Sentido,
} from '../compartido/dominio';
import { nombreDeBanco, conSaldo } from '../compartido/cuentas';
import { HISTORIA, reconocer, sugerir, type PagoFijo } from '../compartido/pagos';
import type { Almacen } from './almacen';

z.config({ jitless: true }); // sin eval: lo exigen las políticas de seguridad de contenido

export interface Persona { id: string; nombre: string; almacen: Almacen }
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
  cuenta: z.string().nullish(), destino: z.string().nullish(),
}).refine((m) => m.categoria === null || esCategoria(m.sentido, m.categoria), 'Esa categoría no existe');
/** El dispositivo pone el id y la hora: así puede reintentar un envío sin duplicarlo. */
const esquemaNuevo = esquemaMovimiento.and(z.object({ id: z.uuid().optional(), creado: z.iso.datetime().optional() }));
const esquemaClasificar = z.object({ categoria: z.string(), recordar: z.boolean(), destino: z.string().nullish() });
const terminacion = z.string().regex(/^\d{4}$/, 'Pon solo los últimos 4 dígitos');
const esquemaCuenta = z.object({
  nombre: z.string().trim().min(1, 'Ponle un nombre a la cuenta').max(40),
  banco: z.string().trim().max(40), tipo: z.enum(['debito', 'credito', 'efectivo']),
  /** Lo que hay ahora o, en una tarjeta de crédito, lo que se debe. null: no cambiarlo. */
  monto: z.number().int().min(0).max(99_999_999_999).nullable(),
  linea: centimos.nullable(), terminaciones: z.array(terminacion).max(6), yape: z.boolean(),
  /** Al corregir el saldo, anotar la diferencia como un movimiento por clasificar. */
  ajustar: z.boolean().default(false), ahorro: z.boolean().default(false),
  /** Sin este dato, se queda como estaba. */
  automatico: z.object({
    cuenta: z.string().min(1).max(64), diario: z.number().int().min(1).max(100_000).nullable(), vuelto: z.number().int().min(10).max(10_000).nullable(),
  }).refine((r) => r.diario || r.vuelto, 'Escribe cuánto se guarda al día o elige el redondeo').nullable().optional(),
}).refine((c) => c.tipo === 'efectivo' || c.banco, 'Elige el banco o la app');
const esquemaMeta = z.object({
  nombre: z.string().trim().min(1, 'Ponle un nombre a la meta').max(60),
  objetivo: centimos, limite: fecha.nullable(),
  planta: z.enum(['flor', 'cactus', 'arbusto', 'arbol']),
});
const dia = z.number().int().min(1).max(31);
const esquemaPlan = z.object({ diasCobro: z.array(dia).max(2), apartarMetas: z.boolean() });
const esquemaPago = z.object({
  nombre: z.string().trim().min(1, 'Ponle un nombre al pago').max(60),
  centimos: centimos.nullable(), dia, categoria: z.string().nullable(), cuenta: z.string().nullable(), tarjeta: z.string().nullable(),
  /** Comercio con el que se reconoce, si viene de una sugerencia. */
  clave: z.string().max(120).optional(),
}).refine((p) => p.tarjeta || p.centimos, 'Escribe cuánto pagas')
  .refine((p) => p.categoria === null || (p.categoria !== PROPIA && esCategoria('sale', p.categoria)), 'Esa categoría no existe');
const mesValido = (m: string) => fechaValida(`${m}-01`);
const esquemaAporte = z.object({ centimos: z.number().int().refine((n) => n !== 0 && Math.abs(n) <= 99_999_999_999), fecha });

/** Quita lo que no aplica a cada tipo de cuenta. */
const ordenar = (d: Omit<z.infer<typeof esquemaCuenta>, 'monto' | 'ajustar' | 'automatico'>) => ({
  ...d, banco: d.tipo === 'efectivo' ? '' : nombreDeBanco(d.banco), linea: d.tipo === 'credito' ? d.linea : null,
  yape: d.yape && d.tipo === 'debito', ahorro: d.ahorro && d.tipo === 'debito', terminaciones: d.tipo === 'efectivo' ? [] : [...new Set(d.terminaciones)],
});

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
  const verCuentas = async (a: Almacen): Promise<CuentaVista[]> => {
    const cuentas = await a.cuentas();
    if (!cuentas.length) return [];
    const desde = cuentas.map((c) => hoyEnLima(new Date(c.desde))).sort()[0]!;
    const movimientos = await a.movimientosConCuenta(desde);
    return conSaldo(cuentas, movimientos, hoy());
  };
  const revisarAutomatico = async (a: Almacen, d: z.infer<typeof esquemaCuenta>, antes?: Cuenta): Promise<Automatico | null> => {
    if (d.tipo !== 'debito' || !d.ahorro) return null;
    if (d.automatico === undefined) return antes?.automatico ?? null;
    const r = d.automatico, v = antes?.automatico;
    if (!r) return null;
    if (v && v.cuenta === r.cuenta && v.diario === r.diario && v.vuelto === r.vuelto) return v;
    if (!(await a.cuentas()).some((c) => c.id === r.cuenta && c.id !== antes?.id && c.tipo === 'debito' && !c.ahorro)) throw new ErrorApi(400, 'Elige de qué cuenta sale lo que guardas');
    return { ...r, inicio: new Date().toISOString() };
  };
  /** Deja fijo lo que hay ahora, antes de que cambie la regla con la que se calculó. */
  const fijarSaldos = async (a: Almacen, ids: string[], ahora: string, cambio: Partial<Cuenta> = {}) => {
    for (const { actual, ...c } of (await verCuentas(a)).filter((x) => ids.includes(x.id))) await a.cambiarCuenta({ ...c, ...cambio, saldo: actual, desde: ahora });
  };
  /** Solo acepta cuentas de la misma persona; el destino solo tiene sentido al pasar dinero entre ellas. */
  const revisarCuentas = async (a: Almacen, m: { sentido: Sentido; categoria: string | null; cuenta: string | null; destino: string | null }) => {
    const destino = m.categoria === PROPIA && m.sentido === 'sale' && m.destino !== m.cuenta ? m.destino : null;
    if (m.cuenta || destino) {
      const ids = (await a.cuentas()).map((c) => c.id);
      if ([m.cuenta, destino].some((x) => x && !ids.includes(x))) throw new ErrorApi(400, 'Esa cuenta ya no existe');
    }
    return { cuenta: m.cuenta, destino };
  };
  const buscarCuenta = async (a: Almacen, id: string) => {
    const c = (await a.cuentas()).find((x) => x.id === id);
    if (!c) throw new ErrorApi(404, 'Esa cuenta ya no existe');
    return c;
  };
  /** Yape usa una sola cuenta, y los avisos pendientes con esos dígitos pasan a la que los tiene. */
  const alGuardarCuenta = async (a: Almacen, c: Cuenta) => {
    for (const otra of await a.cuentas()) {
      const terminaciones = otra.banco === c.banco ? otra.terminaciones.filter((t) => !c.terminaciones.includes(t)) : otra.terminaciones;
      if (otra.id !== c.id && ((c.yape && otra.yape) || terminaciones.length < otra.terminaciones.length))
        await a.cambiarCuenta({ ...otra, yape: otra.yape && !c.yape, terminaciones });
    }
    for (const t of c.terminaciones) await a.asignarTerminacion(c.id, c.banco, t);
  };
  const noFuturo = (f: string) => { if (f > hoy()) throw new ErrorApi(400, 'La fecha no puede ser futura'); };

  api.get('/estado', async (c) => {
    const { id, nombre, almacen: a } = c.get('persona');
    const mes = c.req.query('mes') ?? hoy().slice(0, 7);
    if (!fechaValida(`${mes}-01`)) throw new ErrorApi(400, 'El mes no es válido');
    const [movimientos, pendientes, dudosos, metas, aportes, logros, cuentas, sinCuenta, fijos, historia] = await Promise.all([
      a.movimientosDelMes(mes), a.pendientes(), a.dudosos(), a.metas(), a.aportes(), a.logros(), verCuentas(a), a.sinCuenta(),
      a.fijos(), a.movimientosEntre(sumarDias(hoy(), -HISTORIA), hoy()),
    ]);
    return c.json<Estado>({
      usuario: { id, nombre }, mes, hoy: hoy(), movimientos, pendientes, dudosos, logros, cuentas,
      sinCuenta: sinCuenta.filter((s) => cuentas.some((c) => c.banco === s.origen)),
      resumen: {
        ...resumir(movimientos),
        separado: aportes.filter((x) => x.fecha.startsWith(mes)).reduce((t, x) => t + x.centimos, 0),
      },
      metas: metas.map((m) => verMeta(m, aportes.filter((x) => x.metaId === m.id), hoy())),
      nivel: nivelDe(logros.reduce((s, l) => s + l.xp, 0)),
      fijos: {
        plan: fijos.plan, pagos: fijos.pagos, pagados: reconocer(fijos.pagos, fijos.hechos, historia, hoy()),
        sugerencias: sugerir(historia, fijos.pagos, fijos.plan.descartados, hoy()),
      },
    });
  });

  api.post('/movimientos', async (c) => {
    const { almacen: a } = c.get('persona');
    const { id = crypto.randomUUID(), creado, ...d } = await leer(c, esquemaNuevo);
    const yaEsta = async () => { const m = await a.movimiento(id); return m && c.json({ movimiento: m, logros: [] as Logro[] }); };
    const antes = await yaEsta();
    if (antes) return antes;
    noFuturo(d.fecha);
    const ahora = new Date().toISOString();
    const clave = claveDe(d.detalle);
    const categoria = d.categoria ?? (clave ? await a.regla(d.sentido, clave) : null);
    const m: Movimiento = { ...d, ...await revisarCuentas(a, { ...d, categoria, cuenta: d.cuenta ?? null, destino: d.destino ?? null }), terminacion: null, clave, categoria, id, origen: 'manual', creado: creado && creado < ahora ? creado : ahora, aviso: null, doble: null };
    if (!(await a.crearMovimiento(m))) return (await yaEsta()) ?? c.json({ error: 'No se pudo guardar. Anótalo de nuevo.' }, 409);
    return c.json({ movimiento: m, logros: await premiarClasificacion(a) }, 201);
  });
  api.put('/movimientos/:id', async (c) => {
    const { almacen: a } = c.get('persona');
    const d = await leer(c, esquemaMovimiento);
    noFuturo(d.fecha);
    const antes = await buscarMovimiento(a, c.req.param('id'));
    const { cuenta = antes.cuenta, destino = antes.destino } = d;
    const m: Movimiento = { ...antes, ...d, ...await revisarCuentas(a, { ...d, cuenta, destino }), clave: claveDe(d.detalle) };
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
    await a.cambiarMovimiento({ ...m, categoria: d.categoria, ...await revisarCuentas(a, { ...m, categoria: d.categoria, destino: d.destino ?? m.destino }) });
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
    if (mismo) {
      const otro = await a.movimiento(m.doble);
      if (otro && !otro.cuenta && m.cuenta) await a.cambiarMovimiento({ ...otro, cuenta: m.cuenta });
      await a.borrarMovimiento(m.id);
    }
    else await a.cambiarMovimiento({ ...m, doble: null });
    return c.json({});
  });

  api.post('/cuentas', async (c) => {
    const { almacen: a } = c.get('persona');
    const leida = await leer(c, esquemaCuenta), { monto, ajustar: _, automatico: __, ...d } = leida;
    if (monto === null) throw new ErrorApi(400, 'Escribe cuánto hay ahora');
    if ((await a.cuentas()).length >= 20) throw new ErrorApi(409, 'Puedes tener hasta 20 cuentas');
    const ahora = new Date().toISOString();
    const automatico = await revisarAutomatico(a, leida);
    const cuenta: Cuenta = { ...ordenar(d), automatico, saldo: d.tipo === 'credito' ? -monto : monto, id: crypto.randomUUID(), desde: ahora, creado: ahora };
    await a.crearCuenta(cuenta);
    await alGuardarCuenta(a, cuenta);
    return c.json({ cuenta }, 201);
  });
  api.put('/cuentas/:id', async (c) => {
    const { almacen: a } = c.get('persona');
    const leida = await leer(c, esquemaCuenta), { monto, ajustar, automatico: _, ...d } = leida;
    let antes = await buscarCuenta(a, c.req.param('id'));
    const automatico = await revisarAutomatico(a, leida, antes);
    if (monto === null && (antes.tipo === 'credito') !== (d.tipo === 'credito')) throw new ErrorApi(400, 'Escribe cuánto hay ahora');
    const ahora = new Date().toISOString();
    const saldo = monto === null ? {} : { saldo: d.tipo === 'credito' ? -monto : monto, desde: ahora };
    const actual = (await verCuentas(a)).find((x) => x.id === antes.id)!.actual;
    const diferencia = 'saldo' in saldo && ajustar && (antes.tipo === 'credito') === (d.tipo === 'credito') ? saldo.saldo! - actual : 0;
    if (antes.automatico && automatico !== antes.automatico) {
      await fijarSaldos(a, [antes.id, antes.automatico.cuenta], ahora);
      antes = await buscarCuenta(a, antes.id);
    }
    // Si deja de ser una cuenta de uso diario, ya no alimenta ningún ahorro.
    if (d.tipo !== 'debito' || d.ahorro) for (const o of (await a.cuentas()).filter((x) => x.automatico?.cuenta === antes.id)) {
      await fijarSaldos(a, [antes.id], ahora);
      await fijarSaldos(a, [o.id], ahora, { automatico: null });
      antes = await buscarCuenta(a, antes.id);
    }
    const cuenta: Cuenta = { ...antes, ...ordenar(d), automatico, ...saldo };
    await a.cambiarCuenta(cuenta);
    await alGuardarCuenta(a, cuenta);
    // Lleva la misma hora que el saldo nuevo, que ya la incluye: no se descuenta otra vez.
    if (diferencia) await a.crearMovimiento({
      id: crypto.randomUUID(), sentido: diferencia > 0 ? 'entra' : 'sale', centimos: Math.abs(diferencia), fecha: hoyEnLima(new Date(ahora)),
      detalle: `Diferencia en ${cuenta.nombre}`, clave: '', categoria: null, origen: 'manual', creado: ahora, aviso: null, doble: null,
      cuenta: cuenta.id, destino: null, terminacion: null,
    });
    return c.json({ cuenta });
  });
  api.delete('/cuentas/:id', async (c) => {
    const { almacen: a } = c.get('persona'), id = c.req.param('id'), cuentas = await a.cuentas(), ahora = new Date().toISOString();
    const suya = cuentas.find((x) => x.id === id)?.automatico;
    if (suya) await fijarSaldos(a, [suya.cuenta], ahora);
    for (const o of cuentas.filter((x) => x.automatico?.cuenta === id)) await fijarSaldos(a, [o.id], ahora, { automatico: null });
    if (!(await a.borrarCuenta(id))) throw new ErrorApi(404, 'Esa cuenta ya no existe');
    return c.json({});
  });
  api.post('/cuentas/:id/terminaciones', async (c) => {
    const { almacen: a } = c.get('persona');
    const d = await leer(c, z.object({ terminacion }));
    const antes = await buscarCuenta(a, c.req.param('id'));
    const cuenta = { ...antes, terminaciones: [...new Set([...antes.terminaciones, d.terminacion])] };
    await a.cambiarCuenta(cuenta);
    await alGuardarCuenta(a, cuenta);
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

  api.put('/plan', async (c) => {
    const { almacen: a } = c.get('persona');
    const d = await leer(c, esquemaPlan);
    await a.guardarPlan({ ...(await a.fijos()).plan, ...d, diasCobro: [...new Set(d.diasCobro)].sort((x, y) => x - y) });
    return c.json({});
  });
  api.post('/plan/descartar', async (c) => {
    const { almacen: a } = c.get('persona');
    const { clave } = await leer(c, z.object({ clave: z.string().min(1).max(120) }));
    const { plan } = await a.fijos();
    await a.guardarPlan({ ...plan, descartados: [...new Set([...plan.descartados, clave])].slice(-100) });
    return c.json({});
  });

  const buscarPago = async (a: Almacen, id: string) => {
    const p = (await a.fijos()).pagos.find((x) => x.id === id);
    if (!p) throw new ErrorApi(404, 'Ese pago fijo ya no existe');
    return p;
  };
  const leerPago = async (c: Context, a: Almacen, antes?: PagoFijo) => {
    const { clave, ...d } = await leer(c, esquemaPago);
    const cuentas = await a.cuentas();
    if (d.cuenta && !cuentas.some((x) => x.id === d.cuenta)) throw new ErrorApi(400, 'Esa cuenta ya no existe');
    if (d.tarjeta && !cuentas.some((x) => x.id === d.tarjeta && x.tipo === 'credito')) throw new ErrorApi(400, 'Elige una tarjeta de crédito');
    if (d.tarjeta) return { ...d, categoria: null, clave: '' };
    // Si ya aprendió con qué nombre llega, cambiarle el título no lo olvida.
    const aprendida = antes?.clave && antes.clave !== claveDe(antes.nombre) ? antes.clave : undefined;
    return { ...d, clave: clave || aprendida || claveDe(d.nombre) };
  };
  api.post('/pagos', async (c) => {
    const { almacen: a } = c.get('persona');
    const d = await leerPago(c, a);
    if ((await a.fijos()).pagos.length >= 50) throw new ErrorApi(409, 'Puedes tener hasta 50 pagos fijos');
    const pago: PagoFijo = { ...d, id: crypto.randomUUID(), creado: new Date().toISOString() };
    await a.crearPago(pago);
    return c.json({ pago }, 201);
  });
  api.put('/pagos/:id', async (c) => {
    const { almacen: a } = c.get('persona');
    const antes = await buscarPago(a, c.req.param('id'));
    await a.cambiarPago({ ...antes, ...await leerPago(c, a, antes) });
    return c.json({});
  });
  api.delete('/pagos/:id', async (c) => {
    if (!(await c.get('persona').almacen.borrarPago(c.req.param('id')))) throw new ErrorApi(404, 'Ese pago fijo ya no existe');
    return c.json({});
  });
  api.post('/pagos/:id/hecho', async (c) => {
    const { almacen: a } = c.get('persona');
    const d = await leer(c, z.object({ mes: z.string().refine(mesValido, 'El mes no es válido'), movimiento: z.string().optional() }));
    const p = await buscarPago(a, c.req.param('id'));
    const m = d.movimiento ? await buscarMovimiento(a, d.movimiento) : null;
    if (m?.clave && !p.tarjeta) await a.cambiarPago({ ...p, clave: m.clave });
    await a.marcarPago({ pago: p.id, mes: d.mes });
    return c.json({});
  });
  api.delete('/pagos/:id/hecho/:mes', async (c) => {
    await c.get('persona').almacen.desmarcarPago({ pago: c.req.param('id'), mes: c.req.param('mes') });
    return c.json({});
  });

  return api;
}
