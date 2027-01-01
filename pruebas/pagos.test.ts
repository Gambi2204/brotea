import { expect, it } from 'vitest';
import type { CuentaVista, Movimiento } from '../src/compartido/dominio';
import { PLAN_VACIO, calcular, fechaDe, proximoCobro, reconocer, sugerir, type Fijos, type PagoFijo } from '../src/compartido/pagos';

const cuenta = (id: string, actual: number, tipo: CuentaVista['tipo'] = 'debito') => ({ id, actual, tipo }) as CuentaVista;
const pago = (x: Partial<PagoFijo> = {}): PagoFijo => ({ id: 'p', nombre: 'Luz', centimos: 9000, dia: 5, categoria: null, cuenta: null, tarjeta: null, clave: 'luz', creado: '2026-01-01T12:00:00Z', ...x });
const mov = (fecha: string, centimos: number, clave = 'luz', x: Partial<Movimiento> = {}) =>
  ({ id: fecha + clave, sentido: 'sale', fecha, centimos, clave, detalle: clave, categoria: 'servicios', cuenta: null, destino: null, ...x }) as Movimiento;
const fijos = (x: Partial<Fijos> = {}, diasCobro: number[] = [15]): Fijos => ({ plan: { ...PLAN_VACIO, diasCobro }, pagos: [], pagados: [], sugerencias: [], ...x });

it('ubica los días en meses cortos y encuentra el próximo cobro', () => {
  expect([fechaDe('2027-02', 31), fechaDe('2028-02', 30), fechaDe('2026-12', 31)]).toEqual(['2027-02-28', '2028-02-29', '2026-12-31']);
  expect(proximoCobro([15], '2026-12-31')).toBe('2027-01-15');
  expect(proximoCobro([15, 31], '2027-02-15')).toBe('2027-02-28');
  expect(proximoCobro([15], '2027-01-15')).toBe('2027-02-15');
  expect(proximoCobro([], '2026-12-31')).toBe('2027-01-01');
});

it('reparte lo que queda entre los días que faltan, sin lo que vence antes de cobrar', () => {
  const x = calcular(fijos({ pagos: [pago(), pago({ id: 'q', dia: 20, centimos: 5000, creado: '2027-01-01T12:00:00Z' })] }), [cuenta('a', 100_000), cuenta('t', -50_000, 'credito')], 30_000, '2027-01-01');
  expect(x).toMatchObject({ cobro: '2027-01-15', dias: 14, tienes: 100_000, faltan: 9000, metas: 0, libre: 91_000, porDia: 6500 });
  expect([x.antes.map((c) => c.fecha), x.despues.map((c) => c.fecha)]).toEqual([['2027-01-05'], ['2027-01-20']]);
});

it('lo ahorrado o invertido no cuenta para gastar', () => {
  const lemon = { ...cuenta('l', 50_000), ahorro: true };
  expect(calcular(fijos(), [cuenta('a', 10_000), lemon], 0, '2027-01-01').tienes).toBe(10_000);
});

it('lo que vence el mismo día del cobro también se descuenta', () => {
  expect(calcular(fijos({ pagos: [pago({ dia: 15 })] }), [cuenta('a', 10_000)], 0, '2027-01-02').faltan).toBe(9000);
});

it('aparta las metas si están en las mismas cuentas y avisa cuando no alcanza', () => {
  const f = fijos({ pagos: [pago()] }); f.plan = { ...f.plan, apartarMetas: true };
  expect(calcular(f, [cuenta('a', 10_000)], 5000, '2027-01-01')).toMatchObject({ metas: 5000, libre: -4000, porDia: 0 });
});

it('de la tarjeta cuenta la deuda o la cuota, nunca más de lo que se debe', () => {
  const con = (centimos: number | null, deuda: number) => calcular(fijos({ pagos: [pago({ centimos, tarjeta: 't', clave: '' })] }), [cuenta('a', 200_000), cuenta('t', -deuda, 'credito')], 0, '2027-01-01').faltan;
  expect([con(null, 140_000), con(20_000, 140_000), con(20_000, 5000), con(null, 0), con(null, -100)]).toEqual([140_000, 20_000, 5000, 0, 0]);
});

it('lo que se carga a una tarjeta se muestra pero no se descuenta', () => {
  const x = calcular(fijos({ pagos: [pago({ cuenta: 't' })] }), [cuenta('a', 10_000), cuenta('t', 0, 'credito')], 0, '2027-01-01');
  expect([x.faltan, x.antes[0]!.conTarjeta]).toEqual([0, true]);
});

it('un pago recién agregado no nace vencido; uno que venció hace poco sigue pendiente', () => {
  const en = (creado: string, hoy: string) => calcular(fijos({ pagos: [pago({ creado })] }), [], 0, hoy).antes.map((c) => c.fecha);
  expect(en('2027-01-08T15:00:00Z', '2027-01-08')).toEqual([]);
  expect(en('2026-01-01T15:00:00Z', '2027-01-08')).toEqual(['2027-01-05']);
});

it('reconoce el pago por el comercio, aunque cambie el monto o se adelante de mes', () => {
  const p = pago({ dia: 1 });
  const pagados = reconocer([p], [], [mov('2026-12-29', 9700)], '2026-12-31');
  expect(pagados).toEqual([{ pago: 'p', mes: '2027-01', fecha: '2026-12-29', centimos: 9700, marcado: false }]);
  expect(calcular(fijos({ pagos: [p], pagados }), [cuenta('a', 100)], 0, '2026-12-31')).toMatchObject({ faltan: 0, despues: [{ fecha: '2027-02-01' }] });
  expect(reconocer([pago({ tarjeta: 't', clave: '' })], [], [mov('2026-12-04', 100, 'x', { categoria: 'propia', destino: 't' })], '2026-12-31')).toHaveLength(1);
});

it('sugiere solo lo que se repite una vez al mes con monto y día parecidos', () => {
  const ms = [mov('2026-11-04', 4490, 'spotify'), mov('2026-12-04', 4490, 'spotify'),
    mov('2026-11-06', 5000, 'plaza vea'), mov('2026-12-06', 5000, 'plaza vea'), mov('2026-12-20', 5000, 'plaza vea'),
    mov('2026-11-02', 1000, 'tambo'), mov('2026-12-02', 3000, 'tambo'), mov('2026-11-03', 2000, 'cine'), mov('2026-12-25', 2000, 'cine'),
    mov('2026-09-05', 9000), mov('2026-10-05', 9000)];
  expect(sugerir(ms, [], [], '2026-12-31')).toMatchObject([{ clave: 'spotify', dia: 4, centimos: 4490 }]);
  expect(sugerir(ms, [], ['spotify'], '2026-12-31')).toEqual([]);
  expect(sugerir(ms, [pago({ clave: 'spotify' })], [], '2026-12-31')).toEqual([]);
});
