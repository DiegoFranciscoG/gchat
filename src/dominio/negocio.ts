/** Validación de los datos del negocio (archivo negocio.json o PUT /admin/negocio). */
import { z } from "zod";
import { NumeroInvalido, normalizarWhatsapp } from "../whatsapp/enlace.js";
import { esUrlHttps, limpiar } from "./texto.js";
import type { Negocio } from "./tipos.js";

const hora = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "hora en formato HH:MM");
const dia = z.enum(["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]);

const RUTA_MEDIO = /^\/medios\/[a-z0-9-]+\.(?:webp|avif|jpg|png)$/;
const imagen = z
  .string()
  .max(500)
  .default("")
  .refine(
    (u) => u === "" || esUrlHttps(u) || RUTA_MEDIO.test(u),
    "debe ser una URL https o un archivo de /medios/",
  );
const enlace = z.string().max(300).refine(esUrlHttps, "debe ser una URL https");

export const esquemaNegocio = z.object({
  nombre: z.string().min(1).max(80),
  tipo: z.enum(["tienda", "servicios"]).default("tienda"),
  lema: z.string().max(120).default(""),
  descripcion: z.string().max(500).default(""),
  whatsapp: z.string().min(8).max(20),
  ciudad: z.string().max(60).default(""),
  provincia: z.string().max(60).default(""),
  pais: z.string().length(2).default("EC"),
  direccion: z.string().max(160).default(""),
  horario: z
    .array(z.object({ dias: z.array(dia).min(1), abre: hora, cierra: hora }))
    .max(14)
    .default([]),
  moneda: z.string().length(3).default("USD"),
  portada: imagen,
  logo: imagen,
  cobertura: z.string().max(200).default(""),
  notaPrecios: z.string().max(300).default(""),
  impuestosIncluidos: z.boolean().default(false),
  correo: z.union([z.literal(""), z.email().max(120)]).default(""),
  web: z.union([z.literal(""), enlace]).default(""),
  redes: z.array(enlace).max(8).default([]),
});

/** Valores de los campos opcionales; completa los negocios guardados por versiones anteriores. */
export const NEGOCIO_BASE = {
  tipo: "tienda",
  lema: "",
  portada: "",
  logo: "",
  cobertura: "",
  notaPrecios: "",
  impuestosIncluidos: false,
  correo: "",
  web: "",
  redes: [] as string[],
} as const satisfies Partial<Negocio>;

export class NegocioInvalido extends Error {}

export function validarNegocio(entrada: unknown): Negocio {
  const r = esquemaNegocio.safeParse(entrada);
  if (!r.success) {
    throw new NegocioInvalido(
      r.error.issues.map((i) => `${i.path.join(".") || "(raíz)"}: ${i.message}`).join("; "),
    );
  }
  const d = r.data;
  let whatsapp: string;
  try {
    whatsapp = normalizarWhatsapp(d.whatsapp);
  } catch (e) {
    throw new NegocioInvalido(`whatsapp: ${e instanceof NumeroInvalido ? e.message : "inválido"}`);
  }
  return {
    nombre: limpiar(d.nombre, 80),
    tipo: d.tipo,
    lema: limpiar(d.lema, 120),
    descripcion: limpiar(d.descripcion, 500),
    whatsapp,
    ciudad: limpiar(d.ciudad, 60),
    provincia: limpiar(d.provincia, 60),
    pais: d.pais.toUpperCase(),
    direccion: limpiar(d.direccion, 160),
    horario: d.horario,
    moneda: d.moneda.toUpperCase(),
    portada: d.portada,
    logo: d.logo,
    cobertura: limpiar(d.cobertura, 200),
    notaPrecios: limpiar(d.notaPrecios, 300),
    impuestosIncluidos: d.impuestosIncluidos,
    correo: d.correo,
    web: d.web,
    redes: d.redes,
  };
}
