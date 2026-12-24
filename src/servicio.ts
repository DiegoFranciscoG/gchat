/** Casos de uso compartidos por la CLI, la API de administración y la tarea programada del Worker. */
import type { Db } from "./almacen/db.js";
import {
  guardarNegocio,
  huellaCsv,
  type ResumenImportacion,
  reemplazarCatalogo,
  ultimaImportacion,
} from "./almacen/repositorio.js";
import { validarNegocio } from "./dominio/negocio.js";
import { esUrlHttps } from "./dominio/texto.js";
import { CuerpoDemasiadoGrande, leerFlujo } from "./http.js";
import { importarCatalogo } from "./importar/catalogo.js";

export const MAX_BYTES_CSV = 2 * 1024 * 1024;

export class ImportacionRechazada extends Error {
  constructor(
    message: string,
    readonly errores: { fila: number; mensaje: string }[] = [],
  ) {
    super(message);
  }
}

export async function configurarNegocio(db: Db, datos: unknown): Promise<void> {
  await guardarNegocio(db, validarNegocio(datos));
}

/**
 * Importa el CSV completo. Si no queda ni un producto válido, no toca el catálogo actual: una
 * hoja vacía o mal exportada no debe dejar la vitrina en blanco.
 */
export async function importarCsv(
  db: Db,
  texto: string,
  origen: string,
  ahora = new Date(),
): Promise<ResumenImportacion> {
  if (new TextEncoder().encode(texto).length > MAX_BYTES_CSV) {
    throw new ImportacionRechazada("el CSV pasa de 2 MB");
  }
  const huella = huellaCsv(texto);
  const r = importarCatalogo(texto);
  if (r.productos.length === 0) {
    throw new ImportacionRechazada(
      "ningún producto válido; el catálogo actual no se tocó",
      r.errores,
    );
  }
  const resumen = {
    en: ahora.toISOString(),
    origen,
    huella,
    filas: r.filasLeidas,
    errores: r.errores,
  };
  await reemplazarCatalogo(db, r.productos, resumen);
  return {
    ...resumen,
    productos: r.productos.length,
    variantes: r.productos.reduce((s, p) => s + p.variantes.length, 0),
  };
}

/**
 * Descarga la hoja publicada como CSV (Google Sheets: Archivo > Compartir > Publicar en la web >
 * CSV) y la importa si cambió desde la última vez.
 */
export async function sincronizarDesdeUrl(
  db: Db,
  url: string,
  fetchFn: typeof fetch = fetch,
): Promise<ResumenImportacion | "sin-cambios"> {
  if (!esUrlHttps(url)) throw new ImportacionRechazada("la URL de la hoja debe ser https");
  const respuesta = await fetchFn(url, {
    redirect: "follow",
    signal: AbortSignal.timeout(15_000),
    headers: { accept: "text/csv, text/plain" },
  });
  if (!respuesta.ok) throw new ImportacionRechazada(`la hoja respondió ${respuesta.status}`);
  const largo = Number(respuesta.headers.get("content-length") ?? "0");
  if (largo > MAX_BYTES_CSV) throw new ImportacionRechazada("el CSV pasa de 2 MB");
  let texto: string;
  try {
    texto = await leerFlujo(respuesta.body, MAX_BYTES_CSV);
  } catch (e) {
    if (e instanceof CuerpoDemasiadoGrande) throw new ImportacionRechazada("el CSV pasa de 2 MB");
    throw e;
  }
  const origen = new URL(url).hostname;
  const anterior = await ultimaImportacion(db);
  // El mismo contenido cargado a mano se vuelve a importar una vez, para que quede anotado que
  // desde ahora manda la hoja.
  if (anterior?.huella === huellaCsv(texto) && anterior.origen === origen) return "sin-cambios";
  return importarCsv(db, texto, origen);
}
