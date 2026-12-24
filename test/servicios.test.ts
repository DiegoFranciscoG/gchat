import { describe, expect, it } from "vitest";
import { importarCatalogo } from "../src/importar/catalogo.js";
import { nombreRed, telefonoLegible } from "../src/web/servicios.js";
import { AGENTE, ALDABA, appAldaba, CSV_ALDABA, post } from "./ayuda.js";

const get = (ruta: string) => new Request(`https://dulces.example.com${ruta}`);
interface NodoLd {
  "@type"?: string;
  offers?: Record<string, unknown>[];
}
const jsonLd = (html: string): NodoLd[] =>
  JSON.parse(/<script type="application\/ld\+json">(.+?)<\/script>/s.exec(html)?.[1] ?? "null")[
    "@graph"
  ];

interface RespuestaUcp {
  products: {
    title: string;
    variants: { price: { amount: number }; metadata: Record<string, Record<string, string>> }[];
  }[];
  messages: { code: string; presentation: string; path: string; content: string }[];
}

describe("Aldaba Software, la tienda publicada", () => {
  it("la hoja tiene los once servicios, sin errores y con su precio de partida", () => {
    const r = importarCatalogo(CSV_ALDABA);
    expect(r.errores).toEqual([]);
    expect(r.productos.map((p) => [p.titulo, (p.variantes[0]?.precioCentavos ?? 0) / 100])).toEqual(
      [
        ["Google Maps y WhatsApp Business", 60],
        ["Página web con botón de WhatsApp", 240],
        ["Menú digital con QR", 90],
        ["Catálogo y tienda virtual", 420],
        ["Chatbot para WhatsApp", 150],
        ["Sistema de citas y recordatorios", 150],
        ["Inventario, ventas y facturación SRI", 350],
        ["Del Excel a un sistema web", 300],
        ["Membresías y órdenes de trabajo", 300],
        ["Limpieza de bases de datos", 50],
        ["Mantenimiento", 20],
      ],
    );
    expect(r.productos.every((p) => p.variantes[0]?.desde)).toBe(true);
    expect(r.productos.filter((p) => p.variantes[0]?.periodo).map((p) => p.titulo)).toEqual([
      "Mantenimiento",
    ]);
  });

  it("portada: lema, grupos, precios de partida y cobro mensual a la vista", async () => {
    const { app } = await appAldaba();
    const html = await (await app(get("/"))).text();
    expect(html).toContain("<h1>Que tus clientes toquen tu puerta.</h1>");
    expect(html).toContain("Lunes a sábado, de 7:00 a 22:00.");
    expect(html).toContain('href="/#cat-que-te-encuentren"');
    expect(html).toContain(
      '<span class="precio-nota">desde</span> <span class="precio-monto">$20</span> <span class="precio-nota">al mes</span>',
    );
    expect(html).toContain("Precios al 24 de diciembre de 2026");
    expect(html).toContain('content="https://dulces.example.com/medios/puerta-aldaba.webp"');
    expect(html).not.toMatch(/<svg|<script(?! type="application\/ld\+json")|style="/);
    expect(html.match(/class="fila"/g)).toHaveLength(11);
  });

  it("búsqueda con las palabras de un cliente", async () => {
    const { app } = await appAldaba();
    const primero = async (q: string) =>
      /class="fila-nombre">([^<]+)</.exec(
        await (await app(get(`/?q=${encodeURIComponent(q)}`))).text(),
      )?.[1];
    expect(await primero("pagina web")).toBe("Página web con botón de WhatsApp");
    expect(await primero("facturas")).toBe("Inventario, ventas y facturación SRI");
    expect(await primero("reservar citas")).toBe("Sistema de citas y recordatorios");
    expect(await primero("bot")).toBe("Chatbot para WhatsApp");
    expect(await primero("necesito una tienda virtual para mi local")).toBe(
      "Catálogo y tienda virtual",
    );
    expect(await primero("pasar mi excel a un sistema")).toBe("Del Excel a un sistema web");
    expect(await primero("QR")).toBe("Menú digital con QR");
    const nada = await (await app(get("/?q=helicoptero"))).text();
    expect(nada).toContain('Nada con "helicoptero"');
  });

  it("ficha: muestra el mismo mensaje que abre en WhatsApp, al número de Aldaba", async () => {
    const { app } = await appAldaba();
    const html = await (await app(get("/p/mantenimiento"))).text();
    const enlace = new URL(
      (/class="boton" href="([^"]+)"/.exec(html)?.[1] ?? "").replaceAll("&amp;", "&"),
    );
    expect(enlace.origin + enlace.pathname).toBe("https://wa.me/593981228046");
    const mensaje = enlace.searchParams.get("text") ?? "";
    expect(mensaje).toContain("- Mantenimiento: desde $20 al mes");
    expect(html).toContain(mensaje.replaceAll("\n", "<br>"));
    const conOtros = await (await app(get("/p/chatbot-para-whatsapp"))).text();
    expect(conOtros).toContain('href="/p/sistema-de-citas-y-recordatorios"');
  });

  it("JSON-LD: servicio profesional, precio mínimo e impuestos; nunca un precio final falso", async () => {
    const { app } = await appAldaba();
    const [negocio, web] = jsonLd(
      await (await app(get("/p/pagina-web-con-boton-de-whatsapp"))).text(),
    );
    expect(negocio).toMatchObject({
      "@type": "ProfessionalService",
      name: "Aldaba Software",
      telephone: "+593981228046",
      sameAs: [ALDABA.web, ...ALDABA.redes],
    });
    expect(web?.["@type"]).toBe("Service");
    const oferta = web?.offers?.[0];
    expect(oferta).not.toHaveProperty("price");
    expect(oferta?.priceSpecification).toEqual({
      "@type": "PriceSpecification",
      minPrice: "240.00",
      priceCurrency: "USD",
      valueAddedTaxIncluded: true,
    });
    const [, mensual] = jsonLd(await (await app(get("/p/mantenimiento"))).text());
    expect(mensual?.offers?.[0]?.priceSpecification).toMatchObject({
      "@type": "UnitPriceSpecification",
      minPrice: "20.00",
      unitCode: "MON",
    });
  });

  it("UCP: avisa junto a cada precio que es de partida o mensual", async () => {
    const { app } = await appAldaba();
    const r = (await (
      await app(post("/ucp/catalog/search", { filters: {}, pagination: { limit: 20 } }, AGENTE))
    ).json()) as RespuestaUcp;
    expect(r.products).toHaveLength(11);
    expect(r.messages).toHaveLength(11);
    expect(r.messages[10]).toEqual({
      type: "warning",
      code: "starting_price",
      presentation: "disclosure",
      path: "$.products[10].price_range",
      content:
        "Mantenimiento: desde $20 al mes. Es un precio de partida; el valor final lo confirma el negocio.",
    });
    const extension = r.products[10]?.variants[0]?.metadata["io.github.diegofranciscog.gchat"];
    expect(extension).toMatchObject({
      price_text: "desde $20 al mes",
      price_type: "starting_from",
      billing_period: "month",
    });
  });

  it("MCP: el pedido separa el pago único del mensual y va al número de Aldaba", async () => {
    const { app } = await appAldaba();
    const llamar = async (name: string, args: unknown) => {
      const r = await app(
        post("/mcp", {
          jsonrpc: "2.0",
          id: 1,
          method: "tools/call",
          params: { name, arguments: args },
        }),
      );
      return ((await r.json()) as { result: { structuredContent: Record<string, never> } }).result
        .structuredContent as Record<string, unknown>;
    };
    const buscar = async (query: string) => {
      const r = (await llamar("search_catalog", { catalog: { query } })) as {
        products: { variants: { id: string }[] }[];
      };
      return r.products[0]?.variants[0]?.id;
    };
    const pedido = await llamar("pedido_whatsapp", {
      lineas: [
        { variante_id: await buscar("pagina web"), cantidad: 1 },
        { variante_id: await buscar("mantenimiento"), cantidad: 1 },
      ],
    });
    expect(pedido).toMatchObject({
      total: { amount: 24000, currency: "USD" },
      total_es_de_partida: true,
      cobros_periodicos: [{ amount: 2000, currency: "USD", periodo: "mes", es_de_partida: true }],
    });
    const enlace = new URL(pedido.whatsapp_url as string);
    expect(enlace.pathname).toBe("/593981228046");
    expect(enlace.searchParams.get("text")).toContain("Total: desde $240 más desde $20 al mes");
    expect(await llamar("info_negocio", {})).toMatchObject({
      tipo: "servicios",
      cobertura: ALDABA.cobertura,
      nota_precios: ALDABA.notaPrecios,
    });
  });

  it("llms.txt lista los servicios con su precio escrito completo", async () => {
    const { app } = await appAldaba();
    const llms = await (await app(get("/llms.txt"))).text();
    expect(llms).toContain("## Servicios");
    expect(llms).toContain(
      "[Mantenimiento](https://dulces.example.com/p/mantenimiento): desde $20 al mes.",
    );
    expect(llms).toContain("- Catálogo actualizado: 24 de diciembre de 2026");
  });

  it("nombres de redes y teléfono como los lee una persona", () => {
    expect(nombreRed("https://www.tiktok.com/@aldaba.software")).toBe("TikTok @aldaba.software");
    expect(nombreRed("https://red.example/a/b")).toBe("red.example");
    expect(telefonoLegible("593981228046")).toBe("+593 98 122 8046");
    expect(telefonoLegible("14155550123")).toBe("+14155550123");
  });
});
