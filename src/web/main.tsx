import '@fontsource-variable/gabarito/wght.css';
import '@fontsource-variable/figtree/wght.css';
import './estilos.css';
import { StrictMode, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { pedirAlServidor } from './cliente';
import { crearDemo } from './demo';
import { Portada } from './Portada';

const SOLO_DEMO = import.meta.env.MODE === 'demo';

function Raiz({ inicial }: { inicial: 'cuenta' | 'portada' | 'demo' }) {
  const [vista, setVista] = useState(inicial);
  const [demo] = useState(crearDemo);
  if (vista === 'portada') return <Portada verDemo={() => setVista('demo')} entrar={() => setVista('cuenta')} />;
  return vista === 'demo'
    ? <App key="demo" pedir={demo.pedir} reiniciar={demo.reiniciar} traerCorreos={demo.traerCorreos} salir={SOLO_DEMO ? undefined : () => setVista('portada')} />
    : <App key="cuenta" pedir={pedirAlServidor} salir={() => setVista('portada')} />;
}

const conSesion = SOLO_DEMO ? false : await pedirAlServidor('/estado').then((r) => r.status !== 401, () => true);
createRoot(document.getElementById('raiz')!).render(
  <StrictMode><Raiz inicial={SOLO_DEMO ? 'demo' : conSesion ? 'cuenta' : 'portada'} /></StrictMode>,
);
