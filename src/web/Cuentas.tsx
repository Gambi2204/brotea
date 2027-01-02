import { useState } from 'react';
import { BANCOS, CON_AVISOS, nombreDeBanco } from '../compartido/cuentas';
import { dinero, leerMonto, leerSaldo, type CuentaVista, type SinCuenta, type TipoCuenta } from '../compartido/dominio';
import { ESTILOS, colorDe, guardarEstilo, leerEstilo, type Estilo } from './colores';
import { Dialogo, Lados, Monto, aTexto, useEnvio, type Ejecutar } from './Dialogos';

export function Cuentas({ cuentas, sinCuenta, abrir, ejecutar }: { cuentas: CuentaVista[]; sinCuenta: SinCuenta[]; abrir: (id?: string) => void; ejecutar: Ejecutar }) {
  const [estilo, setEstilo] = useState(leerEstilo), [eligiendo, setEligiendo] = useState(false);
  if (!cuentas.length) return (
    <section className="cuentas invitacion">
      <h2>¿Cuánto tienes ahora?</h2>
      <p>Agrega tus cuentas y tarjetas con su saldo de hoy. Desde ahí, cada movimiento lo actualiza.</p>
      <button className="boton" onClick={() => abrir()}>Agregar mis cuentas</button>
    </section>
  );
  const suma = (cs: CuentaVista[]) => cs.reduce((s, c) => s + c.actual, 0);
  const tarjetas = cuentas.filter((c) => c.tipo === 'credito'), tienes = suma(cuentas.filter((c) => c.tipo !== 'credito' && !c.ahorro)), ahorro = cuentas.filter((c) => c.ahorro), debes = -suma(tarjetas);
  const duda = sinCuenta[0];
  return (
    <section className="cuentas">
      <div className="titulo"><h2>Mis cuentas</h2><span><button className="enlace" onClick={() => setEligiendo(true)}>Estilo</button><button className="enlace" onClick={() => abrir()}>Agregar</button></span></div>
      <dl className={`cifras ${ahorro.length && tarjetas.length ? 'tres' : 'dos'}`}>
        <div><dt>{ahorro.length ? 'Para gastar' : 'Tienes'}</dt><dd className={tienes < 0 ? 'sale' : 'entra'}>{dinero(tienes)}</dd></div>
        {ahorro.length > 0 && <div><dt>Ahorro e inversión</dt><dd>{dinero(suma(ahorro))}</dd></div>}
        {tarjetas.length > 0 && <div><dt>Debes en tarjetas</dt><dd className={debes > 0 ? 'sale' : ''}>{dinero(Math.max(0, debes))}</dd></div>}
      </dl>
      {duda && <div className="duda" key={duda.origen + duda.terminacion}>
        <p>Llegaron avisos de {duda.origen} terminados en <b>{duda.terminacion}</b>. ¿De qué cuenta son?</p>
        <div className="opciones">{cuentas.filter((c) => c.banco === duda.origen).map((c) => (
          <button key={c.id} onClick={() => ejecutar('POST', `/cuentas/${c.id}/terminaciones`, { terminacion: duda.terminacion }, `Listo, ${duda.terminacion} es ${c.nombre}`)}>{c.nombre}</button>
        ))}<button onClick={() => abrir()}>Es otra</button></div>
      </div>}
      <Lista cuentas={cuentas} estilo={estilo} abrir={abrir} />
      {eligiendo && <ElegirEstilo cuentas={cuentas} valor={estilo} cambiar={(x) => { setEstilo(x); guardarEstilo(x); }} cerrar={() => setEligiendo(false)} />}
    </section>
  );
}

function Lista({ cuentas, estilo, abrir }: { cuentas: CuentaVista[]; estilo: Estilo; abrir: (id: string) => void }) {
  return <ul className={`billetera ${estilo}`}>{cuentas.map((c) => {
    const color = colorDe(c), deuda = c.tipo === 'credito' && c.actual < 0;
    return <li key={c.id}><button className={`mov ${color.className}`} style={color.style} onClick={() => abrir(c.id)}>
      <i className="ficha" />
      <span><b>{c.nombre}</b><small>{[deuda ? 'Deuda de tarjeta' : c.tipo === 'credito' ? 'Tarjeta de crédito' : c.nombre !== c.banco && c.banco, c.yape && 'con Yape', c.automatico && 'se guarda solo', c.ahorro && !c.automatico && (c.nombre !== c.banco ? 'ahorro o inversión' : 'Ahorro o inversión')].filter(Boolean).join(', ') || (c.tipo === 'efectivo' ? 'Lo que llevas contigo' : 'Cuenta')}</small></span>
      <span><b className={c.actual < 0 ? 'sale' : ''}>{dinero(deuda ? -c.actual : c.actual)}</b>
        <small>{[c.tipo === 'credito' && !deuda && 'a favor', c.linea !== null && (c.linea + c.actual >= 0 ? `${dinero(c.linea + c.actual)} libres` : 'línea superada')].filter(Boolean).join(', ')}</small></span>
    </button></li>;
  })}</ul>;
}

const ElegirEstilo = ({ cuentas, valor, cambiar, cerrar }: { cuentas: CuentaVista[]; valor: Estilo; cambiar: (e: Estilo) => void; cerrar: () => void }) => (
  <Dialogo titulo="Estilo de las cuentas" cerrar={cerrar}>
    <Lados nombre="Estilo" valor={valor} cambiar={cambiar} opciones={ESTILOS} />
    <div className="muestra" inert><Lista cuentas={cuentas.slice(0, 4)} estilo={valor} abrir={() => {}} /></div>
    <p className="nota">Se guarda solo en este dispositivo.</p>
    <footer><button className="boton" onClick={cerrar}>Listo</button></footer>
  </Dialogo>
);

const igual = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
const TIPOS: [TipoCuenta, string][] = [['debito', 'Cuenta'], ['credito', 'Crédito'], ['efectivo', 'Efectivo']];

export function FormCuenta({ actual, cuentas, ejecutar, cerrar, otra }: { actual?: CuentaVista; cuentas: CuentaVista[]; ejecutar: Ejecutar; cerrar: () => void; otra: () => void }) {
  const inicial = actual ? (actual.tipo === 'credito' ? -actual.actual : actual.actual) : 0;
  const montoInicial = actual && inicial >= 0 ? aTexto(inicial) : '';
  const [tipo, setTipo] = useState<TipoCuenta>(actual?.tipo ?? 'debito');
  const [banco, setBanco] = useState(actual?.banco ?? '');
  const [nombre, setNombre] = useState(actual?.nombre ?? '');
  const [monto, setMonto] = useState(montoInicial);
  const [linea, setLinea] = useState(actual?.linea ? aTexto(actual.linea) : '');
  const [digitos, setDigitos] = useState(actual?.terminaciones.join(', ') ?? '');
  const [yape, setYape] = useState(actual?.yape ?? false), [ahorro, setAhorro] = useState(actual?.ahorro ?? false), [seguro, setSeguro] = useState(false), [ajustar, setAjustar] = useState(!actual?.automatico);
  const regla = actual?.automatico, fuentes = cuentas.filter((c) => c.id !== actual?.id && c.tipo === 'debito' && !c.ahorro);
  const [solo, setSolo] = useState(Boolean(regla)), [fuente, setFuente] = useState(regla?.cuenta ?? ''), [diario, setDiario] = useState(regla?.diario ? aTexto(regla.diario) : ''), [vuelto, setVuelto] = useState(regla?.vuelto ?? 0);
  const sale = fuente || (fuentes.find((c) => igual(c.banco, banco)) ?? fuentes[0])?.id || '', automatica = ahorro && solo && tipo === 'debito' && fuentes.length > 0;
  const nuevo = leerSaldo(monto);
  const diferencia = actual && monto !== montoInicial && nuevo !== null && (actual.tipo === 'credito') === (tipo === 'credito') ? (tipo === 'credito' ? -nuevo : nuevo) - actual.actual : 0;
  const elBanco = nombreDeBanco(banco.trim()), propuesto = tipo === 'efectivo' ? 'Efectivo' : tipo === 'credito' && elBanco ? `${elBanco} crédito` : elBanco;
  const conYape = cuentas.find((c) => c.yape && c.id !== actual?.id);

  const guardar = (despues: () => void) => {
    if (tipo !== 'efectivo' && !elBanco) return 'Elige el banco o la app';
    const sinCambio = Boolean(actual) && monto === montoInicial;
    const cuanto = sinCambio ? null : leerSaldo(monto);
    if (!sinCambio && cuanto === null) return tipo === 'credito' ? 'Escribe cuánto debes. Si nada, pon 0' : 'Escribe cuánto tienes. Si nada, pon 0';
    const lineaC = tipo === 'credito' && linea.trim() ? leerMonto(linea) : null;
    if (tipo === 'credito' && linea.trim() && !lineaC) return 'Revisa la línea de crédito, por ejemplo 1500';
    const terminaciones = tipo === 'efectivo' ? [] : digitos.split(/[\s,]+/).filter(Boolean);
    if (terminaciones.some((t) => !/^\d{4}$/.test(t))) return 'Pon solo los últimos 4 dígitos, nunca el número completo';
    const alDia = diario.trim() && leerSaldo(diario) !== 0 ? leerMonto(diario) : null;
    if (automatica && diario.trim() && leerSaldo(diario) !== 0 && !alDia) return 'Revisa cuánto se guarda al día, por ejemplo 1';
    if (automatica && !alDia && !vuelto) return 'Escribe cuánto se guarda al día o elige el redondeo';
    return ejecutar(actual ? 'PUT' : 'POST', `/cuentas${actual ? `/${actual.id}` : ''}`,
      { tipo, banco: elBanco, nombre: nombre.trim() || propuesto, monto: cuanto, linea: lineaC, terminaciones, yape: yape && !ahorro && tipo === 'debito', ahorro: ahorro && tipo === 'debito', automatico: automatica ? { cuenta: sale, diario: alDia, vuelto: vuelto || null } : null, ajustar: ajustar && diferencia !== 0 },
      actual ? 'Cambios guardados' : 'Cuenta agregada').then((ok) => (ok && despues(), ok));
  };
  const [seguir, setSeguir] = useState(false);
  const { alEnviar, ocupado, error } = useEnvio(() => guardar(seguir ? otra : cerrar));

  return (
    <Dialogo titulo={actual ? 'Editar cuenta' : 'Agregar cuenta'} cerrar={cerrar}>
      <form onSubmit={alEnviar} noValidate>
        <Lados nombre="Tipo de cuenta" valor={tipo} cambiar={setTipo} opciones={TIPOS} />
        {tipo !== 'efectivo' && <label>Banco o app<input id="banco" list="bancos" maxLength={40} autoComplete="off" value={banco} onChange={(e) => setBanco(e.target.value)} placeholder="BCP, Interbank, Scotiabank..." />
          <datalist id="bancos">{BANCOS.map((b) => <option key={b} value={b} />)}</datalist></label>}
        <Monto etiqueta={tipo === 'credito' ? '¿Cuánto debes ahora?' : '¿Cuánto tienes ahora?'} valor={monto} cambiar={setMonto} />
        {diferencia !== 0 && <label className="casilla"><input id="ajustar" type="checkbox" checked={ajustar} onChange={(e) => setAjustar(e.target.checked)} />
          <span>Anotar <b className={diferencia > 0 ? 'entra' : 'sale'}>{dinero(Math.abs(diferencia))}</b> como {diferencia > 0 ? 'ingreso' : 'gasto'} por clasificar</span></label>}
        {tipo === 'credito' && <Monto id="linea" etiqueta="Línea de crédito total (opcional)" valor={linea} cambiar={setLinea} />}
        {tipo === 'debito' && elBanco !== 'Yape' && !ahorro && <label className="casilla"><input id="yape" type="checkbox" checked={yape} onChange={(e) => setYape(e.target.checked)} />
          <span>Mi Yape usa esta cuenta{yape && conYape && ` (ahora está en ${conYape.nombre})`}</span></label>}
        {tipo === 'debito' && <label className="casilla"><input id="ahorro" type="checkbox" checked={ahorro} onChange={(e) => setAhorro(e.target.checked)} />
          <span>Es para ahorrar o invertir: no la cuentes para gastar</span></label>}
        {tipo === 'debito' && ahorro && fuentes.length > 0 && <label className="casilla"><input id="solo" type="checkbox" checked={solo} onChange={(e) => setSolo(e.target.checked)} />
          <span>Se guarda solo, como los Wardaditos</span></label>}
        {automatica && <>
          <div className="dos">
            <Monto id="diario" etiqueta="Cada día" valor={diario} cambiar={setDiario} />
            <label>Redondeo<select id="vuelto" value={vuelto} onChange={(e) => setVuelto(Number(e.target.value))}>
              <option value={0}>No usar</option>{[1, 2, 3, 4, 5, 10].map((n) => <option key={n} value={n * 100}>A S/ {n}</option>)}</select></label>
          </div>
          <label>Sale de<select id="fuente" value={sale} onChange={(e) => setFuente(e.target.value)}>{fuentes.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}</select></label>
        </>}
        <div className={tipo === 'efectivo' ? '' : 'dos'}>
          <label>Nombre (opcional)<input id="nombre-cuenta" maxLength={40} value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder={propuesto || 'Sueldo, ahorros...'} /></label>
          {tipo !== 'efectivo' && <label>Últimos 4 dígitos (opcional)<input id="digitos" inputMode="numeric" autoComplete="off" maxLength={40} value={digitos} onChange={(e) => setDigitos(e.target.value)} placeholder="1234" /></label>}
        </div>
        {tipo !== 'efectivo' && elBanco && <p className="nota">{elBanco === 'Lemon' && !ahorro
          ? 'Lemon manda un correo cuando envías, recibes o vendes. Las compras con su tarjeta solo llegan como notificación: conéctalas en "Conectar avisos".'
          : CON_AVISOS.includes(elBanco) && !ahorro
          ? 'Si conectaste tus avisos, este saldo se actualiza solo. Si algo no llegó, corrige el monto y Brotea anota la diferencia.'
          : automatica ? 'El banco no avisa cuando guarda, así que Brotea lo calcula. Si no coincide, corrige el monto.'
          : ahorro && CON_AVISOS.includes(elBanco) ? 'Los bancos no suelen avisar cuando guardas dinero aquí. Anótalo como "Entre mis cuentas" o corrige el monto cuando quieras.'
          : 'Todavía no leemos los correos de este banco. Anota sus movimientos a mano o corrige el monto cuando quieras: Brotea anota la diferencia.'}</p>}
        {error}
        <footer>
          {actual && (seguro
            ? <><span>Sus movimientos se conservan.</span><button type="button" className="boton claro" onClick={() => setSeguro(false)}>No</button><button type="button" className="boton rojo" onClick={async () => { if (await ejecutar('DELETE', `/cuentas/${actual.id}`, undefined, 'Cuenta borrada')) cerrar(); }}>Sí, borrar</button></>
            : <button type="button" className="boton rojo" onClick={() => setSeguro(true)}>Borrar</button>)}
          {!actual && <button className="boton claro" disabled={ocupado} onClick={() => setSeguir(true)}>Guardar y agregar otra</button>}
          {!seguro && <button className="boton" disabled={ocupado} onClick={() => setSeguir(false)}>Guardar</button>}
        </footer>
      </form>
    </Dialogo>
  );
}
