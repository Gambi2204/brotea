import { readFileSync, readdirSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { getPlatformProxy } from 'wrangler';
import { comparar, type Leido } from '../src/compartido/avisos';
import { leerNotificacion } from '../src/compartido/notificaciones';
import { sha256 } from '../src/servidor/sesion';
import app from '../src/servidor/worker';

// Todos los nombres y montos son inventados.
const YO = 'Ana María Quispe Rojas';
const leer = (de: string, cuerpo: string) => leerNotificacion({ id: 'x', de, asunto: '', cuerpo, recibido: Date.parse('2026-12-24T15:00:00Z') }, YO);

describe('notificaciones', () => {
  const casos: [string, string, string, Partial<Leido>][] = [
    ['yapeo recibido', 'Yape', 'Confirmación de Pago Yape! Luis Soto M. te envió un pago por S/ 12.5. El cód. de seguridad es: 000', { aviso: 'app-recibido', origen: 'Yape', sentido: 'entra', centimos: 1250, detalle: 'Luis Soto M.' }],
    ['yapeo sin código', 'com.bcp.innovacxion.yapeapp', 'Confirmación de Pago Yape! LUIS SOTO te envió un pago por S/ 9', { origen: 'Yape', centimos: 900, detalle: 'Luis Soto' }],
    ['plin recibido', 'BBVA', '¡Te plinearon! Recibiste S/ 1,350.00 de Luis Soto con PLIN', { origen: 'BBVA', sentido: 'entra', centimos: 135000, detalle: 'Luis Soto' }],
    ['de mí', 'BBVA', 'Recibiste un plin de S/ 7 de Ana M Quispe R.', { propia: true, centimos: 700 }],
    ['abono sin nombre', 'BBVA', 'Se abonó en tu cuenta S/ 2,000.00', { sentido: 'entra', centimos: 200000, detalle: '' }],
    ['consumo', 'Banca Móvil BCP', 'Realizaste un consumo de S/ 8.40 en BODEGA ROSITA con tu tarjeta terminada en 0001', { aviso: 'app-consumo', sentido: 'sale', centimos: 840, detalle: 'Bodega Rosita', terminacion: '0001' }],
    ['Lemon', 'Lemon Cash', 'Recibiste S/ 45 🙌 LUIS SOTO MENDOZA te envió dinero. Ya lo puedes encontrar en tu cuenta.', { aviso: 'app-recibido', origen: 'Lemon', sentido: 'entra', centimos: 4500, detalle: 'Luis Soto Mendoza', propia: false }],
    ['Lemon, de mí y con más decimales', 'com.applemoncash', 'Recibiste S/ 1,045.5000 🙌 ANA MARIA QUISPE ROJAS te envió dinero.', { origen: 'Lemon', centimos: 104550, propia: true }],
    ['compra con cashback', 'Lemon Cash', 'Pagaste S/ 18.50 en BODEGA ROSITA. Ganaste cashback en Bitcoin', { origen: 'Lemon', sentido: 'sale', centimos: 1850, detalle: 'Bodega Rosita' }],
    ['plineaste', 'Interbank', 'Plineaste S/ 5.00 a Rosa Flores', { origen: 'Interbank', sentido: 'sale', detalle: 'Rosa Flores' }],
  ];
  it.each(casos)('%s', (_, de, t, esperado) => expect(leer(de, t)).toMatchObject(esperado));
  it('no anota promociones, rechazos, cobros ni otras apps', () => {
    for (const t of ['Gana hasta S/ 100 pagando con tu tarjeta', 'Tienes un préstamo de S/ 5,000 listo', 'Tu compra de S/ 20.00 en TAMBO fue rechazada', 'Luis te solicita un pago de S/ 4', 'Tu clave es 0000']) expect(leer('BBVA', t)).toBe('ignorado');
    expect(leer('Lemon Cash', 'Cashback de S/ 20 en tu próxima compra')).toBe('ignorado');
    expect(leer('WhatsApp', 'Luis te envió un pago por S/ 9')).toBe('ignorado');
    expect(leer('BBVA', 'Movimiento por S/ 9.00')).toBe('desconocido');
  });
  it('une la notificación con su correo', () => {
    const m = (x = {}) => ({ detalle: 'Luis Soto', clave: 'luis soto', sentido: 'entra' as const, centimos: 900, fecha: '2026-12-24', origen: 'Yape', categoria: null, aviso: 'app-recibido', creado: '2026-12-24T15:00:00Z', ...x });
    const correo = m({ aviso: 'bcp-yapeo-recibido', origen: 'BCP', detalle: 'Luis Soto Mendoza', clave: 'luis soto mendoza', creado: '2026-12-24T15:20:00Z' });
    expect(comparar(correo, m())).toBe('mismo');
    expect(comparar(m(), correo)).toBe('mismo');
    expect(comparar(correo, m({ detalle: 'Rosa Flores', clave: 'rosa flores' }))).toBe('quizas');
    expect(comparar(correo, m({ origen: 'BBVA' }))).toBeNull();
    expect(comparar(m({ creado: '2026-12-24T15:05:00Z' }), m())).toBeNull();
    expect(comparar({ ...correo, categoria: 'propia' } as never, m({ categoria: 'propia' }) as never)).toBe('mismo');
  });
});

describe('desde el celular', () => {
  let bd: D1Database, cerrar: () => Promise<void>;
  const CLAVE = 'c'.repeat(43);
  beforeAll(async () => {
    const p = await getPlatformProxy<{ BD: D1Database }>({ persist: false });
    bd = p.env.BD; cerrar = p.dispose;
    for (const f of readdirSync('migraciones').sort())
      for (const t of readFileSync(`migraciones/${f}`, 'utf8').replace(/--.*$/gm, '').split(';').map((x) => x.trim()).filter(Boolean)) await bd.prepare(t).run();
    await bd.prepare("INSERT INTO usuario VALUES ('u', 'g', 'c', 'Ana Quispe', 'x')").run();
    await bd.prepare("INSERT INTO telefono (usuario_id, huella, creado) VALUES ('u', ?, 'x')").bind(await sha256(CLAVE)).run();
  });
  afterAll(async () => { vi.useRealTimers(); await cerrar(); });
  const enviar = async (texto: string, clave = CLAVE) => {
    const r = await app.request('https://brotea.prueba/entrada/notificaciones', { method: 'POST', body: texto, headers: { Authorization: `Bearer ${clave}` } }, { BD: bd });
    return { estado: r.status, ...await r.json() as { resultado?: string } };
  };
  it('lo que me envío a Lemon entra a esa cuenta, marcada como ahorro, sin contar como ingreso', async () => {
    await bd.prepare("INSERT INTO cuenta (id, usuario_id, nombre, banco, tipo, saldo, terminaciones, yape, desde, creado, ahorro) VALUES ('lem', 'u', 'Lemon', 'Lemon', 'debito', 0, '[]', 0, '2026-01-01', 'x', 1)").run();
    expect((await enviar('Lemon Cash\nRecibiste S/ 45 🙌\nANA MARIA QUISPE te envió dinero. Ya lo puedes encontrar en tu cuenta.')).resultado).toBe('nuevo');
    expect(await bd.prepare("SELECT sentido, centimos, categoria, cuenta FROM movimiento WHERE cuenta = 'lem'").first()).toEqual({ sentido: 'entra', centimos: 4500, categoria: 'propia', cuenta: 'lem' });
    await bd.prepare('DELETE FROM movimiento').run();
  });
  it('anota una vez, aunque Android la repita, y no guarda el texto', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: Date.parse('2026-12-24T15:00:10Z') });
    const t = 'Yape\nConfirmación de Pago\nYape! Luis Soto te envió un pago por S/ 9. El cód. de seguridad es: 000';
    expect((await enviar(t, 'x'.repeat(43))).estado).toBe(401);
    expect(await enviar(t)).toEqual({ estado: 200, resultado: 'nuevo' });
    vi.setSystemTime(Date.parse('2026-12-24T15:01:05Z'));
    expect((await enviar(t)).resultado).toBe('visto');
    vi.setSystemTime(Date.parse('2026-12-24T18:00:00Z'));
    expect((await enviar(t)).resultado).toBe('nuevo');
    expect((await enviar('BBVA\nAviso\nMovimiento por S/ 9.00')).resultado).toBe('desconocido');
    expect(await bd.prepare('SELECT resultado FROM telefono').first('resultado')).toBe('desconocido');
    expect((await bd.prepare('SELECT detalle FROM movimiento').all()).results).toEqual([{ detalle: 'Luis Soto' }, { detalle: 'Luis Soto' }]);
  });
});
