import { adivinar, comparar, leerAviso, type Correo, type Lectura } from '../compartido/avisos';
import { ubicar } from '../compartido/cuentas';
import { DIAS_RETENCION, PROPIA, claveDe, sumarDias, type Movimiento } from '../compartido/dominio';
import type { Almacen } from './almacen';

export type Resultado = 'nuevo' | 'visto' | 'repetido' | 'ignorado' | 'desconocido';

/** Convierte correos en movimientos. El texto del correo no se guarda. */
export async function importar(a: Almacen, correos: Correo[], titular: string, leer: (c: Correo, titular: string) => Lectura = leerAviso): Promise<{ id: string; resultado: Resultado }[]> {
  const [yaVistos, cuentas] = await Promise.all([a.correosVistos(correos.map((c) => c.id)), a.cuentas()]);
  const vistos = new Set(yaVistos);
  const resultados: { id: string; resultado: Resultado }[] = [];
  const leidos: { correo: string; movimiento: Movimiento }[] = [];

  for (const c of [...correos].sort((x, y) => x.recibido - y.recibido)) {
    if (vistos.has(c.id)) { resultados.push({ id: c.id, resultado: 'visto' }); continue; }
    vistos.add(c.id);
    const l = leer(c, titular);
    if (typeof l === 'string') { resultados.push({ id: c.id, resultado: l }); continue; }
    const sitio = ubicar(l, cuentas);
    leidos.push({ correo: c.id, movimiento: {
      // Con destino, el dinero sale de una cuenta propia hacia otra.
      id: crypto.randomUUID(), sentido: sitio.destino ? 'sale' : l.sentido, centimos: l.centimos, fecha: l.fecha,
      detalle: l.aproximado ? `${l.detalle} (en dólares, monto aproximado)` : l.detalle, clave: claveDe(l.detalle),
      // Un monto aproximado se deja pendiente para que la persona lo revise.
      categoria: l.propia ? PROPIA : l.aproximado ? null : adivinar(l.sentido, l.detalle),
      origen: l.origen, creado: new Date(c.recibido).toISOString(), aviso: l.aviso, doble: null,
      terminacion: l.terminacion, ...sitio,
    } });
  }

  const guardar: typeof leidos = [];
  if (leidos.length) {
    const fechas = leidos.map((x) => x.movimiento.fecha).sort();
    const [reglas, cercanos] = await Promise.all([a.reglas(), a.movimientosEntre(sumarDias(fechas[0]!, -DIAS_RETENCION), sumarDias(fechas.at(-1)!, 1))]);
    const regla = new Map(reglas.map((r) => [`${r.sentido}:${r.clave}`, r.categoria]));
    for (const { correo, movimiento: m } of leidos) {
      if (m.categoria !== PROPIA && !m.detalle.endsWith('aproximado)')) m.categoria = regla.get(`${m.sentido}:${m.clave}`) ?? m.categoria;
      const parecidos = cercanos.map((o) => ({ o, es: comparar(m, o) }));
      const mismo = parecidos.find((p) => p.es === 'mismo')?.o;
      if (mismo) {
        // El segundo aviso puede traer la tarjeta, el nombre o el destino que al primero le faltaban.
        const falta = (!mismo.cuenta && (m.cuenta || (m.terminacion && !mismo.terminacion))) || (!mismo.detalle && m.detalle) || (!mismo.destino && m.destino);
        if (falta) {
          Object.assign(mismo, {
            cuenta: mismo.cuenta ?? m.cuenta, terminacion: mismo.terminacion ?? m.terminacion, destino: mismo.destino ?? m.destino,
            ...(mismo.detalle ? {} : { detalle: m.detalle, clave: m.clave, categoria: mismo.categoria ?? m.categoria }),
          });
          if (!guardar.some((x) => x.movimiento === mismo)) await a.cambiarMovimiento(mismo);
        }
        resultados.push({ id: correo, resultado: 'repetido' });
        continue;
      }
      m.doble = parecidos.find((p) => p.es === 'quizas')?.o.id ?? null;
      cercanos.push(m);
      guardar.push({ correo, movimiento: m });
      resultados.push({ id: correo, resultado: 'nuevo' });
    }
  }
  // Los desconocidos no se marcan: si después se aprende su formato, se pueden volver a enviar.
  await a.importar(resultados.filter((r) => ['nuevo', 'repetido', 'ignorado'].includes(r.resultado)).map((r) => r.id), guardar);
  return resultados;
}
