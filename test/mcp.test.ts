import { describe, expect, it } from "vitest";
import { migrar } from "../src/almacen/repositorio.js";
import { DbNode } from "../src/almacen/sqlite-node.js";
import { ServidorMcp } from "../src/mcp/servidor.js";
import { CONFIG, dbConCatalogo } from "./ayuda.js";

const MODERNA = {
  "io.modelcontextprotocol/protocolVersion": "2026-07-28",
  "io.modelcontextprotocol/clientCapabilities": {},
};

async function servidor() {
  return new ServidorMcp(await dbConCatalogo(), CONFIG);
}

type R = {
  result: Record<string, unknown> & { structuredContent: Record<string, unknown> };
  error?: { code: number; message: string };
};

describe("servidor MCP", () => {
  it("apretón de manos clásico y lista de herramientas", async () => {
    const s = await servidor();
    const ini = (await s.atender({
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: { protocolVersion: "2025-06-18" },
    })) as R;
    expect(ini.result.protocolVersion).toBe("2025-06-18");
    const viejo = (await s.atender({
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: { protocolVersion: "2024-01-01" },
    })) as R;
    expect(viejo.result.protocolVersion).toBe("2025-11-25");
    const lista = (await s.atender({ jsonrpc: "2.0", id: 2, method: "tools/list" })) as R;
    expect((lista.result.tools as { name: string }[]).map((t) => t.name)).toEqual([
      "search_catalog",
      "lookup_catalog",
      "get_product",
      "pedido_whatsapp",
      "info_negocio",
    ]);
    expect(await s.atender({ jsonrpc: "2.0", method: "notifications/initialized" })).toBeNull();
    expect(((await s.atender({ jsonrpc: "2.0", id: 3, method: "ping" })) as R).result).toEqual({});
  });

  it("era moderna: server/discover y metadatos en cada respuesta", async () => {
    const s = await servidor();
    const r = (await s.atender({
      jsonrpc: "2.0",
      id: 1,
      method: "server/discover",
      params: { _meta: MODERNA },
    })) as R;
    expect(r.result).toMatchObject({
      resultType: "complete",
      supportedVersions: ["2026-07-28", "2025-11-25", "2025-06-18", "2025-03-26"],
    });
    expect(r.result._meta).toEqual({
      "io.modelcontextprotocol/serverInfo": { name: "gchat", version: "0.1.0" },
    });
    const malo = (await s.atender({
      jsonrpc: "2.0",
      id: 2,
      method: "tools/list",
      params: { _meta: { ...MODERNA, "io.modelcontextprotocol/protocolVersion": "2099-01-01" } },
    })) as R;
    expect(malo.error?.code).toBe(-32022);
    const sinCap = (await s.atender({
      jsonrpc: "2.0",
      id: 3,
      method: "tools/list",
      params: { _meta: { "io.modelcontextprotocol/protocolVersion": "2026-07-28" } },
    })) as R;
    expect(sinCap.error?.code).toBe(-32602);
    expect(
      ((await s.atender({ jsonrpc: "2.0", id: 4, method: "server/discover" })) as R).error?.code,
    ).toBe(-32602);
  });

  it("search_catalog con el formato del enlace MCP de UCP", async () => {
    const s = await servidor();
    const r = (await s.atender({
      jsonrpc: "2.0",
      id: 1,
      method: "tools/call",
      params: {
        name: "search_catalog",
        arguments: {
          meta: { "ucp-agent": { profile: "https://agente.example/p" } },
          catalog: { query: "helado" },
        },
      },
    })) as R;
    expect(r.result.isError).toBe(false);
    const productos = r.result.structuredContent.products as { title: string }[];
    expect(productos[0]?.title).toBe("Helado de paila");
  });

  it("errores de parámetros: JSON-RPC -32602", async () => {
    const s = await servidor();
    const llamar = async (name: string, args: unknown) =>
      (await s.atender({
        jsonrpc: "2.0",
        id: 9,
        method: "tools/call",
        params: { name, arguments: args },
      })) as R;
    expect((await llamar("search_catalog", {})).error?.code).toBe(-32602);
    expect((await llamar("search_catalog", { catalog: {} })).error?.code).toBe(-32602);
    expect(
      (await llamar("search_catalog", { catalog: { query: "x", pagination: { cursor: "zz" } } }))
        .error?.code,
    ).toBe(-32602);
    expect(
      (
        await llamar("search_catalog", {
          meta: { "ucp-agent": { profile: "http://x" } },
          catalog: { query: "x" },
        })
      ).error?.code,
    ).toBe(-32602);
    expect(
      (
        await llamar("lookup_catalog", {
          catalog: { ids: Array.from({ length: 60 }, (_, i) => `x${i}`) },
        })
      ).error?.code,
    ).toBe(-32602);
    expect((await llamar("lookup_catalog", { catalog: { ids: [] } })).error?.code).toBe(-32602);
    expect((await llamar("get_product", { catalog: {} })).error?.code).toBe(-32602);
    expect((await llamar("pedido_whatsapp", { lineas: "no" })).error?.code).toBe(-32602);
    expect((await llamar("search_catalog", [])).error?.code).toBe(-32602);
    const desconocida = await llamar("borrar_todo", {});
    expect(desconocida.result.isError).toBe(true);
  });

  it("lookup_catalog, get_product, pedido_whatsapp e info_negocio", async () => {
    const s = await servidor();
    const llamar = async (name: string, args: unknown) =>
      (
        (await s.atender({
          jsonrpc: "2.0",
          id: 1,
          method: "tools/call",
          params: { name, arguments: args },
        })) as R
      ).result;
    const buscado = await llamar("search_catalog", { catalog: { query: "pan de yuca" } });
    const pan = (
      buscado.structuredContent.products as { id: string; variants: { id: string }[] }[]
    )[0];
    const lookup = await llamar("lookup_catalog", { catalog: { ids: [pan?.id] } });
    expect((lookup.structuredContent.products as unknown[]).length).toBe(1);
    const detalle = await llamar("get_product", { catalog: { id: pan?.id } });
    expect((detalle.structuredContent.product as { title: string }).title).toBe("Pan de yuca");
    const pedido = await llamar("pedido_whatsapp", {
      lineas: [{ variante_id: pan?.variants[0]?.id, cantidad: 6 }],
    });
    expect(pedido.structuredContent.total).toEqual({ amount: 210, currency: "USD" });
    expect(pedido.structuredContent.whatsapp_url).toMatch(/^https:\/\/wa\.me\/593990000000\?text=/);
    const info = await llamar("info_negocio", {});
    expect(info.structuredContent).toMatchObject({
      nombre: "Dulces de la Esquina",
      ciudad: "Cuenca",
    });
  });

  it("pedido_whatsapp avisa agotados, inexistentes y cantidades inválidas", async () => {
    const s = await servidor();
    const llamar = async (args: unknown) =>
      (
        (await s.atender({
          jsonrpc: "2.0",
          id: 1,
          method: "tools/call",
          params: { name: "pedido_whatsapp", arguments: args },
        })) as R
      ).result;
    const busca = await s.atender({
      jsonrpc: "2.0",
      id: 1,
      method: "tools/call",
      params: { name: "search_catalog", arguments: { catalog: { query: "helado" } } },
    });
    const variantes =
      (
        (busca as R).result.structuredContent.products as {
          variants: { id: string; title: string }[];
        }[]
      )[0]?.variants ?? [];
    const mora = variantes.find((v) => v.title === "Mora")?.id;
    const guanabana = variantes.find((v) => v.title === "Guanábana")?.id;
    const r = await llamar({
      lineas: [
        { variante_id: mora, cantidad: 2 },
        { variante_id: guanabana, cantidad: 1 },
        { variante_id: "var_x", cantidad: 1 },
      ],
    });
    expect(r.structuredContent).toMatchObject({
      agotadas: [guanabana],
      no_encontradas: ["var_x"],
      total: { amount: 400 },
    });
    expect((await llamar({ lineas: [{ variante_id: guanabana, cantidad: 1 }] })).isError).toBe(
      true,
    );
    expect((await llamar({ lineas: [{ variante_id: "var_x", cantidad: 1 }] })).isError).toBe(true);
    expect((await llamar({ lineas: [{ variante_id: mora, cantidad: 0 }] })).isError).toBe(true);
    expect((await llamar({ lineas: [] })).isError).toBe(true);
  });

  it("solicitudes inválidas y negocio sin configurar", async () => {
    const db = new DbNode(":memory:");
    await migrar(db);
    const s = new ServidorMcp(db, CONFIG);
    expect(((await s.atender([])) as R).error?.code).toBe(-32600);
    expect(((await s.atender({ jsonrpc: "1.0", id: 1, method: "x" })) as R).error?.code).toBe(
      -32600,
    );
    expect(await s.atender({ jsonrpc: "1.0", method: "x" })).toBeNull();
    expect(
      ((await s.atender({ jsonrpc: "2.0", id: 1, method: "x", params: [] })) as R).error?.code,
    ).toBe(-32602);
    expect(((await s.atender({ jsonrpc: "2.0", id: 1, method: "nada" })) as R).error?.code).toBe(
      -32601,
    );
    const r = (await s.atender({
      jsonrpc: "2.0",
      id: 1,
      method: "tools/call",
      params: { name: "info_negocio" },
    })) as R;
    expect(r.result.isError).toBe(true);
  });
});
