import { useEffect, useState } from 'react';
import { Copiar } from './Correo';

interface Conexion { conectado: boolean; ultimo: string | null; resultado: string | null }
const RESULTADOS: Record<string, string> = {
  nuevo: 'se anotó', repetido: 'ya estaba anotada', ignorado: 'no era un movimiento', desconocido: 'no reconocí el formato',
};

const CUERPO = '{not_app_name}\n{not_title}\n{notification}';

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
      <li>Instala <a href="https://play.google.com/store/apps/details?id=com.arlosoft.macrodroid" target="_blank" rel="noreferrer">MacroDroid</a>, crea una macro y ponle de nombre Brotea.</li>
      <li>En Disparadores (rojo) toca +, busca "notificación" con la lupa y elige Notificación recibida. Cambia "Todas las aplicaciones" por solo Yape y las apps de tus bancos. Deja "Cualquiera" y acepta el permiso para leer notificaciones.</li>
      <li>En Acciones (azul) toca +, busca "HTTP" y elige Solicitud HTTP. Pon el método POST y esta dirección. <Copiar texto={`${location.origin}/entrada/notificaciones`}>Copiar dirección</Copiar></li>
      <li>En la pestaña Cuerpo del Contenido elige text/plain y pega esto. Deben quedar tres líneas, en ese orden. <Copiar texto={CUERPO}>Copiar cuerpo</Copiar></li>
      <li>En la pestaña Parámetros de Encabezado toca +. El nombre es Authorization y el valor, este. <Copiar texto={`Bearer ${clave}`}>Copiar valor</Copiar></li>
      <li>Dale al ✓, sal con la flecha y guarda. En los ajustes del celular, deja a MacroDroid sin ahorro de batería; en Xiaomi activa también Inicio automático.</li>
      <li>Pide que te yapeen S/ 1 y vuelve aquí: debe decir que se anotó.</li>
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
