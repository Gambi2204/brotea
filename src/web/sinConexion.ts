import { conSaldo } from '../compartido/cuentas';
import { claveDe, hoyEnLima, resumir, type Estado, type Movimiento } from '../compartido/dominio';
import { ErrorPedido, type Pedir } from './cliente';

const COPIA = 'brotea-copia', COLA = 'brotea-cola';
const ESPERA = 8000;

type Cuerpo = Pick<Movimiento, 'sentido' | 'centimos' | 'fecha' | 'detalle' | 'categoria' | 'cuenta' | 'destino'>;
/** Un movimiento que todavía no confirma el servidor. */
interface EnCola {
  id: string; usuario: string; creado: string; cuerpo: Cuerpo;
  /** Ya se intentó enviar: el servidor podría tenerlo aunque no llegara la respuesta. */
  intentado?: boolean; editado?: boolean; borrado?: boolean;
  /** Por qué lo rechazó el servidor. No se reintenta hasta que la persona lo corrija. */
  error?: string;
}
export interface PorEnviar { movimiento: Movimiento; error?: string }
export interface Local { /** Cuándo se guardó la copia que se muestra; null si los datos son del servidor. */ desde: string | null; porEnviar: PorEnviar[]; enviados: number }
export type EstadoLocal = Estado & { local?: Local };
type Almacenaje = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

const json = (datos: unknown, estado = 200) => Response.json(datos, { status: estado });
const esMovimiento = /^\/movimientos\/([^/]+)$/;

/** Suma lo que está por enviar a los datos del servidor, sin contar dos veces lo que ya llegó. */
export function mezclar(e: Estado, porEnviar: PorEnviar[]): Estado {
  const estan = new Set([...e.movimientos, ...e.pendientes].map((m) => m.id));
  const nuevos = porEnviar.map((p) => p.movimiento).filter((m) => !estan.has(m.id));
  if (!nuevos.length) return e;
  const movimientos = [...nuevos.filter((m) => m.fecha.startsWith(e.mes)), ...e.movimientos]
    .sort((a, b) => b.fecha.localeCompare(a.fecha) || b.creado.localeCompare(a.creado));
  return {
    ...e, movimientos, resumen: { ...resumir(movimientos), separado: e.resumen.separado },
    // Lo guardado cada día ya está en la copia: solo se suman los vueltos de lo nuevo.
    cuentas: conSaldo(e.cuentas.map((c) => ({ ...c, saldo: c.actual, automatico: c.automatico ? { ...c.automatico, diario: null } : null })), nuevos, e.hoy)
      .map((c, i) => ({ ...e.cuentas[i]!, actual: c.actual })),
  };
}

/** Envuelve la API para que Brotea abra y anote sin internet, y envíe lo anotado al volver. */
export function crearConCopia(red: Pedir, disco: Almacenaje, hoy = hoyEnLima) {
  const leer = <T>(k: string): T | null => { try { return JSON.parse(disco.getItem(k) ?? 'null'); } catch { return null; } };
  // Una copia de una versión anterior, sin los pagos fijos, no sirve.
  const copia = () => { const c = leer<{ guardado: string; estado: Estado }>(COPIA); return c?.estado.fijos ? c : null; };
  const cola = () => leer<EnCola[]>(COLA) ?? [];
  const guardarCola = (c: EnCola[]) => (c.length ? disco.setItem(COLA, JSON.stringify(c)) : disco.removeItem(COLA));
  const cambiar = (id: string, f: (x: EnCola) => EnCola | null) => guardarCola(cola().flatMap((x) => (x.id === id ? f(x) ?? [] : x)));
  let salidas = 0, porAvisar = 0;
  let usuario = copia()?.estado.usuario.id;

  /** Falla igual sin señal, con una red que no responde o con un wifi que pide iniciar sesión. */
  const llamar: Pedir = async (ruta, opciones) => {
    const r = await red(ruta, { ...opciones, signal: AbortSignal.timeout(ESPERA) });
    if (!r.headers.get('Content-Type')?.includes('json')) throw new Error('Respondió otra red');
    return r;
  };
  const mandar = (metodo: string, ruta: string, cuerpo?: unknown) =>
    llamar(ruta, { method: metodo, ...(cuerpo ? { body: JSON.stringify(cuerpo), headers: { 'Content-Type': 'application/json' } } : {}) });

  const porEnviar = (de: string): PorEnviar[] => cola().filter((x) => x.usuario === de && !x.borrado).map((x) => ({
    error: x.error,
    movimiento: { ...x.cuerpo, id: x.id, creado: x.creado, clave: claveDe(x.cuerpo.detalle), origen: 'manual', aviso: null, doble: null, terminacion: null },
  }));

  async function vaciar(de: string): Promise<void> {
    for (const { id } of cola().filter((x) => x.usuario === de && !x.error)) {
      // Se marca antes de enviar: si la página se cierra a medias, el reintento sabe que pudo llegar.
      cambiar(id, (x) => ({ ...x, intentado: true }));
      const x = cola().find((y) => y.id === id);
      if (!x) continue;
      let r: Response;
      try {
        if (x.borrado) {
          r = await mandar('DELETE', `/movimientos/${id}`);
          if (r.status === 404) r = json({});
        } else {
          r = await mandar('POST', '/movimientos', { ...x.cuerpo, id, creado: x.creado });
          if (r.status === 200 && x.editado) r = await mandar('PUT', `/movimientos/${id}`, x.cuerpo);
        }
      } catch { break; }
      if (r.status === 401 || r.status === 408 || r.status === 429 || r.status >= 500) break;
      const error = r.ok ? '' : ((await r.json().catch(() => ({}))) as { error?: string }).error ?? 'Revisa los datos';
      // Si lo cambiaron mientras se enviaba, se queda para mandar el cambio.
      cambiar(id, (y) => (JSON.stringify(y) !== JSON.stringify(x) ? y : r.ok ? null : { ...y, error }));
      if (r.ok && !x.borrado) porAvisar++;
    }
  }
  let enCurso: Promise<void> | null = null;
  const sincronizar = (de: string) => (enCurso ??= vaciar(de).finally(() => { enCurso = null; }));

  function estadoLocal(mes: string | null): Response {
    const c = copia();
    if (!c) throw new Error('Sin copia');
    const elMes = mes ?? hoy().slice(0, 7);
    if (elMes < c.estado.mes) return json({ error: 'Sin internet solo se ve el último mes que abriste.' }, 503);
    const base: Estado = elMes === c.estado.mes ? c.estado
      : { ...c.estado, mes: elMes, movimientos: [], resumen: { ...resumir([]), separado: 0 } };
    const pendientes = porEnviar(c.estado.usuario.id);
    return json({ ...mezclar({ ...base, hoy: hoy() }, pendientes), local: { desde: c.guardado, porEnviar: pendientes, enviados: 0 } } satisfies EstadoLocal);
  }

  async function verEstado(ruta: string): Promise<Response> {
    const antes = salidas;
    let r: Response;
    try { r = await llamar(ruta); } catch { return estadoLocal(new URLSearchParams(ruta.split('?')[1]).get('mes')); }
    if (r.status === 401) disco.removeItem(COPIA);
    if (!r.ok) return r;
    let e = await r.json() as Estado;
    const yo = usuario = e.usuario.id;
    if (cola().some((x) => x.usuario === yo && !x.error)) {
      await sincronizar(yo);
      const otra = await llamar(ruta).catch(() => null);
      if (otra?.ok) e = await otra.json() as Estado;
    }
    if (antes !== salidas) return json({ error: 'Necesitas ingresar' }, 401); // salió mientras se cargaba
    // Sin espacio para la copia Brotea sigue funcionando; solo no abre sin internet.
    if (e.mes === e.hoy.slice(0, 7)) try { disco.setItem(COPIA, JSON.stringify({ guardado: new Date().toISOString(), estado: e })); } catch { /* nada */ }
    const pendientes = porEnviar(yo), enviados = porAvisar;
    porAvisar = 0;
    return json({ ...mezclar(e, pendientes), local: { desde: null, porEnviar: pendientes, enviados } } satisfies EstadoLocal);
  }

  async function anotar(cuerpo: Cuerpo): Promise<Response> {
    const x = { id: crypto.randomUUID(), creado: new Date().toISOString() };
    try { return await mandar('POST', '/movimientos', { ...cuerpo, ...x }); } catch (fallo) {
      if (!usuario) throw fallo;
      try { guardarCola([...cola(), { ...x, usuario, cuerpo, intentado: true }]); } catch { throw new ErrorPedido(0, 'No hay conexión ni espacio para guardarlo en este dispositivo.'); }
      return json({ local: true }, 202);
    }
  }

  const pedir: Pedir = async (ruta, opciones) => {
    const metodo = opciones?.method ?? 'GET';
    if (metodo === 'GET' && ruta.startsWith('/estado')) return verEstado(ruta);
    if (metodo === 'POST' && ruta === '/movimientos') return anotar(JSON.parse(opciones!.body as string));
    const id = esMovimiento.exec(ruta)?.[1];
    if (id && cola().some((x) => x.id === id)) {
      if (metodo === 'PUT') cambiar(id, ({ error: _, ...x }) => ({ ...x, cuerpo: JSON.parse(opciones!.body as string), editado: true }));
      else cambiar(id, ({ error: _, ...x }) => (x.intentado ? { ...x, borrado: true } : null));
      return json({ local: true }, 202);
    }
    return red(ruta, opciones);
  };

  return {
    pedir,
    hayCopia: () => Boolean(copia()),
    enEspera: () => cola().filter((x) => !x.borrado).length,
    /** Al salir o borrar la cuenta no queda nada suyo en el dispositivo. */
    olvidar: () => {
      const de = usuario;
      disco.removeItem(COPIA);
      guardarCola(cola().filter((x) => x.usuario !== de));
      usuario = undefined;
      salidas++;
    },
  };
}
