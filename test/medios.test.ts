import { describe, expect, it } from "vitest";
import { NegocioInvalido, validarNegocio } from "../src/dominio/negocio.js";
import { servirMedio } from "../src/medios.js";
import { ALDABA } from "./ayuda.js";

describe("archivos de publico/", () => {
  it("sirve fotos y fuentes con su tipo y sin adivinarlo", async () => {
    const foto = await servirMedio("publico", ALDABA.portada);
    expect(foto?.headers.get("content-type")).toBe("image/webp");
    expect(foto?.headers.get("x-content-type-options")).toBe("nosniff");
    expect((await foto?.arrayBuffer())?.byteLength).toBeGreaterThan(1000);
    const fuente = await servirMedio("publico", "/fuentes/young-serif.woff2");
    expect(fuente?.headers.get("content-type")).toBe("font/woff2");
    expect((await servirMedio("publico", ALDABA.logo))?.status).toBe(200);
  });

  it.each([
    "/medios/../../package.json",
    "/medios/..%2f..%2f.env",
    "/medios/no-existe.webp",
    "/medios/puerta-aldaba.webp/",
    "/_headers",
    "/",
  ])("%s no sale de la carpeta", async (ruta) => {
    expect(await servirMedio("publico", ruta)).toBeNull();
  });

  it("el negocio solo acepta fotos https o de /medios/, y enlaces https", () => {
    expect(validarNegocio(ALDABA).logo).toBe("/medios/aldaba.webp");
    for (const cambio of [
      { portada: "/medios/../secreto.png" },
      { logo: "/otra/foto.png" },
      { redes: ["http://red.example/x"] },
      { correo: "sin-arroba" },
      { web: "javascript:alert(1)" },
    ]) {
      expect(() => validarNegocio({ ...ALDABA, ...cambio })).toThrow(NegocioInvalido);
    }
  });
});
