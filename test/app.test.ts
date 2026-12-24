import { describe, expect, it } from "vitest";
import { migrar } from "../src/almacen/repositorio.js";
import { DbNode } from "../src/almacen/sqlite-node.js";
import { crearApp } from "../src/app.js";
import { AGENTE, appConCatalogo, CONFIG, CSV, NEGOCIO, post, TOKEN } from "./ayuda.js";

const get = (ruta: string, cabeceras: Record<string, string> = {}) =>
  new Request(`https://dulces.example.com${ruta}`, { headers: cabeceras });

describe("API HTTP", () => {
  it("salud, perfil UCP, robots, estilos y cabeceras de seguridad", async () => {
    const { app } = await appConCatalogo();
    expect(await (await app(get("/salud"))).json()).toEqual({ estado: "ok" });
    const perfil = await app(get("/.well-known/ucp"));
    expect(perfil.headers.get("content-type")).toContain("application/json");
    expect(((await perfil.json()) as { ucp: { version: string } }).ucp.version).toBe("2026-08-25");
    expect(await (await app(get("/robots.txt"))).text()).toContain("Disallow: /admin/");
    expect((await app(get("/estilos.css"))).headers.get("content-type")).toContain("text/css");
    const inicio = await app(get("/"));
    expect(inicio.headers.get("content-security-policy")).toContain("default-src 'none'");
    expect(inicio.headers.get("x-content-type-options")).toBe("nosniff");
  });

  it("REST UCP: búsqueda con UCP-Agent y eco de Request-Id", async () => {
    const { app } = await appConCatalogo();
    const r = await app(
      post(
        "/ucp/catalog/search",
        { catalog: { query: "morocho" } },
        { ...AGENTE, "request-id": "abc-123" },
      ),
    );
    expect(r.status).toBe(200);
    expect(r.headers.get("request-id")).toBe("abc-123");
    const cuerpo = (await r.json()) as { products: { title: string }[] };
    expect(cuerpo.products.map((p) => p.title)).toEqual(["Morocho"]);
    // También acepta la entrada sin envolver en "catalog".
    const plano = await app(post("/ucp/catalog/search", { query: "café" }, AGENTE));
    expect(((await plano.json()) as { products: unknown[] }).products).toHaveLength(1);
  });

  it("REST UCP: lookup, product y errores", async () => {
    const { app } = await appConCatalogo();
    const sinAgente = await app(post("/ucp/catalog/search", { query: "pan" }));
    expect(sinAgente.status).toBe(400);
    expect(((await sinAgente.json()) as { messages: { code: string }[] }).messages[0]?.code).toBe(
      "invalid_ucp_agent",
    );
    expect((await app(post("/ucp/catalog/search", "{no json", AGENTE))).status).toBe(400);
    expect((await app(post("/ucp/catalog/search", {}, AGENTE))).status).toBe(400);
    expect(
      (await app(post("/ucp/catalog/search", { query: "x", pagination: { cursor: "??" } }, AGENTE)))
        .status,
    ).toBe(400);
    expect((await app(post("/ucp/catalog/search", "x".repeat(70_000), AGENTE))).status).toBe(413);
    expect((await app(post("/ucp/catalog/lookup", { ids: [] }, AGENTE))).status).toBe(400);
    const muchos = await app(
      post("/ucp/catalog/lookup", { ids: Array.from({ length: 51 }, (_, i) => `x${i}`) }, AGENTE),
    );
    expect(muchos.status).toBe(400);
    const lookup = await app(post("/ucp/catalog/lookup", { ids: ["prod_x"] }, AGENTE));
    expect(((await lookup.json()) as { messages: { code: string }[] }).messages[0]?.code).toBe(
      "not_found",
    );
    expect((await app(post("/ucp/catalog/product", { id: "prod_x" }, AGENTE))).status).toBe(404);
    expect((await app(post("/ucp/catalog/product", {}, AGENTE))).status).toBe(400);
    expect((await app(post("/ucp/catalog/otra", {}, AGENTE))).status).toBe(404);
    expect((await app(get("/ucp/catalog/search"))).status).toBe(405);
  });

  it("MCP por HTTP: JSON-RPC, notificaciones 202, lotes y orígenes", async () => {
    const { app } = await appConCatalogo();
    const r = await app(post("/mcp", { jsonrpc: "2.0", id: 1, method: "tools/list" }));
    expect(((await r.json()) as { result: { tools: unknown[] } }).result.tools).toHaveLength(5);
    expect(
      (await app(post("/mcp", { jsonrpc: "2.0", method: "notifications/initialized" }))).status,
    ).toBe(202);
    expect((await app(post("/mcp", [{ jsonrpc: "2.0", id: 1, method: "ping" }]))).status).toBe(400);
    expect((await app(post("/mcp", "{"))).status).toBe(400);
    expect((await app(post("/mcp", "x".repeat(70_000)))).status).toBe(413);
    expect((await app(get("/mcp"))).status).toBe(405);
    const ajeno = await app(
      post("/mcp", { jsonrpc: "2.0", id: 1, method: "ping" }, { origin: "https://malo.example" }),
    );
    expect(ajeno.status).toBe(403);
    const { app: conOrigen } = await appConCatalogo({
      ...CONFIG,
      origenesMcp: ["https://panel.example"],
    });
    const permitido = await conOrigen(
      post("/mcp", { jsonrpc: "2.0", id: 1, method: "ping" }, { origin: "https://panel.example" }),
    );
    expect(permitido.status).toBe(200);
  });

  it("vitrina: inicio con búsqueda, producto, 404, llms.txt y sitemap", async () => {
    const { app } = await appConCatalogo();
    const inicio = await (await app(get("/"))).text();
    expect(inicio).toContain("Dulces de la Esquina");
    expect(inicio).toContain('"@type":"Store"');
    const busqueda = await (await app(get("/?q=helado"))).text();
    expect(busqueda).toContain("1 resultado para");
    const nada = await (await app(get("/?q=bicicleta"))).text();
    expect(nada).toContain("No encontramos");
    const producto = await app(get("/p/torta-de-tres-leches"));
    const html = await producto.text();
    expect(html).toContain("Pedir por WhatsApp");
    expect(html).toContain("Agotado");
    expect(html).toContain('"availability":"https://schema.org/OutOfStock"');
    expect((await app(get("/p/no-existe"))).status).toBe(404);
    expect((await app(get("/p/MAYUS"))).status).toBe(404);
    const llms = await (await app(get("/llms.txt"))).text();
    expect(llms).toContain("/.well-known/ucp");
    expect(llms).toContain("[Pan de yuca](https://dulces.example.com/p/pan-de-yuca)");
    expect(await (await app(get("/sitemap.xml"))).text()).toContain(
      "<loc>https://dulces.example.com/p/morocho</loc>",
    );
    expect(
      (await app(new Request("https://dulces.example.com/", { method: "DELETE" }))).status,
    ).toBe(405);
  });

  it("sin negocio configurado: vitrina 503 y UCP not_configured", async () => {
    const db = new DbNode(":memory:");
    const app = crearApp(db, CONFIG);
    expect((await app(get("/"))).status).toBe(503);
    expect(await (await app(get("/llms.txt"))).text()).toContain("todavía no está configurado");
    const r = await app(post("/ucp/catalog/search", { query: "pan" }, AGENTE));
    expect(r.status).toBe(503);
  });

  it("administración con token: negocio, catálogo y estado", async () => {
    const db = new DbNode(":memory:");
    await migrar(db);
    const app = crearApp(db, CONFIG);
    const auth = { authorization: `Bearer ${TOKEN}` };
    const put = (ruta: string, cuerpo: string, extra: Record<string, string> = auth) =>
      new Request(`https://dulces.example.com${ruta}`, {
        method: "PUT",
        headers: extra,
        body: cuerpo,
      });
    expect((await app(put("/admin/negocio", "{}", {}))).status).toBe(401);
    expect((await app(put("/admin/negocio", "{}", { authorization: "Bearer otro" }))).status).toBe(
      401,
    );
    expect((await app(put("/admin/negocio", "{x"))).status).toBe(400);
    expect(
      (await app(put("/admin/negocio", JSON.stringify({ nombre: "X", whatsapp: "123" })))).status,
    ).toBe(400);
    expect((await app(put("/admin/negocio", JSON.stringify(NEGOCIO)))).status).toBe(200);
    const vacio = await app(put("/admin/catalogo", "nombre,precio\nPan,cero"));
    expect(vacio.status).toBe(422);
    expect((await app(put("/admin/catalogo", 'nombre,precio\n"Pan'))).status).toBe(400);
    const ok = await app(put("/admin/catalogo", "nombre,precio\nPan,1"));
    expect(await ok.json()).toMatchObject({ estado: "importado", productos: 1 });
    const estado = await app(
      new Request("https://dulces.example.com/admin/estado", { headers: auth }),
    );
    expect(await estado.json()).toMatchObject({
      ultima_importacion: { origen: "admin", productos: 1 },
    });
    expect(
      (await app(new Request("https://dulces.example.com/admin/catalogo", { headers: auth })))
        .status,
    ).toBe(405);
    const sinToken = crearApp(db, { ...CONFIG, tokenAdmin: null });
    expect((await sinToken(put("/admin/negocio", "{}"))).status).toBe(404);
  });

  it("sincroniza la hoja a pedido y desde ahí manda la hoja", async () => {
    const { db } = await appConCatalogo();
    const auth = { authorization: `Bearer ${TOKEN}` };
    const pedir = (app: ReturnType<typeof crearApp>, cabeceras: Record<string, string> = auth) =>
      app(
        new Request("https://dulces.example.com/admin/sincronizar", {
          method: "POST",
          headers: cabeceras,
        }),
      );
    expect((await pedir(crearApp(db, CONFIG))).status).toBe(409);
    let hoja = CSV;
    const conHoja = crearApp(
      db,
      { ...CONFIG, hojaCsv: "https://docs.google.com/hoja.csv" },
      (async () => new Response(hoja)) as unknown as typeof fetch,
    );
    expect((await pedir(conHoja, {})).status).toBe(401);
    // Mismo contenido que lo cargado a mano: se importa una vez para anotar el nuevo origen.
    expect(await (await pedir(conHoja)).json()).toMatchObject({
      estado: "importado",
      origen: "docs.google.com",
    });
    expect(await (await pedir(conHoja)).json()).toEqual({ estado: "sin-cambios" });
    hoja = "nombre,precio\nPan,desde $2 al mes";
    expect(await (await pedir(conHoja)).json()).toMatchObject({ productos: 1 });
    hoja = "nombre,precio\nPan,consultar";
    expect((await pedir(conHoja)).status).toBe(422);
    const estado = await conHoja(
      new Request("https://dulces.example.com/admin/estado", { headers: auth }),
    );
    expect(await estado.json()).toMatchObject({
      hoja_configurada: true,
      ultima_importacion: { productos: 1 },
    });
  });

  it("responde 500 sin filtrar detalles si la base falla", async () => {
    const roto = {
      todos: async () => {
        throw new Error("disco lleno /ruta/secreta");
      },
      primero: async () => {
        throw new Error("disco lleno /ruta/secreta");
      },
      lote: async () => undefined,
    };
    const app = crearApp(roto, CONFIG);
    const r = await app(get("/"));
    expect(r.status).toBe(500);
    expect(await r.text()).not.toContain("secreta");
  });
});
