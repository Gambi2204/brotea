# Cómo colaborar

Gracias por el interés. Lo que más ayuda ahora es que Brotea lea los avisos de más bancos: faltan Interbank y Scotiabank, entre otros.

## Antes de empezar

- **Nunca subas datos reales.** Ni en el código, ni en las pruebas, ni en un issue. Inventa nombres, montos, fechas, celulares, cuentas y números de operación.
- Para un cambio grande, abre primero un issue y lo conversamos.
- Escribimos el código, los textos y los commits en español.

## Preparar el proyecto

Necesitas Node.js 22.19 o superior.

```bash
npm install
```

```bash
npm run pantallas
```

El segundo comando abre la app con datos de ejemplo, sin servidor ni cuentas.

## Agregar un banco

Un aviso pasa por dos sitios: el script de Gmail decide qué correos enviar y el servidor los lee.

1. **Remitente.** Agrega la dirección exacta y el nombre del banco a `REMITENTES` en `src/compartido/avisos.ts`, y la misma dirección a `REMITENTES` en `correo/Codigo.gs`. Una prueba revisa que las dos listas coincidan.
2. **Asunto.** En `correo/Codigo.gs`, revisa que el asunto pase por `MOVIMIENTO` y no caiga en `PRIVADO`, que evita enviar códigos de seguridad y estados de cuenta.
3. **Lectura.** En `leerAviso`, agrega un bloque para tu banco:

   ```ts
   if (origen === 'Banco Ejemplo') {
     if (/Hiciste una compra/i.test(t))
       return armar('ejemplo-compra', montoTras(t, 'Total'), entre(t, 'Comercio', 'Tarjeta'));
   }
   ```

   - `armar` recibe el formato del aviso, el monto y el nombre. La fecha la busca sola después de la palabra "Fecha".
   - Si el aviso trae los últimos 4 dígitos de la cuenta o tarjeta, pásalos como cuarto dato: `{ terminacion: digitos('Tarjeta') }`. Así Brotea sabe qué saldo mover.
   - Agrega el banco a `CON_AVISOS` en `src/compartido/cuentas.ts`.
   - `montoTras(t, 'Total')` lee el monto que sigue a esa etiqueta.
   - `entre(t, 'Comercio', 'Tarjeta')` devuelve lo que hay entre las dos.
   - Para un ingreso, agrega `{ sentido: 'entra' }`. Para dinero entre cuentas de la misma persona, `{ propia: true }`.
4. **Prueba.** Agrega el caso a la lista `casos` de `pruebas/avisos.test.ts`:

   ```ts
   ['compra Ejemplo', 'avisos@bancoejemplo.pe', 'Hiciste una compra Total S/ 12.34 Fecha 24/12/2026 Comercio BODEGA ROSITA Tarjeta 0000',
     { aviso: 'ejemplo-compra', centimos: 1234, fecha: '2026-12-24', detalle: 'Bodega Rosita' }],
   ```

Si el banco manda dos correos por el mismo pago, usa un nombre de formato distinto para cada uno: así Brotea sabe que puede ser el mismo.

Quien ya tenía conectado su Gmail debe volver a copiar el script desde "Traer del correo" para recibir los avisos del banco nuevo.

## Antes de enviar tu pull request

```bash
npm test
```

```bash
npm run build
```

GitHub repite las dos revisiones. En la descripción, cuenta qué cambia y cómo lo probaste; si cambia una pantalla, agrega una captura con los datos de ejemplo.
