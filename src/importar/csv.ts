/**
 * Lector CSV según RFC 4180: comillas dobles, comillas escapadas (""), saltos de línea dentro
 * de un campo y fin de línea CRLF o LF. Detecta coma o punto y coma (Excel en español exporta
 * con punto y coma).
 */

export class CsvInvalido extends Error {}

export function detectarSeparador(texto: string): "," | ";" {
  const primera = texto.split(/\r?\n/, 1)[0] ?? "";
  let comas = 0;
  let puntoYComa = 0;
  let enComillas = false;
  for (const c of primera) {
    if (c === '"') enComillas = !enComillas;
    else if (!enComillas && c === ",") comas++;
    else if (!enComillas && c === ";") puntoYComa++;
  }
  return puntoYComa > comas ? ";" : ",";
}

export function leerCsv(
  textoOriginal: string,
  separador = detectarSeparador(textoOriginal),
): string[][] {
  const texto = textoOriginal.startsWith("\uFEFF") ? textoOriginal.slice(1) : textoOriginal;
  const filas: string[][] = [];
  let fila: string[] = [];
  let campo = "";
  let i = 0;
  let enComillas = false;
  let campoConComillas = false;

  const cerrarCampo = () => {
    fila.push(campoConComillas ? campo : campo.trim());
    campo = "";
    campoConComillas = false;
  };
  const cerrarFila = () => {
    cerrarCampo();
    if (!(fila.length === 1 && fila[0] === "")) filas.push(fila);
    fila = [];
  };

  while (i < texto.length) {
    const c = texto[i] as string;
    if (enComillas) {
      if (c === '"') {
        if (texto[i + 1] === '"') {
          campo += '"';
          i += 2;
          continue;
        }
        enComillas = false;
        i++;
        continue;
      }
      campo += c;
      i++;
      continue;
    }
    if (c === '"') {
      if (campo.trim() !== "")
        throw new CsvInvalido(`comilla en medio de un campo (fila ${filas.length + 1})`);
      campo = "";
      enComillas = true;
      campoConComillas = true;
      i++;
    } else if (c === separador) {
      cerrarCampo();
      i++;
    } else if (c === "\r" || c === "\n") {
      cerrarFila();
      i += c === "\r" && texto[i + 1] === "\n" ? 2 : 1;
    } else {
      campo += c;
      i++;
    }
  }
  if (enComillas) throw new CsvInvalido("comillas sin cerrar al final del archivo");
  if (campo !== "" || fila.length > 0) cerrarFila();
  return filas;
}
