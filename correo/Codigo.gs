/**
 * Brotea: envía a tu cuenta los avisos de Yape, BCP, BBVA y Lemon que llegan a este Gmail.
 * Solo lee: no puede borrar, mover ni responder correos.
 * Ejecuta "conectar" una vez. Para apagarlo, ejecuta "desconectar".
 */
const DIRECCION = '__DIRECCION__';
const CLAVE = '__CLAVE__';
const DIAS_ATRAS = 30;

const REMITENTES = ['notificaciones@yape.pe', 'notificaciones@notificacionesbcp.com.pe', 'procesos@bbva.com.pe', 'notificaciones@lemoncash.com.ar'];
// Los códigos de seguridad y los estados de cuenta nunca salen de tu correo.
const PRIVADO = /otp|clave|c[oó]digo|validaci[oó]n|contrase|estado de cuenta|informaci[oó]n de tu cr[eé]dito|adeudo|afiliaci|actualiza|inicia(?:r)? sesi[oó]n|dispositivo/i;
const MOVIMIENTO = /consumo|yape|plin|transf|pago|retiro|wardadito|(?:enviaste|recibiste) S\/|vendiste exitosamente/i;

function conectar() {
  desconectar();
  PropertiesService.getScriptProperties().setProperty('DESDE', String(Date.now() - DIAS_ATRAS * 86400000));
  revisar();
  ScriptApp.newTrigger('revisar').timeBased().everyMinutes(5).create();
}

function desconectar() {
  ScriptApp.getProjectTriggers().forEach((t) => ScriptApp.deleteTrigger(t));
}

function revisar() {
  const candado = LockService.getScriptLock();
  if (!candado.tryLock(1000)) return;
  try {
    const memoria = PropertiesService.getScriptProperties();
    const inicio = Date.now();
    // Una hora de margen por si un correo tarda en llegar. Brotea descarta los que ya recibió.
    const desde = Number(memoria.getProperty('DESDE') || inicio) - 3600000;
    const ids = buscar_(desde);
    for (let i = 0; i < ids.length; i += 20) {
      if (Date.now() - inicio > 240000) return; // lo que falte se envía en la próxima vuelta
      const correos = ids.slice(i, i + 20).map((id) => Gmail.Users.Messages.get('me', id, { format: 'full' }));
      const avisos = correos.map(preparar_).filter(Boolean);
      if (avisos.length) enviar_(avisos);
      memoria.setProperty('DESDE', String(correos[correos.length - 1].internalDate));
    }
  } finally {
    candado.releaseLock();
  }
}

/** Del más antiguo al más reciente, para no saltarse ninguno si se corta a la mitad. */
function buscar_(desde) {
  const ids = [];
  let pagina;
  do {
    const r = Gmail.Users.Messages.list('me', {
      q: 'from:(' + REMITENTES.join(' OR ') + ') after:' + Math.floor(desde / 1000), maxResults: 200, pageToken: pagina,
    });
    (r.messages || []).forEach((m) => ids.push(m.id));
    pagina = r.nextPageToken;
  } while (pagina);
  return ids.reverse();
}

function preparar_(m) {
  const cabecera = (n) => (m.payload.headers.find((h) => h.name.toLowerCase() === n) || {}).value || '';
  const de = cabecera('from'), asunto = cabecera('subject');
  const direccion = (de.match(/<([^<>]+)>\s*$/) || [null, de])[1].trim().toLowerCase();
  if (REMITENTES.indexOf(direccion) < 0 || PRIVADO.test(asunto) || !MOVIMIENTO.test(asunto)) return null;
  const html = parte_(m.payload, 'text/html');
  const cuerpo = (html ? sinEtiquetas_(html) : parte_(m.payload, 'text/plain')).replace(/\s+/g, ' ').trim().slice(0, 2000);
  return { id: m.id, de: de.slice(0, 320), asunto: asunto.slice(0, 400), cuerpo: cuerpo, recibido: Number(m.internalDate) };
}

function parte_(p, tipo) {
  if (p.mimeType === tipo && p.body && p.body.data) {
    const datos = typeof p.body.data === 'string' ? Utilities.base64DecodeWebSafe(p.body.data) : p.body.data;
    return Utilities.newBlob(datos).getDataAsString('UTF-8');
  }
  return (p.parts || []).reduce((texto, x) => texto || parte_(x, tipo), '');
}

function sinEtiquetas_(html) {
  const letras = { nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', aacute: 'á', eacute: 'é', iacute: 'í', oacute: 'ó', uacute: 'ú', ntilde: 'ñ',
    Aacute: 'Á', Eacute: 'É', Iacute: 'Í', Oacute: 'Ó', Uacute: 'Ú', Ntilde: 'Ñ', iexcl: '¡', iquest: '¿', ordm: 'º', deg: '°', bull: '•' };
  return html
    .replace(/<!--[\s\S]*?-->/g, ' ').replace(/<(style|script|head|title)\b[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' ')
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16))).replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&(\w+);/g, (todo, n) => letras[n] || todo);
}

function enviar_(avisos) {
  const r = UrlFetchApp.fetch(DIRECCION, {
    method: 'post', contentType: 'application/json', headers: { Authorization: 'Bearer ' + CLAVE },
    payload: JSON.stringify({ avisos: avisos }), muteHttpExceptions: true,
  });
  if (r.getResponseCode() !== 200) throw new Error('Brotea respondió ' + r.getResponseCode() + ': ' + r.getContentText().slice(0, 200));
  JSON.parse(r.getContentText()).resultados.forEach((x) => {
    if (x.resultado === 'desconocido') console.log('No se reconoció: ' + avisos.find((a) => a.id === x.id).asunto);
  });
}
