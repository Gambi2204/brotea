import { DIAS_RETENCION, PROPIA, diasEntre, fechaValida, hoyEnLima, type Sentido } from './dominio';

/** Lee los avisos de Yape, BCP, BBVA y Lemon. Solo reglas fijas: ningún correo se envía a otro servicio. */
export interface Correo { id: string; de: string; asunto: string; cuerpo: string; recibido: number }
export interface Leido {
  aviso: string; origen: string; sentido: Sentido; centimos: number; fecha: string; detalle: string;
  propia: boolean;
  /** Vino en dólares y se convirtió con un cambio de referencia. */
  aproximado: boolean;
  /** Últimos 4 dígitos de la cuenta o tarjeta usada, y de la cuenta propia que recibe. */
  terminacion: string | null; haciaTerminacion: string | null;
  haciaYape: boolean;
  /** Banco de la cuenta que recibe, si el aviso lo dice. */
  haciaBanco?: string;
}
export type Lectura = Leido | 'ignorado' | 'desconocido';

/** Solo para que un consumo en dólares no se pierda; la persona corrige el monto al clasificarlo. */
export const CAMBIO_REFERENCIA = 3.95;

export const REMITENTES: Record<string, string> = {
  'notificaciones@yape.pe': 'Yape',
  'notificaciones@notificacionesbcp.com.pe': 'BCP',
  'procesos@bbva.com.pe': 'BBVA',
  'notificaciones@lemoncash.com.ar': 'Lemon',
};

const plano = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '');

export const limpiar = (t: string) => t
  .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/\(?\s*https?:\/\/\S+\s*\)?/g, ' ')
  .replace(/[*|#]|-{3,}/g, ' ').replace(/[\u200b-\u200d\ufeff]/g, '').replace(/\s+/g, ' ').trim();

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'set', 'oct', 'nov', 'dic'];
function leerFecha(texto: string, recibido: number): string {
  const llegada = hoyEnLima(new Date(recibido));
  const desde = texto.slice(Math.max(0, texto.search(/Fecha/i)));
  const n = /(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(desde);
  const l = /(\d{1,2}) (?:de )?([a-záéíóú]{3,})\.?,? (?:de )?(\d{4})/i.exec(desde);
  let f = '';
  if (l) {
    const mes = MESES.indexOf(l[2]!.slice(0, 3).toLowerCase().replace('sep', 'set')) + 1;
    f = `${l[3]}-${String(mes).padStart(2, '0')}-${l[1]!.padStart(2, '0')}`;
  } else if (n) f = `${n[3]}-${n[2]!.padStart(2, '0')}-${n[1]!.padStart(2, '0')}`;
  // Una fecha rara (futura o muy lejos de la llegada) vale menos que la llegada misma.
  return fechaValida(f) && f <= llegada && Date.parse(llegada) - Date.parse(f) <= 5 * 86_400_000 ? f : llegada;
}

const MONTO = String.raw`(S\/\.?|US\$|\$) ?(\d[\d,]*(?:\.\d{1,2})?)`;
const aCentimos = (t: string) => Math.round(Number(t.replace(/,/g, '')) * 100);
function montoTras(texto: string, etiqueta: string): { centimos: number; aproximado: boolean } | null {
  const m = new RegExp(`${etiqueta}:? ?${MONTO}`, 'i').exec(texto);
  return m && convertir(aCentimos(m[2]!), !m[1]!.toUpperCase().startsWith('S'));
}
const convertir = (c: number, dolares: boolean) => ({ centimos: dolares ? Math.round(c * CAMBIO_REFERENCIA) : c, aproximado: dolares });
const entre = (texto: string, antes: string, despues: string) => new RegExp(`${antes}:? ?(.+?) ?(?:${despues})`, 'i').exec(texto)?.[1]?.trim() ?? '';

/** "IZI*BODEGA ROSITA*0000001" -> "Bodega Rosita" */
export function nombrar(crudo: string): string {
  const t = crudo
    .replace(/^(?:(?:PLIN-|IZI|OPENPAY|DLC|WL|EBN|CULQI|NIUBIZ|PAYU|MP)(?: ?\*| (?=\S)|(?<=-)) ?)+/i, '')
    .replace(/[* ]\d{6,}$/, '').replace(/^www\./i, '').replace(/\.com$/i, '')
    .replace(/\*/g, ' ').replace(/\s+/g, ' ').trim();
  const s = t || crudo.trim();
  return (s === s.toUpperCase() ? s.toLowerCase().replace(/(^|[\s.\-&(])(\p{L})/gu, (_, a: string, b: string) => a + b.toUpperCase()) : s).slice(0, 120);
}

/** Los bancos abrevian: "Ana M Quispe R" y "ANA MARIA QUISPE ROJAS" son la misma persona. */
export function mismaPersona(a: string, b: string): boolean {
  const partes = (t: string) => plano(t).toLowerCase().replace(/[^a-z\s]/g, ' ').split(/\s+/).filter(Boolean);
  let [corto, largo] = [partes(a), partes(b)];
  if (corto.length > largo.length) [corto, largo] = [largo, corto];
  if (corto.length < 2 || corto[0] !== largo[0]) return false;
  let i = 1, seguro = false;
  for (const c of corto.slice(1)) {
    while (i < largo.length && !(largo[i]!.startsWith(c) || c.startsWith(largo[i]!))) i++;
    if (i === largo.length) return false;
    if (Math.min(c.length, largo[i]!.length) >= 4) seguro = true;
    i++;
  }
  return seguro;
}

export function leerAviso(c: Correo, titular: string): Lectura {
  const direccion = (/<([^<>]+)>\s*$/.exec(c.de)?.[1] ?? c.de).trim().toLowerCase();
  const origen = Object.hasOwn(REMITENTES, direccion) ? REMITENTES[direccion]! : null;
  if (!origen) return 'ignorado';
  const t = limpiar(c.cuerpo);
  if (/ha sido rechazada/i.test(t)) return 'ignorado';

  const digitos = (etiqueta: string) => new RegExp(`${etiqueta}\\D{0,30}(\\d{4})\\b`).exec(t)?.[1] ?? null;
  const armar = (aviso: string, monto: ReturnType<typeof montoTras>, crudo: string, mas: Partial<Leido> = {}): Lectura => {
    if (!monto || !(monto.centimos > 0) || !crudo) return 'desconocido';
    return { aviso, origen, sentido: 'sale', fecha: leerFecha(t, c.recibido), detalle: nombrar(crudo), propia: false, terminacion: null, haciaTerminacion: null, haciaYape: false, ...monto, ...mas };
  };

  if (origen === 'Yape') {
    if (/Acabas de yapear/i.test(t)) {
      const para = entre(t, 'Nombre del Beneficiario', 'N\\S{1,2} de operaci');
      const yo = entre(t, 'Yapero(?:\\(a\\))?', 'Tu n[uú]mero');
      return armar('yape-yapeo', montoTras(t, 'Monto de yapeo'), para, { propia: mismaPersona(para, yo) });
    }
    if (/Tu pago fue realizado|Tu servicio fue yapeado/i.test(t))
      return armar('yape-servicio', montoTras(t, 'Monto (?:pagado|total)'), entre(t, 'Empresa', 'Servicio'));
    const comercio = /Tu pago en (.+?) fue exitoso/i.exec(t)?.[1];
    if (comercio) return armar('yape-pago', montoTras(t, 'Monto total'), comercio);
  }

  if (origen === 'BCP') {
    if (/Realizaste un consumo de/i.test(t)) {
      // Se lee del texto original porque limpiar() quita los asteriscos de "IZI*COMERCIO".
      const comercio = entre(t, 'Empresa', 'N[uú]mero de operaci|¿No reconoces');
      return armar('bcp-consumo', montoTras(t, 'Realizaste un consumo de'), comercio, { terminacion: digitos('N[uú]mero de Tarjeta de D[eé]bito'), propia: /^PLIN-/i.test(comercio) && mismaPersona(comercio.slice(5), titular) });
    }
    if (/Recibiste un yapeo de/i.test(t)) {
      const quien = entre(t, 'Enviado por', '¿No reconoces|N[uú]mero de operaci');
      return armar('bcp-yapeo-recibido', montoTras(t, 'Recibiste un yapeo de'), quien, { sentido: 'entra', propia: mismaPersona(quien, titular) });
    }
    if (/Realizaste un retiro de .{3,30} en tu wardadito/i.test(t))
      return armar('bcp-wardadito', montoTras(t, 'Realizaste un retiro de'), `Retiro de ${entre(t, 'Origen', 'Destino') || 'Wardadito'}`, { sentido: 'entra', propia: true });
    if (/Realizaste una transferencia de/i.test(t)) {
      const monto = montoTras(t, 'Total cobrado al tipo de cambio') ?? montoTras(t, 'Realizaste una transferencia de');
      if (/Transferencia entre mis cuentas/i.test(t)) return armar('bcp-propia', monto, 'Entre mis cuentas', { propia: true, terminacion: digitos('Desde'), haciaTerminacion: digitos('Enviado a') });
      const para = /Enviado a ([^\d]{3,}?) \d{3,4}\b/i.exec(t)?.[1]?.trim() ?? '';
      return armar('bcp-transferencia', monto, para, { terminacion: digitos('Desde'), propia: mismaPersona(para, titular) });
    }
  }

  if (origen === 'BBVA') {
    const plin = new RegExp(`Plineaste ${MONTO} a (.+?) Detalles de tu plineo`, 'i').exec(t);
    if (plin) return armar('bbva-plin', montoTras(t, 'Plineaste'), plin[3]!, { propia: mismaPersona(plin[3]!, titular), haciaYape: /Destino: ?Yape/i.test(t) });
    if (/Has realizado el siguiente consumo/i.test(t)) {
      const m = /Monto: ?([\d.,]+) Moneda: ?(\w{3})/i.exec(t);
      return armar('bbva-consumo', m && ['PEN', 'USD'].includes(m[2]!) ? convertir(aCentimos(m[1]!), m[2] === 'USD') : null, entre(t, 'Comercio', 'Monto:'), { terminacion: digitos('terminada en') });
    }
    const operacion = /realizado con [eé]xito la operaci[oó]n: ?(.{0,40})/i.exec(t)?.[1] ?? '';
    const cargado = montoTras(t, 'Importe cargado');
    if (/^Pagar con QR/i.test(operacion)) return armar('bbva-qr', montoTras(t, 'Importe pagado'), entre(t, 'Comercio', 'Forma de pago'), { terminacion: digitos('N[uú]mero de tarjeta') });
    if (/^Pagar servicio/i.test(operacion)) return armar('bbva-servicio', cargado, entre(t, 'Nombre de servicio', 'Descripci').replace(/^PLIN /i, ''), { terminacion: digitos('Cargo en cuenta') });
    if (/^Pagar tarjetas propias/i.test(operacion)) return armar('bbva-tarjeta', cargado, 'Pago de mi tarjeta', { propia: true, terminacion: digitos('Cuenta de origen'), haciaTerminacion: digitos('N[uú]mero de tarjeta') });
    if (/^Transferencia a cuentas propias/i.test(operacion)) return armar('bbva-propia', cargado, 'Entre mis cuentas', { propia: true, terminacion: digitos('Cuenta de origen'), haciaTerminacion: digitos('Cuenta de destino') });
  }

  if (origen === 'Lemon') {
    const nombre = (datos: string) => entre(t, `${datos}: ?Nombre`, 'N\\S{1,2} de tel[eé]fono|CCI|Entidad|Mensaje');
    if (/realizaste un env[ií]o exitoso de/i.test(t)) {
      const para = nombre('Datos del destinatario');
      return armar('lemon-envio', montoTras(t, 'realizaste un env[ií]o exitoso de'), para, { propia: mismaPersona(para, titular), haciaBanco: entre(t, 'Entidad', 'Mensaje|Otros detalles') });
    }
    if (/¡recibiste S\//i.test(t)) {
      const quien = nombre('Datos de origen');
      return armar('lemon-recibido', montoTras(t, '¡recibiste'), quien, { sentido: 'entra', propia: mismaPersona(quien, titular) });
    }
    // Lo que se recibe o se guarda en cripto no mueve soles; venderlo sí.
    const venta = /Vendiste exitosamente (\w{2,10})\b.*?= ?(\d[\d,]*(?:\.\d+)?) PEN/i.exec(t);
    if (venta) return armar('lemon-venta', convertir(aCentimos(venta[2]!), false), `Venta de ${venta[1]}`, { sentido: 'entra' });
  }
  return new RegExp(MONTO).test(t) && /(?:N[uú]mero de|ID de la) operaci/i.test(t) ? 'desconocido' : 'ignorado';
}

const CONOCIDOS: [RegExp, string][] = [
  [/netflix|spotify|google one|youtube|disney|hbo|max\.com|prime video|icloud|apple\.com|crunchyroll|chatgpt|openai|claude/, 'suscripciones'],
  [/pedidos ?ya|rappi|didi food|tambo|oxxo|plaza vea|tottus|metro\b(?!p)|wong|makro|vivanda|\bmass\b|kfc|bembos|mcdonald|starbucks|pizza|polleria|chifa|restaurant|cevicheria|bodega|panaderia/, 'comida'],
  [/uber|cabify|indrive|yango|didi|metrop|linea 1|corredor|repsol|primax|petroperu|\bpecsa\b/, 'transporte'],
  [/bitel|claro|movistar|entel|\bwin\b|sedapal|luz del sur|pluz|enel|calidda/, 'servicios'],
  [/steam|playstation|xbox|nintendo|cineplanet|cinemark|cinepolis|joinnus|teleticket/, 'salidas'],
  [/inkafarma|mifarma|botica|farmacia|clinica|dental/, 'salud'],
];
/** Primera suposición para comercios muy conocidos. Las reglas de la persona siempre mandan. */
export function adivinar(sentido: Sentido, detalle: string): string | null {
  if (sentido !== 'sale') return null;
  const t = plano(detalle).toLowerCase();
  return CONOCIDOS.find(([r]) => r.test(t))?.[1] ?? null;
}

interface Parecible { detalle: string; sentido: Sentido; centimos: number; fecha: string; origen: string; clave: string; categoria: string | null; aviso: string | null; creado: string }
/** Desde este monto se sospecha de un aviso atrasado por una retención. */
const GRANDE = 100_00;
const CERCA = 10 * 60_000, CERCA_APP = 30 * 60_000;
const deApp = (m: Parecible) => Boolean(m.aviso?.startsWith('app-'));
/** Un yapeo recibido lo notifica Yape y lo manda por correo el BCP. */
const mismoOrigen = (a: string, b: string) => a === b || [a, b].sort().join() === 'BCP,Yape';

/** 'mismo': dos correos del mismo pago. 'quizas': se le pregunta a la persona. */
export function comparar(nuevo: Parecible, otro: Parecible): 'mismo' | 'quizas' | null {
  if (nuevo.sentido !== otro.sentido || nuevo.centimos !== otro.centimos) return null;
  // La notificación llega al instante y el correo después: el nombre puede venir abreviado o faltar.
  if (otro.aviso !== null && deApp(nuevo) !== deApp(otro)) {
    if (!mismoOrigen(nuevo.origen, otro.origen) || Math.abs(Date.parse(nuevo.creado) - Date.parse(otro.creado)) > CERCA_APP) return null;
    return !nuevo.detalle || !otro.detalle || nuevo.clave === otro.clave || mismaPersona(nuevo.detalle, otro.detalle) ? 'mismo' : 'quizas';
  }
  if (nuevo.categoria === PROPIA || otro.categoria === PROPIA) return null;
  if (otro.aviso === null) {
    const atraso = diasEntre(otro.fecha, nuevo.fecha);
    return atraso === 0 || (nuevo.centimos >= GRANDE && atraso > 0 && atraso <= DIAS_RETENCION) ? 'quizas' : null;
  }
  // Dos avisos del mismo formato son dos pagos, aunque el monto y el comercio coincidan.
  if (nuevo.aviso === otro.aviso || Math.abs(Date.parse(nuevo.creado) - Date.parse(otro.creado)) > CERCA) return null;
  return nuevo.origen === otro.origen && nuevo.clave === otro.clave ? 'mismo' : 'quizas';
}
