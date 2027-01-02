# Brotea

Finanzas personales en soles. Tus gastos llegan desde los avisos del banco, los clasificas con un toque y sabes cuánto puedes gastar por día. Cada meta de ahorro es una planta que crece con lo que separas.

**[Pruébala en brotea.gambi2204.workers.dev](https://brotea.gambi2204.workers.dev)**: elige "Probar con datos de ejemplo". No pide registro y nada sale de tu navegador.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="capturas/jardin-noche.png">
  <img src="capturas/jardin.png" alt="Jardín de Brotea: cuatro metas de ahorro dibujadas como plantas frente a unos nevados, con el resumen del mes y las cuentas debajo">
</picture>

> Por ahora, para crear una cuenta hace falta una invitación. Los datos de ejemplo están abiertos a todos.

## Qué hace

### Anota por ti

- **Avisos del banco:** lee los correos de Yape, BCP, BBVA y Lemon y, en Android, también sus notificaciones.
- **Clasificar con un toque:** recuerda cada comercio para la próxima vez.
- **Sin repetidos:** si el banco avisa dos veces del mismo pago, queda uno. Si hay duda, te pregunta.

<p>
  <img src="capturas/gasto.png" width="32%" alt="Un gasto por clasificar, en rojo, con las categorías para elegir">
  <img src="capturas/ingreso.png" width="32%" alt="Un ingreso por clasificar, en verde">
  <img src="capturas/repetido.png" width="32%" alt="Brotea pregunta si dos movimientos del mismo monto son el mismo pago">
</p>

### Te dice cuánto puedes gastar

- **Por día:** suma lo que tienes, descuenta los pagos que faltan y lo reparte hasta que te paguen.
- **Pagos fijos:** alquiler, servicios, suscripciones y tarjeta de crédito. Los reconoce cuando llegan y sugiere los que se repiten cada mes.
- **Cuentas:** bancos, billeteras, efectivo y tarjetas con su saldo. Las de ahorro o inversión van aparte, y calcula lo que se guarda solo, como en los Wardaditos. Pasar dinero entre ellas no cuenta como gasto ni ingreso. Se ven con los colores de cada banco, en cuatro estilos para elegir.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="capturas/pagos-noche.png">
  <img src="capturas/pagos.png" alt="Apartado Pagos: cuánto se puede gastar por día, el cálculo y la lista de pagos fijos pendientes y pagados">
</picture>

### Hace crecer tus metas

- **Plantas:** cada una crece según lo ahorrado y calcula cuándo llegas a tu ritmo.
- **Niveles:** la experiencia ganada no se pierde, aunque retires dinero de una meta.

## Instalarla en el celular

Ábrela en Chrome y elige "Instalar app" en el menú. En iPhone, desde Safari, usa Compartir y "Agregar a inicio".

- Abre sin internet con tus últimos datos. Lo que anotes se sincroniza al volver la conexión, con Brotea abierta.
- En Android, mantén presionado el ícono para ir directo a "Anotar gasto".

## Manual de usuario

El [manual en PDF](manual/Manual-de-Brotea.pdf) explica paso a paso cómo usar cada sección y conectar los avisos. Su fuente es `manual/manual.html`: edítala, ábrela en Chrome después de `npm install` y guárdala como PDF con los gráficos de fondo activados.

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

Un script en el Gmail de cada persona (`correo/Codigo.gs`) busca cada 5 minutos los avisos de Yape, BCP, BBVA y Lemon y los envía a Brotea. Se configura desde la app, en "Conectar avisos".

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
| `src/compartido` | Reglas de dinero, fechas, cuentas, pagos y metas, y lectura de avisos |
| `src/servidor` | API, ingreso y acceso a la base |
| `src/web` | Pantallas y funcionamiento sin internet |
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
