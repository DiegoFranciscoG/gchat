import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { importarCsv } from "../src/servicio.js";
import { FUENTE_WOFF2_BASE64 } from "../src/web/fuente.js";
import { horarioTexto, iniciales, RUTA_FUENTE, VERSION_ESTILOS } from "../src/web/vitrina.js";
import { appConCatalogo, NEGOCIO } from "./ayuda.js";

const get = (ruta: string) => new Request(`https://dulces.example.com${ruta}`);

describe("vitrina", () => {
  it("junta días seguidos del horario en un rango", () => {
    expect(horarioTexto(NEGOCIO)).toBe("lun–vie 07:00–19:00 · sáb 08:00–14:00");
    expect(
      horarioTexto({
        ...NEGOCIO,
        horario: [{ dias: ["Saturday", "Monday", "Tuesday"], abre: "09:00", cierra: "12:00" }],
      }),
    ).toBe("lun, mar, sáb 09:00–12:00");
  });

  it("iniciales para productos sin foto", () => {
    expect(iniciales("Torta de chocolate")).toBe("TC");
    expect(iniciales("Cachitos")).toBe("Ca");
    expect(iniciales("de la")).toBe("·");
  });

  it("sirve la fuente propia y la CSP la permite solo desde el mismo origen", async () => {
    const { app } = await appConCatalogo();
    const r = await app(get(RUTA_FUENTE));
    expect(r.headers.get("content-type")).toBe("font/woff2");
    expect(r.headers.get("cache-control")).toContain("immutable");
    const bytes = new Uint8Array(await r.arrayBuffer());
    expect(new TextDecoder().decode(bytes.slice(0, 4))).toBe("wOF2");
    const inicio = await app(get("/"));
    expect(inicio.headers.get("content-security-policy")).toContain("font-src 'self'");
    const html = await inicio.text();
    expect(html).toContain(`/estilos.css?v=${VERSION_ESTILOS}`);
    expect(html).not.toMatch(/style="/);
  });

  it("la fuente generada coincide con el archivo de assets", () => {
    expect(FUENTE_WOFF2_BASE64).toBe(
      readFileSync("assets/fuentes/plus-jakarta-sans-latin-wght-normal.woff2").toString("base64"),
    );
  });

  it("inicio: portada, menú de categorías, fotos y enlaces para agentes", async () => {
    const { app } = await appConCatalogo();
    const html = await (await app(get("/"))).text();
    expect(html).toContain('aria-label="Categorías"');
    expect(html).toContain('href="/#cat-tortas"');
    expect(html).toContain('class="portada-foto"');
    expect(html).toContain('property="og:image"');
    expect(html).toContain("images.unsplash.com/photo-1505253599537");
    expect(html).toContain("2 opciones</span>");
    expect(html).toContain('href="/.well-known/ucp"');
    expect(html).not.toMatch(/<svg/);
    const busqueda = await (await app(get("/?q=morocho"))).text();
    expect(busqueda).not.toContain('aria-label="Categorías"');
    expect(busqueda).toContain("Ver todo");
  });

  it("una tienda de productos también puede tener precios de partida", async () => {
    const { db, app } = await appConCatalogo();
    await importarCsv(
      db,
      "nombre,precio,talla\nMueble a medida,desde $120,\nCamiseta,8,M\nCamiseta,10,L\nCaja mensual,$25 al mes,",
      "x",
    );
    const html = await (await app(get("/"))).text();
    expect(html).toContain("Desde $120,00");
    expect(html).toContain("Desde $8,00");
    expect(html).toContain('<span class="tarjeta-precio">$25,00 al mes</span>');
    const llms = await (await app(get("/llms.txt"))).text();
    expect(llms).toContain("$8,00 a $10,00");
    const ficha = await (await app(get("/p/caja-mensual"))).text();
    expect(ficha).toContain('"price":"25.00"');
    expect(ficha).toContain('"unitCode":"MON"');
  });

  it("ficha: productos relacionados de la misma categoría, sin repetir el actual", async () => {
    const { app } = await appConCatalogo();
    const html = await (await app(get("/p/pan-de-yuca"))).text();
    expect(html).toContain("También te puede gustar");
    expect(html).toContain('href="/p/cachitos"');
    expect(html).not.toContain('<li class="producto-tarjeta"><a href="/p/pan-de-yuca"');
  });
});
