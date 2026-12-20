import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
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

  it("inicio: categorías, etiquetas y bloque para agentes", async () => {
    const { app } = await appConCatalogo();
    const html = await (await app(get("/"))).text();
    expect(html).toContain('aria-label="Categorías"');
    expect(html).toContain('href="#cat-tortas"');
    expect(html).toContain("opciones</span>");
    expect(html).toContain('href="/.well-known/ucp"');
    const busqueda = await (await app(get("/?q=morocho"))).text();
    expect(busqueda).not.toContain('aria-label="Categorías"');
    expect(busqueda).toContain("Ver todo");
  });
});
