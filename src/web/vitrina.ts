/**
 * Vitrina web para tiendas de productos: HTML liviano y sin JavaScript, fotos grandes, modo oscuro
 * y fuente propia, con datos estructurados schema.org para buscadores y agentes que leen páginas.
 * Los negocios de servicios usan src/web/servicios.ts, que comparte de aquí los datos comunes. Todo texto del comerciante pasa por escaparHtml; el JSON-LD por jsonParaScript.
 */
import type { Config } from "../config.js";
import { formatearCentavos, textoPrecio } from "../dominio/precio.js";
import { escaparHtml as h, huella, jsonParaScript, slug } from "../dominio/texto.js";
import type { Negocio, Producto, Variante } from "../dominio/tipos.js";
import { tituloLinea } from "../ucp/catalogo.js";
import { enlaceWhatsapp, mensajePedido } from "../whatsapp/enlace.js";

const ORDEN_DIAS = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
] as const;
const DIAS_ES = ["lun", "mar", "mié", "jue", "vie", "sáb", "dom"];
const DIAS_LARGOS = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"];

/** La variante de menor precio: es la que se muestra cuando solo cabe uno. */
export function masBarata(p: Producto): Variante {
  return p.variantes.reduce((a, b) => (b.precioCentavos < a.precioCentavos ? b : a));
}

function rangoPrecio(p: Producto, moneda: string, corto = false): string {
  const barata = masBarata(p);
  const max = Math.max(...p.variantes.map((v) => v.precioCentavos));
  // "desde" ya dice que hay valores más altos; con un periodo, un rango se leería mal.
  if (barata.precioCentavos === max || p.variantes.some((v) => v.desde || v.periodo)) {
    const desde = barata.desde || barata.precioCentavos !== max;
    return textoPrecio({ ...barata, desde }, moneda, corto);
  }
  return `${formatearCentavos(barata.precioCentavos, moneda, corto)} a ${formatearCentavos(max, moneda, corto)}`;
}

/** "24 de diciembre de 2026", en la hora del negocio. */
export function fechaLarga(iso: string): string {
  return new Intl.DateTimeFormat("es-EC", {
    dateStyle: "long",
    timeZone: "America/Guayaquil",
  }).format(new Date(iso));
}

/** Las fotos propias se guardan como ruta; fuera de la página (og:image, JSON-LD) va completa. */
function absoluta(ruta: string, config: Config): string {
  return ruta.startsWith("/") ? `${config.urlBase}${ruta}` : ruta;
}

/** Junta tres o más días seguidos en un rango: lunes a viernes, no cinco nombres. */
function tramosDias(dias: Negocio["horario"][number]["dias"], nombres: string[], a: string) {
  const indices = dias
    .map((d) => ORDEN_DIAS.indexOf(d as (typeof ORDEN_DIAS)[number]))
    .filter((i) => i >= 0)
    .sort((x, y) => x - y);
  const tramos: string[] = [];
  let i = 0;
  while (i < indices.length) {
    let j = i;
    while (j + 1 < indices.length && indices[j + 1] === (indices[j] as number) + 1) j++;
    const tramo = indices.slice(i, j + 1).map((k) => nombres[k]);
    tramos.push(tramo.length >= 3 ? `${tramo[0]}${a}${tramo[tramo.length - 1]}` : tramo.join(", "));
    i = j + 1;
  }
  return tramos.join(", ");
}

/** "lun–vie 07:00–19:00 · sáb 08:00–14:00" */
export function horarioTexto(n: Negocio): string {
  return n.horario
    .map((t) => `${tramosDias(t.dias, DIAS_ES, "–")} ${t.abre}–${t.cierra}`)
    .join(" · ");
}

/** "Lunes a sábado, de 7:00 a 22:00." */
export function horarioFrase(n: Negocio): string {
  const hora = (h24: string) => h24.replace(/^0/, "");
  return n.horario
    .map((t) => {
      const dias = tramosDias(t.dias, DIAS_LARGOS, " a ");
      return `${dias.charAt(0).toUpperCase()}${dias.slice(1)}, de ${hora(t.abre)} a ${hora(t.cierra)}.`;
    })
    .join(" ");
}

const PALABRAS_VACIAS = new Set(["de", "del", "la", "las", "el", "los", "y", "con", "en", "a"]);

/** Iniciales para la portada de un producto sin foto: "Silla de comedor" → "SC". */
export function iniciales(titulo: string): string {
  const palabras = titulo.split(/\s+/).filter((w) => w && !PALABRAS_VACIAS.has(w.toLowerCase()));
  const primera = palabras[0];
  if (!primera) return "·";
  const segunda = palabras[1];
  if (!segunda) return (primera[0] ?? "").toUpperCase() + (primera[1] ?? "").toLowerCase();
  return `${primera[0] ?? ""}${segunda[0] ?? ""}`.toUpperCase();
}

export function negocioLd(n: Negocio, config: Config) {
  return {
    "@type": n.tipo === "servicios" ? "ProfessionalService" : "Store",
    "@id": `${config.urlBase}/#negocio`,
    name: n.nombre,
    description: n.descripcion || undefined,
    url: `${config.urlBase}/`,
    image: n.portada ? absoluta(n.portada, config) : undefined,
    logo: n.logo ? absoluta(n.logo, config) : undefined,
    slogan: n.lema || undefined,
    email: n.correo || undefined,
    sameAs: n.web || n.redes.length ? [n.web, ...n.redes].filter(Boolean) : undefined,
    telephone: `+${n.whatsapp}`,
    currenciesAccepted: n.moneda,
    address: {
      "@type": "PostalAddress",
      streetAddress: n.direccion || undefined,
      addressLocality: n.ciudad || undefined,
      addressRegion: n.provincia || undefined,
      addressCountry: n.pais,
    },
    openingHoursSpecification: n.horario.map((t) => ({
      "@type": "OpeningHoursSpecification",
      dayOfWeek: t.dias,
      opens: t.abre,
      closes: t.cierra,
    })),
  };
}

const UNIDAD_PERIODO = { mes: "MON", ano: "ANN" } as const;

/**
 * Un precio fijo va en Offer.price. Uno de partida va como minPrice, para que nadie lo lea como el
 * precio final; uno mensual o anual lleva su unidad (MON y ANN son códigos UN/CEFACT).
 */
function precioLd(v: Variante, n: Negocio) {
  const monto = (v.precioCentavos / 100).toFixed(2);
  const impuestos = n.impuestosIncluidos ? { valueAddedTaxIncluded: true } : {};
  if (!v.desde && !v.periodo) return { price: monto, priceCurrency: n.moneda, ...impuestos };
  return {
    ...(v.desde ? {} : { price: monto, priceCurrency: n.moneda }),
    priceSpecification: {
      "@type": v.periodo ? "UnitPriceSpecification" : "PriceSpecification",
      ...(v.desde ? { minPrice: monto } : { price: monto }),
      priceCurrency: n.moneda,
      ...impuestos,
      ...(v.periodo
        ? { unitCode: UNIDAD_PERIODO[v.periodo], unitText: v.periodo === "mes" ? "mes" : "año" }
        : {}),
    },
  };
}

export function productoLd(p: Producto, n: Negocio, config: Config) {
  const url = `${config.urlBase}/p/${encodeURIComponent(p.handle)}`;
  const servicio = n.tipo === "servicios";
  return {
    "@type": servicio ? "Service" : "Product",
    "@id": `${url}#producto`,
    name: p.titulo,
    description: p.descripcion || undefined,
    image: p.imagenUrl ? [p.imagenUrl] : undefined,
    category: p.categoria ?? undefined,
    url,
    ...(servicio
      ? {
          provider: { "@id": `${config.urlBase}/#negocio` },
          areaServed: { "@type": "Country", name: n.pais },
        }
      : {}),
    offers: p.variantes.map((v) => ({
      "@type": "Offer",
      name: v.opciones.length ? v.titulo : undefined,
      sku: v.sku ?? undefined,
      ...precioLd(v, n),
      availability: v.disponible ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
      itemCondition: servicio ? undefined : "https://schema.org/NewCondition",
      url,
      seller: { "@id": `${config.urlBase}/#negocio` },
    })),
  };
}

export function anclaCategoria(cat: string): string {
  return `cat-${slug(cat) || "otros"}`;
}

export function enlaceProducto(p: Producto): string {
  return `/p/${encodeURIComponent(p.handle)}`;
}

export interface Hoja {
  /** Ruta del CSS con su versión. */
  estilos: string;
  /** Fuentes que se piden antes de leer el CSS. */
  fuentes: string[];
  /** Valor de color-scheme. */
  esquema: "light dark" | "light";
}

const HOJA_TIENDA = (): Hoja => ({
  estilos: `/estilos.css?v=${VERSION_ESTILOS}`,
  fuentes: [RUTA_FUENTE],
  esquema: "light dark",
});

export function pagina(
  n: Negocio,
  config: Config,
  hoja: Hoja,
  datos: { titulo: string; descripcion: string; cuerpo: string; ld: unknown; ruta: string },
): string {
  const { titulo, descripcion, cuerpo, ld } = datos;
  const canonica = `${config.urlBase}${datos.ruta}`;
  const icono = n.logo ? `<link rel="icon" href="${h(n.logo)}">\n` : "";
  return `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="${hoja.esquema}">
<title>${h(titulo)}</title>
<meta name="description" content="${h(descripcion.slice(0, 160))}">
<link rel="canonical" href="${h(canonica)}">
<meta property="og:title" content="${h(titulo)}">
<meta property="og:description" content="${h(descripcion.slice(0, 200))}">
${n.portada ? `<meta property="og:image" content="${h(absoluta(n.portada, config))}">` : ""}
${icono}${hoja.fuentes.map((f) => `<link rel="preload" href="${f}" as="font" type="font/woff2" crossorigin>`).join("\n")}
<link rel="stylesheet" href="${hoja.estilos}">
<script type="application/ld+json">${jsonParaScript({ "@context": "https://schema.org", "@graph": ld })}</script>
</head>
<body>
${cuerpo}
</body>
</html>`;
}

function aviso(): string {
  return '<div class="aviso-superior">Pedidos por WhatsApp · Pago directo con el negocio</div>';
}

function cabecera(n: Negocio, categorias: string[]): string {
  const nav = categorias.length
    ? `<nav class="menu" aria-label="Categorías">${categorias
        .map((c) => `<a href="/#${anclaCategoria(c)}">${h(c)}</a>`)
        .join("")}</nav>`
    : "";
  return `${aviso()}
<header class="cabecera">
  <div class="contenedor cabecera-in">
    <a class="marca" href="/">${h(n.nombre)}</a>
    ${nav}
    <a class="boton boton-chico" href="${h(enlaceWhatsapp(n.whatsapp))}" rel="noopener">Pedir por WhatsApp</a>
  </div>
</header>`;
}

function pie(n: Negocio, actualizado: string | null): string {
  const lugar = [n.direccion, n.ciudad, n.provincia].filter(Boolean).join(", ");
  const horario = n.horario.length
    ? `<ul>${horarioTexto(n)
        .split(" · ")
        .map((l) => `<li>${h(l)}</li>`)
        .join("")}</ul>`
    : "<p>Consulta por WhatsApp</p>";
  const telefono = `+${n.whatsapp}`;
  return `<footer class="pie">
  <div class="contenedor pie-columnas">
    <div class="pie-marca">
      <p class="pie-nombre">${h(n.nombre)}</p>
      ${n.descripcion ? `<p>${h(n.descripcion)}</p>` : ""}
    </div>
    <div>
      <h2>Horario</h2>
      ${horario}
    </div>
    <div>
      <h2>Contacto</h2>
      <ul>
        ${lugar ? `<li>${h(lugar)}</li>` : ""}
        <li><a href="${h(enlaceWhatsapp(n.whatsapp))}" rel="noopener">WhatsApp ${h(telefono)}</a></li>
      </ul>
    </div>
    <div>
      <h2>Para asistentes de IA</h2>
      <ul>
        <li><a href="/.well-known/ucp">Perfil UCP</a></li>
        <li><a href="/llms.txt">llms.txt</a></li>
      </ul>
    </div>
  </div>
  <div class="contenedor pie-legal">
    <p>© ${new Date().getUTCFullYear()} ${h(n.nombre)}</p>
    <p>${actualizado ? `Catálogo actualizado el ${h(fechaLarga(actualizado))} · ` : ""}Publicado con GChat</p>
  </div>
</footer>`;
}

function foto(p: Producto, clase: string, ancho: number, alto: number, prioridad = false): string {
  return p.imagenUrl
    ? `<span class="${clase}"><img src="${h(p.imagenUrl)}" alt="${h(p.titulo)}" width="${ancho}" height="${alto}"${prioridad ? "" : ' loading="lazy"'} decoding="async"></span>`
    : `<span class="${clase} sin-foto" aria-hidden="true"><span>${h(iniciales(p.titulo))}</span></span>`;
}

function tarjeta(p: Producto, n: Negocio): string {
  const agotado = p.variantes.every((v) => !v.disponible);
  const barata = masBarata(p);
  const desde = barata.desde || new Set(p.variantes.map((v) => v.precioCentavos)).size > 1;
  const precio = textoPrecio({ ...barata, desde }, n.moneda);
  return `<li class="producto-tarjeta${agotado ? " agotado" : ""}">
  <a href="${enlaceProducto(p)}">
    <span class="tarjeta-media">
      ${foto(p, "tarjeta-foto", 600, 750)}
      ${agotado ? '<span class="sello">Agotado</span>' : ""}
    </span>
    <span class="tarjeta-nombre">${h(p.titulo)}</span>
    ${p.descripcion ? `<span class="tarjeta-resumen">${h(p.descripcion)}</span>` : ""}
    <span class="tarjeta-precio">${h(precio.charAt(0).toUpperCase() + precio.slice(1))}${p.variantes.length > 1 ? `<span class="tarjeta-opciones">${p.variantes.length} opciones</span>` : ""}</span>
  </a>
</li>`;
}

export function porCategoria(productos: Producto[]): Map<string, Producto[]> {
  const grupos = new Map<string, Producto[]>();
  for (const p of productos) {
    const c = p.categoria ?? "Otros";
    grupos.set(c, [...(grupos.get(c) ?? []), p]);
  }
  return grupos;
}

export function paginaInicio(
  n: Negocio,
  productos: Producto[],
  config: Config,
  busqueda: string,
  total: number,
  actualizado: string | null = null,
): string {
  const grupos = porCategoria(productos);
  const secciones = [...grupos.entries()]
    .map(
      ([cat, lista]) => `<section class="seccion" id="${anclaCategoria(cat)}">
  <div class="seccion-cab">
    <h2>${h(cat)}</h2>
    <p>${lista.length} producto${lista.length === 1 ? "" : "s"}</p>
  </div>
  <ul class="rejilla">${lista.map((p) => tarjeta(p, n)).join("")}</ul>
</section>`,
    )
    .join("\n");
  const vacio = busqueda
    ? `<div class="vacio"><p class="vacio-titulo">No encontramos "${h(busqueda)}"</p><p>Prueba con otra palabra o <a href="/">mira todo el catálogo</a>. También puedes preguntar por WhatsApp.</p></div>`
    : '<div class="vacio"><p class="vacio-titulo">El catálogo todavía está vacío</p></div>';
  const lugar = [n.ciudad, n.provincia].filter(Boolean).join(", ");
  const horario = horarioTexto(n);
  const portada = `<section class="portada${n.portada ? " con-foto" : ""}">
  ${n.portada ? `<img class="portada-foto" src="${h(n.portada)}" alt="" width="1800" height="1000" fetchpriority="high">` : ""}
  <div class="contenedor portada-in">
    ${lugar ? `<p class="portada-lugar">${h(lugar)}</p>` : ""}
    <h1>${h(n.lema || n.nombre)}</h1>
    ${n.descripcion ? `<p class="portada-texto">${h(n.descripcion)}</p>` : ""}
    <div class="portada-acciones">
      <a class="boton boton-claro" href="#catalogo">Ver productos</a>
      <a class="boton" href="${h(enlaceWhatsapp(n.whatsapp))}" rel="noopener">Escribir por WhatsApp</a>
    </div>
  </div>
</section>
<section class="datos" aria-label="Información del negocio">
  <div class="contenedor datos-in">
    ${horario ? `<div><p class="dato-titulo">Horario</p><p>${h(horario)}</p></div>` : ""}
    <div><p class="dato-titulo">Pedidos</p><p>Por WhatsApp, con el pedido ya escrito</p></div>
    <div><p class="dato-titulo">Pago</p><p>Se acuerda directamente con el negocio</p></div>
  </div>
</section>`;
  const cuerpo = `${cabecera(n, busqueda ? [] : [...grupos.keys()])}
<main>
  ${busqueda ? "" : portada}
  <div class="contenedor catalogo" id="catalogo">
    <div class="catalogo-cab">
      <h2>${busqueda ? "Resultados" : "Catálogo"}</h2>
      <form class="buscar" method="get" action="/" role="search">
        <label class="oculto" for="q">Buscar en el catálogo</label>
        <input id="q" name="q" type="search" value="${h(busqueda)}" maxlength="200" placeholder="Buscar productos">
        <button type="submit">Buscar</button>
      </form>
    </div>
    ${busqueda ? `<p class="conteo">${total} resultado${total === 1 ? "" : "s"} para "${h(busqueda)}" · <a href="/">Ver todo</a></p>` : ""}
    ${productos.length ? secciones : vacio}
  </div>
</main>
${pie(n, actualizado)}`;
  const enCiudad = n.ciudad ? ` en ${n.ciudad}` : "";
  return pagina(n, config, HOJA_TIENDA(), {
    titulo: `${n.nombre}${enCiudad}: catálogo`,
    descripcion: n.descripcion || `Catálogo de ${n.nombre}`,
    cuerpo,
    ld: [negocioLd(n, config), listaLd(productos, config)],
    ruta: "/",
  });
}

export function listaLd(productos: Producto[], config: Config) {
  return {
    "@type": "ItemList",
    itemListElement: productos.map((p, i) => ({
      "@type": "ListItem",
      position: i + 1,
      url: `${config.urlBase}${enlaceProducto(p)}`,
    })),
  };
}

export function paginaProducto(
  n: Negocio,
  p: Producto,
  config: Config,
  relacionados: Producto[] = [],
  actualizado: string | null = null,
): string {
  const filas = p.variantes
    .map((v) => {
      const enlace = enlaceWhatsapp(
        n.whatsapp,
        mensajePedido(n, [{ ...v, titulo: tituloLinea(p, v), cantidad: 1 }]),
      );
      return `<li class="opcion${v.disponible ? "" : " agotado"}">
  <span class="opcion-datos">
    <span class="opcion-nombre">${v.opciones.length ? h(v.titulo) : h(p.titulo)}</span>
    <span class="opcion-precio">${h(textoPrecio(v, n.moneda))}</span>
  </span>
  ${v.disponible ? `<a class="boton" href="${h(enlace)}" rel="noopener">Pedir por WhatsApp</a>` : '<span class="opcion-agotado">Agotado</span>'}
</li>`;
    })
    .join("\n");
  const horario = horarioTexto(n);
  const otros = relacionados.filter((r) => r.id !== p.id).slice(0, 4);
  const cuerpo = `${cabecera(n, [])}
<main class="contenedor ficha">
  <nav class="migas" aria-label="Ruta"><a href="/">Inicio</a><span aria-hidden="true">/</span>${p.categoria ? `<a href="/#${anclaCategoria(p.categoria)}">${h(p.categoria)}</a><span aria-hidden="true">/</span>` : ""}<span aria-current="page">${h(p.titulo)}</span></nav>
  <div class="ficha-grid">
    ${foto(p, "ficha-foto", 1000, 1250, true)}
    <div class="ficha-info">
      ${p.categoria ? `<p class="ficha-categoria">${h(p.categoria)}</p>` : ""}
      <h1>${h(p.titulo)}</h1>
      <p class="ficha-precio">${h(rangoPrecio(p, n.moneda))}</p>
      ${p.descripcion ? `<p class="ficha-descripcion">${h(p.descripcion)}</p>` : ""}
      <h2 class="ficha-sub">${p.variantes.length > 1 ? "Opciones" : "Pedido"}</h2>
      <ul class="opciones">${filas}</ul>
      <div class="detalles">
        <details open>
          <summary>Cómo pedir</summary>
          <p>Toca "Pedir por WhatsApp" en la opción que quieras. Se abre WhatsApp con el pedido ya escrito para ${h(n.nombre)}; solo tienes que enviarlo.</p>
        </details>
        <details>
          <summary>Pago y entrega</summary>
          <p>El pago y la entrega se acuerdan directamente con el negocio por WhatsApp.</p>
        </details>
        ${horario ? `<details><summary>Horario de atención</summary><p>${h(horario)}</p></details>` : ""}
      </div>
    </div>
  </div>
  ${
    otros.length
      ? `<section class="relacionados">
    <div class="seccion-cab"><h2>También te puede gustar</h2></div>
    <ul class="rejilla">${otros.map((r) => tarjeta(r, n)).join("")}</ul>
  </section>`
      : ""
  }
</main>
${pie(n, actualizado)}`;
  return pagina(n, config, HOJA_TIENDA(), {
    titulo: `${p.titulo} · ${n.nombre}`,
    descripcion: p.descripcion || p.titulo,
    cuerpo,
    ld: [negocioLd(n, config), productoLd(p, n, config)],
    ruta: enlaceProducto(p),
  });
}

export function paginaNoEncontrada(): string {
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="color-scheme" content="light dark"><title>No encontrado</title><link rel="stylesheet" href="/estilos.css?v=${VERSION_ESTILOS}"></head><body><main class="contenedor no-encontrado"><p class="ficha-categoria">Error 404</p><h1>No encontramos esa página</h1><p><a class="boton" href="/">Volver al catálogo</a></p></main></body></html>`;
}

/** llms.txt: resumen en Markdown para agentes que leen la web (propuesta llmstxt.org). */
export function llmsTxt(
  n: Negocio | null,
  productos: Producto[],
  config: Config,
  actualizado: string | null = null,
): string {
  if (!n) return "# GChat\n\nEste catálogo todavía no está configurado.\n";
  const servicios = n.tipo === "servicios";
  const lineas = productos
    .slice(0, 200)
    .map(
      (p) =>
        `- [${p.titulo.replace(/[[\]]/g, "")}](${config.urlBase}/p/${encodeURIComponent(p.handle)}): ${rangoPrecio(p, n.moneda, servicios)}${servicios && p.descripcion ? `. ${p.descripcion}` : ""}`,
    );
  const opcional = (etiqueta: string, valor: string) => (valor ? `\n- ${etiqueta}: ${valor}` : "");
  return `# ${n.nombre}

> ${n.descripcion || `Negocio${n.ciudad ? ` en ${n.ciudad}` : ""} que vende por WhatsApp.`}

- Ciudad: ${[n.ciudad, n.provincia].filter(Boolean).join(", ") || "no indicada"}
- Horario: ${horarioTexto(n) || "no indicado"}
- Pedidos: por WhatsApp (https://wa.me/${n.whatsapp}); el pago se acuerda con el negocio.${opcional("Zona que atiende", n.cobertura)}${opcional("Precios", n.notaPrecios)}${opcional("Web", n.web)}${opcional("Catálogo actualizado", actualizado ? fechaLarga(actualizado) : "")}

## Para agentes

- Perfil UCP: ${config.urlBase}/.well-known/ucp
- Catálogo UCP (REST): POST ${config.urlBase}/ucp/catalog/search, /ucp/catalog/lookup, /ucp/catalog/product
- Servidor MCP (HTTP): ${config.urlBase}/mcp (herramientas search_catalog, lookup_catalog, get_product, pedido_whatsapp, info_negocio)

## ${servicios ? "Servicios" : "Productos"}

${lineas.join("\n")}
`;
}

export function sitemap(productos: Producto[], config: Config): string {
  const urls = [
    `${config.urlBase}/`,
    ...productos.map((p) => `${config.urlBase}/p/${encodeURIComponent(p.handle)}`),
  ];
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((u) => `  <url><loc>${h(u)}</loc></url>`).join("\n")}
</urlset>
`;
}

export const RUTA_FUENTE = "/fuentes/plus-jakarta-sans.woff2";

/**
 * Estilos de la vitrina, con aspecto de tienda en línea: fondo blanco, fotos grandes, tipografía
 * única (Plus Jakarta Sans), un solo color de acción (verde, para pedir por WhatsApp) y pie oscuro.
 * Modo oscuro automático. Sin íconos ni estilos en línea (la CSP solo permite 'self').
 */
export const ESTILOS = `@font-face{font-family:"Plus Jakarta Sans";src:url(${RUTA_FUENTE}) format("woff2");font-weight:200 800;font-style:normal;font-display:swap}
:root{--fondo:#fff;--suave:#f5f4f1;--texto:#141414;--gris:#5e5e5e;--tenue:#8a8a8a;--linea:#e7e6e3;--accion:#0d7a44;--accion-hover:#0a6638;--accion-texto:#fff;--pie:#141414;--pie-texto:#ededed;--pie-tenue:#9a9a9a;--pie-linea:#2b2b2b}
@media (prefers-color-scheme:dark){:root{--fondo:#0f0f0f;--suave:#181818;--texto:#f2f2f2;--gris:#aaa;--tenue:#7c7c7c;--linea:#262626;--accion:#38c97b;--accion-hover:#55d38f;--accion-texto:#04150b;--pie:#080808;--pie-texto:#e8e8e8;--pie-tenue:#8a8a8a;--pie-linea:#222}}
*,*::before,*::after{box-sizing:border-box}
html{-webkit-text-size-adjust:100%;scroll-behavior:smooth;scroll-padding-top:88px}
body{margin:0;font-family:"Plus Jakarta Sans",system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;background:var(--fondo);color:var(--texto);font-size:16px;line-height:1.6;-webkit-font-smoothing:antialiased;text-rendering:optimizeLegibility}
a{color:inherit}img{display:block;max-width:100%}
h1,h2,p{margin:0}h1,h2{line-height:1.1;letter-spacing:-.02em}
.contenedor{width:100%;max-width:1280px;margin:0 auto;padding:0 32px}
.oculto{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
a:focus-visible,button:focus-visible,input:focus-visible,summary:focus-visible{outline:2px solid var(--accion);outline-offset:3px}
.boton{display:inline-flex;align-items:center;justify-content:center;min-height:48px;padding:0 24px;border-radius:6px;background:var(--accion);color:var(--accion-texto);font-weight:700;font-size:.95rem;text-decoration:none;white-space:nowrap;transition:background .15s}
.boton:hover{background:var(--accion-hover)}
.boton-chico{min-height:40px;padding:0 18px;font-size:.875rem}
.boton-claro{background:#fff;color:#141414}.boton-claro:hover{background:#ececec}
.aviso-superior{background:var(--texto);color:var(--fondo);text-align:center;font-size:.8125rem;font-weight:600;padding:9px 16px}
.cabecera{position:sticky;top:0;z-index:20;background:var(--fondo);border-bottom:1px solid var(--linea)}
.cabecera-in{display:flex;align-items:center;gap:32px;height:72px}
.marca{font-size:1.2rem;font-weight:800;letter-spacing:-.03em;text-decoration:none;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.menu{display:flex;gap:28px;margin-left:auto}
.menu a{font-size:.9375rem;font-weight:600;color:var(--gris);text-decoration:none;padding:6px 0;border-bottom:2px solid transparent}
.menu a:hover{color:var(--texto);border-color:var(--texto)}
.cabecera .boton{margin-left:auto}.menu+.boton{margin-left:8px}
.portada{position:relative;background:var(--suave);overflow:hidden}
.portada-foto{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.portada.con-foto::after{content:"";position:absolute;inset:0;background:linear-gradient(90deg,rgba(10,10,10,.78) 0%,rgba(10,10,10,.55) 45%,rgba(10,10,10,.1) 100%)}
.portada-in{position:relative;z-index:1;display:flex;flex-direction:column;justify-content:center;min-height:min(76vh,620px);padding-top:72px;padding-bottom:72px}
.con-foto .portada-in{color:#fff}
.portada-lugar{font-size:.9375rem;font-weight:600;opacity:.85;margin-bottom:16px}
.portada h1{font-size:clamp(2.75rem,6.2vw,5rem);font-weight:800;letter-spacing:-.035em;max-width:13ch}
.portada-texto{margin-top:20px;max-width:46ch;font-size:1.125rem;line-height:1.65;opacity:.9}
.portada-acciones{display:flex;flex-wrap:wrap;gap:12px;margin-top:36px}
.portada:not(.con-foto) .boton-claro{background:var(--texto);color:var(--fondo)}
.datos{border-bottom:1px solid var(--linea)}
.datos-in{display:grid;grid-template-columns:repeat(3,minmax(0,1fr))}
.datos-in div{padding:28px 32px}.datos-in div:first-child{padding-left:0}
.datos-in div+div{border-left:1px solid var(--linea)}
.dato-titulo{font-size:.8125rem;font-weight:700;color:var(--tenue);margin-bottom:4px}
.datos-in p:not(.dato-titulo){font-weight:600}
.catalogo{padding-top:72px;padding-bottom:96px}
.catalogo-cab{display:flex;flex-wrap:wrap;align-items:flex-end;justify-content:space-between;gap:20px 32px;padding-bottom:28px;border-bottom:1px solid var(--linea)}
.catalogo-cab h2{font-size:clamp(2rem,3.4vw,2.75rem);font-weight:800}
.buscar{display:flex;width:100%;max-width:420px}
.buscar input{flex:1;min-width:0;height:48px;padding:0 16px;border:1px solid var(--linea);border-right:0;border-radius:6px 0 0 6px;background:var(--fondo);color:inherit;font:inherit;font-size:1rem}
.buscar input::placeholder{color:var(--tenue)}
.buscar input:focus{outline:none;border-color:var(--texto)}
.buscar button{height:48px;padding:0 22px;border:0;border-radius:0 6px 6px 0;background:var(--texto);color:var(--fondo);font:inherit;font-weight:700;cursor:pointer}
.conteo{margin-top:24px;color:var(--gris)}.conteo a{color:var(--texto);font-weight:700}
.seccion{padding-top:56px}
.seccion-cab{display:flex;align-items:baseline;justify-content:space-between;gap:16px;margin-bottom:24px}
.seccion-cab h2{font-size:1.5rem;font-weight:800}
.seccion-cab p{color:var(--tenue);font-size:.9375rem}
.rejilla{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:40px 24px}
.producto-tarjeta a{display:flex;flex-direction:column;gap:4px;text-decoration:none}
.tarjeta-media{position:relative;display:block;margin-bottom:12px}
.tarjeta-foto,.ficha-foto{display:block;aspect-ratio:4/5;overflow:hidden;border-radius:8px;background:var(--suave)}
.tarjeta-foto img,.ficha-foto img{width:100%;height:100%;object-fit:cover;transition:transform .5s ease}
.producto-tarjeta a:hover .tarjeta-foto img{transform:scale(1.04)}
.sin-foto{display:grid;place-items:center;color:var(--tenue);font-size:2.5rem;font-weight:800;letter-spacing:-.04em}
.sello{position:absolute;top:12px;left:12px;padding:4px 10px;border-radius:4px;background:var(--fondo);color:var(--texto);font-size:.75rem;font-weight:700}
.agotado .tarjeta-foto{opacity:.6}
.tarjeta-nombre{font-weight:700;font-size:1.0625rem;letter-spacing:-.01em}
.producto-tarjeta a:hover .tarjeta-nombre{text-decoration:underline;text-underline-offset:3px}
.tarjeta-resumen{color:var(--gris);font-size:.9rem;line-height:1.5;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.tarjeta-precio{margin-top:4px;font-weight:600}
.tarjeta-opciones{color:var(--tenue);font-weight:500;font-size:.875rem;margin-left:10px;padding-left:10px;border-left:1px solid var(--linea)}
.vacio{margin-top:48px;padding:56px 24px;text-align:center;background:var(--suave);border-radius:8px;color:var(--gris)}
.vacio-titulo{font-size:1.25rem;font-weight:800;color:var(--texto);margin-bottom:8px}.vacio a{color:var(--texto);font-weight:700}
.ficha{padding-top:28px;padding-bottom:96px}
.migas{display:flex;flex-wrap:wrap;gap:10px;font-size:.875rem;color:var(--tenue);margin-bottom:32px}
.migas a{color:var(--gris);text-decoration:none}.migas a:hover{color:var(--texto);text-decoration:underline}
.migas [aria-current]{color:var(--texto);font-weight:600}
.ficha-grid{display:grid;grid-template-columns:minmax(0,1.15fr) minmax(0,1fr);gap:72px;align-items:start}
.ficha-foto{border-radius:10px;position:sticky;top:104px}
.ficha-foto.sin-foto{font-size:6rem}
.ficha-categoria{font-size:.875rem;font-weight:700;color:var(--tenue);margin-bottom:10px}
.ficha-info h1{font-size:clamp(2.1rem,3.6vw,3rem);font-weight:800;letter-spacing:-.03em}
.ficha-precio{margin-top:14px;font-size:1.375rem;font-weight:600}
.ficha-descripcion{margin-top:20px;color:var(--gris);font-size:1.0625rem;max-width:52ch}
.ficha-sub{margin-top:36px;font-size:.875rem;font-weight:700;color:var(--tenue);letter-spacing:0}
.opciones{list-style:none;margin:12px 0 0;padding:0;border-top:1px solid var(--linea)}
.opcion{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px 24px;padding:18px 0;border-bottom:1px solid var(--linea)}
.opcion-datos{display:flex;flex-direction:column}
.opcion-nombre{font-weight:700}
.opcion-precio{color:var(--gris)}
.opcion.agotado .opcion-datos{opacity:.5}
.opcion-agotado{font-size:.875rem;font-weight:700;color:var(--tenue);padding:0 8px}
.detalles{margin-top:40px;border-top:1px solid var(--linea)}
.detalles details{border-bottom:1px solid var(--linea)}
.detalles summary{display:flex;justify-content:space-between;gap:16px;padding:18px 0;font-weight:700;cursor:pointer;list-style:none}
.detalles summary::-webkit-details-marker{display:none}
.detalles summary::after{content:"Mostrar";font-size:.8125rem;font-weight:600;color:var(--tenue)}
.detalles details[open] summary::after{content:"Ocultar"}
.detalles details p{padding:0 0 20px;color:var(--gris);max-width:60ch}
.relacionados{margin-top:96px;padding-top:56px;border-top:1px solid var(--linea)}
.no-encontrado{padding-top:120px;padding-bottom:120px;text-align:center}
.no-encontrado h1{font-size:2.5rem;font-weight:800;margin-bottom:28px}
.pie{background:var(--pie);color:var(--pie-texto);padding-top:72px}
.pie-columnas{display:grid;grid-template-columns:minmax(0,1.6fr) repeat(3,minmax(0,1fr));gap:40px}
.pie-nombre{font-size:1.25rem;font-weight:800;letter-spacing:-.02em;margin-bottom:12px}
.pie-marca p:not(.pie-nombre){color:var(--pie-tenue);max-width:40ch;font-size:.9375rem}
.pie h2{font-size:.875rem;font-weight:700;color:var(--pie-tenue);letter-spacing:0;margin-bottom:14px}
.pie ul{list-style:none;margin:0;padding:0;display:grid;gap:8px;font-size:.9375rem}
.pie a{text-decoration:none}.pie a:hover{text-decoration:underline;text-underline-offset:3px}
.pie-legal{display:flex;flex-wrap:wrap;justify-content:space-between;gap:8px 24px;margin-top:64px;padding-top:24px;padding-bottom:32px;border-top:1px solid var(--pie-linea);color:var(--pie-tenue);font-size:.8125rem}
@media (max-width:980px){.menu{display:none}.ficha-grid{grid-template-columns:minmax(0,1fr);gap:32px}.ficha-foto{position:static}.pie-columnas{grid-template-columns:repeat(2,minmax(0,1fr))}.pie-marca{grid-column:1/-1}}
@media (max-width:680px){.contenedor{padding:0 20px}.cabecera-in{height:64px;gap:16px}.marca{font-size:1.05rem}.portada-in{min-height:520px;padding-top:56px;padding-bottom:48px;justify-content:flex-end}.portada.con-foto::after{background:linear-gradient(0deg,rgba(10,10,10,.85) 0%,rgba(10,10,10,.55) 55%,rgba(10,10,10,.2) 100%)}.portada-texto{font-size:1rem}.portada-acciones .boton{flex:1 1 auto}.datos-in{grid-template-columns:minmax(0,1fr)}.datos-in div,.datos-in div:first-child{padding:18px 0}.datos-in div+div{border-left:0;border-top:1px solid var(--linea)}.catalogo{padding-top:48px}.buscar{max-width:none}.rejilla{grid-template-columns:repeat(2,minmax(0,1fr));gap:28px 14px}.tarjeta-resumen{display:none}.tarjeta-nombre{font-size:.95rem}.tarjeta-precio{font-size:.9rem}.tarjeta-opciones{display:block;margin:2px 0 0;padding:0;border:0}.seccion{padding-top:44px}.opcion .boton{width:100%}.pie-columnas{grid-template-columns:minmax(0,1fr)}.cabecera .boton-chico{padding:0 14px}}
@media (prefers-reduced-motion:reduce){html{scroll-behavior:auto}.tarjeta-foto img{transition:none}.producto-tarjeta a:hover .tarjeta-foto img{transform:none}}`;

export const VERSION_ESTILOS = huella(ESTILOS).slice(0, 10);
