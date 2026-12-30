import { avance, type MetaVista } from '../compartido/dominio';
import { Planta } from './Planta';

const Paisaje = () => (
  <svg className="paisaje" viewBox="0 0 1200 400" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
    <circle cx="905" cy="104" r="44" className="astro" />
    <path className="nevado" d="M0 262L96 196L150 218L268 104L330 164L372 142L470 236L560 178L640 222L770 92L838 160L884 128L1010 232L1096 176L1200 246V400H0Z" />
    <path className="nieve" d="M268 104L330 164L304 160L288 180L268 156L250 172L226 145ZM770 92L838 160L808 156L790 182L768 152L748 170L722 138Z" />
    <path className="cerro" d="M0 300C120 236 210 262 330 286C470 314 540 226 690 246C840 266 900 306 1010 270C1090 244 1150 250 1200 262V400H0Z" />
    <path className="anden" d="M560 268C640 244 740 252 830 280M540 288C640 262 750 270 860 300M60 288C130 264 200 270 280 292M30 306C130 280 220 288 330 312" />
  </svg>
);

export function Jardin({ metas, abrir, sembrar }: { metas: MetaVista[]; abrir: (id: string) => void; sembrar: () => void }) {
  return (
    <section className="jardin" aria-label="Tus metas">
      <Paisaje />
      <div className="tierra" />
      <ul className="macetas">
        {metas.map((m) => (
          <li key={m.id}>
            <button onClick={() => abrir(m.id)}>
              <Planta tipo={m.planta} avance={avance(m)} semilla={m.id} />
              <span className="nombre">{m.nombre}</span>
              <span className="pct">{Math.floor(avance(m) * 100)}%</span>
            </button>
          </li>
        ))}
        <li>
          <button onClick={sembrar} className="sembrar">
            <svg viewBox="0 0 160 206" className="planta" aria-hidden="true">
              <path d="M42 202Q80 166 118 202Z" className="monticulo" /><path d="M80 150v30M65 165h30" className="mas" />
            </svg>
            <span className="nombre">{metas.length ? 'Nueva meta' : 'Siembra tu primera meta'}</span>
            <span className="pct">&nbsp;</span>
          </button>
        </li>
      </ul>
    </section>
  );
}
