import { useEffect, useState } from 'react';
import { Copiar } from './Correo';

interface Conexion { conectado: boolean; ultimo: string | null; resultado: string | null }
const RESULTADOS: Record<string, string> = {
  nuevo: 'se anotó', repetido: 'ya estaba anotada', ignorado: 'no era un movimiento', desconocido: 'no reconocí el formato',
};

export function Telefono() {
  const [x, setX] = useState<Conexion | null>(null), [clave, setClave] = useState(''), [error, setError] = useState('');
  const pedir = async <T,>(metodo: string) => {
    const r = await fetch('/auth/telefono', { method: metodo }).catch(() => null);
    if (!r?.ok) { setError('No se pudo. Inténtalo de nuevo.'); return null; }
    setError('');
    return await r.json() as T;
  };
  const cargar = async () => { const d = await pedir<Conexion>('GET'); if (d) setX(d); };
  useEffect(() => { void cargar(); }, []);

  if (clave) return <>
    <ol className="pasos">
      <li>Instala <a href="https://play.google.com/store/apps/details?id=com.arlosoft.macrodroid" target="_blank" rel="noreferrer">MacroDroid</a> y dale acceso a las notificaciones cuando lo pida.</li>
      <li>Crea una macro. En Disparadores elige Notificación, "Notificación recibida", y marca solo Yape y las apps de tus bancos. En el contenido deja "Cualquiera".</li>
      <li>En Acciones elige "Solicitud HTTP" (HTTP Request) con método POST y esta dirección. <Copiar texto={`${location.origin}/entrada/notificaciones`}>Copiar dirección</Copiar></li>
      <li>En los encabezados agrega uno llamado Authorization, con este valor. <Copiar texto={`Bearer ${clave}`}>Copiar valor</Copiar></li>
      <li>En el cuerpo elige texto (text/plain) y pon, cada uno en su línea, el nombre de la app, el título y el texto de la notificación. Se insertan con el botón "..." de textos mágicos.</li>
      <li>Guarda la macro y quita a MacroDroid el ahorro de batería, para que Android no la apague.</li>
    </ol>
    <p className="nota">El valor de Authorization es una clave y no se vuelve a mostrar. No la compartas.</p>
    <footer><button className="boton" onClick={() => { setClave(''); void cargar(); }}>Listo</button></footer>
  </>;
  if (!x) return error ? <p role="alert" className="error">{error}</p> : <p>Cargando…</p>;
  return <>
    <p>{!x.conectado ? 'Con la app gratuita MacroDroid, tu Android envía a Brotea las notificaciones de Yape y de tus bancos apenas llegan. Sirve para los ingresos que el banco no manda por correo.'
      : x.ultimo ? `Conectado. Última notificación: ${new Date(x.ultimo).toLocaleString('es-PE', { dateStyle: 'medium', timeStyle: 'short' })}, ${RESULTADOS[x.resultado ?? ''] ?? 'recibida'}.`
      : 'La clave está creada, pero todavía no llega ninguna notificación.'}</p>
    <p className="nota">Solo salen las notificaciones de las apps que tú marques. Brotea guarda el movimiento, no el texto. No funciona en iPhone.</p>
    {error && <p role="alert" className="error">{error}</p>}
    <footer>
      {x.conectado && <button className="boton rojo" onClick={async () => { if (await pedir('DELETE')) void cargar(); }}>Desconectar</button>}
      <button className="boton" onClick={async () => { const d = await pedir<{ clave: string }>('POST'); if (d) setClave(d.clave); }}>{x.conectado ? 'Crear otra clave' : 'Empezar'}</button>
    </footer>
  </>;
}
