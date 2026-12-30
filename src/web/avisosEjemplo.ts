import type { Correo } from '../compartido/avisos';

/** Personas, comercios y números inventados, con la misma forma que los avisos reales. */
export const TITULAR = 'Ana María Quispe Rojas';
export function avisosDeEjemplo(ahora: number): Correo[] {
  const lima = new Date(ahora - 5 * 3_600_000);
  const dia = lima.getUTCDate(), mes = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'setiembre', 'octubre', 'noviembre', 'diciembre'][lima.getUTCMonth()]!, anio = lima.getUTCFullYear();
  const YAPE = 'notificaciones@yape.pe', BCP = 'notificaciones@notificacionesbcp.com.pe', BBVA = 'procesos@bbva.com.pe';
  const correo = (n: number, de: string, asunto: string, cuerpo: string): Correo => ({ id: `ejemplo-${n}`, de, asunto, cuerpo, recibido: ahora - (8 - n) * 60_000 });
  return [
    correo(1, YAPE, 'Por tu seguridad, te notificaremos por cada yapeo que realices',
      `¡Hola, ANA MARIA QUISPE R.! ¡Acabas de yapear exitosamente! Monto de yapeo* S/ 32.00 Yapero ANA MARIA QUISPE R. Tu número de celular XXXXXXXXX000 Fecha y Hora de la operación ${dia} ${mes} ${anio} - 02:44 p. m. Celular del Beneficiario XXXXXXXXX111 Nombre del Beneficiario ROSA FLORES T. Nº de operación 1000001`),
    correo(2, BCP, 'Realizaste un consumo con tu Tarjeta de Débito BCP - Servicio de Notificaciones BCP',
      `Hola Ana Maria, Realizaste un consumo de S/ 20.90 con tu Tarjeta de Débito BCP en EBN*SPOTIFY. Monto Total del consumo S/ 20.90 Datos de la operación Operación realizada Consumo Tarjeta de Débito Fecha y hora ${dia} de ${mes} de ${anio} - 11:03 AM Número de Tarjeta de Débito 0000 Empresa EBN*SPOTIFY Número de operación 100002 ¿No reconoces esta operación?`),
    correo(3, BCP, 'Constancia de recepción de Yapeo a celular BCP - Servicio de Notificaciones BCP',
      `Hola Ana Maria, Recibiste un yapeo de S/ 60.00 de Luis Alberto Mamani Soto. Monto recibido S/ 60.00 Operación realizada Yapeo a celular Fecha y hora ${dia} de ${mes} de ${anio} - 09:51 AM Enviado por Luis Alberto Mamani Soto ¿No reconoces esta operación?`),
    correo(4, BBVA, 'Constancia de operación transferencia PLIN',
      `Hola, ANA Plineaste S/ 180.00 a Ana M Quispe R Detalles de tu plineo Celular: •0000 Destino: Yape ITF: S/ 0.00 Fecha y hora: ${dia} de ${mes}, ${anio} 16:02 Número de operación: A00000000004`),
    correo(5, BBVA, 'Has realizado un consumo con tu tarjeta BBVA',
      `BBVA Hola, ANA Has realizado el siguiente consumo: Comercio: BODEGA ROSITA Monto: 9.40 Moneda: PEN Fecha: ${String(dia).padStart(2, '0')}/${String(lima.getUTCMonth() + 1).padStart(2, '0')}/${anio} Hora: 14:12:46 Este se cargará a tu tarjeta`),
    correo(6, BBVA, 'BBVA - Constancia de pago a comercios con QR',
      `Hola, ANA MARIA Has realizado con éxito la operación: Pagar con QR Importe pagado S/ 9.40 DETALLES DE LA OPERACIÓN Tipo de operación Pagar con QR Fecha de la operación ${dia} de ${mes}, ${anio} Comercio BODEGA ROSITA Forma de pago VISA ID de compra 0000`),
    correo(7, BBVA, 'Constancia de operación transferencia PLIN con QR',
      `Hola, ANA Plineaste S/ 8.50 a Kiosko Don Pepe Detalles de tu plineo Tipo de operación: Pago con QR Destino: Yape ITF: S/ 0.00 Fecha y hora: ${dia} de ${mes}, ${anio} 10:27 Número de operación: 00000000000007`),
  ];
}
