import { expect, it } from 'vitest';
import { faltaOrigen, saldoActual } from '../src/compartido/cuentas';
import type { Cuenta, Movimiento } from '../src/compartido/dominio';

const cuenta = (id: string, saldo: number) => ({ id, saldo, desde: '2027-01-01T05:00:00Z' }) as Cuenta;
const mov = (x: Partial<Movimiento>) => ({ id: 'x', centimos: 500, fecha: '2027-01-01', categoria: 'propia', creado: '2027-01-01T15:00:00Z', aviso: 'app-recibido', destino: null, ...x }) as Movimiento;
const ver = (ms: Movimiento[]) => [cuenta('bbva', 2000), cuenta('bcp', 100)].map((c) => saldoActual(c, ms));
const llega = mov({ sentido: 'entra', cuenta: 'bcp' }), sale = mov({ sentido: 'sale', cuenta: 'bbva', aviso: 'bbva-plin' });
const con = { ...llega, destino: 'bbva' }, hacia = { ...sale, destino: 'bcp' };

it('al indicar de cuál salió, se descuenta de esa cuenta', () => {
  expect(ver([llega])).toEqual([2000, 600]);
  expect(ver([con])).toEqual([1500, 600]);
});
it('si después llega el aviso del banco de origen, no se descuenta dos veces', () => {
  for (const s of [sale, hacia]) for (const l of [llega, con]) expect(ver([l, s])).toEqual([1500, 600]);
});
it('dos pases iguales son dos pases', () => {
  expect(ver([con, con, hacia])).toEqual([1000, 1100]);
  expect(ver([con, con, hacia, hacia])).toEqual([1000, 1100]);
});
it('no confunde un pase hacia otra cuenta ni un gasto', () => {
  expect(ver([con, { ...sale, destino: 'lemon' }])).toEqual([1000, 600]);
  expect(ver([con, { ...sale, categoria: 'comida' }])).toEqual([1000, 600]);
});
it('pregunta de dónde salió solo mientras no se sabe', () => {
  expect(faltaOrigen(llega, [llega])).toBe(true);
  expect(faltaOrigen(con, [con])).toBe(false);
  expect(faltaOrigen(llega, [llega, hacia])).toBe(false);
  expect(faltaOrigen({ ...llega, aviso: 'bcp-wardadito' }, [])).toBe(false);
  expect(faltaOrigen({ ...llega, categoria: 'sueldo' }, [])).toBe(false);
});
