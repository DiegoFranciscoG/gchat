import { readFileSync } from "node:fs";
import { migrar } from "../src/almacen/repositorio.js";
import { DbNode } from "../src/almacen/sqlite-node.js";
import { crearApp } from "../src/app.js";
import type { Config } from "../src/config.js";
import { configurarNegocio, importarCsv } from "../src/servicio.js";

export const TOKEN = "t".repeat(40);
export const CONFIG: Config = {
  urlBase: "https://dulces.example.com",
  tokenAdmin: TOKEN,
  origenesMcp: [],
};
export const NEGOCIO = JSON.parse(readFileSync("ejemplos/negocio.json", "utf8"));
export const CSV = readFileSync("ejemplos/catalogo.csv", "utf8");
export const AGENTE = { "ucp-agent": 'profile="https://agente.example/.well-known/ucp"' };

export async function dbConCatalogo(): Promise<DbNode> {
  const db = new DbNode(":memory:");
  await migrar(db);
  await configurarNegocio(db, NEGOCIO);
  await importarCsv(db, CSV, "prueba", new Date("2026-12-20T10:00:00Z"));
  return db;
}

export async function appConCatalogo(config: Config = CONFIG) {
  const db = await dbConCatalogo();
  return { db, app: crearApp(db, config) };
}

export function post(
  ruta: string,
  cuerpo: unknown,
  cabeceras: Record<string, string> = {},
): Request {
  return new Request(`https://dulces.example.com${ruta}`, {
    method: "POST",
    headers: { "content-type": "application/json", ...cabeceras },
    body: typeof cuerpo === "string" ? cuerpo : JSON.stringify(cuerpo),
  });
}
