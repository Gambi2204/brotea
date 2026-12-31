import '@fontsource-variable/gabarito/wght.css';
import '@fontsource-variable/figtree/wght.css';
import './estilos.css';
import { StrictMode, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { pedirAlServidor } from './cliente';
import { crearDemo } from './demo';
import { Portada } from './Portada';
import { crearConCopia } from './sinConexion';

const SOLO_DEMO = import.meta.env.MODE === 'demo';
const cuenta = crearConCopia(pedirAlServidor, localStorage);

function Raiz({ inicial }: { inicial: 'cuenta' | 'portada' | 'demo' }) {
  const [vista, setVista] = useState(inicial);
  const [demo] = useState(crearDemo);
  if (vista === 'portada') return <Portada enEspera={cuenta.enEspera()} verDemo={() => setVista('demo')} entrar={() => setVista('cuenta')} />;
  return vista === 'demo'
    ? <App key="demo" pedir={demo.pedir} reiniciar={demo.reiniciar} traerCorreos={demo.traerCorreos} salir={SOLO_DEMO ? undefined : () => setVista('portada')} />
    : <App key="cuenta" pedir={cuenta.pedir} olvidar={cuenta.olvidar} salir={() => setVista('portada')} />;
}

// Con una copia guardada abre de inmediato, haya o no internet.
const conSesion = !SOLO_DEMO && (cuenta.hayCopia() || await pedirAlServidor('/estado').then((r) => r.status !== 401, () => false));
if (import.meta.env.PROD && !SOLO_DEMO) navigator.serviceWorker?.register('/sw.js').catch(() => {});
createRoot(document.getElementById('raiz')!).render(
  <StrictMode><Raiz inicial={SOLO_DEMO ? 'demo' : conSesion ? 'cuenta' : 'portada'} /></StrictMode>,
);
