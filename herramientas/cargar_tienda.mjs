// Carga la tienda de tienda/ en un GChat ya desplegado y, si hay hoja publicada, la sincroniza.
// Lo usan herramientas/desplegar.mjs y el flujo de GitHub Actions.
// Uso: GCHAT_TOKEN_ADMIN=... node herramientas/cargar_tienda.mjs https://gchat.example.workers.dev
//
// Quién manda: los datos del negocio salen siempre de tienda/negocio.json. El catálogo sale de
// tienda/catalogo.csv hasta que la hoja se importe por primera vez; desde ahí solo manda la hoja.
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const CARGADO_A_MANO = [undefined, "admin", "cli"];

export async function cargarTienda(url, token) {
  const pedir = async (metodo, ruta, body) => {
    const r = await fetch(`${url}/admin/${ruta}`, {
      method: metodo,
      headers: { authorization: `Bearer ${token}` },
      ...(body ? { body } : {}),
    });
    const datos = await r.json().catch(() => ({}));
    if (!r.ok) {
      const filas = (datos.errores ?? []).map((e) => `\n  fila ${e.fila}: ${e.mensaje}`).join("");
      throw new Error(`${ruta}: HTTP ${r.status} ${datos.error ?? ""}${filas}`);
    }
    return datos;
  };

  // Recién desplegado, workers.dev puede tardar unos segundos en responder.
  let estado;
  for (let i = 0; i < 12 && !estado; i++) {
    estado = await pedir("GET", "estado").catch(() => undefined);
    if (!estado) await new Promise((ok) => setTimeout(ok, 5000));
  }
  if (!estado) throw new Error(`${url} no responde o el token no coincide; prueba en un minuto`);

  const { negocio } = await pedir("PUT", "negocio", readFileSync("tienda/negocio.json"));
  console.log(`   negocio: ${negocio.nombre}`);
  if (CARGADO_A_MANO.includes(estado.ultima_importacion?.origen)) {
    const r = await pedir("PUT", "catalogo", readFileSync("tienda/catalogo.csv"));
    console.log(`   catálogo de tienda/catalogo.csv: ${r.productos} productos`);
  }
  if (estado.hoja_configurada) {
    const r = await pedir("POST", "sincronizar");
    console.log(
      r.estado === "sin-cambios" ? "   la hoja no cambió" : `   hoja: ${r.productos} productos`,
    );
    for (const e of r.errores ?? []) console.log(`   hoja, fila ${e.fila}: ${e.mensaje}`);
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const url = process.argv[2]?.replace(/\/+$/, "");
  const token = process.env.GCHAT_TOKEN_ADMIN;
  if (!url || !token) {
    console.error("uso: GCHAT_TOKEN_ADMIN=... node herramientas/cargar_tienda.mjs <url>");
    process.exit(2);
  }
  await cargarTienda(url, token);
}
