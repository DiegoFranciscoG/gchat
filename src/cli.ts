/**
 * CLI de GChat.
 *   gchat negocio <negocio.json>     guarda los datos del negocio
 *   gchat importar <catalogo.csv>    reemplaza el catálogo con el CSV
 *   gchat sincronizar <url-csv>      descarga la hoja publicada y la importa si cambió
 *   gchat buscar <texto>             prueba la búsqueda como la haría un agente
 *   gchat cargar <negocio.json> <catalogo.csv>   las dos cosas de una vez
 *   gchat esquema                    imprime el SQL (para wrangler d1 migrations)
 */
import { mkdirSync, readFileSync } from "node:fs";
import { dirname } from "node:path";
import { columnasComoArchivo, esquemaComoArchivo } from "./almacen/esquema.js";
import { buscar, migrar } from "./almacen/repositorio.js";
import { DbNode } from "./almacen/sqlite-node.js";
import { textoPrecio } from "./dominio/precio.js";
import {
  configurarNegocio,
  ImportacionRechazada,
  importarCsv,
  sincronizarDesdeUrl,
} from "./servicio.js";

async function main(args: string[]): Promise<number> {
  const [comando, valor, extra] = args;
  if (comando === "esquema") {
    process.stdout.write(`${esquemaComoArchivo()}\n${columnasComoArchivo()}`);
    return 0;
  }
  if (
    !comando ||
    !valor ||
    !["negocio", "importar", "sincronizar", "buscar", "cargar"].includes(comando)
  ) {
    console.error("uso: gchat <negocio|importar|sincronizar|buscar|cargar|esquema> <valor>");
    return 2;
  }
  const ruta = process.env.GCHAT_DB ?? "./datos/gchat.db";
  if (ruta !== ":memory:") mkdirSync(dirname(ruta), { recursive: true });
  const db = new DbNode(ruta);
  try {
    await migrar(db);
    if (comando === "cargar" && !extra) {
      console.error("uso: gchat cargar <negocio.json> <catalogo.csv>");
      return 2;
    }
    if (comando === "negocio" || comando === "cargar") {
      await configurarNegocio(db, JSON.parse(readFileSync(valor, "utf8")));
      console.log("negocio guardado");
    }
    if (comando === "importar" || comando === "cargar") {
      const r = await importarCsv(
        db,
        readFileSync(comando === "cargar" ? (extra as string) : valor, "utf8"),
        "cli",
      );
      console.log(
        `importado: ${r.productos} productos, ${r.variantes} variantes, ${r.errores.length} fila(s) con errores`,
      );
      for (const e of r.errores) console.log(`  fila ${e.fila}: ${e.mensaje}`);
    } else if (comando === "sincronizar") {
      const r = await sincronizarDesdeUrl(db, valor);
      console.log(
        r === "sin-cambios" ? "la hoja no cambió" : `importado: ${r.productos} productos`,
      );
    } else if (comando === "buscar") {
      const r = await buscar(db, { consulta: valor, desde: 0, limite: 10 });
      console.log(`${r.total} resultado(s) para "${valor}"`);
      for (const p of r.productos) {
        const precios = p.variantes.map((v) => textoPrecio(v)).join(" / ");
        console.log(`  ${p.titulo.padEnd(32)} ${precios}`);
      }
    }
    return 0;
  } catch (e) {
    if (e instanceof ImportacionRechazada) {
      console.error(`rechazado: ${e.message}`);
      for (const x of e.errores) console.error(`  fila ${x.fila}: ${x.mensaje}`);
      return 1;
    }
    console.error(e instanceof Error ? e.message : e);
    return 1;
  } finally {
    db.cerrar();
  }
}

main(process.argv.slice(2)).then((codigo) => {
  process.exitCode = codigo;
});
