import { useState } from 'react';
import { Copiar } from './Correo';
import { Dialogo } from './Dialogos';

export interface Invitacion { organiza: boolean; codigo: string | null }

export function DialogoInvitar({ inicial, cambiar, cerrar }: { inicial: Invitacion; cambiar: (i: Invitacion) => void; cerrar: () => void }) {
  const [error, setError] = useState(''), [ocupado, setOcupado] = useState(false);
  const enlace = inicial.codigo && `${location.origin}/?invitacion=${inicial.codigo}`;
  const pedir = async (metodo: string) => {
    setOcupado(true);
    const r = await fetch('/auth/invitacion', { method: metodo }).catch(() => null);
    if (r?.ok) { cambiar(await r.json() as Invitacion); setError(''); } else setError('No se pudo. Inténtalo de nuevo.');
    setOcupado(false);
  };
  return (
    <Dialogo titulo="Invitar" cerrar={cerrar}>
      {enlace ? <>
        <p>Cualquiera que tenga este enlace puede crear su cuenta. Compártelo solo con gente de confianza.</p>
        <label>Enlace de invitación<input id="enlace" readOnly value={enlace} onFocus={(e) => e.target.select()} /></label>
        <p className="nota">Si se filtra, crea otro: el anterior deja de servir y quienes ya entraron conservan su cuenta.</p>
      </> : <p>Crea un enlace y mándalo a tus amigos. Cada quien entra con su Google y solo ve sus propios movimientos.</p>}
      {error && <p role="alert" className="error">{error}</p>}
      <footer>
        {enlace && <button className="boton rojo" disabled={ocupado} onClick={() => pedir('DELETE')}>Desactivar</button>}
        <button className={enlace ? 'boton claro' : 'boton'} disabled={ocupado} onClick={() => pedir('POST')}>{enlace ? 'Crear otro' : 'Crear enlace'}</button>
        {enlace && <Copiar key={enlace} texto={enlace} principal>Copiar enlace</Copiar>}
      </footer>
    </Dialogo>
  );
}
