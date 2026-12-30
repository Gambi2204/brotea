import { describe, expect, it } from 'vitest';
import { claveDe, dinero, fechaValida, hoyEnLima, leerMonto, moverMes, nivelDe, verMeta, type Aporte, type Meta } from '../src/compartido/dominio';

const meta: Meta = { id: 'm', nombre: 'Carro', objetivo: 100_000, limite: null, planta: 'arbol', creado: '' };
const aporte = (fecha: string, centimos: number): Aporte => ({ id: fecha, metaId: 'm', centimos, fecha, creado: '' });

describe('montos', () => {
  it.each([['12.5', 1250], ['12,50', 1250], ['1,200', 120000], ['S/ 1,200.90', 120090], ['0.29', 29], ['7', 700]])('lee %s', (t, n) => expect(leerMonto(t)).toBe(n));
  it.each(['', '0', '-5', 'abc', '1.234', '1.2.3', '12,3456'])('rechaza "%s"', (t) => expect(leerMonto(t)).toBeNull());
  it('muestra soles', () => { expect(dinero(120090)).toBe('S/ 1,200.90'); expect(dinero(-500)).toBe('-S/ 5.00'); });
});

it('reconoce el mismo comercio aunque cambie el local', () => {
  expect(claveDe('TAMBO+ 1045')).toBe(claveDe('Tambo 233'));
  expect(claveDe('Panadería San José')).toBe('panaderia san jose');
  expect(claveDe('987654321')).toBe('987654321');
});

it('usa el día de Lima, no el de UTC', () => expect(hoyEnLima(new Date('2026-12-31T03:00:00Z'))).toBe('2026-12-30'));
it('valida fechas y cambia de mes', () => {
  expect(fechaValida('2026-02-30')).toBe(false);
  expect(fechaValida('2028-02-29')).toBe(true);
  expect(moverMes('2026-01', -1)).toBe('2025-12');
});

describe('ritmo de una meta', () => {
  it('un aporte reciente cuenta como un mes', () => {
    const v = verMeta(meta, [aporte('2026-12-29', 25_000)], '2026-12-30');
    expect(v).toMatchObject({ ahorrado: 25_000, ritmo: 25_000, mesesRestantes: 3 });
  });
  it('sin aportes recientes no promete fecha', () => {
    expect(verMeta(meta, [aporte('2026-01-01', 25_000)], '2026-12-30')).toMatchObject({ ritmo: 0, mesesRestantes: null });
  });
  it('dice cuánto separar para llegar a la fecha', () => {
    expect(verMeta({ ...meta, limite: '2027-02-28' }, [], '2026-12-30').necesario).toBe(50_000);
    expect(verMeta({ ...meta, limite: '2026-12-01' }, [], '2026-12-30').necesario).toBeNull();
  });
});

it('los niveles suben en 60, 180 y 360', () => expect([0, 59, 60, 180, 359, 360].map((x) => nivelDe(x).nivel)).toEqual([1, 1, 2, 3, 3, 4]));
