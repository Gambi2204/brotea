export type Pedir = (ruta: string, opciones?: RequestInit) => Promise<Response>;

export class ErrorPedido extends Error { constructor(public estado: number, mensaje: string) { super(mensaje); } }

export const pedirAlServidor: Pedir = (ruta, opciones) => fetch(`/api${ruta}`, opciones);

export async function enviar<T>(pedir: Pedir, metodo: string, ruta: string, cuerpo?: unknown): Promise<T> {
  let r: Response;
  try {
    r = await pedir(ruta, {
      method: metodo,
      ...(cuerpo === undefined ? {} : { body: JSON.stringify(cuerpo), headers: { 'Content-Type': 'application/json' } }),
    });
  } catch (x) {
    if (x instanceof ErrorPedido) throw x;
    throw new ErrorPedido(0, 'No hay conexión. Inténtalo de nuevo.');
  }
  const datos = await r.json().catch(() => ({}));
  if (!r.ok) throw new ErrorPedido(r.status, (datos as { error?: string }).error ?? 'Algo falló. Inténtalo de nuevo.');
  return datos as T;
}
