import type { ReactNode } from 'react';
import type { Planta as Tipo } from '../compartido/dominio';

/** Azar fijo por semilla y posición: la planta conserva su forma mientras crece. */
function azar(texto: string) {
  let h = 2166136261;
  for (const c of texto) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  h = Math.imul(h ^ (h >>> 15), 2246822507);
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
}
const mezcla = (a: number, b: number, t: number) => a + (b - a) * Math.max(0, Math.min(1, t));
const tramo = (p: number, a: number, b: number) => Math.max(0, Math.min(1, (p - a) / (b - a)));
const SUELO = 200;
const HOJA = 'M0 0C7 -9 21 -10 29 -2C20 7 8 7 0 0Z';

const Hoja = ({ x, y, giro, t, clase = 'h1' }: { x: number; y: number; giro: number; t: number; clase?: string }) => (
  <g transform={`translate(${x} ${y}) rotate(${giro}) scale(${t})`}>
    <path d={HOJA} className={clase} /><path d="M2 -1C10 -3 18 -4 26 -2" className="nervio" />
  </g>
);

function Retono({ p }: { p: number }) {
  const alto = mezcla(8, 30, p / 0.1);
  return (
    <>
      <path d={`M80 ${SUELO}Q77 ${SUELO - alto / 2} 80 ${SUELO - alto}`} className="tallo" strokeWidth="4" />
      <Hoja x={80} y={SUELO - alto} giro={-28} t={mezcla(0.35, 0.8, p / 0.1)} />
      <Hoja x={80} y={SUELO - alto} giro={-152} t={mezcla(0.3, 0.7, p / 0.1)} clase="h2" />
    </>
  );
}

/** Cantuta: tallo con hojas y campanas que cuelgan. */
function Flor({ p }: { p: number }) {
  const alto = mezcla(34, 158, p), cima = SUELO - alto;
  const abre = tramo(p, 0.4, 1);
  const x = (t: number) => 80 + Math.sin(t * 2.6) * 9;
  return (
    <>
      <path d={`M80 ${SUELO}Q${x(0.6) + 5} ${SUELO - alto * 0.5} ${x(1)} ${cima}`} className="tallo" strokeWidth={mezcla(4, 6, p)} />
      {[0.18, 0.32, 0.46, 0.6, 0.74, 0.86].map((t, i) => {
        const s = tramo(p, t - 0.15, t + 0.2) * mezcla(1.15, 0.8, t);
        return s > 0 && <Hoja key={t} x={x(t)} y={SUELO - alto * t} giro={i % 2 ? -155 : -25} t={s} clase={i % 2 ? 'h2' : 'h1'} />;
      })}
      {abre > 0 && [-62, 62, -24, 24].map((giro, i) => {
        const s = mezcla(0.3, 1, tramo(abre, i * 0.12, 0.5 + i * 0.16));
        return abre > i * 0.12 && (
          <g key={giro} transform={`translate(${x(1)} ${cima}) rotate(${-giro}) scale(${s})`}>
            <path d="M0 0Q2 6 0 12" className="tallo" strokeWidth="3" />
            <path d="M-5 11Q0 7 5 11L9 40Q15 45 17 51Q8 49 5 53Q0 47 -5 53Q-8 49 -17 51Q-15 45 -9 40Z" className="flor" />
            <path d="M0 9Q5 8 5 11L9 40Q15 45 17 51Q8 49 5 53Q3 48 0 49Z" className="flor2" />
            <path d="M-6 13Q0 6 6 13L5 18Q0 15 -5 18Z" className="h2" />
          </g>
        );
      })}
    </>
  );
}

function Cactus({ p }: { p: number }) {
  const alto = mezcla(36, 146, p), ancho = mezcla(26, 44, p), cima = SUELO - alto;
  const brazo = (lado: number, base: number, t: number) => {
    if (t <= 0) return null;
    const y = SUELO - alto * base, sube = mezcla(8, 46, t), sale = mezcla(18, 32, t);
    const d = `M80 ${y}h${lado * sale}q${lado * 8} 0 ${lado * 8} -10v${-sube}`;
    return <g key={base}><path d={d} className="c2" strokeWidth={mezcla(12, 21, t)} /><path d={d} className="c1" strokeWidth={mezcla(7, 13, t)} /></g>;
  };
  const flor = (x: number, y: number, t: number) => t > 0 && (
    <g transform={`translate(${x} ${y}) scale(${t})`}>
      {[-60, 60, -30, 30, 0].map((g) => <path key={g} transform={`rotate(${g})`} d="M0 2Q-7 -8 0 -19Q7 -8 0 2Z" className={Math.abs(g) === 30 ? 'flor2' : 'flor'} />)}
      <circle r="4" cy="-3" className="oro" />
    </g>
  );
  return (
    <>
      {brazo(-1, 0.42, tramo(p, 0.3, 0.75))}{brazo(1, 0.56, tramo(p, 0.55, 0.95))}
      <rect x={80 - ancho / 2} y={cima} width={ancho} height={alto + 4} rx={ancho / 2} className="cuerpo2" />
      <path d={`M${80 - ancho / 2} ${SUELO + 4}V${cima + ancho / 2}A${ancho / 2} ${ancho / 2} 0 0 1 80 ${cima}Q${80 + ancho * 0.24} ${cima + 8} ${80 + ancho * 0.18} ${SUELO + 4}Z`} className="cuerpo1" />
      {[-0.22, 0.06, 0.3].map((k) => <path key={k} d={`M${80 + ancho * k} ${cima + ancho * 0.42}V${SUELO - 5}`} className="costilla" />)}
      {flor(80, cima + 2, tramo(p, 0.7, 1) * 1.15)}{flor(80 - 40, SUELO - alto * 0.42 - 58, tramo(p, 0.88, 1) * 0.8)}
    </>
  );
}

function Arbusto({ p, semilla }: { p: number; semilla: string }) {
  const g = mezcla(0.3, 1, p);
  const matas = [[0, 30, 34], [-34, 26, 27], [35, 27, 28], [-17, 58, 29], [20, 62, 30], [0, 88, 26], [-46, 46, 19], [47, 50, 20]] as const;
  return (
    <>
      {[-16, 0, 15].map((dx) => <path key={dx} d={`M80 ${SUELO}Q${80 + dx * 0.3} ${SUELO - 20 * g} ${80 + dx * 1.6 * g} ${SUELO - 50 * g}`} className="tronco" strokeWidth={mezcla(3, 6, p)} />)}
      {matas.map(([x, y, r], i) => {
        const t = tramo(p, i * 0.09 - 0.1, i * 0.09 + 0.3), cx = 80 + x * g, cy = SUELO - 8 - y * g, radio = r * g * t;
        return t > 0 && (
          <g key={i}>
            <circle cx={cx} cy={cy} r={radio} className="h2" />
            <circle cx={cx - radio * 0.14} cy={cy - radio * 0.16} r={radio * 0.82} className="h1" />
            {[0, 1, 2].map((k) => {
              const a = azar(`${semilla}${i}${k}`) * 6.28, d = radio * 0.55, f = tramo(p, 0.6 + k * 0.1, 0.8 + k * 0.1);
              return f > 0 && <circle key={k} cx={cx + Math.cos(a + k * 2) * d} cy={cy + Math.sin(a + k * 2) * d} r={4.4 * f} className={k === 1 ? 'oro' : 'flor'} />;
            })}
          </g>
        );
      })}
    </>
  );
}

function Arbol({ p, semilla }: { p: number; semilla: string }) {
  const ramas: ReactNode[] = [], atras: ReactNode[] = [], copa: ReactNode[] = [], frutos: ReactNode[] = [];
  const total = mezcla(1.4, 4, p);
  const rama = (x: number, y: number, giro: number, largo: number, nivel: number, ruta: string) => {
    const vida = Math.min(1, total - nivel);
    if (vida <= 0) return;
    const l = largo * mezcla(0.35, 1, vida), rad = (giro * Math.PI) / 180;
    const x2 = x + Math.sin(rad) * l, y2 = y - Math.cos(rad) * l;
    const curva = (azar(semilla + ruta) - 0.5) * l * 0.35;
    ramas.push(<path key={ruta} d={`M${x} ${y}Q${(x + x2) / 2 + curva} ${(y + y2) / 2} ${x2} ${y2}`} className="tronco" strokeWidth={mezcla(3, 15, p) * 0.62 ** nivel} />);
    if (nivel >= 1) {
      const r = mezcla(9, 25, p) * mezcla(0.5, 1, vida) * (nivel === 1 ? 1.1 : 0.9);
      atras.push(<circle key={ruta} cx={x2 + 2} cy={y2 + 3} r={r} className="h2" />);
      copa.push(<circle key={ruta} cx={x2 - r * 0.16} cy={y2 - r * 0.2} r={r * 0.78} className={azar(`${ruta}t${semilla}`) > 0.6 ? 'h3' : 'h1'} />);
      const f = tramo(p, 0.7 + azar(`${semilla}f${ruta}`) * 0.25, 1);
      if (nivel >= 2 && f > 0) frutos.push(<circle key={ruta} cx={x2 + (azar(ruta) - 0.5) * r} cy={y2 + r * 0.3} r={5 * f} className={azar(`o${ruta}`) > 0.5 ? 'oro' : 'flor'} />);
    }
    const abre = 27 + azar(`${semilla}a${ruta}`) * 13;
    for (const lado of nivel === 0 ? [-1, 0.1, 1] : [-1, 1]) rama(x2, y2, giro + lado * abre, largo * 0.68, nivel + 1, `${ruta}${lado}`);
  };
  rama(80, SUELO + 2, 0, mezcla(28, 66, p), 0, 'r');
  return <>{atras}{ramas}{copa}{frutos}</>;
}

export function Planta({ tipo, avance: p, semilla }: { tipo: Tipo; avance: number; semilla: string }) {
  return (
    <svg viewBox="0 0 160 206" className="planta" aria-hidden="true">
      <ellipse cx="80" cy={SUELO + 1} rx={mezcla(16, 40, p)} ry="4.5" className="sombra" />
      {p < 0.1 ? <Retono p={p} /> : tipo === 'flor' ? <Flor p={p} /> : tipo === 'cactus' ? <Cactus p={p} />
        : tipo === 'arbusto' ? <Arbusto p={p} semilla={semilla} /> : <Arbol p={p} semilla={semilla} />}
    </svg>
  );
}
