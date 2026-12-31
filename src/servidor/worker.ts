import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { hoyEnLima } from '../compartido/dominio';
import { AlmacenD1 } from './almacenD1';
import { crearApi } from './api';
import { conectar, desconectar, recibirAvisos, verConexion } from './correo';
import { crearInvitacion, quitarInvitacion, verInvitacion } from './invitacion';
import { conectarTelefono, desconectarTelefono, recibirNotificacion, verTelefono } from './telefono';
import { borrarCuenta, formasDeIngreso, ingresoLocal, irAGoogle, salir, usuarioDe, volverDeGoogle, type Entorno } from './sesion';

const app = new Hono<{ Bindings: Entorno }>();

// Los archivos de la página llevan las suyas en public/_headers.
app.use(async (c, next) => {
  await next();
  c.header('Cache-Control', 'no-store');
  c.header('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'");
  c.header('Referrer-Policy', 'no-referrer');
  c.header('Strict-Transport-Security', 'max-age=31536000');
  c.header('X-Content-Type-Options', 'nosniff');
});

// Cuenta lo que llega de verdad, aunque no se declare el tamaño.
const tope = (maxSize: number) => bodyLimit({ maxSize, onError: (c) => c.json({ error: 'Demasiado grande' }, 413) });
app.use('/entrada/avisos', tope(500_000));
app.use('/entrada/notificaciones', tope(20_000));
app.use('/api/*', tope(50_000));
app.use('/auth/*', tope(5_000));

// Lo llama el script del Gmail de cada persona: se identifica con su clave, no con cookies.
app.post('/entrada/avisos', recibirAvisos);
app.post('/entrada/notificaciones', recibirNotificacion);

// Rechaza cualquier escritura que venga de otro sitio, sea cual sea su tipo de contenido.
app.use(async (c, next) => {
  const origen = c.req.header('Origin');
  if (!['GET', 'HEAD'].includes(c.req.method) && origen !== new URL(c.req.url).origin) return c.json({ error: 'Origen no permitido' }, 403);
  await next();
});

app.get('/auth/formas', (c) => c.json(formasDeIngreso(c)));
app.post('/auth/local', ingresoLocal);
app.get('/auth/google', irAGoogle);
app.get('/auth/google/vuelta', volverDeGoogle);
app.post('/auth/salir', salir);
app.delete('/auth/cuenta', borrarCuenta);
app.get('/auth/correo', verConexion);
app.post('/auth/correo', conectar);
app.delete('/auth/correo', desconectar);
app.get('/auth/telefono', verTelefono);
app.post('/auth/telefono', conectarTelefono);
app.delete('/auth/telefono', desconectarTelefono);
app.get('/auth/invitacion', verInvitacion);
app.post('/auth/invitacion', crearInvitacion);
app.delete('/auth/invitacion', quitarInvitacion);

app.route('/api', crearApi({
  hoy: hoyEnLima,
  persona: async (c) => {
    const u = await usuarioDe(c);
    return u && { id: u.id, nombre: u.nombre, almacen: new AlmacenD1(c.env.BD, u.id) };
  },
}));

export default app;
