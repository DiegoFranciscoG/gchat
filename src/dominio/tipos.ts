/** Tipos del dominio. Los precios siempre se guardan en centavos (unidades menores ISO 4217). */

export interface HorarioDia {
  /** Días en inglés, como los pide schema.org: Monday … Sunday. */
  dias: Dia[];
  abre: string; // "08:00"
  cierra: string; // "18:30"
}

export type Dia =
  "Monday" | "Tuesday" | "Wednesday" | "Thursday" | "Friday" | "Saturday" | "Sunday";

export interface Negocio {
  nombre: string;
  descripcion: string;
  /** Número de WhatsApp en formato internacional, solo dígitos y sin "+": 593991234567. */
  whatsapp: string;
  ciudad: string;
  provincia: string;
  pais: string; // ISO 3166-1 alfa-2
  direccion: string;
  horario: HorarioDia[];
  moneda: string; // ISO 4217
  /** Foto de portada de la vitrina (https) o "" si no hay. Negocios guardados antes no la traen. */
  portada?: string;
}

export interface Variante {
  id: string;
  sku: string | null;
  titulo: string;
  /** Opciones en orden, por ejemplo [["Tamaño", "Grande"]]. */
  opciones: [string, string][];
  precioCentavos: number;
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
