# Brotea

Finanzas personales en soles. Anotas lo que entra y lo que sale, lo clasificas con un toque y cada meta de ahorro es una planta que crece con lo que separas.

> Versión inicial. Los movimientos se anotan a mano; la lectura de avisos bancarios todavía no está hecha.

## Qué hace

- **Por clasificar:** anota solo el monto y decide la categoría después. Recuerda cada comercio para la próxima vez.
- **Metas:** cada una crece según lo ahorrado y calcula cuándo llegas a tu ritmo.
- **Niveles:** la experiencia ganada no se pierde, aunque retires dinero de una meta.
- **Entre mis cuentas:** pasar dinero de un banco a otro no cuenta como gasto ni ingreso.

## Probarlo en tu computadora

Necesitas Node.js 22 o superior.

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

## Cómo está hecho

TypeScript, React y Vite en las pantallas; Hono sobre Cloudflare Workers en el servidor; D1 (SQLite) como base de datos.

| Carpeta | Contenido |
|:--|:--|
| `src/compartido` | Reglas de dinero, fechas, metas y niveles |
| `src/servidor` | API, ingreso y acceso a la base |
| `src/web` | Pantallas |
| `migraciones` | Esquema de la base de datos |
| `pruebas` | Pruebas; la API corre contra D1 y contra la memoria |

El dinero se guarda en céntimos enteros. La demostración ejecuta la misma API dentro del navegador, así que sus datos no salen del dispositivo.

```bash
npm test
```

## Licencia

[MIT](LICENSE)
