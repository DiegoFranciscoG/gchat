/**
 * Convierte la hoja de cálculo de la pyme en productos con variantes.
 *
 * Una fila = una variante. Las filas con el mismo nombre (o la misma columna "id") forman un
 * producto. Las columnas de opciones (talla, color, sabor…) o "opcion:<Nombre>" distinguen las
 * variantes. Las filas con errores no se importan y se informan con su número de fila.
 */
import { aCentavos, PrecioInvalido } from "../dominio/precio.js";
import { esUrlHttps, huella, limpiar, slug } from "../dominio/texto.js";
import type { Producto, Variante } from "../dominio/tipos.js";
import { leerCsv } from "./csv.js";

export const MAX_FILAS = 5000;

const ALIAS: Record<string, string> = {
  nombre: "nombre",
  producto: "nombre",
  titulo: "nombre",
  id: "id",
  handle: "id",
  descripcion: "descripcion",
  detalle: "descripcion",
  precio: "precio",
  pvp: "precio",
  categoria: "categoria",
  seccion: "categoria",
  imagen: "imagen",
  foto: "imagen",
  imagen_url: "imagen",
  disponible: "disponible",
  stock: "disponible",
  estado: "disponible",
  sku: "sku",
  codigo: "sku",
};

const OPCIONES_CONOCIDAS: Record<string, string> = {
  talla: "Talla",
  color: "Color",
  tamano: "Tamaño",
  sabor: "Sabor",
  presentacion: "Presentación",
  modelo: "Modelo",
  material: "Material",
};

export interface ErrorFila {
  fila: number; // número de fila como lo ve la persona en la hoja (la cabecera es la 1)
  mensaje: string;
}

export interface ResultadoImportacion {
  productos: Producto[];
  errores: ErrorFila[];
  filasLeidas: number;
}

function claveCabecera(c: string): string {
  return slug(c).replace(/-/g, "_");
}

export function interpretarDisponible(valor: string): boolean {
  const v = slug(valor);
  if (v === "") return true;
  if (/^\d+$/.test(v)) return Number(v) > 0;
  if (["no", "agotado", "false", "falso", "sin-stock", "0", "x"].includes(v)) return false;
  return true;
}

export function importarCatalogo(textoCsv: string): ResultadoImportacion {
  const filas = leerCsv(textoCsv);
  const cabecera = filas[0];
  if (!cabecera)
    return { productos: [], errores: [{ fila: 1, mensaje: "archivo vacío" }], filasLeidas: 0 };
  if (filas.length - 1 > MAX_FILAS) {
    return {
      productos: [],
      errores: [{ fila: 1, mensaje: `máximo ${MAX_FILAS} filas por catálogo` }],
      filasLeidas: filas.length - 1,
    };
  }

  const columnas = new Map<string, number>();
  const opciones: [string, number][] = [];
  cabecera.forEach((c, i) => {
    const original = c.trim();
    if (/^opcion\s*:/i.test(original)) {
      const nombre = limpiar(original.replace(/^opcion\s*:/i, ""), 40);
      if (nombre) opciones.push([nombre, i]);
      return;
    }
    const clave = claveCabecera(original);
    const campo = ALIAS[clave];
    if (campo && !columnas.has(campo)) columnas.set(campo, i);
    else if (OPCIONES_CONOCIDAS[clave]) opciones.push([OPCIONES_CONOCIDAS[clave], i]);
  });

  const errores: ErrorFila[] = [];
  for (const requerida of ["nombre", "precio"]) {
    if (!columnas.has(requerida))
      errores.push({ fila: 1, mensaje: `falta la columna "${requerida}"` });
  }
  if (errores.length > 0) return { productos: [], errores, filasLeidas: filas.length - 1 };

  const celda = (fila: string[], campo: string): string => {
    const i = columnas.get(campo);
    return i === undefined ? "" : (fila[i] ?? "");
  };

  const porHandle = new Map<string, Producto>();
  const skus = new Set<string>();

  filas.slice(1).forEach((fila, idx) => {
    const numero = idx + 2;
    if (fila.every((c) => c.trim() === "")) return;
    const titulo = limpiar(celda(fila, "nombre"), 140);
    if (!titulo) {
      errores.push({ fila: numero, mensaje: "falta el nombre" });
      return;
    }
    let precioCentavos: number;
    try {
      precioCentavos = aCentavos(celda(fila, "precio"));
    } catch (e) {
      errores.push({
        fila: numero,
        mensaje: e instanceof PrecioInvalido ? e.message : "precio inválido",
      });
      return;
    }
    const imagen = celda(fila, "imagen").trim();
    if (imagen && !esUrlHttps(imagen)) {
      errores.push({ fila: numero, mensaje: "la imagen debe ser un enlace https" });
      return;
    }
    const sku = limpiar(celda(fila, "sku"), 64) || null;
    if (sku) {
      if (skus.has(sku)) {
        errores.push({ fila: numero, mensaje: `sku repetido: ${sku}` });
        return;
      }
      skus.add(sku);
    }

    const handle = slug(celda(fila, "id") || titulo);
    if (!handle) {
      errores.push({ fila: numero, mensaje: "el nombre no tiene letras ni números" });
      return;
    }
    const valoresOpciones: [string, string][] = opciones
      .map(([nombre, i]): [string, string] => [nombre, limpiar(fila[i] ?? "", 60)])
      .filter(([, v]) => v !== "");

    let producto = porHandle.get(handle);
    if (!producto) {
      producto = {
        id: `prod_${huella(handle)}`,
        handle,
        titulo,
        descripcion: limpiar(celda(fila, "descripcion"), 2000),
        categoria: limpiar(celda(fila, "categoria"), 60) || null,
        imagenUrl: imagen || null,
        variantes: [],
      };
      porHandle.set(handle, producto);
    }
    const claveVariante = valoresOpciones.map(([n, v]) => `${n}=${v}`).join("|");
    if (
      producto.variantes.some(
        (v) => v.opciones.map(([n, x]) => `${n}=${x}`).join("|") === claveVariante,
      )
    ) {
      errores.push({ fila: numero, mensaje: `variante repetida de "${titulo}"` });
      return;
    }
    const variante: Variante = {
      id: `var_${huella(`${handle}#${sku ?? claveVariante}`)}`,
      sku,
      titulo: valoresOpciones.length ? valoresOpciones.map(([, v]) => v).join(" / ") : titulo,
      opciones: valoresOpciones,
      precioCentavos,
      disponible: interpretarDisponible(celda(fila, "disponible")),
    };
    producto.variantes.push(variante);
  });

  return { productos: [...porHandle.values()], errores, filasLeidas: filas.length - 1 };
}
