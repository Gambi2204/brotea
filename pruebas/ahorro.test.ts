import { expect, it } from 'vitest';
import { conSaldo } from '../src/compartido/cuentas';
import { calcular, PLAN_VACIO } from '../src/compartido/pagos';
import type { Cuenta, Movimiento } from '../src/compartido/dominio';
import { mezclar } from '../src/web/sinConexion';

const T = '2027-01-01T15:00:00Z';
const cuenta = (id: string, saldo: number, x: Partial<Cuenta> = {}): Cuenta =>
  ({ id, nombre: id, banco: 'BCP', tipo: 'debito', saldo, linea: null, terminaciones: [], yape: false, ahorro: false, automatico: null, desde: T, creado: T, ...x });
const warda = (x: Partial<Cuenta> = {}) => cuenta('warda', 5000, { ahorro: true, automatico: { cuenta: 'bcp', diario: 100, vuelto: 100, inicio: T }, ...x });
const mov = (centimos: number, x: Partial<Movimiento> = {}): Movimiento => ({ id: String(centimos), sentido: 'sale', centimos, fecha: '2027-01-02', detalle: 'Tambo', clave: 'tambo', categoria: 'comida',
  origen: 'BCP', creado: '2027-01-02T15:00:00Z', aviso: 'bcp-consumo', doble: null, cuenta: 'bcp', destino: null, terminacion: null, ...x });
const ver = (cs: Cuenta[], ms: Movimiento[], hoy: string) => conSaldo(cs, ms, hoy).map((c) => c.actual);

it('guarda un sol al día desde el día siguiente, sin crear ni perder dinero', () => {
  expect(ver([cuenta('bcp', 20_000), warda()], [], '2027-01-01')).toEqual([20_000, 5000]);
  expect(ver([cuenta('bcp', 20_000), warda()], [], '2027-01-04')).toEqual([19_700, 5300]);
});

it('guarda el vuelto de cada gasto; un monto exacto no deja vuelto', () => {
  expect(ver([cuenta('bcp', 20_000), warda()], [mov(350), mov(500)], '2027-01-02')).toEqual([20_000 - 850 - 50 - 100, 5150]);
});

it('no redondea ingresos, transferencias, pases propios, ajustes, otras cuentas ni lo anterior a la regla', () => {
  const ms = [mov(351, { sentido: 'entra' }), mov(352, { aviso: 'bcp-transferencia' }), mov(353, { aviso: null, categoria: 'propia' }), mov(354, { aviso: null, clave: '', detalle: 'Diferencia en BCP' }),
    mov(355, { cuenta: 'bbva' }), mov(356, { fecha: '2026-12-31' })];
  expect(ver([cuenta('bcp', 0), warda()], ms, '2027-01-02')[1]).toBe(5100);
  expect(ver([cuenta('bcp', 0), warda()], [mov(350, { aviso: 'yape-yapeo' }), mov(450, { aviso: null })], '2027-01-02')[1]).toBe(5200);
});

it('corregir el saldo de una cuenta no altera lo que ya se descontó en la otra', () => {
  expect(ver([cuenta('bcp', 20_000), warda({ saldo: 5320, desde: '2027-01-04T15:00:00Z' })], [], '2027-01-06')).toEqual([19_500, 5520]);
});

it('el retiro vuelve a la cuenta sin dejar vuelto', () =>
  expect(ver([cuenta('bcp', 1000), warda()], [mov(1050, { cuenta: 'warda', destino: 'bcp', categoria: 'propia', aviso: 'bcp-wardadito' })], '2027-01-02')).toEqual([1950, 4050]));

it('sin conexión suma el vuelto de lo nuevo y no repite lo diario', () => {
  const cuentas = conSaldo([cuenta('bcp', 20_000), warda()], [], '2027-01-04');
  const e = { hoy: '2027-01-04', mes: '2027-01', movimientos: [], pendientes: [], cuentas, resumen: {} } as never;
  const r = mezclar(e, [{ movimiento: mov(350, { fecha: '2027-01-04', aviso: null }) }]);
  expect(r.cuentas.map((c) => c.actual)).toEqual([19_300, 5350]);
  expect(r.cuentas[1]!.automatico!.diario).toBe(100);
});

it('el gasto por día aparta lo que se guardará hasta el cobro', () => {
  const f = { plan: { ...PLAN_VACIO, diasCobro: [11] }, pagos: [], pagados: [], sugerencias: [] };
  expect(calcular(f, conSaldo([cuenta('bcp', 20_000), warda()], [], '2027-01-01'), 0, '2027-01-01')).toMatchObject({ tienes: 20_000, automatico: 1000, libre: 19_000, porDia: 1900 });
});
