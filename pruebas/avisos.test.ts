import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';
import { ubicar } from '../src/compartido/cuentas';
import type { Cuenta } from '../src/compartido/dominio';
import { REMITENTES, comparar, leerAviso, mismaPersona, nombrar, type Leido } from '../src/compartido/avisos';

// Todos los nombres, montos y números son inventados.
const YO = 'Ana María Quispe Rojas';
const RECIBIDO = Date.parse('2026-12-24T15:00:00Z');
const leer = (de: string, cuerpo: string, recibido = RECIBIDO) => leerAviso({ id: 'x', de, asunto: '', cuerpo, recibido }, YO);
const YAPE = 'YAPE Notificaciones <notificaciones@yape.pe>', BCP = 'notificaciones@notificacionesbcp.com.pe', BBVA = 'BBVA <procesos@bbva.com.pe>', LEMON = 'Lemon <notificaciones@lemoncash.com.ar>';

describe('avisos', () => {
  const casos: [string, string, string, Partial<Leido>][] = [
    ['yapeo', YAPE, '*¡Acabas de yapear exitosamente!*\n\n*Monto de yapeo**\n\nS/ 1,450.00\n\nYapero ANA MARIA QUISPE R. Tu número de celular XXXXXXXXX000 Fecha y Hora de la operación 23 diciembre 2026 - 02:44 p. m. Nombre del Beneficiario ROSA FLORES T. Nº de operación 1000001',
      { aviso: 'yape-yapeo', centimos: 145000, fecha: '2026-12-23', detalle: 'Rosa Flores T.', propia: false }],
    ['servicio nuevo', YAPE, 'Hola, ANA ¡Tu pago fue realizado! Monto pagado S/ 41.37 Yapero(a) ANA Fecha y hora 23 Dic, 2026 - 09:01 am Nº de operación Yape 1 Detalle del servicio Empresa Bitel Servicio Postpago',
      { aviso: 'yape-servicio', centimos: 4137, fecha: '2026-12-23', detalle: 'Bitel' }],
    ['servicio antiguo', YAPE, '¡Tu servicio fue yapeado con éxito! Monto total S/ 16.43 Fecha y hora: 24 Dic, 2026 - 02:35 pm Empresa: PagoEfectivo\n\nServicio: PagoEfectivo Soles',
      { centimos: 1643, detalle: 'PagoEfectivo', fecha: '2026-12-24' }],
    ['pago en comercio', YAPE, '¡Tu pago en PEDIDOS YA\n fue exitoso! Monto total S/27.31 Fecha y hora: 23 diciembre 2026 - 09:03 p. m.', { centimos: 2731, detalle: 'Pedidos Ya' }],
    ['consumo BCP', BCP, '| Realizaste un consumo de *S/ 19.37* con tu *Tarjeta de Débito BCP* en *IZI*BODEGA ROSITA*0000001.* | Fecha y hora | *24 de diciembre de 2026 - 02:29 PM* |\n| Empresa | *IZI*BODEGA ROSITA*0000001* |\n| Número de operación | *1* |',
      { aviso: 'bcp-consumo', centimos: 1937, fecha: '2026-12-24', detalle: 'Bodega Rosita' }],
    ['consumo BCP por plin propio', BCP, 'Realizaste un consumo de S/ 16.21 con tu Tarjeta Fecha y hora 24 de diciembre de 2026 - 02:29 PM Empresa PLIN-ANA MARIA QUISP Número de operación 1', { detalle: 'Ana Maria Quisp', propia: true }],
    ['yapeo recibido', BCP, 'Recibiste un *yapeo de S/ 23.47* de Luis Mamani. Fecha y hora | *24 de diciembre de 2026 - 09:51 AM* | Enviado por | *Luis Mamani Soto* | | *¿No reconoces', { sentido: 'entra', centimos: 2347, detalle: 'Luis Mamani Soto', propia: false }],
    ['wardadito', BCP, 'Realizaste un retiro de S/ 50.00 en tu wardadito Viaje . Fecha y hora 24 de diciembre de 2026 - 11:05:19 Origen Wardadito Viaje Destino AHOR.', { sentido: 'entra', propia: true, detalle: 'Retiro de Wardadito Viaje' }],
    ['transferencia BCP', BCP, 'Realizaste una transferencia de *S/ 1,234.00* desde tu *Clasica.* Operación realizada *Transferencia a terceros BCP* Fecha y hora *23 de Diciembre de 2026 - 11:39 AM* Enviado a *Mamani Luis A.*\n**** 0000 Enviado a **\n**** 0000 Número de operación *1*',
      { centimos: 123400, detalle: 'Mamani Luis A.', fecha: '2026-12-23', propia: false }],
    ['transferencia propia en dólares', BCP, 'Realizaste una transferencia de $ 52.00 desde tu Cuenta digital. Tipo de cambio S/ 3.5000 Total cobrado al tipo de cambio S/ 182.00 Operación realizada Transferencia entre mis cuentas Fecha y hora 23 de Noviembre de 2026', { centimos: 18200, propia: true, aproximado: false }],
    ['transferencia en dólares', BCP, 'Realizaste una transferencia de $ 120.00 desde tu Clasica. Enviado a | *Luis Mamani S.* **** 0000 | Número de operación', { centimos: 47400, aproximado: true, detalle: 'Luis Mamani S.' }],
    ['plineo', BBVA, '| Plineaste S/ 53.00 a Luis J Mamani S | |\n| Detalles de tu plineo | Fecha y hora: | 24 de diciembre, 2026 00:21 |', { aviso: 'bbva-plin', centimos: 5300, detalle: 'Luis J Mamani S', propia: false }],
    ['plineo sin decimales a mi yape', BBVA, 'Plineaste S/ 20 a Ana M Quispe R Detalles de tu plineo Destino: Yape', { centimos: 2000, propia: true, fecha: '2026-12-24' }],
    ['consumo BBVA', BBVA, 'Has realizado el siguiente consumo: | Comercio: TAMBO CENTRO-C9 | | Monto: 9.43 | Moneda: PEN | Fecha: 24/12/2026 | Hora: 08:12:46', { centimos: 943, detalle: 'Tambo Centro-C9', aproximado: false }],
    ['consumo BBVA en dólares', BBVA, 'Has realizado el siguiente consumo: Comercio: STEAMGAMES.COM 00000000 Monto: 10.00 Moneda: USD Fecha: 24/12/2026', { centimos: 3950, detalle: 'Steamgames', aproximado: true }],
    ['QR', BBVA, 'Has realizado con éxito la operación: Pagar con QR Importe pagado S/ 9.43 [](#) Fecha de la operación 24 de diciembre, 2026 Comercio TAMBO CENTRO-C9 Forma de pago VISA', { aviso: 'bbva-qr', centimos: 943, detalle: 'Tambo Centro-C9' }],
    ['servicio BBVA', BBVA, 'Has realizado con éxito la operación: Pagar servicio Importe pagado S/ 13.00------- | Importe cargado | S/ 13.00 | Fecha y hora de la operación 23 diciembre, 2026 11:34 Nombre de servicio PLIN METROP Descripción', { centimos: 1300, detalle: 'Metrop' }],
    ['tarjeta', BBVA, 'Has realizado con éxito la operación: Pagar tarjetas propias Importe transferido US$ 11.00 Importe cargado S/ 44.00 Tipo de cambio US$ 4.0000', { centimos: 4400, propia: true, aproximado: false }],
    ['envío de Lemon', LEMON, '| *Realizaste un envío de soles* | Ana Maria Quispe Rojas, ¡realizaste un envío exitoso de S/ 1,006.5000!: | A continuación, los detalles de la operación: | *Datos del destinatario: * |\n\n* Nombre: LUIS SOTO MENDOZA\n* N° de teléfono: +51000000000\n* CCI: 00000000000000000000\n* Entidad: BCP\n* Mensaje:\n| *Otros detalles: * | * ID de la operación: 0',
      { aviso: 'lemon-envio', origen: 'Lemon', sentido: 'sale', centimos: 100650, detalle: 'Luis Soto Mendoza', propia: false, fecha: '2026-12-24' }],
    ['envío de Lemon a mi BCP', LEMON, '¡realizaste un envío exitoso de S/ 7.1900!: Datos del destinatario: Nombre: ANA MARIA QUISPE ROJAS CCI: 0 Entidad: BCP Mensaje: Otros detalles: ID de la operación: 0', { centimos: 719, propia: true, haciaBanco: 'BCP' }],
    ['recibido en Lemon', LEMON, 'Ana Maria Quispe Rojas, ¡recibiste S/ 83.8000!: A continuación, los detalles de la operación: Datos de origen: Nombre: LUIS SOTO MENDOZA CCI: 0 Entidad: BBVA Mensaje: N/A', { aviso: 'lemon-recibido', sentido: 'entra', centimos: 8380, detalle: 'Luis Soto Mendoza', propia: false }],
    ['venta en Lemon', LEMON, '¡Vendiste Crypto! *Ana*, ¡Vendiste exitosamente *WLD*! Te dejamos los detalles de la operación: | *Monto:* | *$1.5 WLD = 4.3271 PEN* | *Fecha* | Jueves, 24 diciembre, 2026. 10:00:00 | *Comisión: * | PEN 0.0195', { sentido: 'entra', centimos: 433, detalle: 'Venta de WLD', fecha: '2026-12-24' }],
  ];
  it.each(casos)('%s', (_, de, cuerpo, esperado) => expect(leer(de, cuerpo)).toMatchObject(esperado));

  it('ignora lo que no es un movimiento y otros remitentes', () => {
    expect(leer(BBVA, 'Tu compra ha sido rechazada. Has realizado el siguiente consumo: Comercio Google One Monto 17.77')).toBe('ignorado');
    expect(leer(YAPE, 'El crédito que solicitaste ya se encuentra disponible. Monto solicitado S/ 777.00')).toBe('ignorado');
    expect(leer(LEMON, '¡Recibiste WLD! Monto 1,5 WLD Fecha Jueves, 24 diciembre, 2026 ID de la operacion 0')).toBe('ignorado');
    expect(leer('notificaciones@yape.pe <otro@malo.com>', casos[0]![2])).toBe('ignorado');
  });
  it('un envío de Lemon a mi cuenta del BCP llega a esa cuenta', () => {
    const c = (id: string, banco: string, x = {}) => ({ id, banco, tipo: 'debito', terminaciones: [], yape: false, ahorro: false, ...x }) as unknown as Cuenta;
    const l = leer(LEMON, '¡realizaste un envío exitoso de S/ 7.0000!: Datos del destinatario: Nombre: ANA MARIA QUISPE ROJAS CCI: 0 Entidad: BCP Mensaje:') as Leido;
    expect(ubicar(l, [c('l', 'Lemon'), c('b', 'BCP'), c('w', 'BCP', { ahorro: true })])).toEqual({ cuenta: 'l', destino: 'b' });
  });
  it('avisa si no reconoce una operación', () => expect(leer(BBVA, 'Operación nueva Importe S/ 5.00 Número de operación 1')).toBe('desconocido'));
  it('una fecha rara cede ante la de llegada', () => expect(leer(BBVA, 'Plineaste S/ 20 a Luis Soto Detalles de tu plineo Fecha y hora: 24 de diciembre, 2036')).toMatchObject({ fecha: '2026-12-24' }));
  it('de noche usa la fecha de Lima', () => expect(leer(BBVA, 'Plineaste S/ 20 a Luis Soto Detalles de tu plineo', Date.parse('2026-12-25T03:00:00Z'))).toMatchObject({ fecha: '2026-12-24' }));
});

it('reconoce nombres abreviados sin confundir a la familia', () => {
  expect(mismaPersona('Ana M Quispe R', YO)).toBe(true);
  expect(mismaPersona('Ana Quispe', YO)).toBe(true);
  for (const otro of ['Rosa Quispe', 'Ana M Torres R', 'Ana', 'Ana R', '']) expect(mismaPersona(otro, YO)).toBe(false);
});
it('limpia nombres de comercio', () => {
  expect(['DLC*WWW.NETFLIX.COM', 'WL *STEAM PURCHASE', 'OPENPAY*BAZAR LOS PINOS', 'Google One', 'PLINIO SAC', 'MP HOGAR'].map(nombrar))
    .toEqual(['Netflix', 'Steam Purchase', 'Bazar Los Pinos', 'Google One', 'Plinio Sac', 'Hogar']);
});
it('dos pagos iguales del mismo formato son dos pagos', () => {
  const m = { detalle: 'x', sentido: 'sale' as const, centimos: 1500, fecha: '2026-12-24', origen: 'Yape', clave: 'x', categoria: null, aviso: 'yape-servicio', creado: '2026-12-24T10:00:00Z' };
  expect(comparar(m, { ...m, creado: '2026-12-24T10:03:00Z' })).toBeNull();
  expect(comparar(m, { ...m, aviso: 'bcp-consumo', origen: 'BCP' })).toBe('quizas');
  expect(comparar(m, { ...m, aviso: 'bcp-consumo', origen: 'BCP', creado: '2026-12-24T12:00:00Z' })).toBeNull();
});

describe('script de Gmail', () => {
  const b64 = (t: string) => Buffer.from(t).toString('base64url');
  const correrlo = (codigo = 200) => {
    const correos = [
      { id: 'c', internalDate: '3000', de: BBVA, asunto: 'Constancia de operación transferencia PLIN', html: '<style>x{}</style><p>Plineaste S/&nbsp;5 a Pe&ntilde;a</p>' },
      { id: 'b', internalDate: '2000', de: BCP, asunto: 'Envío Automático - Constancia de Envío de OTP - BCP', html: '000000' },
      { id: 'e', internalDate: '2500', de: 'notificaciones@lemoncash.com.ar', asunto: 'Inicia sesión en Lemon - 24/12/2026', html: 'enlace' },
      { id: 'd', internalDate: '2400', de: 'notificaciones@lemoncash.com.ar', asunto: 'Enviaste S/ 5 💸', html: 'Lemon' },
      { id: 'a', internalDate: '1000', de: 'procesos@bbva.com.pe <x@malo.com>', asunto: 'consumo', html: 'x' },
    ];
    const enviados: any[] = [], memoria: Record<string, string> = {}, tareas: string[] = [];
    const entorno: any = {
      console, LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) },
      PropertiesService: { getScriptProperties: () => ({ getProperty: (k: string) => memoria[k] ?? null, setProperty: (k: string, v: string) => { memoria[k] = v; } }) },
      ScriptApp: { getProjectTriggers: () => [], newTrigger: (f: string) => ({ timeBased: () => ({ everyMinutes: () => ({ create: () => tareas.push(f) }) }) }) },
      Utilities: { base64DecodeWebSafe: (t: string) => Buffer.from(t, 'base64url'), newBlob: (d: Buffer) => ({ getDataAsString: () => Buffer.from(d).toString('utf8') }) },
      Gmail: { Users: { Messages: {
        list: () => ({ messages: correos.map(({ id }) => ({ id })) }),
        get: (_: string, id: string) => { const m = correos.find((x) => x.id === id)!; return { id, internalDate: m.internalDate, payload: {
          mimeType: 'multipart/alternative', headers: [{ name: 'From', value: m.de }, { name: 'Subject', value: m.asunto }], parts: [{ mimeType: 'text/html', body: { data: b64(m.html) } }] } }; },
      } } },
      UrlFetchApp: { fetch: (_: string, o: any) => {
        const { avisos } = JSON.parse(o.payload); enviados.push(...avisos);
        return { getResponseCode: () => codigo, getContentText: () => JSON.stringify({ resultados: avisos.map((x: any) => ({ id: x.id, resultado: 'nuevo' })) }) };
      } },
    };
    vm.runInNewContext(`${readFileSync('correo/Codigo.gs', 'utf8')}\nthis.conectar = conectar; this.R = REMITENTES;`, entorno);
    return { entorno, enviados, memoria, tareas };
  };
  it('envía solo movimientos, nunca códigos de seguridad', () => {
    const x = correrlo();
    x.entorno.conectar();
    expect(x.enviados).toEqual([{ id: 'd', de: 'notificaciones@lemoncash.com.ar', asunto: 'Enviaste S/ 5 💸', cuerpo: 'Lemon', recibido: 2400 }, { id: 'c', de: BBVA, asunto: 'Constancia de operación transferencia PLIN', cuerpo: 'Plineaste S/ 5 a Peña', recibido: 3000 }]);
    expect(x.memoria.DESDE).toBe('3000');
    expect(x.tareas).toEqual(['revisar']);
    expect([...x.entorno.R]).toEqual(Object.keys(REMITENTES));
  });
  it('si falla el envío no avanza, para reintentar', () => {
    const x = correrlo(500);
    expect(() => x.entorno.conectar()).toThrow(/500/);
    expect(x.memoria.DESDE).not.toBe('3000');
  });
});

describe('cuenta de cada aviso', () => {
  const cuenta = (id: string, banco: string, tipo: Cuenta['tipo'] = 'debito', mas: Partial<Cuenta> = {}): Cuenta =>
    ({ id, banco, nombre: id, tipo, saldo: 0, linea: null, terminaciones: [], yape: false, ahorro: false, automatico: null, desde: '', creado: '', ...mas });
  const mias = [cuenta('bcp', 'BCP', 'debito', { yape: true }), cuenta('bbva', 'BBVA', 'debito', { terminaciones: ['0001'] }), cuenta('credito', 'BBVA', 'credito', { terminaciones: ['0002'] })];
  const donde = (de: string, texto: string, cuentas = mias) => ubicar(leer(de, texto) as Leido, cuentas);
  const consumo = (t: string) => `Has realizado el siguiente consumo: Comercio: TAMBO Monto: 9.43 Moneda: PEN Fecha: 24/12/2026 Este se cargará a tu tarjeta terminada en *${t} Si no hiciste`;

  it('Yape sale de la cuenta que la persona le asoció', () => {
    const yapeo = 'Acabas de yapear Monto de yapeo S/ 5 Yapero ANA Tu número de celular X Nombre del Beneficiario ROSA FLORES T. Nº de operación 1';
    expect(donde(YAPE, yapeo)).toEqual({ cuenta: 'bcp', destino: null });
    expect(donde(YAPE, yapeo, [cuenta('scotia', 'Scotiabank', 'debito', { yape: true })]).cuenta).toBe('scotia');
    expect(donde(YAPE, yapeo, [cuenta('suelta', 'Yape')]).cuenta).toBe('suelta');
  });
  it('distingue débito de crédito por los 4 dígitos y, si no los conoce, no adivina', () => {
    expect(donde(BBVA, consumo('0001')).cuenta).toBe('bbva');
    expect(donde(BBVA, consumo('0002')).cuenta).toBe('credito');
    expect(donde(BBVA, consumo('0009')).cuenta).toBeNull();
    expect(leer(BBVA, consumo('0009'))).toMatchObject({ terminacion: '0009' });
  });
  it('un plineo nunca sale de la tarjeta de crédito, y a mi Yape llega a su cuenta', () => {
    expect(donde(BBVA, 'Plineaste S/ 20 a Ana M Quispe R Detalles de tu plineo Destino: Yape')).toEqual({ cuenta: 'bbva', destino: 'bcp' });
    expect(donde(BBVA, 'Plineaste S/ 20 a Luis Soto Detalles de tu plineo Destino: Yape')).toEqual({ cuenta: 'bbva', destino: null });
  });
  it('pagar la tarjeta pasa del débito al crédito', () =>
    expect(donde(BBVA, 'Has realizado con éxito la operación: Pagar tarjetas propias Importe cargado S/ 44.00 Cuenta de origen • 0001 Número de tarjeta • 0002 Recuerda')).toEqual({ cuenta: 'bbva', destino: 'credito' }));
  it('con un ahorro en el mismo banco, los avisos siguen siendo de la cuenta diaria y el retiro pasa de uno a otra', () => {
    const conAhorro = [...mias, cuenta('warda', 'BCP', 'debito', { ahorro: true })];
    const retiro = 'Realizaste un retiro de S/ 50.00 en tu wardadito Viaje . Fecha y hora 24 de diciembre de 2026 - 11:05:19 Origen Wardadito Viaje Destino AHOR.';
    expect(donde(BCP, 'Recibiste un yapeo de S/ 5.00 Enviado por LUIS SOTO Número de operación 1', conAhorro).cuenta).toBe('bcp');
    expect(donde(BCP, retiro, conAhorro)).toEqual({ cuenta: 'warda', destino: 'bcp' });
    expect(donde(BCP, retiro)).toEqual({ cuenta: 'bcp', destino: null });
  });
  it('entre mis cuentas del mismo banco usa las dos terminaciones', () => {
    const dos = [cuenta('a', 'BCP', 'debito', { terminaciones: ['0003'] }), cuenta('b', 'BCP', 'debito', { terminaciones: ['0004'] })];
    expect(donde(BCP, 'Realizaste una transferencia de S/ 10.00 desde tu Cuenta digital. Operación realizada Transferencia entre mis cuentas Enviado a **** 0004 Desde Cuenta digital **** 0003 Enviado a Cuenta digital **** 0004', dos)).toEqual({ cuenta: 'a', destino: 'b' });
  });
  it('lee la terminación de la tarjeta de débito BCP', () =>
    expect(leer(BCP, 'Realizaste un consumo de S/ 9.00 con tu Tarjeta Número de Tarjeta de Débito *************0005* Empresa TAMBO Número de operación 1')).toMatchObject({ terminacion: '0005' }));
});
