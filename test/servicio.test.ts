import { describe, expect, it } from "vitest";
import { leerConfig } from "../src/config.js";
import { NegocioInvalido, validarNegocio } from "../src/dominio/negocio.js";
import { escaparHtml, jsonParaScript, slug } from "../src/dominio/texto.js";
import {
  ImportacionRechazada,
  importarCsv,
  MAX_BYTES_CSV,
  sincronizarDesdeUrl,
} from "../src/servicio.js";
import { paginaInicio } from "../src/web/vitrina.js";
import { CONFIG, dbConCatalogo, NEGOCIO } from "./ayuda.js";

const respuesta =
  (cuerpo: string, init: ResponseInit = {}) =>
  async () =>
    new Response(cuerpo, init);

describe("servicio", () => {
  it("sincroniza desde la hoja publicada y no reimporta si no cambió", async () => {
    const db = await dbConCatalogo();
    const csv = "nombre,precio\nPan,1\nCafé,2";
    const r = await sincronizarDesdeUrl(
      db,
      "https://docs.google.com/hoja.csv",
      respuesta(csv) as typeof fetch,
    );
    expect(r).toMatchObject({ productos: 2, origen: "docs.google.com" });
    expect(
      await sincronizarDesdeUrl(
        db,
        "https://docs.google.com/hoja.csv",
        respuesta(csv) as typeof fetch,
      ),
    ).toBe("sin-cambios");
  });

  it("rechaza URLs sin https, respuestas con error y archivos grandes", async () => {
    const db = await dbConCatalogo();
    await expect(sincronizarDesdeUrl(db, "http://x.example/a.csv")).rejects.toThrow(
      ImportacionRechazada,
    );
    await expect(
      sincronizarDesdeUrl(
        db,
        "https://x.example/a.csv",
        respuesta("", { status: 404 }) as typeof fetch,
      ),
    ).rejects.toThrow("404");
    const grande = "a".repeat(MAX_BYTES_CSV + 1);
    await expect(
      sincronizarDesdeUrl(
        db,
        "https://x.example/a.csv",
        respuesta("x", {
          headers: { "content-length": String(MAX_BYTES_CSV + 1) },
        }) as typeof fetch,
      ),
    ).rejects.toThrow("2 MB");
    await expect(
      sincronizarDesdeUrl(db, "https://x.example/a.csv", respuesta(grande) as typeof fetch),
    ).rejects.toThrow("2 MB");
    await expect(importarCsv(db, grande, "x")).rejects.toThrow("2 MB");
  });

  it("una hoja sin productos válidos no borra el catálogo", async () => {
    const db = await dbConCatalogo();
    await expect(importarCsv(db, "nombre,precio\n", "x")).rejects.toThrow(ImportacionRechazada);
    const n = await db.primero<{ n: number }>("SELECT count(*) AS n FROM producto");
    expect(n?.n).toBe(8);
  });

  it("valida el negocio y normaliza el WhatsApp", () => {
    expect(validarNegocio(NEGOCIO).whatsapp).toBe("593990000000");
    expect(() => validarNegocio({ ...NEGOCIO, whatsapp: "abc12345" })).toThrow(NegocioInvalido);
    expect(() => validarNegocio({ ...NEGOCIO, portada: "http://inseguro.example/a.jpg" })).toThrow(
      NegocioInvalido,
    );
    expect(validarNegocio({ ...NEGOCIO, portada: undefined }).portada).toBe("");
    expect(() =>
      validarNegocio({ ...NEGOCIO, horario: [{ dias: ["Lunes"], abre: "8", cierra: "9" }] }),
    ).toThrow(NegocioInvalido);
    expect(() => validarNegocio("x")).toThrow(NegocioInvalido);
  });

  it("lee la configuración y exige https y tokens largos", () => {
    expect(leerConfig({})).toEqual({
      urlBase: "http://localhost:8787",
      tokenAdmin: null,
      origenesMcp: [],
      hojaCsv: null,
    });
    expect(
      leerConfig({
        GCHAT_URL_BASE: "https://a.example/",
        GCHAT_ORIGENES_MCP: "https://x, https://y",
      }),
    ).toMatchObject({
      urlBase: "https://a.example",
      origenesMcp: ["https://x", "https://y"],
    });
    expect(() => leerConfig({ GCHAT_URL_BASE: "http://a.example" })).toThrow("https");
    expect(() => leerConfig({ GCHAT_TOKEN_ADMIN: "corto" })).toThrow("32");
  });

  it("escapa HTML y JSON-LD para que el catálogo no inyecte código", () => {
    expect(escaparHtml(`<img src=x onerror="a('b')">&`)).toBe(
      "&lt;img src=x onerror=&quot;a(&#39;b&#39;)&quot;&gt;&amp;",
    );
    expect(jsonParaScript({ a: "</script><script>alert(1)</script>" })).not.toContain("</script>");
    expect(slug("Ñandú  Café!!")).toBe("nandu-cafe");
    const negocio = validarNegocio({ ...NEGOCIO, nombre: "<script>alert(1)</script>" });
    const html = paginaInicio(negocio, [], CONFIG, '"><img src=x>', 0);
    expect(html).not.toContain("<script>alert(1)");
    expect(html).not.toContain('"><img src=x>');
  });
});
