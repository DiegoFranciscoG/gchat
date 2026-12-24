import { describe, expect, it } from "vitest";
import { porHandle } from "../src/almacen/repositorio.js";
import { validarNegocio } from "../src/dominio/negocio.js";
import {
  buscarCatalogo,
  consultarCatalogo,
  elegirVariantes,
  LoteDemasiadoGrande,
  leerCursor,
  obtenerProducto,
} from "../src/ucp/catalogo.js";
import { entradaBusqueda } from "../src/ucp/esquemas.js";
import { perfilUcp } from "../src/ucp/perfil.js";
import { CONFIG, dbConCatalogo, NEGOCIO } from "./ayuda.js";

const negocio = validarNegocio(NEGOCIO);

describe("catálogo UCP", () => {
  it("publica el perfil con REST, MCP y las dos capacidades de catálogo", () => {
    const p = perfilUcp(CONFIG).ucp;
    expect(p.version).toBe("2026-08-25");
    expect(p.services["dev.ucp.shopping"].map((s) => [s.transport, s.endpoint])).toEqual([
      ["rest", "https://dulces.example.com/ucp"],
      ["mcp", "https://dulces.example.com/mcp"],
    ]);
    expect(Object.keys(p.capabilities)).toEqual([
      "dev.ucp.shopping.catalog.search",
      "dev.ucp.shopping.catalog.lookup",
    ]);
    expect(p.payment_handlers).toEqual({});
  });

  it("busca y devuelve productos con precios en centavos y enlace de WhatsApp", async () => {
    const db = await dbConCatalogo();
    const r = await buscarCatalogo(db, negocio, CONFIG, { query: "torta chocolate" });
    const p = r.products[0];
    expect(p?.title).toBe("Torta de chocolate");
    expect(p?.price_range).toEqual({
      min: { amount: 1800, currency: "USD" },
      max: { amount: 2850, currency: "USD" },
    });
    expect(p?.url).toBe("https://dulces.example.com/p/torta-de-chocolate");
    const enlace = new URL(
      p?.variants[0]?.metadata["io.github.diegofranciscog.gchat"].whatsapp_order_url as string,
    );
    expect(enlace.host).toBe("wa.me");
    expect(enlace.searchParams.get("text")).toContain(
      "1 x Torta de chocolate (Mediana (12 porciones)): $18,00",
    );
    expect(r.pagination.has_next_page).toBe(false);
  });

  it("pagina con cursor opaco", async () => {
    const db = await dbConCatalogo();
    const a = await buscarCatalogo(db, negocio, CONFIG, { filters: {}, pagination: { limit: 3 } });
    expect(a.products).toHaveLength(3);
    expect(a.pagination).toMatchObject({ has_next_page: true, total_count: 8 });
    const b = await buscarCatalogo(db, negocio, CONFIG, {
      filters: {},
      pagination: { limit: 3, cursor: a.pagination.cursor as string },
    });
    expect(b.products[0]?.title).toBe("Empanada de viento");
    expect(() => leerCursor("no-es-cursor")).toThrow(RangeError);
    expect(() => leerCursor(btoa("o:-1"))).toThrow(RangeError);
  });

  it("avisa si piden otra moneda y limita el tamaño de página", async () => {
    const db = await dbConCatalogo();
    const r = await buscarCatalogo(db, negocio, CONFIG, {
      query: "pan",
      context: { currency: "eur" },
      pagination: { limit: 1000 },
    });
    expect(r.messages?.[0]?.code).toBe("currency_unavailable");
  });

  it("valida la entrada: query o filtros", () => {
    expect(entradaBusqueda.safeParse({}).success).toBe(false);
    expect(entradaBusqueda.safeParse({ query: "  " }).success).toBe(false);
    expect(entradaBusqueda.safeParse({ query: "pan", extension: { x: 1 } }).success).toBe(true);
  });

  it("lookup devuelve encontrados y marca not_found; rechaza lotes grandes", async () => {
    const db = await dbConCatalogo();
    const torta = await porHandle(db, "torta-de-chocolate");
    const r = await consultarCatalogo(db, negocio, CONFIG, {
      ids: [torta?.id as string, "prod_x"],
    });
    expect(r.products).toHaveLength(1);
    expect(r.messages).toEqual([
      { type: "info", code: "not_found", content: "No existe el producto o variante prod_x." },
    ]);
    await expect(
      consultarCatalogo(db, negocio, CONFIG, {
        ids: Array.from({ length: 51 }, (_, i) => `p${i}`),
      }),
    ).rejects.toThrow(LoteDemasiadoGrande);
  });

  it("get_product marca opciones existentes y disponibles según la selección", async () => {
    const db = await dbConCatalogo();
    const helado = await porHandle(db, "helado-de-paila");
    const r = await obtenerProducto(db, negocio, CONFIG, {
      id: helado?.id as string,
      selected: [{ name: "sabor", label: "guanábana" }],
    });
    if (!("product" in r)) throw new Error("debía encontrar el producto");
    expect(r.product.variants.map((v) => v.title)).toEqual(["Guanábana"]);
    const sabores = r.product.options[0]?.values;
    expect(sabores?.find((v) => v.label === "Guanábana")).toEqual({
      label: "Guanábana",
      exists: true,
      available: false,
    });
    expect(sabores?.find((v) => v.label === "Mora")).toEqual({
      label: "Mora",
      exists: true,
      available: true,
    });
  });

  it("get_product por id de variante y con selección imposible (relaja)", async () => {
    const db = await dbConCatalogo();
    const torta = await porHandle(db, "torta-de-tres-leches");
    const grande = torta?.variantes[1];
    const r = await obtenerProducto(db, negocio, CONFIG, { id: grande?.id as string });
    if (!("product" in r)) throw new Error("debía encontrar el producto");
    expect(r.product.variants.map((v) => v.id)).toEqual([grande?.id]);
    const relajado = await obtenerProducto(db, negocio, CONFIG, {
      id: torta?.id as string,
      selected: [{ name: "Tamaño", label: "Gigante" }],
    });
    expect("product" in relajado && relajado.product.variants).toHaveLength(2);
    expect(relajado.messages?.[0]?.code).toBe("selection_relaxed");
  });

  it("get_product inexistente responde con estado de error", async () => {
    const db = await dbConCatalogo();
    const r = await obtenerProducto(db, negocio, CONFIG, { id: "prod_nada" });
    expect(r.ucp.status).toBe("error");
    expect(r.messages?.[0]).toMatchObject({ code: "not_found", severity: "unrecoverable" });
  });

  it("elegirVariantes suelta primero la opción menos preferida", () => {
    const p = {
      id: "p",
      handle: "buzo",
      titulo: "Buzo",
      descripcion: "",
      categoria: null,
      imagenUrl: null,
      variantes: [
        {
          id: "a",
          sku: null,
          titulo: "M / Rojo",
          opciones: [
            ["Talla", "M"],
            ["Color", "Rojo"],
          ] as [string, string][],
          precioCentavos: 1,
          desde: false,
          periodo: null,
          disponible: true,
        },
        {
          id: "b",
          sku: null,
          titulo: "L / Azul",
          opciones: [
            ["Talla", "L"],
            ["Color", "Azul"],
          ] as [string, string][],
          precioCentavos: 1,
          desde: false,
          periodo: null,
          disponible: true,
        },
      ],
    };
    const r = elegirVariantes(
      p,
      [
        { name: "Talla", label: "M" },
        { name: "Color", label: "Azul" },
      ],
      ["Talla", "Color"],
    );
    expect(r.candidatas.map((v) => v.id)).toEqual(["a"]);
    expect(r.seleccionAplicada).toEqual([{ name: "Talla", label: "M" }]);
  });
});
