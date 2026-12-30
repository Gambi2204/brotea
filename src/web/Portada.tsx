import { useEffect, useState } from 'react';
import type { MetaVista } from '../compartido/dominio';
import { Jardin } from './Jardin';

const vitrina = ([['Cena con mamá', 'flor', 0.9], ['Teléfono', 'cactus', 0.6], ['Carro', 'arbol', 1], ['Un depa', 'arbusto', 0.45]] as const)
  .map(([nombre, planta, p]) => ({ id: nombre, nombre, planta, objetivo: 100, ahorrado: p * 100 }) as MetaVista);

export function Portada({ verDemo, entrar }: { verDemo: () => void; entrar: () => void }) {
  const [formas, setFormas] = useState({ google: false, local: false });
  const [error, setError] = useState(new URLSearchParams(location.search).get('ingreso') === 'fallo' ? 'No se pudo entrar con Google. Inténtalo de nuevo.' : '');
  useEffect(() => { fetch('/auth/formas').then((r) => r.json()).then((f) => setFormas(f as typeof formas), () => {}); }, []);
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
          {formas.google && <a className="boton" href="/auth/google">Entrar con Google</a>}
          {formas.local && <button className="boton" onClick={local}>Entrar en modo local</button>}
          <button className="boton claro" onClick={verDemo}>Probar con datos de ejemplo</button>
        </div>
        {error && <p role="alert" className="error">{error}</p>}
      </div>
      <Jardin metas={vitrina} abrir={verDemo} sembrar={verDemo} />
    </main>
  );
}
