import { useEffect, useState } from 'react';
import guion from '../../correo/Codigo.gs?raw';
import manifiesto from '../../correo/appsscript.json?raw';
import { Dialogo, Lados } from './Dialogos';
import { Telefono } from './Telefono';

interface Conexion { conectado: boolean; titular: string; ultimo: string | null }

export function Copiar({ texto, children, principal }: { texto: string; children: string; principal?: boolean }) {
  const [estado, setEstado] = useState('');
  const copiar = async () => {
    try { await navigator.clipboard.writeText(texto); setEstado('Copiado'); } catch { setEstado('No se pudo copiar'); }
  };
  return <button type="button" className={principal ? 'boton' : 'boton claro'} onClick={copiar}>{estado || children}</button>;
}

export function DialogoCorreo({ cerrar, probar }: { cerrar: () => void; probar?: () => Promise<unknown> }) {
  const [via, setVia] = useState<'correo' | 'celular'>('correo');
  if (probar) return <Dialogo titulo="Traer del correo" cerrar={cerrar}><Prueba probar={probar} cerrar={cerrar} /></Dialogo>;
  return (
    <Dialogo titulo="Conectar avisos" cerrar={cerrar}>
      <div className="vias"><Lados nombre="De dónde llegan" valor={via} cambiar={setVia} opciones={[['correo', 'Correo'], ['celular', 'Celular Android']]} /></div>
      {via === 'correo' ? <Conectar /> : <Telefono />}
    </Dialogo>
  );
}

function Prueba({ probar, cerrar }: { probar: () => Promise<unknown>; cerrar: () => void }) {
  return <>
    <p>Yape, BCP, BBVA y Lemon te mandan un correo por casi cada operación. Brotea los lee y anota el movimiento por ti.</p>
    <p>Aquí puedes probarlo con siete avisos inventados: un pago que llega dos veces, un plineo a tu propia cuenta y uno que se parece a algo que ya anotaste.</p>
    <footer><button className="boton" onClick={async () => { await probar(); cerrar(); }}>Traer avisos de ejemplo</button></footer>
  </>;
}

function Conectar() {
  const [x, setX] = useState<Conexion | null>(null);
  const [titular, setTitular] = useState(''), [clave, setClave] = useState(''), [error, setError] = useState('');
  const pedir = async (metodo: string, cuerpo?: unknown) => {
    const r = await fetch('/auth/correo', { method: metodo, ...(cuerpo ? { body: JSON.stringify(cuerpo), headers: { 'Content-Type': 'application/json' } } : {}) }).catch(() => null);
    const d = await r?.json().catch(() => null) as { error?: string } | null | undefined;
    if (!r?.ok) { setError(d?.error ?? 'No se pudo. Inténtalo de nuevo.'); return null; }
    setError('');
    return d;
  };
  const cargar = async () => { const d = await pedir('GET') as Conexion | null; if (d) { setX(d); setTitular(d.titular); } };
  useEffect(() => { void cargar(); }, []);

  if (clave) return <>
    <ol className="pasos">
      <li>Entra a <a href="https://script.google.com/home/projects/create" target="_blank" rel="noreferrer">script.google.com</a> con el Gmail donde te llegan los avisos.</li>
      <li>Borra lo que haya en el editor, pega el código y guarda. <Copiar texto={guion.replace('__DIRECCION__', `${location.origin}/entrada/avisos`).replace('__CLAVE__', clave)}>Copiar código</Copiar></li>
      <li>En Configuración del proyecto, activa "Mostrar el archivo de manifiesto". Vuelve al editor, abre appsscript.json, reemplaza su contenido y guarda. <Copiar texto={manifiesto}>Copiar manifiesto</Copiar></li>
      <li>Abre Codigo.gs, elige la función "conectar", dale a Ejecutar y acepta el permiso para leer tu correo.</li>
    </ol>
    <p className="nota">Google avisará que la app no está verificada, porque el script es tuyo y nadie más lo usa. La clave va dentro del código y no se vuelve a mostrar: no compartas ese script.</p>
    <footer><button className="boton" onClick={() => { setClave(''); void cargar(); }}>Listo</button></footer>
  </>;
  if (!x) return error ? <p role="alert" className="error">{error}</p> : <p>Cargando…</p>;
  return (
    <form noValidate onSubmit={async (e) => { e.preventDefault(); const d = await pedir('POST', { titular }) as { clave: string } | null; if (d) setClave(d.clave); }}>
      <p>{!x.conectado ? 'Un script en tu propio Gmail envía a Brotea los avisos de Yape, BCP, BBVA y Lemon. Brotea no entra a tu correo ni guarda el texto de los avisos.'
        : x.ultimo ? `Conectado. Última revisión con avisos: ${new Date(x.ultimo).toLocaleString('es-PE', { dateStyle: 'medium', timeStyle: 'short' })}.`
        : 'La clave está creada, pero todavía no llega ningún aviso.'}</p>
      <label>Tu nombre como figura en el banco<input id="titular" maxLength={80} value={titular} onChange={(e) => setTitular(e.target.value)} /></label>
      <p className="nota">Sirve para reconocer cuando te pasas dinero a ti, y no contarlo como gasto.</p>
      {error && <p role="alert" className="error">{error}</p>}
      <footer>
        {x.conectado && <button type="button" className="boton rojo" onClick={async () => { if (await pedir('DELETE')) void cargar(); }}>Desconectar</button>}
        <button className="boton">{x.conectado ? 'Crear otra clave' : 'Empezar'}</button>
      </footer>
    </form>
  );
}
