import { useState } from 'react';
import { CATEGORIAS, PROPIA, dinero, leerMonto, type CuentaVista, type Estado, type Movimiento } from '../compartido/dominio';
import { calcular, type Cuota, type PagoFijo, type Plan, type Sugerencia } from '../compartido/pagos';
import { Dialogo, Lados, Monto, aTexto, useEnvio, type Ejecutar } from './Dialogos';
import { fechaCorta, fechaFrase } from './texto';

export const calculoDe = (e: Estado) => calcular(e.fijos, e.cuentas, e.metas.reduce((s, m) => s + m.ahorrado, 0), e.hoy);
export type VentanaPago = { tipo: 'pago'; id?: string; propuesta?: Sugerencia } | { tipo: 'cuota'; id: string; mes: string } | { tipo: 'plan' } | { tipo: 'cuenta'; id?: string; vez?: number };

const Fila = ({ c, hoy, abrir }: { c: Cuota; hoy: string; abrir: (v: VentanaPago) => void }) => (
  <li><button className="mov" onClick={() => abrir({ tipo: 'cuota', id: c.pago.id, mes: c.mes })}>
    <span><b>{c.pago.nombre}</b><small>{c.pagado ? (c.pagado.fecha ? `Pagado ${fechaFrase(c.pagado.fecha, hoy)}` : 'Pagado')
      : <>{c.fecha < hoy && <i className="falta">Venció </i>}{c.fecha < hoy ? fechaFrase(c.fecha, hoy) : fechaCorta(c.fecha, hoy)}{c.conTarjeta && ', con tarjeta de crédito'}{c.pago.tarjeta && c.centimos === 0 && ', sin deuda por ahora'}</>}</small></span>
    <span><b>{dinero(c.centimos)}</b></span>
  </button></li>
);

export function Pagos({ e, abrir, ejecutar }: { e: Estado; abrir: (v: VentanaPago) => void; ejecutar: Ejecutar }) {
  const x = calculoDe(e), { plan, pagos, sugerencias } = e.fijos;
  const hasta = plan.diasCobro?.length ? `para que te paguen, ${fechaFrase(x.cobro, e.hoy)}` : 'para fin de mes';
  const listo = plan.diasCobro !== null && e.cuentas.length > 0;
  const grupo = (titulo: string, cuotas: Cuota[]) => cuotas.length > 0 && (
    <section><h2>{titulo}</h2><ul className="lista">{cuotas.map((c) => <Fila key={c.pago.id + c.mes} c={c} hoy={e.hoy} abrir={abrir} />)}</ul></section>
  );
  return (
    <div className="ancho tablero pagos">
      <div className="mitad">
        {!listo ? <section className="invitacion">
          <h1>¿Cuánto puedes gastar por día?</h1>
          <p>{e.cuentas.length ? 'Dinos cuándo te pagan y Brotea lo calcula, descontando los pagos que te faltan.' : 'Primero agrega tus cuentas con su saldo de hoy.'}</p>
          <button className="boton" onClick={() => abrir({ tipo: e.cuentas.length ? 'plan' : 'cuenta' })}>{e.cuentas.length ? 'Decir cuándo me pagan' : 'Agregar mis cuentas'}</button>
        </section> : <section>
          <h1>{x.libre < 0 ? 'Te faltan' : x.dias === 1 ? 'Puedes gastar hoy' : 'Puedes gastar por día'}</h1>
          <p className={`grande ${x.libre < 0 ? 'sale' : x.libre > 0 ? 'entra' : ''}`}>{dinero(x.libre < 0 ? -x.libre : x.porDia)}</p>
          <p>{x.libre < 0 ? `para cubrir tus pagos ${plan.diasCobro!.length ? 'hasta que te paguen' : 'de este mes'}.` : `${x.dias === 1 ? 'Falta 1 día' : `Faltan ${x.dias} días`} ${hasta}.`}</p>
          <dl className="cuenta-clara">
            <div><dt>{e.cuentas.some((c) => c.ahorro) ? 'Tienes para gastar' : 'Tienes en tus cuentas'}</dt><dd>{dinero(x.tienes)}</dd></div>
            <div><dt>Pagos que faltan</dt><dd>{x.faltan > 0 && '-'}{dinero(x.faltan)}</dd></div>
            {x.metas > 0 && <div><dt>Ahorro de tus metas</dt><dd>-{dinero(x.metas)}</dd></div>}
            {x.automatico > 0 && <div><dt>Ahorro automático</dt><dd>-{dinero(x.automatico)}</dd></div>}
            <div><dt>Disponible</dt><dd className={x.libre < 0 ? 'sale' : ''}>{dinero(x.libre)}</dd></div>
          </dl>
          <button className="enlace" onClick={() => abrir({ tipo: 'plan' })}>Cambiar cuándo me pagan</button>
        </section>}
      </div>
      <div className="mitad">
        <div className="titulo"><h1>Pagos fijos</h1><button className="enlace" onClick={() => abrir({ tipo: 'pago' })}>Agregar</button></div>
        {!pagos.length && <p>Agrega lo que pagas todos los meses: alquiler, internet, suscripciones o tu tarjeta de crédito.</p>}
        {listo ? <>{grupo(plan.diasCobro!.length ? 'Antes de que te paguen' : 'Este mes', x.antes)}{grupo('Después', x.despues)}</> : grupo('Próximos', [...x.antes, ...x.despues])}
        {grupo('Pagados', x.pagadas)}
        {sugerencias.length > 0 && <section><h2>¿También son pagos fijos?</h2>
          <ul className="lista">{sugerencias.map((s) => <li key={s.clave} className="sugerencia">
            <span><b>{s.nombre}</b><small>{dinero(s.centimos)}, cerca del {s.dia} de cada mes</small></span>
            <span><button className="boton claro" aria-label={`Agregar ${s.nombre}`} onClick={() => abrir({ tipo: 'pago', propuesta: s })}>Agregar</button>
              <button className="icono" aria-label={`Descartar ${s.nombre}`} onClick={() => ejecutar('POST', '/plan/descartar', { clave: s.clave }, 'No te lo volveremos a sugerir')}><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18" /></svg></button></span>
          </li>)}</ul></section>}
      </div>
    </div>
  );
}

const Dia = ({ id, etiqueta, valor, cambiar }: { id: string; etiqueta: string; valor: number; cambiar: (n: number) => void }) => (
  <label>{etiqueta}<select id={id} value={valor} onChange={(e) => cambiar(Number(e.target.value))}>
    {Array.from({ length: 31 }, (_, i) => <option key={i} value={i + 1}>{i === 30 ? 'Último día del mes' : i + 1}</option>)}
  </select></label>
);

export function FormPlan({ plan, ahorrado, ejecutar, cerrar }: { plan: Plan; ahorrado: number; ejecutar: Ejecutar; cerrar: () => void }) {
  const dias = plan.diasCobro;
  const [cada, setCada] = useState<'mes' | 'quincena' | 'libre'>(!dias || dias.length === 1 ? 'mes' : dias.length ? 'quincena' : 'libre');
  const [uno, setUno] = useState(dias?.[0] ?? 15), [otro, setOtro] = useState(dias?.[1] ?? 31);
  const [apartar, setApartar] = useState(plan.apartarMetas);
  const { alEnviar, ocupado, error } = useEnvio(() => {
    if (cada === 'quincena' && uno === otro) return 'Elige dos días distintos';
    return ejecutar('PUT', '/plan', { diasCobro: cada === 'libre' ? [] : cada === 'mes' ? [uno] : [uno, otro], apartarMetas: apartar }, 'Guardado').then((ok) => (ok && cerrar(), ok));
  });
  return (
    <Dialogo titulo="¿Cuándo te pagan?" cerrar={cerrar}>
      <form onSubmit={alEnviar} noValidate>
        <Lados nombre="Cada cuánto" valor={cada} cambiar={(c) => { setCada(c); if (c === 'quincena' && uno === otro) setOtro(uno === 31 ? 15 : 31); }} opciones={[['mes', 'Al mes'], ['quincena', 'Quincena'], ['libre', 'Sin día fijo']]} />
        {cada === 'libre' ? <p className="nota">Brotea calculará lo que puedes gastar hasta fin de mes.</p>
          : <div className={cada === 'quincena' ? 'dos' : ''}><Dia id="cobro" etiqueta={cada === 'mes' ? 'Día de pago' : 'Primer pago'} valor={uno} cambiar={setUno} />
            {cada === 'quincena' && <Dia id="cobro2" etiqueta="Segundo pago" valor={otro} cambiar={setOtro} />}</div>}
        {ahorrado > 0 && <label className="casilla"><input id="apartar" type="checkbox" checked={apartar} onChange={(e) => setApartar(e.target.checked)} />
          <span>Los {dinero(ahorrado)} de mis metas están en estas cuentas. No los cuentes para gastar.</span></label>}
        {error}
        <footer><button className="boton" disabled={ocupado}>Guardar</button></footer>
      </form>
    </Dialogo>
  );
}

export function FormPago({ actual, propuesta, cuentas, hoy, ejecutar, cerrar }: { actual?: PagoFijo; propuesta?: Sugerencia; cuentas: CuentaVista[]; hoy: string; ejecutar: Ejecutar; cerrar: () => void }) {
  const base = actual ?? propuesta, tarjetas = cuentas.filter((c) => c.tipo === 'credito');
  const [tipo, setTipo] = useState<'fijo' | 'tarjeta'>(actual?.tarjeta ? 'tarjeta' : 'fijo');
  const [nombre, setNombre] = useState(actual?.tarjeta ? '' : base?.nombre ?? '');
  const [monto, setMonto] = useState(base?.centimos ? aTexto(base.centimos) : '');
  const [dia, setDia] = useState(base?.dia ?? Number(hoy.slice(8)));
  const [categoria, setCategoria] = useState(actual?.tarjeta ? '' : base?.categoria ?? '');
  const debito = cuentas.filter((c) => c.tipo === 'debito');
  const [cuenta, setCuenta] = useState(base ? base.cuenta ?? '' : debito.length === 1 ? debito[0]!.id : '');
  const [tarjeta, setTarjeta] = useState(actual?.tarjeta ?? tarjetas[0]?.id ?? ''), [seguro, setSeguro] = useState(false);
  const esTarjeta = tipo === 'tarjeta';
  const { alEnviar, ocupado, error } = useEnvio(() => {
    const centimos = leerMonto(monto);
    if (!esTarjeta && !nombre.trim()) return 'Ponle un nombre, por ejemplo Internet';
    if (!centimos && (!esTarjeta || monto.trim())) return 'Escribe un monto, por ejemplo 89.90';
    const cuerpo = esTarjeta
      ? { nombre: `Pago de ${tarjetas.find((t) => t.id === tarjeta)?.nombre ?? 'tarjeta'}`.slice(0, 60), centimos, dia, categoria: null, cuenta: cuentas.find((c) => c.id === cuenta)?.tipo === 'credito' ? null : cuenta || null, tarjeta }
      : { nombre, centimos, dia, categoria: categoria || null, cuenta: cuenta || null, tarjeta: null, clave: propuesta?.clave };
    return ejecutar(actual ? 'PUT' : 'POST', `/pagos${actual ? `/${actual.id}` : ''}`, cuerpo, actual ? 'Cambios guardados' : 'Pago fijo agregado').then((ok) => (ok && cerrar(), ok));
  });
  return (
    <Dialogo titulo={actual ? 'Editar pago fijo' : 'Nuevo pago fijo'} cerrar={cerrar}>
      <form onSubmit={alEnviar} noValidate>
        {tarjetas.length > 0 && !propuesta && <Lados nombre="Tipo" valor={tipo} cambiar={setTipo} opciones={[['fijo', 'Servicio o gasto'], ['tarjeta', 'Tarjeta de crédito']]} />}
        {esTarjeta ? <label>¿Qué tarjeta?<select id="tarjeta" value={tarjeta} onChange={(e) => setTarjeta(e.target.value)}>{tarjetas.map((t) => <option key={t.id} value={t.id}>{t.nombre}</option>)}</select></label>
          : <label>¿Qué pagas?<input id="nombre-pago" maxLength={60} data-foco={!base || undefined} value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder="Alquiler, internet, Spotify" /></label>}
        <div className="dos">
          <Monto etiqueta={esTarjeta ? 'Monto al mes (opcional)' : 'Monto al mes'} valor={monto} cambiar={setMonto} />
          <Dia id="dia" etiqueta={esTarjeta ? 'Último día de pago' : 'Día de pago'} valor={dia} cambiar={setDia} />
        </div>
        {esTarjeta && <p className="nota">Sin monto, Brotea aparta toda tu deuda. Si pagas en cuotas, pon lo que sueles pagar al mes.</p>}
        <div className={esTarjeta ? '' : 'dos'}>
          {!esTarjeta && <label>Categoría<select id="categoria-pago" value={categoria} onChange={(e) => setCategoria(e.target.value)}><option value="">Sin indicar</option>
            {Object.entries(CATEGORIAS.sale).filter(([k]) => k !== PROPIA).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>}
          {cuentas.length > 0 && <label>¿De dónde sale?<select id="cuenta-pago" value={cuenta} onChange={(e) => setCuenta(e.target.value)}><option value="">Sin indicar</option>
            {cuentas.filter((c) => !esTarjeta || c.tipo !== 'credito').map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}</select></label>}
        </div>
        {error}
        <footer>
          {actual && (seguro
            ? <><span>Tus movimientos se conservan.</span><button type="button" className="boton claro" onClick={() => setSeguro(false)}>No</button><button type="button" className="boton rojo" onClick={async () => { if (await ejecutar('DELETE', `/pagos/${actual.id}`, undefined, 'Pago fijo borrado')) cerrar(); }}>Sí, borrar</button></>
            : <button type="button" className="boton rojo" onClick={() => setSeguro(true)}>Borrar</button>)}
          {!seguro && <button className="boton" disabled={ocupado}>{actual ? 'Guardar' : 'Agregar'}</button>}
        </footer>
      </form>
    </Dialogo>
  );
}

export function DetalleCuota({ c, hoy, movimientos, ejecutar, cerrar, editar }: { c: Cuota; hoy: string; movimientos: Movimiento[]; ejecutar: Ejecutar; cerrar: () => void; editar: () => void }) {
  const [ocupado, setOcupado] = useState(false), [buscar, setBuscar] = useState(false);
  const p = c.pago, ruta = `/pagos/${p.id}/hecho`;
  const hacer = async (f: () => Promise<boolean>) => { setOcupado(true); const ok = await f(); setOcupado(false); if (ok) cerrar(); };
  const marcar = (movimiento?: string) => ejecutar('POST', ruta, { mes: c.mes, movimiento }, 'Marcado como pagado');
  // Primero lo marca, que necesita conexión: si algo falla, no queda un gasto anotado a medias.
  const anotar = async () => await marcar() && ejecutar('POST', '/movimientos', {
    sentido: 'sale', centimos: c.centimos, fecha: hoy, detalle: p.nombre, categoria: p.tarjeta ? PROPIA : p.categoria, cuenta: p.cuenta, destino: p.tarjeta,
  }, 'Pago anotado');
  const parecidos = movimientos.filter((m) => m.sentido === 'sale' && Math.abs(m.centimos - c.centimos) <= c.centimos * 0.25)
    .sort((a, b) => Math.abs(a.centimos - c.centimos) - Math.abs(b.centimos - c.centimos)).slice(0, 4);
  return (
    <Dialogo titulo={p.nombre} cerrar={cerrar}>
      <p className="logrado"><strong>{dinero(c.centimos)}</strong></p>
      {c.pagado ? <p>{c.pagado.fecha ? `Brotea lo reconoció: lo pagaste ${fechaFrase(c.pagado.fecha, hoy)}.` : 'Lo marcaste como pagado.'}</p>
        : <p>{c.fecha < hoy ? 'Venció' : 'Vence'} {fechaFrase(c.fecha, hoy)}. ¿Ya lo pagaste?</p>}
      {!c.pagado && (buscar ? <>
        {parecidos.length > 0 && <><p><b>¿Es alguno de estos?</b> Así Brotea lo reconocerá solo el próximo mes.</p>
          <ul className="lista">{parecidos.map((m) => <li key={m.id}><button className="mov" disabled={ocupado} onClick={() => hacer(() => marcar(m.id))}><span><b>{m.detalle || 'Gasto sin detalle'}</b><small>{fechaCorta(m.fecha, hoy)}</small></span><span><b>{dinero(m.centimos)}</b></span></button></li>)}</ul></>}
        <div className="opciones"><button disabled={ocupado} onClick={() => hacer(() => marcar())}>{parecidos.length ? 'Ninguno, solo márcalo' : 'Marcar como pagado'}</button><button className="volver" onClick={() => setBuscar(false)}>Volver</button></div>
      </> : <div className="opciones"><button disabled={ocupado} onClick={() => hacer(anotar)}>Sí, anotar el gasto</button><button disabled={ocupado} onClick={() => setBuscar(true)}>Sí, ya está anotado</button></div>)}
      {!c.pagado && !buscar && !p.cuenta && <p className="nota">Falta decir de qué cuenta sale. Edítalo antes de anotarlo para que baje tu saldo.</p>}
      <footer>
        {c.pagado?.marcado && !c.pagado.fecha && <button className="boton rojo" disabled={ocupado} onClick={() => hacer(() => ejecutar('DELETE', `${ruta}/${c.mes}`, undefined, 'Quedó por pagar'))}>No lo pagué</button>}
        <button className="boton claro" onClick={editar}>Editar</button>
      </footer>
    </Dialogo>
  );
}
