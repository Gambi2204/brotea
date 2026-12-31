# Brotea

Finanzas personales en soles. Tus gastos llegan desde los avisos del banco, los clasificas con un toque y cada meta de ahorro es una planta que crece con lo que separas.

**[Pruébala en brotea.gambi2204.workers.dev](https://brotea.gambi2204.workers.dev)**: elige "Probar con datos de ejemplo". No pide registro y nada sale de tu navegador.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="capturas/jardin-noche.png">
  <img src="capturas/jardin.png" alt="Jardín de Brotea: cuatro metas de ahorro dibujadas como plantas frente a unos nevados, con el resumen del mes debajo">
</picture>

> Versión inicial. Por ahora, para crear una cuenta hace falta una invitación. Los datos de ejemplo están abiertos a todos.

## Qué hace

- **Por clasificar:** anota solo el monto y decide la categoría después. Recuerda cada comercio para la próxima vez.
- **Desde el correo:** lee los avisos de Yape, BCP y BBVA y anota los movimientos por ti.
- **Mis cuentas:** agrega tus bancos, billeteras, efectivo y tarjetas de crédito con su saldo de hoy. Cada movimiento lo actualiza, y ves cuánto tienes y cuánto debes.
- **Pagos:** agrega lo que pagas cada mes y cuándo cobras. Brotea descuenta lo que falta y te dice cuánto puedes gastar por día. Reconoce los pagos cuando llegan y sugiere los que se repiten.
- **Metas:** cada una crece según lo ahorrado y calcula cuándo llegas a tu ritmo.
- **Sin internet:** se instala desde el navegador, abre con tus últimos datos y guarda lo que anotes hasta que vuelva la conexión.
- **Niveles:** la experiencia ganada no se pierde, aunque retires dinero de una meta.
- **Entre mis cuentas:** pasar dinero de un banco a otro no cuenta como gasto ni ingreso.

<p>
  <img src="capturas/gasto.png" width="32%" alt="Un gasto por clasificar, en rojo, con las categorías para elegir">
  <img src="capturas/ingreso.png" width="32%" alt="Un ingreso por clasificar, en verde">
  <img src="capturas/repetido.png" width="32%" alt="Brotea pregunta si dos movimientos del mismo monto son el mismo pago">
</p>

## Probarlo en tu computadora

Necesitas Node.js 22.19 o superior.

```bash
npm install
```

```bash
npm run pantallas
```

Eso abre la demostración con datos de ejemplo, sin servidor. Para usar el servidor y la base de datos locales, copia `.dev.vars.example` como `.dev.vars` y ejecuta:

```bash
npm run dev
```

Entra a http://localhost:8787 y elige "Entrar en modo local".

## Publicarlo en Cloudflare

1. Inicia sesión con `npx wrangler login`.
2. Crea la base con `npx wrangler d1 create brotea` y pon su `database_id` en `wrangler.jsonc`.
3. En Google Cloud, crea un cliente OAuth de tipo "Aplicación web" con `https://TU-DOMINIO/auth/google/vuelta` como URI de redirección.
4. Guarda sus datos con `npx wrangler secret put GOOGLE_CLIENT_ID` y `npx wrangler secret put GOOGLE_CLIENT_SECRET`.
5. Publica con `npm run desplegar`.
6. Entra tú antes que nadie: la primera cuenta es la que puede invitar a otras personas, desde "Invitar amigos".

## Avisos del banco

Un script en el Gmail de cada persona (`correo/Codigo.gs`) busca cada 5 minutos los avisos de Yape, BCP y BBVA y los envía a Brotea. Se configura desde la app, en "Conectar avisos".

- El script tiene permiso de solo lectura y no envía códigos de seguridad ni estados de cuenta.
- El servidor extrae monto, fecha y comercio con reglas fijas. No guarda el texto del correo ni lo manda a otro servicio.
- En Android también puede leer las notificaciones de Yape y los bancos con [MacroDroid](https://www.macrodroid.com/), útil para ingresos que no llegan por correo. Se configura en "Conectar avisos".
- Si algo no llegó, corrige el saldo de la cuenta y Brotea anota la diferencia por clasificar.
- Si el banco avisa dos veces del mismo pago, queda uno. Si hay duda, pregunta.
- Los últimos 4 dígitos del aviso dicen de qué cuenta salió el pago. Si no los reconoce, pregunta una vez. Nunca pide el número completo.
- De otros bancos puedes llevar el saldo anotando a mano, hasta que alguien agregue la lectura de sus avisos.
- Los consumos en dólares entran con un cambio de referencia y quedan pendientes para corregir el monto.

¿Tu banco no está o cambió su formato? La [guía para colaborar](CONTRIBUTING.md) explica cómo agregarlo.

## Cómo está hecho

TypeScript, React y Vite en las pantallas; Hono sobre Cloudflare Workers en el servidor; D1 (SQLite) como base de datos.

| Carpeta | Contenido |
|:--|:--|
| `src/compartido` | Reglas de dinero, fechas, metas y niveles |
| `src/servidor` | API, ingreso y acceso a la base |
| `src/web` | Pantallas |
| `correo` | Script de Gmail |
| `migraciones` | Esquema de la base de datos |
| `pruebas` | Pruebas; la API corre contra D1 y contra la memoria |

El dinero se guarda en céntimos enteros. La demostración ejecuta la misma API dentro del navegador, así que sus datos no salen del dispositivo.

```bash
npm test
```

## Colaborar

Lee la [guía](CONTRIBUTING.md) o abre un [issue](https://github.com/Gambi2204/brotea/issues). **Nunca publiques un correo real del banco**: usa siempre datos inventados.

## Licencia

[MIT](LICENSE)
