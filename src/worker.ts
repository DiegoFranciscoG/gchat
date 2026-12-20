/** Cloudflare Worker: la misma app sobre D1, más una tarea programada que sincroniza la hoja. */
import { type D1Like, DbD1 } from "./almacen/d1.js";
import { crearApp } from "./app.js";
import { leerConfig } from "./config.js";
import { sincronizarDesdeUrl } from "./servicio.js";

interface Env {
  DB: D1Like;
  GCHAT_URL_BASE?: string;
  GCHAT_TOKEN_ADMIN?: string;
  GCHAT_ORIGENES_MCP?: string;
  /** URL de la hoja de Google publicada como CSV; vacía = sin sincronización programada. */
  GCHAT_HOJA_CSV?: string;
}

interface Contexto {
  waitUntil(p: Promise<unknown>): void;
}

export default {
  fetch(req: Request, env: Env): Promise<Response> {
    const { DB, ...variables } = env;
    // Sin GCHAT_URL_BASE se usa el dominio por el que llegó la petición (p. ej. gchat.<cuenta>.workers.dev).
    const urlBase = variables.GCHAT_URL_BASE || new URL(req.url).origin;
    const app = crearApp(new DbD1(DB), leerConfig({ ...variables, GCHAT_URL_BASE: urlBase }));
    return app(req);
  },
  scheduled(_evento: unknown, env: Env, ctx: Contexto): void {
    if (!env.GCHAT_HOJA_CSV) return;
    ctx.waitUntil(
      sincronizarDesdeUrl(new DbD1(env.DB), env.GCHAT_HOJA_CSV).then(
        (r) => console.log("sincronización", r === "sin-cambios" ? r : `${r.productos} productos`),
        (e: unknown) => console.error("sincronización fallida", e instanceof Error ? e.message : e),
      ),
    );
  },
};
