import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { CATEGORIAS, PROPIA, avance, dinero, leerMonto, type Cuenta, type MetaVista, type Movimiento, type Planta as TipoPlanta, type Sentido } from '../compartido/dominio';
import { Planta } from './Planta';
import { fechaCorta, fechaLarga } from './texto';

export type Ejecutar = (metodo: string, ruta: string, cuerpo?: unknown, aviso?: string) => Promise<boolean>;

export function Dialogo({ titulo, cerrar, children }: { titulo: string; cerrar: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const d = ref.current!; if (!d.open) d.showModal(); d.querySelector<HTMLElement>('[data-foco]')?.focus(); return () => d.close(); }, []);
  return (
    <dialog ref={ref} onCancel={(e) => { e.preventDefault(); cerrar(); }} onMouseDown={(e) => e.target === ref.current && cerrar()} aria-label={titulo}>
      <div className="contenido">
        <header><h2>{titulo}</h2><button className="icono" onClick={cerrar} aria-label="Cerrar"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18" /></svg></button></header>
        {children}
      </div>
    </dialog>
  );
}

export const aTexto = (centimos: number) => (centimos / 100).toFixed(2).replace(/\.00$/, '');
export const Monto = ({ valor, cambiar, etiqueta = 'Monto', foco, id = 'monto' }: { id?: string; valor: string; cambiar: (v: string) => void; etiqueta?: string; foco?: boolean }) => (
  <label className="monto">{etiqueta}<span><b>S/</b><input id={id} inputMode="decimal" autoComplete="off" data-foco={foco || undefined} placeholder="0.00" value={valor} onChange={(e) => cambiar(e.target.value)} /></span></label>
);
export const Lados = <T extends string>({ valor, cambiar, opciones, nombre }: { valor: T; cambiar: (v: T) => void; opciones: [T, string][]; nombre: string }) => (
  <div className={`lados ${opciones.length > 3 ? 'cuatro' : ''}`} role="group" aria-label={nombre} style={{ gridTemplateColumns: `repeat(${opciones.length}, 1fr)` }}>
    {opciones.map(([v, t]) => <button type="button" key={v} aria-pressed={v === valor} onClick={() => cambiar(v)}>{t}</button>)}
  </div>
);

/** Evita envíos dobles y muestra el error de validación. */
export function useEnvio(enviar: () => Promise<boolean> | string) {
  const [error, setError] = useState(''), [ocupado, setOcupado] = useState(false);
  const alEnviar = async (e: FormEvent) => {
    e.preventDefault();
    if (ocupado) return;
    const r = enviar();
    if (typeof r === 'string') return setError(r);
    setError(''); setOcupado(true);
    await r;
    setOcupado(false);
  };
  return { alEnviar, ocupado, error: error && <p role="alert" className="error">{error}</p> };
}

const Eleccion = ({ id, etiqueta, valor, cambiar, cuentas }: { id: string; etiqueta: string; valor: string; cambiar: (v: string) => void; cuentas: Cuenta[] }) => (
  <label>{etiqueta}<select id={id} value={valor} onChange={(e) => cambiar(e.target.value)}>
    <option value="">Sin indicar</option>
    {cuentas.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
  </select></label>
);

export function FormMovimiento({ actual, rapido, problema, cuentas, hoy, ejecutar, cerrar, borrar }: {
  /** Abierto desde el ícono del celular: suele ser un yapeo chico, que no avisa. */ rapido?: boolean; problema?: string;
  actual?: Movimiento; cuentas: Cuenta[]; hoy: string; ejecutar: Ejecutar; cerrar: () => void; borrar: (m: Movimiento) => void;
}) {
  const [sentido, setSentido] = useState<Sentido>(actual?.sentido ?? 'sale');
  const [monto, setMonto] = useState(actual ? aTexto(actual.centimos) : '');
  const [detalle, setDetalle] = useState(actual?.detalle ?? '');
  const [fecha, setFecha] = useState(actual?.fecha ?? hoy);
  const [categoria, setCategoria] = useState(actual?.categoria ?? '');
  // Lo que se anota a mano suele ser efectivo: lo demás llega por correo.
  const [cuenta, setCuenta] = useState(actual ? actual.cuenta ?? '' : ((rapido && cuentas.find((c) => c.yape)) || cuentas.find((c) => c.tipo === 'efectivo'))?.id ?? '');
  const [destino, setDestino] = useState(actual?.destino ?? '');
  const pasa = categoria === PROPIA;
  const { alEnviar, ocupado, error } = useEnvio(() => {
    const centimos = leerMonto(monto);
    if (!centimos) return 'Escribe un monto, por ejemplo 12.50';
    const cuerpo = { sentido, centimos, fecha, detalle, categoria: categoria || null, cuenta: cuenta || null, destino: (pasa && destino) || null };
    return ejecutar(actual ? 'PUT' : 'POST', `/movimientos${actual ? `/${actual.id}` : ''}`, cuerpo, actual ? 'Cambios guardados' : 'Movimiento guardado').then((ok) => (ok && cerrar(), ok));
  });
  return (
    <Dialogo titulo={actual ? 'Editar movimiento' : 'Nuevo movimiento'} cerrar={cerrar}>
      <form onSubmit={alEnviar} noValidate>
        {problema && <p role="alert" className="error">No se pudo sincronizar: {problema}</p>}
        <Lados nombre="Tipo" valor={sentido} cambiar={(s) => { setSentido(s); setCategoria(''); }} opciones={[['sale', 'Gasto'], ['entra', 'Ingreso']]} />
        <Monto valor={monto} cambiar={setMonto} foco={!actual} />
        <label>{sentido === 'sale' ? '¿En qué o dónde?' : '¿De quién o de qué?'}<input id="detalle" maxLength={120} value={detalle} onChange={(e) => setDetalle(e.target.value)} placeholder="Opcional" /></label>
        <div className="dos">
          <label>Categoría<select id="categoria" value={categoria} onChange={(e) => setCategoria(e.target.value)}>
            <option value="">Clasificar después</option>
            {Object.entries(CATEGORIAS[sentido]).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select></label>
          <label>Fecha<input id="fecha" type="date" required max={hoy} value={fecha} onChange={(e) => setFecha(e.target.value)} /></label>
        </div>
        {cuentas.length > 0 && <div className={pasa ? 'dos' : ''}>
          <Eleccion id="cuenta" etiqueta={sentido === 'sale' ? '¿De qué cuenta salió?' : '¿A qué cuenta entró?'} valor={cuenta} cambiar={setCuenta} cuentas={cuentas} />
          {pasa && <Eleccion id="destino" etiqueta={sentido === 'sale' ? '¿A cuál pasó?' : '¿De cuál salió?'} valor={destino} cambiar={setDestino} cuentas={cuentas.filter((c) => c.id !== cuenta)} />}
        </div>}
        {error}
        <footer>
          {actual && <button type="button" className="boton rojo" onClick={() => { borrar(actual); cerrar(); }}>Borrar</button>}
          <button className="boton" disabled={ocupado}>Guardar</button>
        </footer>
      </form>
    </Dialogo>
  );
}

const PLANTAS: [TipoPlanta, string][] = [['flor', 'Cantuta'], ['cactus', 'Cactus'], ['arbusto', 'Arbusto'], ['arbol', 'Árbol']];

export function FormMeta({ actual, ejecutar, cerrar }: { actual?: MetaVista; ejecutar: Ejecutar; cerrar: () => void }) {
  const [nombre, setNombre] = useState(actual?.nombre ?? '');
  const [monto, setMonto] = useState(actual ? aTexto(actual.objetivo) : '');
  const [limite, setLimite] = useState(actual?.limite ?? '');
  const [planta, setPlanta] = useState<TipoPlanta>(actual?.planta ?? 'flor');
  const { alEnviar, ocupado, error } = useEnvio(() => {
    const objetivo = leerMonto(monto);
    if (!nombre.trim()) return 'Ponle un nombre a la meta';
    if (!objetivo) return 'Escribe cuánto necesitas, por ejemplo 1800';
    return ejecutar(actual ? 'PUT' : 'POST', `/metas${actual ? `/${actual.id}` : ''}`, { nombre, objetivo, limite: limite || null, planta }, actual ? 'Cambios guardados' : 'Meta sembrada').then((ok) => (ok && cerrar(), ok));
  });
  return (
    <Dialogo titulo={actual ? 'Editar meta' : 'Nueva meta'} cerrar={cerrar}>
      <form onSubmit={alEnviar} noValidate>
        <label>¿Para qué ahorras?<input id="nombre" maxLength={60} data-foco={!actual || undefined} value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder="Un viaje, una laptop, una cena" /></label>
        <div className="dos">
          <Monto etiqueta="¿Cuánto necesitas?" valor={monto} cambiar={setMonto} />
          <label>¿Para cuándo? (opcional)<input id="limite" type="date" value={limite} onChange={(e) => setLimite(e.target.value)} /></label>
        </div>
        <fieldset><legend>Tu planta</legend>
          <div className="plantas">{PLANTAS.map(([t, n]) => (
            <button type="button" key={t} aria-pressed={t === planta} onClick={() => setPlanta(t)}><Planta tipo={t} avance={1} semilla={actual?.id ?? 'nueva'} />{n}</button>
          ))}</div>
        </fieldset>
        {error}
        <footer><button className="boton" disabled={ocupado}>{actual ? 'Guardar' : 'Sembrar'}</button></footer>
      </form>
    </Dialogo>
  );
}

export function pronostico(m: MetaVista, hoy: string): string {
  if (m.ahorrado >= m.objetivo) return '¡Lo lograste! Ya tienes lo que necesitabas.';
  const partes: string[] = [];
  if (m.mesesRestantes) partes.push(`A tu ritmo de ${dinero(m.ritmo)} al mes, llegas en ${m.mesesRestantes === 1 ? 'un mes' : `${m.mesesRestantes} meses`}.`);
  if (m.limite && m.limite <= hoy) partes.push(`La fecha que pusiste (${fechaLarga(m.limite)}) ya pasó. Puedes cambiarla.`);
  else if (m.limite && m.necesario) partes.push(m.necesario >= m.objetivo - m.ahorrado
    ? `Te faltan ${dinero(m.objetivo - m.ahorrado)} para el ${fechaLarga(m.limite)}.`
    : `Para el ${fechaLarga(m.limite)} necesitas separar ${dinero(m.necesario)} al mes.`);
  return partes.join(' ') || 'Haz un aporte y te diré cuándo podrías llegar.';
}

export function DetalleMeta({ meta: m, hoy, ejecutar, cerrar, editar }: { meta: MetaVista; hoy: string; ejecutar: Ejecutar; cerrar: () => void; editar: () => void }) {
  const [accion, setAccion] = useState<'aportar' | 'retirar'>('aportar');
  const [monto, setMonto] = useState(''), [seguro, setSeguro] = useState(false);
  const { alEnviar, ocupado, error } = useEnvio(() => {
    const c = leerMonto(monto);
    if (!c) return 'Escribe un monto, por ejemplo 50';
    if (accion === 'retirar' && c > m.ahorrado) return `En esta meta hay ${dinero(m.ahorrado)}`;
    return ejecutar('POST', `/metas/${m.id}/aportes`, { centimos: accion === 'aportar' ? c : -c, fecha: hoy }, accion === 'aportar' ? 'Aporte guardado' : 'Retiro guardado').then((ok) => (ok && setMonto(''), ok));
  });
  return (
    <Dialogo titulo={m.nombre} cerrar={cerrar}>
      <div className="vitrina"><Planta tipo={m.planta} avance={avance(m)} semilla={m.id} /></div>
      <p className="logrado"><strong>{dinero(m.ahorrado)}</strong> de {dinero(m.objetivo)}</p>
      <div className="barra" role="progressbar" aria-label="Avance" aria-valuenow={Math.floor(avance(m) * 100)}><i style={{ width: `${avance(m) * 100}%` }} /></div>
      <p>{pronostico(m, hoy)}</p>
      <form onSubmit={alEnviar} noValidate>
        <Lados nombre="Acción" valor={accion} cambiar={setAccion} opciones={[['aportar', 'Aportar'], ['retirar', 'Retirar']]} />
        <div className="junto"><Monto valor={monto} cambiar={setMonto} /><button className="boton" disabled={ocupado}>{accion === 'aportar' ? 'Aportar' : 'Retirar'}</button></div>
        {error}
        <p className="nota">Brotea lleva la cuenta. El dinero sigue en tu banco: muévelo tú a donde lo guardas.</p>
      </form>
      {m.aportes.length > 0 && <ul className="historial">{m.aportes.slice(0, 6).map((a) => (
        <li key={a.id}><span>{fechaCorta(a.fecha, hoy)}</span><b className={a.centimos > 0 ? 'mas-plata' : ''}>{a.centimos > 0 ? '+' : ''}{dinero(a.centimos)}</b></li>
      ))}</ul>}
      <footer>
        {seguro
          ? <><span>¿Borrar esta meta y sus aportes?</span><button className="boton claro" onClick={() => setSeguro(false)}>No</button><button className="boton rojo" onClick={async () => { if (await ejecutar('DELETE', `/metas/${m.id}`, undefined, 'Meta borrada')) cerrar(); }}>Sí, borrar</button></>
          : <><button className="boton rojo" onClick={() => setSeguro(true)}>Borrar meta</button><button className="boton claro" onClick={editar}>Editar</button></>}
      </footer>
    </Dialogo>
  );
}
