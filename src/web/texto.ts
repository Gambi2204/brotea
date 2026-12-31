import { diasEntre, sumarDias } from '../compartido/dominio';

const formato = (o: Intl.DateTimeFormatOptions) => { const f = new Intl.DateTimeFormat('es-PE', { ...o, timeZone: 'UTC' }); return (d: string) => f.format(new Date(`${d}T00:00:00Z`)); };
const corta = formato({ day: 'numeric', month: 'short' });
export const fechaLarga = formato({ day: 'numeric', month: 'long', year: 'numeric' });
const mes = formato({ month: 'long', year: 'numeric' });

export const fechaCorta = (f: string, hoy: string) => (f === hoy ? 'Hoy' : f === sumarDias(hoy, 1) ? 'Mañana' : f === sumarDias(hoy, -1) ? 'Ayer' : corta(f));
const momento = new Intl.DateTimeFormat('es-PE', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
export const fechaHora = (iso: string) => momento.format(new Date(iso));
const larga = formato({ day: 'numeric', month: 'long' });
/** Para usar dentro de una oración: "mañana", "el 10 de enero". */
export const fechaFrase = (f: string, hoy: string) => (f === hoy || Math.abs(diasEntre(hoy, f)) === 1 ? fechaCorta(f, hoy).toLowerCase() : `el ${larga(f)}`);
export const nombreMes = (m: string) => { const t = mes(`${m}-01`); return t[0]!.toUpperCase() + t.slice(1); };
