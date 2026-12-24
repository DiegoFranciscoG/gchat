/** Servidor para Node 22+ (Docker o local). Traduce node:http a Request/Response estándar. */
import { mkdirSync } from "node:fs";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { dirname } from "node:path";
import { Readable } from "node:stream";
import { DbNode } from "./almacen/sqlite-node.js";
import { crearApp } from "./app.js";
import { leerConfig } from "./config.js";
import { servirMedio } from "./medios.js";

const config = leerConfig(process.env);
const rutaDb = process.env.GCHAT_DB ?? "./datos/gchat.db";
if (rutaDb !== ":memory:") mkdirSync(dirname(rutaDb), { recursive: true });
const db = new DbNode(rutaDb);
const app = crearApp(db, config);
const publico = process.env.GCHAT_PUBLICO ?? "./publico";

async function atender(req: Request): Promise<Response> {
  if (req.method === "GET" || req.method === "HEAD") {
    const medio = await servirMedio(publico, new URL(req.url).pathname);
    if (medio) return medio;
  }
  return app(req);
}

function aRequest(req: IncomingMessage): Request {
  const host = req.headers.host ?? "localhost";
  const url = new URL(req.url ?? "/", `http://${host}`);
  const headers = new Headers();
  for (const [k, v] of Object.entries(req.headers)) {
    if (Array.isArray(v)) for (const x of v) headers.append(k, x);
    else if (v !== undefined) headers.set(k, v);
  }
  const conCuerpo = req.method !== "GET" && req.method !== "HEAD";
  return new Request(url, {
    method: req.method ?? "GET",
    headers,
    ...(conCuerpo ? { body: Readable.toWeb(req) as ReadableStream, duplex: "half" } : {}),
  } as RequestInit);
}

async function responder(res: ServerResponse, r: Response, head: boolean): Promise<void> {
  res.statusCode = r.status;
  for (const [k, v] of r.headers) res.setHeader(k, v);
  if (head || !r.body) {
    res.end();
    return;
  }
  res.end(Buffer.from(await r.arrayBuffer()));
}

const servidor = createServer((req, res) => {
  atender(aRequest(req))
    .then((r) => responder(res, r, req.method === "HEAD"))
    .catch(() => {
      res.statusCode = 500;
      res.end();
    });
});
servidor.requestTimeout = 30_000;
servidor.headersTimeout = 10_000;

const puerto = Number(process.env.PORT ?? "8787");
const host = process.env.HOST ?? "127.0.0.1";
servidor.listen(puerto, host, () => {
  console.log(`GChat escuchando en http://${host}:${puerto} (base pública ${config.urlBase})`);
});

const cerrar = () => servidor.close(() => db.cerrar());
process.on("SIGTERM", cerrar);
process.on("SIGINT", cerrar);
