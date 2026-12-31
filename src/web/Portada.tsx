import { useEffect, useState } from 'react';
import type { MetaVista } from '../compartido/dominio';
import { Jardin } from './Jardin';

const vitrina = ([['Cena con mamá', 'flor', 0.9], ['Teléfono', 'cactus', 0.6], ['Carro', 'arbol', 1], ['Un depa', 'arbusto', 0.45]] as const)
  .map(([nombre, planta, p]) => ({ id: nombre, nombre, planta, objetivo: 100, ahorrado: p * 100 }) as MetaVista);

const consulta = new URLSearchParams(location.search);
const invitacion = consulta.get('invitacion');
const ERRORES: Record<string, string> = {
  fallo: 'No se pudo entrar con Google. Inténtalo de nuevo.',
  invitacion: 'Para crear una cuenta necesitas un enlace de invitación vigente. Mientras tanto, puedes probar con datos de ejemplo.',
};

export function Portada({ enEspera, verDemo, entrar }: { enEspera: number; verDemo: () => void; entrar: () => void }) {
  const [formas, setFormas] = useState({ google: false, local: false });
  const [error, setError] = useState(ERRORES[consulta.get('ingreso') ?? ''] ?? '');
  useEffect(() => { fetch('/auth/formas').then((r) => r.json()).then((f) => setFormas(f as typeof formas), () => setError('No hay conexión. Para entrar a tu cuenta necesitas internet.')); }, []);
  const local = async () => {
    const r = await fetch('/auth/local', { method: 'POST' }).catch(() => null);
    if (r?.ok) entrar(); else setError('No se pudo entrar. ¿Aplicaste las migraciones?');
  };
  return (
    <main className="portada">
      <div className="ancho presentacion">
        <h1>Tus metas crecen con cada sol que separas</h1>
        <p>Anota lo que entra y lo que sale, clasifícalo con un toque y mira crecer lo que estás ahorrando.</p>
        <div className="fila">
          {formas.google && <a className="boton" href={`/auth/google${invitacion ? `?invitacion=${encodeURIComponent(invitacion)}` : ''}`}>Entrar con Google</a>}
          {formas.local && <button className="boton" onClick={local}>Entrar en modo local</button>}
          <button className="boton claro" onClick={verDemo}>Probar con datos de ejemplo</button>
        </div>
        {enEspera > 0 && <p>{enEspera === 1 ? 'Hay 1 movimiento' : `Hay ${enEspera} movimientos`} por sincronizar en este dispositivo. Entra con la misma cuenta para enviarlos.</p>}
        {invitacion && <p>Te invitaron a Brotea: entra con Google para crear tu cuenta. Quien te invitó administra la app y su base de datos.</p>}
        <p className="legal"><a href="/privacidad">Política de privacidad</a></p>
        {error && <p role="alert" className="error">{error}</p>}
      </div>
      <Jardin metas={vitrina} abrir={verDemo} sembrar={verDemo} />
    </main>
  );
}
