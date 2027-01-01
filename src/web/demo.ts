import {
  claveDe, hoyEnLima, moverMes, sumarDias, type Aporte, type Cuenta, type Logro, type Meta, type Movimiento, type Planta, type Sentido, type TipoCuenta,
} from '../compartido/dominio';
import type { PagoFijo } from '../compartido/pagos';
import { crearApi } from '../servidor/api';
import { AlmacenMemoria, datosVacios, type Datos } from '../servidor/almacenMemoria';
import { importar } from '../servidor/importar';
import { TITULAR, avisosDeEjemplo } from './avisosEjemplo';
import type { Pedir } from './cliente';

const LLAVE = 'brotea-demo-4';

const CUENTA: Record<string, string> = { BCP: 'cta-bcp', Yape: 'cta-bcp', BBVA: 'cta-credito', Interbank: 'cta-interbank' };

function ejemplo(hoy: string): Datos {
  const d = datosVacios();
  const cuenta = (id: string, banco: string, nombre: string, tipo: TipoCuenta, soles: number, mas: Partial<Cuenta> = {}) => d.cuentas.push({
    id, banco, nombre, tipo, saldo: Math.round(soles * 100), linea: null, terminaciones: [], yape: false, ahorro: false, automatico: null, desde: new Date().toISOString(), creado: `2026-01-01T00:00:0${d.cuentas.length}Z`, ...mas,
  });
  cuenta('cta-bcp', 'BCP', 'BCP', 'debito', 1142.3, { yape: true });
  cuenta('cta-interbank', 'Interbank', 'Interbank', 'debito', 318.6);
  cuenta('cta-credito', 'BBVA', 'BBVA crédito', 'credito', -486.2, { linea: 200_000 });
  cuenta('cta-efectivo', '', 'Efectivo', 'efectivo', 65);
  let n = 0;
  const id = () => `ej-${++n}`;
  const mov = (fecha: string, sentido: Sentido, soles: number, detalle: string, categoria: string | null, origen: string) => {
    if (fecha <= hoy) d.movimientos.push({
      id: id(), sentido, centimos: Math.round(soles * 100), fecha, detalle, clave: claveDe(detalle), categoria, origen, creado: `${fecha}T12:00:00Z`, aviso: null, doble: null,
      cuenta: CUENTA[origen] ?? null, destino: null, terminacion: null,
    } satisfies Movimiento);
  };
  const mes = hoy.slice(0, 7);
  for (let i = 5; i >= 0; i--) {
    const m = moverMes(mes, -i);
    mov(`${m}-01`, 'entra', 1200, 'Sueldo', 'sueldo', 'BCP');
    mov(`${m}-15`, 'entra', 1200, 'Sueldo', 'sueldo', 'BCP');
    mov(`${m}-01`, 'sale', 650, 'Alquiler', 'casa', 'BCP');
    mov(`${m}-03`, 'sale', 89.9 + i, 'Luz del Sur', 'servicios', 'BCP');
    mov(`${m}-04`, 'sale', 44.9, 'Spotify', 'suscripciones', 'Interbank');
    mov(`${m}-06`, 'sale', 128.4 - i * 3, 'Plaza Vea', 'comida', 'BBVA');
    mov(`${m}-09`, 'sale', 60, 'Mamá', 'familia', 'Yape');
    mov(`${m}-12`, 'entra', 350 + i * 20, 'Página web', 'proyectos', 'Yape');
    mov(`${m}-15`, 'sale', 74.5 + i * 12, 'Cine y canchita', 'salidas', 'Interbank');
    mov(`${m}-19`, 'sale', 96.2 + i * 4, 'Plaza Vea', 'comida', 'BBVA');
  }
  mov(hoy, 'sale', 8.5, 'Tambo 1045', null, 'Yape');
  mov(sumarDias(hoy, -1), 'sale', 14.9, 'Uber', null, 'Interbank');
  mov(sumarDias(hoy, -2), 'sale', 12, 'Tambo 233', null, 'Yape');
  mov(sumarDias(hoy, -2), 'sale', 300, 'A mi cuenta de ahorros', null, 'BCP');
  mov(sumarDias(hoy, -3), 'entra', 45, 'Jorge P.', null, 'Yape');

  d.plan = { diasCobro: [15, 31], apartarMetas: false, descartados: [] };
  const pago = (nombre: string, soles: number | null, dia: number, mas: Partial<PagoFijo>) => d.pagos.push({
    id: id(), nombre, centimos: soles && Math.round(soles * 100), dia, categoria: null, cuenta: 'cta-bcp', tarjeta: null, clave: claveDe(nombre), creado: `${moverMes(mes, -3)}-01T12:00:00Z`, ...mas,
  });
  pago('Alquiler', 650, 1, { categoria: 'casa' });
  pago('Luz del Sur', 90, 3, { categoria: 'servicios' });
  pago('Internet', 79.9, Number(sumarDias(hoy, 6).slice(8)), { categoria: 'servicios', creado: `${hoy}T12:00:00Z` });
  pago('Pago de BBVA crédito', 150, Number(sumarDias(hoy, 11).slice(8)), { tarjeta: 'cta-credito', clave: '', creado: `${hoy}T12:00:00Z` });

  const meta = (nombre: string, objetivo: number, planta: Planta, limite: string | null, aportes: [number, number][]) => {
    const m: Meta = { id: id(), nombre, objetivo: objetivo * 100, planta, limite, creado: `${sumarDias(hoy, -270)}T12:00:${10 + d.metas.length}Z` };
    d.metas.push(m);
    for (const [dias, soles] of aportes) {
      const fecha = sumarDias(hoy, -dias);
      d.aportes.push({ id: id(), metaId: m.id, centimos: soles * 100, fecha, creado: `${fecha}T12:00:00Z` } satisfies Aporte);
    }
  };
  meta('Cena con mamá', 180, 'flor', sumarDias(hoy, 25), [[24, 60], [10, 80]]);
  meta('Teléfono', 1800, 'cactus', sumarDias(hoy, 150), [[95, 300], [62, 300], [31, 250], [5, 200]]);
  meta('Carro', 28000, 'arbol', null, [[260, 5900], [80, 500], [50, 500], [20, 500]]);
  meta('Inicial del depa', 60000, 'arbusto', null, [[260, 3000], [40, 300], [12, 300]]);

  const logro = (clave: string, texto: string, xp: number, dias: number) => d.logros.push({ clave, texto, xp, fecha: sumarDias(hoy, -dias) } satisfies Logro);
  logro('primero', 'Primer movimiento con categoría', 20, 180);
  logro('primera-meta', 'Primera meta sembrada', 20, 180);
  logro('veinticinco', '25 movimientos con categoría', 40, 90);
  const [cena, tel, carro] = d.metas as [Meta, Meta, Meta];
  logro(`meta:${tel.id}:0.1`, '«Teléfono» ya brotó', 20, 95);
  logro(`meta:${tel.id}:0.25`, '«Teléfono» llegó a la cuarta parte', 30, 62);
  logro(`meta:${carro.id}:0.1`, '«Carro» ya brotó', 20, 260);
  logro(`meta:${carro.id}:0.25`, '«Carro» llegó a la cuarta parte', 30, 20);
  logro(`meta:${cena.id}:0.1`, '«Cena con mamá» ya brotó', 20, 24);
  logro(`meta:${cena.id}:0.25`, '«Cena con mamá» llegó a la cuarta parte', 30, 24);
  logro(`meta:${cena.id}:0.5`, '«Cena con mamá» llegó a la mitad', 50, 10);
  logro(`meta:${cena.id}:0.75`, '«Cena con mamá» pasó las tres cuartas partes', 60, 10);
  logro(`meta:${tel.id}:0.5`, '«Teléfono» llegó a la mitad', 50, 5);
  return d;
}

const guardar = (d: Datos) => { try { localStorage.setItem(LLAVE, JSON.stringify(d)); } catch { /* sin almacenamiento: dura lo que dure la página */ } };
const guardado = (): Datos | null => { try { return JSON.parse(localStorage.getItem(LLAVE) ?? 'null'); } catch { return null; } };

/** La misma API del servidor, corriendo en el navegador. Nada sale del dispositivo. */
export function crearDemo(): { pedir: Pedir; reiniciar: () => void; traerCorreos: () => Promise<unknown> } {
  const almacen = new AlmacenMemoria(guardado() ?? ejemplo(hoyEnLima()), guardar);
  const api = crearApi({ hoy: hoyEnLima, persona: async () => ({ id: 'demo', nombre: 'Visitante', almacen }) });
  return {
    pedir: async (ruta, opciones) => api.request(ruta, opciones),
    traerCorreos: () => importar(almacen, avisosDeEjemplo(Date.now()), TITULAR),
    reiniciar: () => { almacen.datos = ejemplo(hoyEnLima()); guardar(almacen.datos); },
  };
}
