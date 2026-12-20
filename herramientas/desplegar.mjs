// Publica GChat en la cuenta de Cloudflare con la que iniciaste sesión (npx wrangler login),
// sin tocar archivos versionados. Pasos: busca o crea la base D1 "gchat" en esa cuenta,
// arma wrangler.local.jsonc (ignorado por git) con su id, aplica migraciones, despliega,
// guarda el token de administración como secreto, carga la tienda de ejemplo si está vacía
// y corre la prueba en vivo (vitrina, UCP y MCP con el cliente oficial).
// Uso: node herramientas/desplegar.mjs [--ejemplo]
//   --ejemplo vuelve a cargar la tienda de ejemplo aunque el catálogo ya tenga datos.
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { appendFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";

const CONFIG_LOCAL = "wrangler.local.jsonc";
const recargarEjemplo = process.argv.includes("--ejemplo");
const esWindows = process.platform === "win32";

function wrangler(args, { entrada, mostrar = true } = {}) {
  // En Windows npx es un .cmd y necesita shell; ahí va como un solo comando (los argumentos son fijos).
  const r = spawnSync(
    esWindows ? `npx wrangler ${args.join(" ")}` : "npx",
    esWindows ? [] : ["wrangler", ...args],
    {
      input: entrada,
      encoding: "utf8",
      shell: esWindows,
      stdio: entrada === undefined && mostrar === "terminal" ? "inherit" : "pipe",
    },
  );
  if (mostrar === true) process.stdout.write((r.stdout ?? "") + (r.stderr ?? ""));
  if (r.status !== 0) {
    if (mostrar !== true) process.stdout.write((r.stdout ?? "") + (r.stderr ?? ""));
    throw new Error(`falló: wrangler ${args.join(" ")}`);
  }
  return r.stdout ?? "";
}

function idDeLaBase() {
  const salida = wrangler(["d1", "list", "--json"], { mostrar: false });
  const lista = JSON.parse(salida.slice(salida.indexOf("[")));
  return lista.find((b) => b.name === "gchat")?.uuid;
}

console.log("1) Base D1 en tu cuenta");
let id = idDeLaBase();
if (!id) {
  wrangler(["d1", "create", "gchat", "--location", "enam"]);
  id = idDeLaBase();
}
if (!/^[0-9a-f-]{36}$/.test(id ?? "")) throw new Error("no encontré el id de la base gchat");
console.log(`   gchat = ${id}`);

const base = readFileSync("wrangler.jsonc", "utf8");
writeFileSync(CONFIG_LOCAL, base.replace(/"database_id": "[0-9a-f-]+"/, `"database_id": "${id}"`));

console.log("2) Migraciones");
wrangler(["d1", "migrations", "apply", "gchat", "--remote", "-c", CONFIG_LOCAL], {
  mostrar: "terminal",
});

console.log("3) Despliegue");
const despliegue = wrangler(["deploy", "-c", CONFIG_LOCAL]);
const url = despliegue.match(/https:\/\/[a-z0-9.-]+\.workers\.dev/)?.[0];
if (!url) throw new Error("no encontré la URL en la salida de wrangler deploy");

console.log("4) Token de administración (se guarda solo en tu .env, nunca se imprime)");
let token = existsSync(".env")
  ? readFileSync(".env", "utf8")
      .match(/^GCHAT_TOKEN_ADMIN=(.+)$/m)?.[1]
      ?.trim()
  : undefined;
if (!token) {
  token = randomBytes(32).toString("base64url");
  appendFileSync(".env", `\nGCHAT_TOKEN_ADMIN=${token}\n`);
}
wrangler(["secret", "put", "GCHAT_TOKEN_ADMIN", "-c", CONFIG_LOCAL], {
  entrada: token,
  mostrar: false,
});

console.log("5) Tienda de ejemplo");
const auth = { authorization: `Bearer ${token}` };
let estado;
for (let i = 0; i < 12; i++) {
  try {
    const r = await fetch(`${url}/admin/estado`, { headers: auth });
    if (r.ok) {
      estado = await r.json();
      break;
    }
  } catch {}
  await new Promise((ok) => setTimeout(ok, 5000));
}
if (!estado) throw new Error(`${url} no responde todavía; espera un minuto y vuelve a correr esto`);
if (recargarEjemplo || estado.ultima_importacion == null) {
  for (const [ruta, archivo] of [
    ["negocio", "ejemplos/negocio.json"],
    ["catalogo", "ejemplos/catalogo.csv"],
  ]) {
    const r = await fetch(`${url}/admin/${ruta}`, {
      method: "PUT",
      headers: auth,
      body: readFileSync(archivo),
    });
    if (!r.ok) throw new Error(`carga de ${ruta}: HTTP ${r.status}`);
  }
  console.log("   cargada");
} else {
  console.log("   ya tenía datos: no se toca");
}

console.log("6) Prueba en vivo");
const texto = async (ruta, init) => {
  const r = await fetch(url + ruta, init);
  if (!r.ok) throw new Error(`${ruta}: HTTP ${r.status}`);
  return r.text();
};
const comprobar = (ok, que) => {
  if (!ok) throw new Error(`falló: ${que}`);
  console.log(`   ok: ${que}`);
};
comprobar(JSON.parse(await texto("/salud")).estado === "ok", "salud");
comprobar((await texto("/")).includes("application/ld+json"), "vitrina con datos estructurados");
const producto = (await texto("/sitemap.xml")).match(/\/p\/[a-z0-9-]+/)?.[0];
comprobar(
  producto && (await texto(producto)).includes("wa.me/"),
  "producto con pedido por WhatsApp",
);
const perfil = JSON.parse(await texto("/.well-known/ucp"));
comprobar(perfil.ucp?.capabilities?.["dev.ucp.shopping.catalog.search"], "perfil UCP");
const busqueda = JSON.parse(
  await texto("/ucp/catalog/search", {
    method: "POST",
    headers: {
      "UCP-Agent": 'profile="https://prueba.example/.well-known/ucp"',
      "Request-Id": "prueba-en-vivo",
    },
    body: JSON.stringify({ catalog: { filters: {}, pagination: { limit: 3 } } }),
  }),
);
comprobar(busqueda.products?.length > 0, "búsqueda UCP por REST");
const mcp = spawnSync(process.execPath, ["herramientas/prueba_mcp.mjs", `${url}/mcp`], {
  stdio: "inherit",
});
comprobar(mcp.status === 0, "MCP con el cliente oficial");

console.log(`\nGChat en vivo: ${url}`);
console.log(`Perfil UCP: ${url}/.well-known/ucp  ·  MCP: ${url}/mcp`);
