import { limpiar, mismaPersona, nombrar, type Correo, type Lectura } from './avisos';
import { hoyEnLima, type Sentido } from './dominio';

/** El orden importa: el paquete de Yape también dice "bcp". */
const APPS: [RegExp, string][] = [
  [/yape/i, 'Yape'], [/bcp/i, 'BCP'], [/bbva/i, 'BBVA'], [/interbank/i, 'Interbank'], [/scotia/i, 'Scotiabank'],
  [/banbif/i, 'BanBif'], [/pichincha/i, 'Pichincha'], [/\bsip\b/i, 'Sip'], [/ligo/i, 'Ligo'], [/lemon/i, 'Lemon'],
];
const SOLES = String.raw`S\/\.? ?(\d[\d,]*(?:\.\d{1,2})?)`;
const NOMBRE = String.raw`(.+?)(?=\.(?: |$)|,| (?:con|desde|el|por|usando|v[ií]a|terminad[ao]) | Tu | El c[oó]d|$)`;
const PROMO = /hasta S\/|\bgana\b|sorteo|pr[eé]stamo|cr[eé]dito (?:pre)?aprobado|solicita|descuento|promoci|te prestamos|rechazad|no se pudo|denegad|solicitud de|te (?:pide|solicita|cobr[oó])/i;

/** Lemon puede nombrar el cashback en una compra real: solo es promoción si no dice cuánto se pagó. */
const PAGADO = new RegExp(String.raw`(?:pagaste|consumo de|compra (?:aprobada|exitosa|realizada))(?=[ ,:])[^.]*?${SOLES}`, 'i');

/** [formato, sentido, patrón, posición del monto, posición del nombre] */
const FORMAS: [string, Sentido, RegExp, number, number][] = [
  // Lemon pone el monto en el título y el nombre en el texto.
  ['app-recibido', 'entra', new RegExp(String.raw`Recibiste ${SOLES}0* [^\p{L}\d]*([\p{L}][^.!:]+?) te envi[oó] dinero`, 'iu'), 1, 2],
  ['app-recibido', 'entra', new RegExp(String.raw`(?:Yape! ?)?([^!:]+?) te (?:envi[oó]|yape[oó]|pline[oó]|transfiri[oó])(?=[ ,:])[^.]*? ?${SOLES}`, 'i'), 2, 1],
  ['app-recibido', 'entra', new RegExp(String.raw`Recibiste\b[^.]*?${SOLES}(?: (?:de parte )?de ${NOMBRE})?`, 'i'), 1, 2],
  ['app-recibido', 'entra', new RegExp(String.raw`(?:te abonaron|te depositaron|se abon[oó]|abono (?:recibido )?(?:de|por)|dep[oó]sito (?:recibido )?(?:de|por))(?=[ ,:])[^.]*?${SOLES}(?: de ${NOMBRE})?`, 'i'), 1, 2],
  ['app-consumo', 'sale', new RegExp(String.raw`(?:consumo|compra)(?=[ ,:])[^.]*?${SOLES}(?:[^.]*? en ${NOMBRE})?`, 'i'), 1, 2],
  ['app-envio', 'sale', new RegExp(String.raw`(?:yapeaste|plineaste|pagaste|enviaste|transferiste|realizaste un[ao]? (?:pago|yapeo|plineo|transferencia))(?=[ ,:])[^.]*?${SOLES}(?: (?:a|en) ${NOMBRE})?`, 'i'), 1, 2],
];

/** "de" es la app; "cuerpo", el título y el texto de la notificación. */
export function leerNotificacion(c: Correo, titular: string): Lectura {
  const origen = APPS.find(([r]) => r.test(c.de))?.[1];
  const t = limpiar(c.cuerpo);
  if (!origen || PROMO.test(t) || (/cashback/i.test(t) && !PAGADO.test(t))) return 'ignorado';
  for (const [aviso, sentido, patron, iMonto, iNombre] of FORMAS) {
    const m = patron.exec(t);
    if (!m) continue;
    const centimos = Math.round(Number(m[iMonto]!.replace(/,/g, '')) * 100);
    if (!(centimos > 0)) return 'desconocido';
    const nombre = (m[iNombre] ?? '').replace(/^Confirmaci[oó]n de Pago /i, '').trim();
    return {
      aviso, origen, sentido, centimos, fecha: hoyEnLima(new Date(c.recibido)), detalle: nombre && nombrar(nombre),
      propia: mismaPersona(nombre, titular), aproximado: false,
      terminacion: /terminad[ao] en \D{0,3}(\d{4})\b/i.exec(t)?.[1] ?? null, haciaTerminacion: null, haciaYape: false,
    };
  }
  return new RegExp(SOLES).test(t) ? 'desconocido' : 'ignorado';
}
