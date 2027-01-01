import type { Leido } from './avisos';
import { DIAS_RETENCION, PROPIA, diasEntre, hoyEnLima, type Automatico, type Cuenta, type CuentaVista, type Movimiento } from './dominio';

export const BANCOS = ['BCP', 'BBVA', 'Interbank', 'Scotiabank', 'BanBif', 'Pichincha', 'Banco de la Nación', 'Mibanco', 'Falabella', 'Ripley', 'Caja Arequipa', 'Caja Huancayo', 'Yape', 'Sip', 'Ligo', 'Prex', 'Lemon'];
/** Bancos y apps cuyos avisos se leen del correo. */
export const CON_AVISOS = ['Yape', 'BCP', 'BBVA', 'Lemon'];

const igual = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
export const nombreDeBanco = (t: string) => BANCOS.find((b) => igual(b, t)) ?? t;

/** El saldo inicial ya incluye todo lo anterior a él: solo suman los movimientos que vinieron después. */
function posterior(m: Movimiento, c: { desde: string }): boolean {
  const dia = hoyEnLima(new Date(c.desde));
  return m.fecha > dia || (m.fecha === dia && m.creado > c.desde);
}

/** Si los dos movimientos pueden ser la salida y la llegada del mismo pase entre cuentas propias. */
const esElOtroLado = (m: Movimiento, o: Movimiento) => o.sentido !== m.sentido && o.centimos === m.centimos
  && Math.abs(diasEntre(o.fecha, m.fecha)) <= DIAS_RETENCION && (!o.destino || o.destino === m.cuenta);

/** Llegó dinero de otra cuenta propia y no se sabe de cuál, así que a esa no se le descontó. */
export const faltaOrigen = (m: Movimiento, movimientos: Movimiento[]) => m.sentido === 'entra' && m.categoria === PROPIA && Boolean(m.cuenta) && !m.destino
  && m.aviso !== 'bcp-wardadito' && !movimientos.some((o) => o.categoria === PROPIA && o.cuenta && o.cuenta !== m.cuenta && esElOtroLado(m, o));

/** Céntimos que hay ahora. En una tarjeta de crédito, negativo es deuda. */
export function saldoActual(c: Cuenta, movimientos: Movimiento[]): number {
  const cuentan = movimientos.filter((m) => posterior(m, c));
  let total = c.saldo;
  for (const m of cuentan) if (m.cuenta === c.id) total += m.sentido === 'entra' ? m.centimos : -m.centimos;
  // Un pase entre cuentas puede avisarse al salir y al llegar: si el otro aviso ya se contó, no se mueve otra vez.
  const avisados = cuentan.filter((m) => m.cuenta === c.id && m.categoria === PROPIA);
  for (const m of cuentan) if (m.destino === c.id) {
    const i = avisados.findIndex((o) => esElOtroLado(m, o));
    if (i >= 0) avisados.splice(i, 1); else total += m.sentido === 'sale' ? m.centimos : -m.centimos;
  }
  return total;
}

/** Las compras y los yapeos dejan vuelto; las transferencias, los pases entre cuentas propias y los ajustes de saldo, no. */
const dejaVuelto = (m: Movimiento) => m.sentido === 'sale' && (m.aviso === 'bcp-consumo'
  || (m.categoria !== PROPIA && m.aviso !== 'bcp-transferencia' && !(m.aviso === null && !m.clave && m.detalle.startsWith('Diferencia en '))));
const vueltoDe = (centimos: number, a: number) => (a - (centimos % a)) % a;

/** Lo que un ahorro automático guardó desde ese momento. El cargo de hoy ya se cuenta. */
function guardado(r: Automatico, desde: string, movimientos: Movimiento[], hoy: string): number {
  const corte = { desde: desde > r.inicio ? desde : r.inicio };
  const dias = Math.max(0, diasEntre(hoyEnLima(new Date(corte.desde)), hoy));
  const vueltos = r.vuelto ? movimientos.filter((m) => m.cuenta === r.cuenta && dejaVuelto(m) && posterior(m, corte)).reduce((s, m) => s + vueltoDe(m.centimos, r.vuelto!), 0) : 0;
  return dias * (r.diario ?? 0) + vueltos;
}

/** Todas las cuentas con lo que hay ahora, incluido lo que se guarda solo. */
export function conSaldo(cuentas: Cuenta[], movimientos: Movimiento[], hoy: string): CuentaVista[] {
  return cuentas.map((c) => {
    const entra = c.automatico ? guardado(c.automatico, c.desde, movimientos, hoy) : 0;
    const sale = cuentas.reduce((s, o) => s + (o.automatico?.cuenta === c.id ? guardado(o.automatico, c.desde, movimientos, hoy) : 0), 0);
    return { ...c, actual: saldoActual(c, movimientos) + entra - sale };
  });
}

/** De qué cuenta es un aviso. null si hay más de una posible: se le pregunta a la persona. */
export function ubicar(l: Leido, cuentas: Cuenta[]): { cuenta: string | null; destino: string | null } {
  const unica = (cs: Cuenta[]) => (cs.length === 1 ? cs[0]! : null);
  const conYape = cuentas.find((c) => c.yape) ?? unica(cuentas.filter((c) => c.banco === 'Yape'));
  const delBanco = cuentas.filter((c) => c.banco === l.origen);
  const porDigitos = (t: string | null) => (t ? unica(delBanco.filter((c) => c.terminaciones.includes(t))) : null);
  const debitos = delBanco.filter((c) => c.tipo === 'debito'), ahorro = debitos.filter((c) => c.ahorro);
  // Si hay una cuenta de uso diario y otra de ahorro en el mismo banco, los avisos son de la primera.
  const debito = ahorro.length < debitos.length ? debitos.filter((c) => !c.ahorro) : debitos;
  // El retiro de un wardadito sale del ahorro y entra a la cuenta de siempre.
  const diaria = unica(debito) ?? debito.find((c) => c.yape);
  if (l.aviso === 'bcp-wardadito' && debito !== debitos && unica(ahorro) && diaria) return { cuenta: ahorro[0]!.id, destino: diaria.id };
  const conTarjeta = l.aviso === 'bbva-consumo' || l.aviso === 'bbva-qr' || l.aviso === 'app-consumo';

  const cuenta = l.origen === 'Yape' ? conYape
    : porDigitos(l.terminacion) ?? unica(conTarjeta ? delBanco.filter((c) => !ahorro.includes(c) || debito === debitos) : debito) ?? (l.aviso === 'bcp-yapeo-recibido' ? debito.find((c) => c.yape) ?? null : null);
  const destino = !l.propia || l.sentido === 'entra' ? null
    : porDigitos(l.haciaTerminacion) ?? (l.aviso === 'bbva-tarjeta' ? unica(delBanco.filter((c) => c.tipo === 'credito')) : l.haciaYape ? conYape
      : l.haciaBanco ? unica(cuentas.filter((c) => c.tipo === 'debito' && !c.ahorro && c.banco.toLowerCase() === l.haciaBanco!.toLowerCase())) : null);
  return { cuenta: cuenta?.id ?? null, destino: destino && destino.id !== cuenta?.id ? destino.id : null };
}
