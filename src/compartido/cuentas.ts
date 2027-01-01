import type { Leido } from './avisos';
import { PROPIA, diasEntre, hoyEnLima, type Cuenta, type Movimiento } from './dominio';

export const BANCOS = ['BCP', 'BBVA', 'Interbank', 'Scotiabank', 'BanBif', 'Pichincha', 'Banco de la Nación', 'Mibanco', 'Falabella', 'Ripley', 'Caja Arequipa', 'Caja Huancayo', 'Yape', 'Sip', 'Ligo', 'Prex', 'Lemon'];
/** Bancos y apps cuyos avisos se leen del correo. */
export const CON_AVISOS = ['Yape', 'BCP', 'BBVA'];

const igual = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
export const nombreDeBanco = (t: string) => BANCOS.find((b) => igual(b, t)) ?? t;

/** El saldo inicial ya incluye todo lo anterior a él: solo suman los movimientos que vinieron después. */
function posterior(m: Movimiento, c: Cuenta): boolean {
  const dia = hoyEnLima(new Date(c.desde));
  return m.fecha > dia || (m.fecha === dia && m.creado > c.desde);
}

/** Céntimos que hay ahora. En una tarjeta de crédito, negativo es deuda. */
export function saldoActual(c: Cuenta, movimientos: Movimiento[]): number {
  const cuentan = movimientos.filter((m) => posterior(m, c));
  let total = c.saldo;
  for (const m of cuentan) if (m.cuenta === c.id) total += m.sentido === 'entra' ? m.centimos : -m.centimos;
  // Un pase entre cuentas puede avisarse al salir y al llegar: si ya se contó la llegada, no se suma otra vez.
  const llegadas = cuentan.filter((m) => m.cuenta === c.id && m.sentido === 'entra' && m.categoria === PROPIA);
  for (const m of cuentan) if (m.destino === c.id) {
    const i = llegadas.findIndex((l) => l.centimos === m.centimos && Math.abs(diasEntre(l.fecha, m.fecha)) <= 1);
    if (i >= 0) llegadas.splice(i, 1); else total += m.centimos;
  }
  return total;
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
    : porDigitos(l.haciaTerminacion) ?? (l.aviso === 'bbva-tarjeta' ? unica(delBanco.filter((c) => c.tipo === 'credito')) : l.haciaYape ? conYape : null);
  return { cuenta: cuenta?.id ?? null, destino: destino && destino.id !== cuenta?.id ? destino.id : null };
}
