/** Tipos del dominio. Los precios siempre se guardan en centavos (unidades menores ISO 4217). */

export interface HorarioDia {
  /** Días en inglés, como los pide schema.org: Monday … Sunday. */
  dias: Dia[];
  abre: string; // "08:00"
  cierra: string; // "18:30"
}

export type Dia =
  "Monday" | "Tuesday" | "Wednesday" | "Thursday" | "Friday" | "Saturday" | "Sunday";

/** "tienda" vende productos con foto; "servicios" muestra una lista de precios sin fotos. */
export type TipoNegocio = "tienda" | "servicios";

/** Cada cuánto se cobra un precio que no es de pago único. */
export type Periodo = "mes" | "ano";

export interface Negocio {
  nombre: string;
  tipo: TipoNegocio;
  /** Frase de portada. Vacía = la portada usa el nombre. */
  lema: string;
  descripcion: string;
  /** Número de WhatsApp en formato internacional, solo dígitos y sin "+": 593991234567. */
  whatsapp: string;
  ciudad: string;
  provincia: string;
  pais: string; // ISO 3166-1 alfa-2
  direccion: string;
  horario: HorarioDia[];
  moneda: string; // ISO 4217
  /** Foto de portada: https o un archivo de publico/medios ("/medios/puerta.webp"). "" si no hay. */
  portada: string;
  /** Logo cuadrado para la cabecera y la pestaña del navegador, con las mismas reglas. */
  logo: string;
  /** Dónde atiende, en palabras del negocio: "En Cuenca, presencial. En el resto del país, remoto." */
  cobertura: string;
  /** Qué significan los precios: "Son de partida; el valor final va en la propuesta." */
  notaPrecios: string;
  /** true si los precios ya llevan impuestos; se publica en los datos estructurados. */
  impuestosIncluidos: boolean;
  correo: string;
  web: string;
  redes: string[];
}

/** Un precio como lo escribe el negocio: "$18", "desde $240", "desde $20 al mes". */
export interface Precio {
  precioCentavos: number;
  /** true = precio de partida ("desde"); el valor final lo confirma el negocio. */
  desde: boolean;
  /** null = pago único. */
  periodo: Periodo | null;
}

export interface Variante extends Precio {
  id: string;
  sku: string | null;
  titulo: string;
  /** Opciones en orden, por ejemplo [["Tamaño", "Grande"]]. */
  opciones: [string, string][];
  disponible: boolean;
}

export interface Producto {
  id: string;
  handle: string;
  titulo: string;
  descripcion: string;
  categoria: string | null;
  imagenUrl: string | null;
  variantes: Variante[];
}
