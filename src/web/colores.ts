import type { CSSProperties } from 'react';
import type { CuentaVista } from '../compartido/dominio';

/** Colores publicados de cada marca: fondo, franja y, si el fondo es claro, el color del texto. */
const COLORES: Record<string, [base: string, franja: string, texto?: string]> = {
  BCP: ['#002a8d', '#ff7a00'], BBVA: ['#001391', '#85c7ff'], Yape: ['#9117a0', '#00ccb4'], Lemon: ['#14201a', '#00f068'],
  Interbank: ['#00bb31', '#0033a1', '#001a52'], Scotiabank: ['#ec111a', '#333'], Pichincha: ['#ffdd00', '#0f265c', '#0f265c'],
  Mibanco: ['#006e24', '#ffce00'], Falabella: ['#c3d500', '#8b929b', '#24300a'],
};
const EFECTIVO: [string, string, string?] = ['#1f6b42', '#f5b92e'];

/** Los bancos sin color propio se ven neutros. Con Yape, la cuenta va mitad del banco y mitad morada. */
export function colorDe(c: Pick<CuentaVista, 'tipo' | 'banco' | 'yape'>): { className: string; style?: CSSProperties } {
  const color = c.tipo === 'efectivo' ? EFECTIVO : COLORES[c.banco];
  if (!color) return { className: 'banco neutro' };
  return { className: `banco ${c.yape && c.banco !== 'Yape' ? 'mitad' : ''}`, style: { '--base': color[0], '--franja': color[1], '--texto': color[2] ?? '#fff', '--yape': COLORES.Yape![0], '--yape-franja': COLORES.Yape![1] } as CSSProperties };
}
