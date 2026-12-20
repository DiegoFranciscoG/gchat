// Genera src/web/fuente.ts con la fuente Plus Jakarta Sans (latín, variable, OFL-1.1) en base64,
// para que Node y Cloudflare Workers la sirvan sin archivos estáticos ni CDN externos.
// Uso: node herramientas/generar_fuente.mjs (tras cambiar assets/fuentes/*.woff2).
import { readFileSync, writeFileSync } from "node:fs";

const origen = "assets/fuentes/plus-jakarta-sans-latin-wght-normal.woff2";
const base64 = readFileSync(origen).toString("base64");
writeFileSync(
  "src/web/fuente.ts",
  `// Generado por herramientas/generar_fuente.mjs desde ${origen}. No editar a mano.
// Plus Jakarta Sans © The Plus Jakarta Sans Project Authors, SIL Open Font License 1.1
// (assets/fuentes/OFL.txt).
export const FUENTE_WOFF2_BASE64 =
  "${base64}";
`,
);
console.log(`src/web/fuente.ts: ${base64.length} caracteres`);
