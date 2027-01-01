import { useCallback, useEffect, useRef, useState } from 'react';
import { CATEGORIAS, PROPIA, dinero, moverMes, sumarDias, type Cuenta as CuentaPropia, type Dudoso, type Estado, type Logro, type Movimiento, type Sentido } from '../compartido/dominio';
import { faltaOrigen } from '../compartido/cuentas';
import { DialogoCorreo } from './Correo';
import { Cuentas, FormCuenta } from './Cuentas';
import { ErrorPedido, enviar, type Pedir } from './cliente';
import { DetalleMeta, Dialogo, FormMeta, FormMovimiento, type Ejecutar } from './Dialogos';
import { DialogoInvitar, type Invitacion } from './Invitar';
import { Jardin } from './Jardin';
import { DetalleCuota, FormPago, FormPlan, Pagos, calculoDe, type VentanaPago } from './Pagos';
import type { EstadoLocal, Local } from './sinConexion';
import { fechaCorta, fechaHora, nombreMes } from './texto';

type Vista = 'inicio' | 'clasificar' | 'movimientos' | 'pagos';
type Ventana = { tipo: 'movimiento'; id?: string; rapido?: boolean } | { tipo: 'meta'; id: string } | { tipo: 'editar-meta'; id?: string } | { tipo: 'progreso' } | { tipo: 'correo' } | { tipo: 'invitar' } | VentanaPago | null;
interface Aviso { texto: string; deshacer?: () => void; fiesta?: boolean }

const VISTAS: [Vista, string, string][] = [
  ['inicio', 'Jardín', 'M12 21V11M12 14C12 8 8 6 3 6.500C3 12 7 14.500 12 14ZM12 11C12 5.500 16 3.500 21 4C21 9.500 17 12 12 11Z'],
  ['clasificar', 'Clasificar', 'M4 13V6.500A1.500 1.500 0 0 1 5.500 5H18.500A1.500 1.500 0 0 1 20 6.500V17.500A1.500 1.500 0 0 1 18.500 19H5.500A1.500 1.500 0 0 1 4 17.500V13H8.500L10 15.500H14L15.500 13H20'],
  ['movimientos', 'Movimientos', 'M7 4V20M7 20L3.500 16.500M7 20L10.500 16.500M17 20V4M17 4L13.500 7.500M17 4L20.500 7.500'],
  ['pagos', 'Pagos', 'M5.500 5H18.500A1.500 1.500 0 0 1 20 6.500V18.500A1.500 1.500 0 0 1 18.500 20H5.500A1.500 1.500 0 0 1 4 18.500V6.500A1.500 1.500 0 0 1 5.500 5ZM4 10H20M8.500 3V7M15.500 3V7M9 15L11 17L15 13'],
];
const vistaActual = (): Vista => VISTAS.find(([v]) => v === location.hash.slice(1))?.[0] ?? 'inicio';
const nombreCategoria = (s: Sentido, c: string | null) => (c ? CATEGORIAS[s][c] ?? c : 'Por clasificar');
const tituloDe = (m: Movimiento) => m.detalle || (m.sentido === 'sale' ? 'Gasto sin detalle' : 'Ingreso sin detalle');

function Fila({ m, hoy, abrir, cuentas, local, entre }: { /** Los demás movimientos, para avisar si a un pase le falta la cuenta de origen. */ entre?: Movimiento[]; local?: Local; cuentas: CuentaPropia[]; m: Movimiento; hoy: string; abrir: () => void }) {
  const espera = local?.porEnviar.find((p) => p.movimiento.id === m.id);
  const suya = cuentas.find((c) => c.id === m.cuenta)?.nombre, otra = cuentas.find((c) => c.id === m.destino)?.nombre;
  const [de, a] = m.sentido === 'entra' && otra ? [otra, suya] : [suya, otra];
  const falta = entre && cuentas.length > 1 && m.fecha >= sumarDias(hoy, -7) && faltaOrigen(m, entre);
  return (
    <li><button className="mov" onClick={abrir}>
      <span><b>{tituloDe(m)}</b><small><i className={m.categoria ? '' : 'falta'}>{nombreCategoria(m.sentido, m.categoria)}</i>{de && `, ${de}`}{a && ` a ${a}`}{falta && <>, <i className="falta">¿de cuál salió?</i></>}{espera && <>, <i className={espera.error ? 'falta' : ''}>{espera.error ? 'no se pudo sincronizar' : 'por sincronizar'}</i></>}</small></span>
      <span><b className={m.sentido === 'entra' ? 'mas-plata' : ''}>{m.sentido === 'entra' ? '+' : '-'}{dinero(m.centimos)}</b><small>{fechaCorta(m.fecha, hoy)}</small></span>
    </button></li>
  );
}

function Repetido({ d, hoy, resolver }: { d: Dudoso; hoy: string; resolver: (d: Dudoso, mismo: boolean) => Promise<unknown> }) {
  const [ocupado, setOcupado] = useState(false);
  const responder = async (mismo: boolean) => { setOcupado(true); await resolver(d, mismo); setOcupado(false); };
  return (
    <section className="tarjeta">
      <h1>¿Es el mismo pago?</h1>
      <p className="grande">{dinero(d.nuevo.centimos)}</p>
      <ul className="lista par">{[d.otro, d.nuevo].map((m) => (
        <li key={m.id}><b>{tituloDe(m)}</b><small>{fechaCorta(m.fecha, hoy)}, {m.aviso ? `aviso de ${m.origen}` : 'anotado a mano'}</small></li>
      ))}</ul>
      <div className="fila"><button className="boton" disabled={ocupado} onClick={() => responder(true)}>Sí, dejar uno</button>
        <button className="boton claro" disabled={ocupado} onClick={() => responder(false)}>No, son dos</button></div>
    </section>
  );
}

function Clasificar({ e, ejecutar, abrir, resolver, traer }: { resolver: (d: Dudoso, mismo: boolean) => Promise<unknown>; traer: () => void; e: Estado; ejecutar: (m: Movimiento, categoria: string, recordar: boolean, destino?: string) => Promise<unknown>; abrir: (id: string) => void }) {
  const [elegido, setElegido] = useState<string | null>(null);
  const [recordar, setRecordar] = useState(true), [ocupado, setOcupado] = useState(false), [pasa, setPasa] = useState(false);
  const m = e.pendientes.find((p) => p.id === elegido) ?? e.pendientes[0];
  const dudoso = e.dudosos[0];
  if (dudoso) return <Repetido key={dudoso.nuevo.id} d={dudoso} hoy={e.hoy} resolver={resolver} />;
  if (!m) return <div className="vacio"><h1>Todo clasificado</h1><p>Cuando anotes algo sin categoría, aparecerá aquí para que lo decidas con un toque.</p><button className="boton claro" onClick={traer}>Traer avisos</button></div>;
  const iguales = m.clave ? e.pendientes.filter((p) => p.id !== m.id && p.clave === m.clave && p.sentido === m.sentido).length : 0;
  const destinos = e.cuentas.filter((c) => c.id !== m.cuenta);
  const elegir = async (c: string, destino?: string) => {
    if (ocupado) return;
    // Para mover los dos saldos hace falta saber cuál es la otra cuenta.
    if (c === PROPIA && !pasa && destinos.length && !m.destino) return setPasa(true);
    setOcupado(true);
    await ejecutar(m, c, recordar && Boolean(m.clave), destino);
    setPasa(false); setElegido(null); setRecordar(true); setOcupado(false);
  };
  return (
    <div className="clasificar">
      <section className="tarjeta" aria-live="polite">
        <h1 className={m.sentido}>{pasa ? (m.sentido === 'sale' ? '¿A cuál pasó?' : '¿De cuál salió?') : m.sentido === 'sale' ? '¿En qué se fue?' : '¿De dónde vino?'}</h1>
        <p className={`grande ${m.sentido}`}>{dinero(m.centimos)}</p>
        <p><b>{tituloDe(m)}</b><br />{fechaCorta(m.fecha, e.hoy)}{m.origen !== 'manual' && `, por ${m.origen}`}</p>
        {pasa ? <div className="opciones">{destinos.map((c) => <button key={c.id} disabled={ocupado} onClick={() => elegir(PROPIA, c.id)}>{c.nombre}</button>)}
          <button disabled={ocupado} onClick={() => elegir(PROPIA)}>Otra mía</button><button className="volver" onClick={() => setPasa(false)}>Volver</button></div>
        : <div className="opciones">{Object.entries(CATEGORIAS[m.sentido]).map(([k, v]) => <button key={k} disabled={ocupado} onClick={() => elegir(k)}>{v}</button>)}</div>}
        {m.clave && <label className="casilla"><input id="recordar" type="checkbox" checked={recordar} onChange={(x) => setRecordar(x.target.checked)} />
          <span>Recordar para la próxima{iguales > 0 && `, y aplicar a ${iguales === 1 ? 'otro igual' : `otros ${iguales} iguales`}`}</span></label>}
        <button className="enlace" onClick={() => abrir(m.id)}>Editar este movimiento</button>
      </section>
      {e.pendientes.length > 1 && <section><h2>Quedan {e.pendientes.length - 1} más</h2>
        <ul className="lista">{e.pendientes.filter((p) => p.id !== m.id).map((p) => <Fila key={p.id} m={p} cuentas={e.cuentas} hoy={e.hoy} abrir={() => { setPasa(false); setElegido(p.id); scrollTo({ top: 0 }); }} />)}</ul>
      </section>}
    </div>
  );
}

const Meses = ({ e, cambiar }: { e: Estado; cambiar: (m: string) => void }) => (
  <div className="meses">
    <button className="icono" aria-label="Mes anterior" onClick={() => cambiar(moverMes(e.mes, -1))}><svg viewBox="0 0 24 24"><path d="M15 5L8 12L15 19" /></svg></button>
    <h1>{nombreMes(e.mes)}</h1>
    <button className="icono" aria-label="Mes siguiente" disabled={e.mes >= e.hoy.slice(0, 7)} onClick={() => cambiar(moverMes(e.mes, 1))}><svg viewBox="0 0 24 24"><path d="M9 5L16 12L9 19" /></svg></button>
  </div>
);

function Resumen({ e }: { e: Estado }) {
  const { entra, sale, separado, porCategoria } = e.resumen;
  const hoyPuede = e.fijos.plan.diasCobro && e.cuentas.length > 0 && e.mes === e.hoy.slice(0, 7) ? calculoDe(e) : null;
  const libre = entra - sale - separado, mayor = porCategoria[0]?.centimos ?? 1;
  return (
    <>
      <dl className="cifras">
        <div className="principal"><dt>{libre < 0 ? 'Te pasaste por' : 'Te queda libre'}</dt><dd className={libre < 0 ? 'sale' : libre > 0 ? 'entra' : ''}>{dinero(Math.abs(libre))}</dd>
          {hoyPuede && <dd><a className="enlace" href="#pagos">{hoyPuede.libre < 0 ? 'No alcanza para tus pagos' : `Puedes gastar ${dinero(hoyPuede.porDia)} ${hoyPuede.dias === 1 ? 'hoy' : 'por día'}`}</a></dd>}</div>
        <div><dt>Entró</dt><dd>{dinero(entra)}</dd></div>
        <div><dt>Salió</dt><dd>{dinero(sale)}</dd></div>
        <div><dt>{separado < 0 ? 'Retirado de metas' : 'Para tus metas'}</dt><dd>{dinero(Math.abs(separado))}</dd></div>
      </dl>
      <section className="categorias"><h2>En qué se fue</h2>
        {porCategoria.length === 0 ? <p>No hay gastos en este mes.</p> : <ul>{porCategoria.map((c) => (
          <li key={c.categoria}><span>{c.categoria === 'pendiente' ? 'Por clasificar' : nombreCategoria('sale', c.categoria)}</span><b>{dinero(c.centimos)}</b>
            <i className={c.categoria === 'pendiente' ? 'falta' : ''} style={{ width: `${(c.centimos / mayor) * 100}%` }} /></li>
        ))}</ul>}
      </section>
    </>
  );
}

function SinConexion({ local, abrir }: { local: Local; abrir: (id: string) => void }) {
  const n = local.porEnviar.length, malo = local.porEnviar.find((p) => p.error);
  if (!local.desde && !n) return null;
  return (
    <p className="ancho conexion" role="status">
      {local.desde && <>Sin conexión. Última actualización: {fechaHora(local.desde)} </>}
      {n > 0 && <>{n === 1 ? '1 movimiento' : `${n} movimientos`} por sincronizar. </>}
      {malo && <button className="enlace" onClick={() => abrir(malo.movimiento.id)}>Revisar el que falló</button>}
    </p>
  );
}

export function App({ pedir, olvidar, reiniciar, traerCorreos, salir }: { /** Borra lo guardado en el dispositivo para usarlo sin internet. */ olvidar?: () => void; traerCorreos?: () => Promise<{ resultado: string }[] | unknown>; pedir: Pedir; reiniciar?: () => void; salir?: () => void }) {
  const [e, setE] = useState<EstadoLocal | null>(null);
  const [mes, setMes] = useState<string>();
  const [fallo, setFallo] = useState('');
  const [vista, setVista] = useState(vistaActual);
  const [ventana, setVentana] = useState<Ventana>(() => (!reiniciar && new URLSearchParams(location.search).has('anotar') ? { tipo: 'movimiento', rapido: true } : null));
  const [aviso, setAviso] = useState<Aviso | null>(null);
  const [invitacion, setInvitacion] = useState<Invitacion | null>(null);
  const turno = useRef(0), visto = useRef<EstadoLocal>(null), enviados = useRef(0);
  // La demostración corre sin servidor: ahí no hay a quién invitar.
  useEffect(() => {
    if (location.search.includes('anotar=')) history.replaceState(null, '', location.pathname + location.hash);
    if (!reiniciar) fetch('/auth/invitacion').then((r) => (r.ok ? r.json() : null)).then((i) => setInvitacion(i as Invitacion | null), () => {});
  }, []);

  const cargar = useCallback(async () => {
    const mio = ++turno.current;
    try {
      const nuevo = await enviar<EstadoLocal>(pedir, 'GET', `/estado${mes ? `?mes=${mes}` : ''}`);
      enviados.current += nuevo.local?.enviados ?? 0; // aunque esta respuesta ya no sirva, eso sí pasó
      if (mio !== turno.current) return;
      setE(visto.current = nuevo); setFallo('');
      const n = enviados.current;
      enviados.current = 0;
      if (n) setAviso({ texto: n === 1 ? '1 movimiento sincronizado' : `${n} movimientos sincronizados` });
    } catch (x) {
      if (mio !== turno.current) return;
      if (x instanceof ErrorPedido && x.estado === 401) salir?.();
      else if (visto.current && mes && mes !== visto.current.mes) { setMes(visto.current.mes); setAviso({ texto: (x as Error).message }); }
      else setFallo((x as Error).message);
    }
  }, [pedir, mes]);
  useEffect(() => { void cargar(); }, [cargar]);
  // Al volver a la app o a la señal: trae lo nuevo y envía lo que quedó en el dispositivo.
  const enEspera = Boolean(e?.local && (e.local.desde || e.local.porEnviar.some((p) => !p.error)));
  useEffect(() => {
    if (reiniciar) return;
    const f = () => { if (document.visibilityState === 'visible') void cargar(); };
    addEventListener('online', f);
    document.addEventListener('visibilitychange', f);
    const t = enEspera ? setInterval(f, 30_000) : undefined;
    return () => { removeEventListener('online', f); document.removeEventListener('visibilitychange', f); clearInterval(t); };
  }, [cargar, enEspera]);
  useEffect(() => {
    const f = () => { setVista(vistaActual()); scrollTo({ top: 0 }); };
    addEventListener('hashchange', f);
    return () => removeEventListener('hashchange', f);
  }, []);
  useEffect(() => {
    if (!aviso) return;
    const t = setTimeout(() => setAviso(null), aviso.deshacer || aviso.fiesta ? 7000 : 3500);
    return () => clearTimeout(t);
  }, [aviso]);

  const mandar = async (metodo: string, ruta: string, cuerpo: unknown, alTerminar: (r: { logros?: Logro[]; otros?: number }) => Aviso): Promise<boolean> => {
    try {
      const r = await enviar<{ logros?: Logro[]; otros?: number; local?: boolean }>(pedir, metodo, ruta, cuerpo);
      if (r.local) {
        setAviso({ texto: 'Guardado en este dispositivo. Se sincroniza al volver la conexión.' });
        void cargar();
        return true;
      }
      const base = alTerminar(r), ultimo = r.logros?.at(-1);
      setAviso(ultimo ? { ...base, texto: `${ultimo.texto}. +${r.logros!.reduce((s, l) => s + l.xp, 0)} de experiencia`, fiesta: true } : base);
      await cargar();
      return true;
    } catch (x) {
      if (x instanceof ErrorPedido && x.estado === 401) salir?.();
      setAviso({ texto: (x as Error).message });
      return false;
    }
  };
  const ejecutar: Ejecutar = (metodo, ruta, cuerpo, texto = 'Listo') => mandar(metodo, ruta, cuerpo, () => ({ texto }));
  const borrarMovimiento = (m: Movimiento) => mandar('DELETE', `/movimientos/${m.id}`, undefined, () => ({
    texto: 'Movimiento borrado',
    deshacer: () => ejecutar('POST', '/movimientos', { sentido: m.sentido, centimos: m.centimos, fecha: m.fecha, detalle: m.detalle, categoria: m.categoria, cuenta: m.cuenta, destino: m.destino }, 'Movimiento recuperado'),
  }));
  const clasificar = (m: Movimiento, categoria: string, recordar: boolean, destino?: string) => mandar('POST', `/movimientos/${m.id}/clasificar`, { categoria, recordar, destino },
    (r) => ({ texto: `${nombreCategoria(m.sentido, categoria)}${r.otros ? `, y ${r.otros} más` : ''}` }));

  const resolver = (d: Dudoso, mismo: boolean) => mandar('POST', `/movimientos/${d.nuevo.id}/doble`, { mismo }, () => ({ texto: mismo ? 'Quedó uno solo' : 'Quedaron los dos' }));
  const probarCorreos = traerCorreos && (async () => {
    const r = await traerCorreos() as { resultado: string }[];
    const n = r.filter((x) => x.resultado === 'nuevo').length;
    setAviso({ texto: n ? `${n} movimientos nuevos desde el correo` : 'Esos avisos ya estaban' });
    await cargar();
    if (n) location.hash = 'clasificar';
  });

  if (!e) return <div className="vacio">{fallo ? <><h1>No se pudo cargar</h1><p>{fallo}</p><button className="boton" onClick={cargar}>Reintentar</button></> : <p>Cargando…</p>}</div>;

  const cerrar = () => setVentana(null);
  const id = ventana && 'id' in ventana ? ventana.id : undefined;
  const cuenta = e.cuentas.find((c) => c.id === id);
  const meta = e.metas.find((m) => m.id === id);
  const pago = e.fijos.pagos.find((p) => p.id === id);
  const x = ventana?.tipo === 'cuota' ? calculoDe(e) : null;
  const cuota = x && [...x.antes, ...x.despues, ...x.pagadas].find((c) => ventana?.tipo === 'cuota' && c.pago.id === ventana.id && c.mes === ventana.mes);
  const porEnviar = e.local?.porEnviar ?? [];
  const movimiento = [...e.movimientos, ...e.pendientes, ...porEnviar.map((p) => p.movimiento)].find((m) => m.id === id);
  const n = e.nivel, faltan = new Set([...e.pendientes, ...e.dudosos.map((d) => d.nuevo)].map((m) => m.id)).size;

  return (
    <>
      <header className="cabecera"><div className="ancho">
        <a href="#inicio" className="marca">Brotea</a>
        <nav aria-label="Secciones">{VISTAS.map(([v, texto, d]) => (
          <a key={v} href={`#${v}`} aria-current={v === vista ? 'page' : undefined}><svg viewBox="0 0 24 24" aria-hidden="true"><path d={d} /></svg>{texto}{v === 'clasificar' && faltan > 0 && <em>{faltan}</em>}</a>
        ))}</nav>
        <button className="nivel" onClick={() => setVentana({ tipo: 'progreso' })}>Nivel {n.nivel}<span className="barra"><i style={{ width: `${((n.xp - n.desde) / (n.hasta - n.desde)) * 100}%` }} /></span></button>
        <button className="nuevo" onClick={() => setVentana({ tipo: 'movimiento' })}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5V19M5 12H19" /></svg>Anotar</button>
      </div></header>

      <main>
        {e.local && <SinConexion local={e.local} abrir={(x) => setVentana({ tipo: 'movimiento', id: x })} />}
        {fallo && <p role="alert" className="ancho error">{fallo} <button className="enlace" onClick={cargar}>Reintentar</button></p>}
        {vista === 'inicio' && <>
          <Jardin metas={e.metas} abrir={(x) => setVentana({ tipo: 'meta', id: x })} sembrar={() => setVentana({ tipo: 'editar-meta' })} />
          <div className="ancho tablero">
            <div className="mitad"><Meses e={e} cambiar={setMes} /><Resumen e={e} /></div>
            <div className="mitad">
              {faltan > 0 && <a className="llamado" href="#clasificar"><span><b>{faltan === 1 ? '1 movimiento' : `${faltan} movimientos`} por revisar</b>Un toque y listo</span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5L16 12L9 19" /></svg></a>}
              <Cuentas cuentas={e.cuentas} sinCuenta={e.sinCuenta} ejecutar={ejecutar} abrir={(x) => setVentana({ tipo: 'cuenta', id: x })} />
              <div className="titulo"><h2>Últimos movimientos</h2><button className="enlace" onClick={() => setVentana({ tipo: 'correo' })}>{reiniciar ? 'Traer del correo' : 'Conectar avisos'}</button></div>
              {e.movimientos.length === 0 ? <p>Todavía no hay movimientos en este mes.</p> : <ul className="lista">{e.movimientos.slice(0, 7).map((m) => <Fila key={m.id} m={m} entre={e.movimientos} local={e.local} cuentas={e.cuentas} hoy={e.hoy} abrir={() => setVentana({ tipo: 'movimiento', id: m.id })} />)}</ul>}
              {e.movimientos.length > 7 && <a className="enlace" href="#movimientos">Ver los {e.movimientos.length} del mes</a>}
            </div>
          </div>
        </>}
        {vista === 'clasificar' && <div className="ancho angosto"><Clasificar e={e} resolver={resolver} traer={() => setVentana({ tipo: 'correo' })} ejecutar={clasificar} abrir={(x) => setVentana({ tipo: 'movimiento', id: x })} /></div>}
        {vista === 'movimientos' && <div className="ancho angosto"><Meses e={e} cambiar={setMes} />
          {e.movimientos.length === 0 ? <p>No hay movimientos en este mes.</p> : <ul className="lista">{e.movimientos.map((m) => <Fila key={m.id} m={m} entre={e.movimientos} local={e.local} cuentas={e.cuentas} hoy={e.hoy} abrir={() => setVentana({ tipo: 'movimiento', id: m.id })} />)}</ul>}
        </div>}
        {vista === 'pagos' && <Pagos e={e} abrir={setVentana} ejecutar={ejecutar} />}
        <p className="ancho pie">{reiniciar
          ? <>Datos de ejemplo, guardados solo en este navegador. <button className="enlace" onClick={() => { reiniciar(); setMes(undefined); void cargar(); setAviso({ texto: 'Datos de ejemplo restaurados' }); }}>Empezar de nuevo</button></>
          : <>Hola, {e.usuario.nombre}. {invitacion?.organiza && <button className="enlace" onClick={() => setVentana({ tipo: 'invitar' })}>Invitar amigos</button>} <a className="enlace" href="/privacidad">Privacidad</a></>}</p>
      </main>

      {ventana?.tipo === 'movimiento' && (!id || movimiento) && <FormMovimiento actual={movimiento} rapido={ventana.rapido} problema={porEnviar.find((p) => p.movimiento.id === id)?.error} cuentas={e.cuentas} hoy={e.hoy} ejecutar={ejecutar} cerrar={cerrar} borrar={borrarMovimiento} />}
      {ventana?.tipo === 'meta' && meta && <DetalleMeta meta={meta} hoy={e.hoy} ejecutar={ejecutar} cerrar={cerrar} editar={() => setVentana({ tipo: 'editar-meta', id: meta.id })} />}
      {ventana?.tipo === 'editar-meta' && <FormMeta key={id ?? 'nueva'} actual={meta} ejecutar={ejecutar} cerrar={cerrar} />}
      {ventana?.tipo === 'cuenta' && (!id || cuenta) && <FormCuenta key={id ?? `nueva-${ventana.vez ?? 0}`} actual={cuenta} cuentas={e.cuentas} ejecutar={ejecutar} cerrar={cerrar} otra={() => setVentana({ tipo: 'cuenta', vez: (ventana.vez ?? 0) + 1 })} />}
      {ventana?.tipo === 'plan' && <FormPlan plan={e.fijos.plan} ahorrado={e.metas.reduce((s, m) => s + m.ahorrado, 0)} ejecutar={ejecutar} cerrar={cerrar} />}
      {ventana?.tipo === 'pago' && (!id || pago) && <FormPago key={id ?? 'nuevo'} actual={pago} propuesta={ventana.propuesta} cuentas={e.cuentas} hoy={e.hoy} ejecutar={ejecutar} cerrar={cerrar} />}
      {cuota && <DetalleCuota c={cuota} hoy={e.hoy} movimientos={e.movimientos} ejecutar={ejecutar} cerrar={cerrar} editar={() => setVentana({ tipo: 'pago', id: cuota.pago.id })} />}
      {ventana?.tipo === 'correo' && <DialogoCorreo cerrar={() => { cerrar(); void cargar(); }} probar={probarCorreos} />}
      {ventana?.tipo === 'invitar' && invitacion && <DialogoInvitar inicial={invitacion} cambiar={setInvitacion} cerrar={cerrar} />}
      {ventana?.tipo === 'progreso' && <Dialogo titulo={`Nivel ${n.nivel}`} cerrar={cerrar}>
        <div className="barra"><i style={{ width: `${((n.xp - n.desde) / (n.hasta - n.desde)) * 100}%` }} /></div>
        <p>Te faltan {n.hasta - n.xp} de experiencia para el nivel {n.nivel + 1}. Lo que ganas no se pierde, aunque retires dinero de una meta.</p>
        <ul className="historial">{e.logros.map((l) => <li key={l.clave}><span>{l.texto}</span><b>+{l.xp}</b></li>)}</ul>
        {!reiniciar && <Cuenta porEnviar={porEnviar.length} salir={() => { olvidar?.(); salir?.(); }} />}
        {reiniciar && salir && <footer><button className="boton claro" onClick={salir}>Salir de la demostración</button></footer>}
      </Dialogo>}
      <div className="aviso" role="status">{aviso && <p className={aviso.fiesta ? 'fiesta' : ''}>{aviso.texto}{aviso.deshacer && <button onClick={() => { aviso.deshacer!(); }}>Deshacer</button>}</p>}</div>
    </>
  );
}

function Cuenta({ porEnviar, salir }: { porEnviar: number; salir: () => void }) {
  const [seguro, setSeguro] = useState(false), [perder, setPerder] = useState(false), [error, setError] = useState('');
  const hacer = async (metodo: string, ruta: string) => {
    const r = await fetch(ruta, { method: metodo }).catch(() => null);
    if (r?.ok) salir(); else setError('No se pudo. Inténtalo de nuevo.');
  };
  return (
    <>
      {error && <p role="alert" className="error">{error}</p>}
      <footer>{perder
        ? <><span>{porEnviar === 1 ? 'Hay 1 movimiento' : `Hay ${porEnviar} movimientos`} sin sincronizar que perderías al salir.</span><button className="boton claro" onClick={() => setPerder(false)}>Quedarme</button><button className="boton rojo" onClick={() => hacer('POST', '/auth/salir')}>Salir igual</button></>
        : seguro
        ? <><span>Se borrará todo y no se puede recuperar.</span><button className="boton claro" onClick={() => setSeguro(false)}>No</button><button className="boton rojo" onClick={() => hacer('DELETE', '/auth/cuenta')}>Borrar todo</button></>
        : <><button className="boton rojo" onClick={() => setSeguro(true)}>Borrar mi cuenta</button><button className="boton claro" onClick={() => (porEnviar ? setPerder(true) : hacer('POST', '/auth/salir'))}>Salir</button></>}</footer>
    </>
  );
}
