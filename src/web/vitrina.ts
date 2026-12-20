/**
 * Vitrina web: HTML liviano y sin JavaScript, diseño limpio con modo oscuro y fuente propia, con
 * datos estructurados schema.org (Store, Product, Offer) para buscadores y agentes que leen
 * páginas. Todo texto del comerciante pasa por escaparHtml; el JSON-LD por jsonParaScript.
 */
import type { Config } from "../config.js";
import { formatearCentavos } from "../dominio/precio.js";
import { escaparHtml as h, huella, jsonParaScript, slug } from "../dominio/texto.js";
import type { Negocio, Producto } from "../dominio/tipos.js";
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

function rangoPrecio(p: Producto, moneda: string): string {
  const precios = p.variantes.map((v) => v.precioCentavos);
  const min = Math.min(...precios);
  const max = Math.max(...precios);
  return min === max
    ? formatearCentavos(min, moneda)
    : `${formatearCentavos(min, moneda)} a ${formatearCentavos(max, moneda)}`;
}

/** "lun–vie 07:00–19:00 · sáb 08:00–14:00": tres o más días seguidos se juntan en un rango. */
export function horarioTexto(n: Negocio): string {
  return n.horario
    .map((t) => {
      const indices = t.dias
        .map((d) => ORDEN_DIAS.indexOf(d as (typeof ORDEN_DIAS)[number]))
        .filter((i) => i >= 0)
        .sort((a, b) => a - b);
      const tramos: string[] = [];
      let i = 0;
      while (i < indices.length) {
        let j = i;
        while (j + 1 < indices.length && indices[j + 1] === (indices[j] as number) + 1) j++;
        const dias = indices.slice(i, j + 1).map((k) => DIAS_ES[k]);
        tramos.push(dias.length >= 3 ? `${dias[0]}–${dias[dias.length - 1]}` : dias.join(", "));
        i = j + 1;
      }
      return `${tramos.join(", ")} ${t.abre}–${t.cierra}`;
    })
    .join(" · ");
}

const PALABRAS_VACIAS = new Set(["de", "del", "la", "las", "el", "los", "y", "con", "en", "a"]);

/** Iniciales para la portada de un producto sin foto: "Torta de chocolate" → "TC". */
export function iniciales(titulo: string): string {
  const palabras = titulo.split(/\s+/).filter((w) => w && !PALABRAS_VACIAS.has(w.toLowerCase()));
  const primera = palabras[0];
  if (!primera) return "·";
  const segunda = palabras[1];
  if (!segunda) return (primera[0] ?? "").toUpperCase() + (primera[1] ?? "").toLowerCase();
  return `${primera[0] ?? ""}${segunda[0] ?? ""}`.toUpperCase();
}

/** Tono estable (0 a 5) por categoría, para dar color sin estilos en línea. */
function tono(texto: string): number {
  return Number.parseInt(huella(texto).slice(-4), 16) % 6;
}

function tienda(n: Negocio, config: Config) {
  return {
    "@type": "Store",
    "@id": `${config.urlBase}/#negocio`,
    name: n.nombre,
    description: n.descripcion || undefined,
    url: `${config.urlBase}/`,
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

function productoLd(p: Producto, n: Negocio, config: Config) {
  const url = `${config.urlBase}/p/${encodeURIComponent(p.handle)}`;
  return {
    "@type": "Product",
    "@id": `${url}#producto`,
    name: p.titulo,
    description: p.descripcion || undefined,
    image: p.imagenUrl ? [p.imagenUrl] : undefined,
    category: p.categoria ?? undefined,
    url,
    offers: p.variantes.map((v) => ({
      "@type": "Offer",
      name: v.opciones.length ? v.titulo : undefined,
      sku: v.sku ?? undefined,
      price: (v.precioCentavos / 100).toFixed(2),
      priceCurrency: n.moneda,
      availability: v.disponible ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
      itemCondition: "https://schema.org/NewCondition",
      url,
      seller: { "@id": `${config.urlBase}/#negocio` },
    })),
  };
}

const ICONO = {
  chat: '<svg class="icono" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 3C6.9 3 3 6.6 3 11c0 2.3 1 4.3 2.7 5.8L5 21l4.3-2.1c.9.2 1.8.3 2.7.3 5.1 0 9-3.6 9-8.1S17.1 3 12 3Z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>',
  reloj:
    '<svg class="icono" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M12 7.5V12l3 2" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
  lugar:
    '<svg class="icono" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11Z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><circle cx="12" cy="10" r="2.3" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>',
  pago: '<svg class="icono" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><rect x="3" y="6" width="18" height="12" rx="2.5" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M3 10h18" stroke="currentColor" stroke-width="1.8"/></svg>',
  lupa: '<svg class="icono" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="11" cy="11" r="6.5" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="m16 16 4 4" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
  flecha:
    '<svg class="icono" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M5 12h13m-5-5 5 5-5 5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
};

function anclaCategoria(cat: string): string {
  return `cat-${slug(cat) || "otros"}`;
}

function pagina(
  n: Negocio | null,
  titulo: string,
  descripcion: string,
  cuerpo: string,
  ld: unknown,
  canonica: string,
): string {
  const lugar = n ? [n.ciudad, n.provincia].filter(Boolean).join(", ") : "";
  return `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<title>${h(titulo)}</title>
<meta name="description" content="${h(descripcion.slice(0, 160))}">
<link rel="canonical" href="${h(canonica)}">
<link rel="preload" href="${RUTA_FUENTE}" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/estilos.css?v=${VERSION_ESTILOS}">
<script type="application/ld+json">${jsonParaScript({ "@context": "https://schema.org", "@graph": ld })}</script>
</head>
<body>
${cuerpo}
<footer class="pie">
  <div class="contenedor pie-in">
    <p>${n ? `${h(n.nombre)}${lugar ? ` · ${h(lugar)}` : ""}` : "GChat"}</p>
    <p>Catálogo publicado con GChat · <a href="/llms.txt">Para agentes de IA</a></p>
  </div>
</footer>
</body>
</html>`;
}

function barra(n: Negocio): string {
  return `<header class="barra">
  <div class="contenedor barra-in">
    <a class="marca" href="/"><span class="marca-logo" aria-hidden="true">${h(iniciales(n.nombre))}</span><span class="marca-nombre">${h(n.nombre)}</span></a>
    <a class="boton boton-chico" href="${h(enlaceWhatsapp(n.whatsapp))}" rel="noopener">${ICONO.chat}<span class="solo-ancho">Escribir por WhatsApp</span><span class="solo-angosto">WhatsApp</span></a>
  </div>
</header>`;
}

function portadaProducto(p: Producto, clase: string): string {
  const t = `tono-${tono(p.categoria ?? p.titulo)}`;
  return p.imagenUrl
    ? `<span class="${clase} ${t}"><img src="${h(p.imagenUrl)}" alt="${h(p.titulo)}" loading="lazy" width="640" height="480"></span>`
    : `<span class="${clase} ${t}" aria-hidden="true"><span class="iniciales">${h(iniciales(p.titulo))}</span></span>`;
}

function tarjeta(p: Producto, n: Negocio): string {
  const agotado = p.variantes.every((v) => !v.disponible);
  const precios = p.variantes.map((v) => v.precioCentavos);
  const min = Math.min(...precios);
  const varias = new Set(precios).size > 1;
  const etiqueta = agotado
    ? '<span class="etiqueta etiqueta-agotado">Agotado</span>'
    : p.variantes.length > 1
      ? `<span class="etiqueta">${p.variantes.length} opciones</span>`
      : "";
  return `<li class="tarjeta${agotado ? " agotado" : ""}">
  <a href="/p/${encodeURIComponent(p.handle)}">
    ${portadaProducto(p, "tarjeta-portada")}
    <span class="tarjeta-cuerpo">
      <span class="nombre">${h(p.titulo)}</span>
      ${p.descripcion ? `<span class="resumen">${h(p.descripcion)}</span>` : ""}
      <span class="tarjeta-pie">
        <span class="precio">${varias ? '<span class="desde">desde</span> ' : ""}${h(formatearCentavos(min, n.moneda))}</span>
        ${etiqueta}
      </span>
    </span>
  </a>
</li>`;
}

export function paginaInicio(
  n: Negocio,
  productos: Producto[],
  config: Config,
  busqueda: string,
  total: number,
): string {
  const grupos = new Map<string, Producto[]>();
  for (const p of productos) {
    const c = p.categoria ?? "Otros";
    grupos.set(c, [...(grupos.get(c) ?? []), p]);
  }
  const secciones = [...grupos.entries()]
    .map(
      ([cat, lista]) => `<section class="seccion" id="${anclaCategoria(cat)}">
  <div class="seccion-cab">
    <h2>${h(cat)}</h2>
    <span class="cuenta">${lista.length} producto${lista.length === 1 ? "" : "s"}</span>
  </div>
  <ul class="rejilla">${lista.map((p) => tarjeta(p, n)).join("")}</ul>
</section>`,
    )
    .join("\n");
  const categorias =
    !busqueda && grupos.size > 1
      ? `<nav class="categorias" aria-label="Categorías"><div class="contenedor categorias-in">${[
          ...grupos.entries(),
        ]
          .map(
            ([cat, lista]) =>
              `<a href="#${anclaCategoria(cat)}">${h(cat)} <span>${lista.length}</span></a>`,
          )
          .join("")}</div></nav>`
      : "";
  const vacio = busqueda
    ? `<div class="vacio"><p><strong>No encontramos "${h(busqueda)}".</strong></p><p>Escríbenos por WhatsApp y te ayudamos, o <a href="/">mira todo el catálogo</a>.</p></div>`
    : '<div class="vacio"><p>El catálogo todavía está vacío.</p></div>';
  const lugar = [n.ciudad, n.provincia].filter(Boolean).join(", ");
  const horario = horarioTexto(n);
  const cuerpo = `${barra(n)}
<section class="portada">
  <div class="contenedor">
    ${lugar ? `<p class="ceja">${ICONO.lugar}${h(lugar)}</p>` : ""}
    <h1>${h(n.nombre)}</h1>
    ${n.descripcion ? `<p class="intro">${h(n.descripcion)}</p>` : ""}
    <ul class="datos">
      ${horario ? `<li>${ICONO.reloj}${h(horario)}</li>` : ""}
      <li>${ICONO.chat}Pedidos por WhatsApp</li>
      <li>${ICONO.pago}Pago directo con el negocio</li>
    </ul>
    <form class="buscar" method="get" action="/" role="search">
      <label class="oculto" for="q">Buscar en el catálogo</label>
      ${ICONO.lupa}
      <input id="q" name="q" type="search" value="${h(busqueda)}" maxlength="200" placeholder="Buscar productos, ej.: torta">
      <button type="submit">Buscar</button>
    </form>
  </div>
</section>
${categorias}
<main class="contenedor catalogo">
  ${busqueda ? `<p class="conteo">${total} resultado${total === 1 ? "" : "s"} para "${h(busqueda)}" · <a href="/">Ver todo</a></p>` : ""}
  ${productos.length ? secciones : vacio}
</main>
<section class="agentes">
  <div class="contenedor agentes-in">
    <div>
      <p class="ceja">Para asistentes de IA</p>
      <h2>Este catálogo también responde a ChatGPT, Gemini y otros agentes</h2>
      <p>Los agentes pueden buscar productos, ver precios y armar el pedido por WhatsApp con el perfil UCP y el servidor MCP de este negocio.</p>
    </div>
    <ul class="enlaces-agentes">
      <li><a href="/.well-known/ucp">Perfil UCP ${ICONO.flecha}</a></li>
      <li><a href="/llms.txt">llms.txt ${ICONO.flecha}</a></li>
    </ul>
  </div>
</section>`;
  const ld = [
    tienda(n, config),
    {
      "@type": "ItemList",
      itemListElement: productos.map((p, i) => ({
        "@type": "ListItem",
        position: i + 1,
        url: `${config.urlBase}/p/${encodeURIComponent(p.handle)}`,
      })),
    },
  ];
  const enCiudad = n.ciudad ? ` en ${n.ciudad}` : "";
  return pagina(
    n,
    `${n.nombre}${enCiudad}: catálogo`,
    n.descripcion || `Catálogo de ${n.nombre}`,
    cuerpo,
    ld,
    `${config.urlBase}/`,
  );
}

export function paginaProducto(n: Negocio, p: Producto, config: Config): string {
  const filas = p.variantes
    .map((v) => {
      const enlace = enlaceWhatsapp(
        n.whatsapp,
        mensajePedido(
          n.nombre,
          [{ titulo: tituloLinea(p, v), cantidad: 1, precioCentavos: v.precioCentavos }],
          n.moneda,
        ),
      );
      return `<li class="variante${v.disponible ? "" : " agotado"}">
  <span class="variante-datos">
    <span class="variante-nombre">${v.opciones.length ? h(v.titulo) : "Precio"}</span>
    <strong class="variante-precio">${h(formatearCentavos(v.precioCentavos, n.moneda))}</strong>
  </span>
  ${v.disponible ? `<a class="boton" href="${h(enlace)}" rel="noopener">${ICONO.chat}Pedir por WhatsApp</a>` : '<span class="etiqueta etiqueta-agotado">Agotado</span>'}
</li>`;
    })
    .join("\n");
  const horario = horarioTexto(n);
  const cuerpo = `${barra(n)}
<main class="contenedor producto">
  <nav class="migas" aria-label="Ruta"><a href="/">Catálogo</a>${p.categoria ? `<span aria-hidden="true">/</span><a href="/#${anclaCategoria(p.categoria)}">${h(p.categoria)}</a>` : ""}</nav>
  <div class="detalle">
    ${portadaProducto(p, "detalle-portada")}
    <div class="detalle-info">
      ${p.categoria ? `<p class="ceja">${h(p.categoria)}</p>` : ""}
      <h1>${h(p.titulo)}</h1>
      <p class="precio-grande">${h(rangoPrecio(p, n.moneda))}</p>
      ${p.descripcion ? `<p class="descripcion">${h(p.descripcion)}</p>` : ""}
      ${p.variantes.length > 1 ? '<h2 class="sub">Elige una opción</h2>' : ""}
      <ul class="variantes">${filas}</ul>
      <div class="aviso">
        ${ICONO.chat}
        <p>El pedido se confirma y se paga directamente con ${h(n.nombre)} por WhatsApp.${horario ? ` Atienden ${h(horario)}.` : ""}</p>
      </div>
    </div>
  </div>
</main>`;
  const url = `${config.urlBase}/p/${encodeURIComponent(p.handle)}`;
  return pagina(
    n,
    `${p.titulo} · ${n.nombre}`,
    p.descripcion || p.titulo,
    cuerpo,
    [tienda(n, config), productoLd(p, n, config)],
    url,
  );
}

export function paginaNoEncontrada(): string {
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="color-scheme" content="light dark"><title>No encontrado</title><link rel="stylesheet" href="/estilos.css?v=${VERSION_ESTILOS}"></head><body><main class="contenedor no-encontrado"><p class="ceja">Error 404</p><h1>No encontramos esa página</h1><p><a class="boton" href="/">Volver al catálogo</a></p></main></body></html>`;
}

/** llms.txt: resumen en Markdown para agentes que leen la web (propuesta llmstxt.org). */
export function llmsTxt(n: Negocio | null, productos: Producto[], config: Config): string {
  if (!n) return "# GChat\n\nEste catálogo todavía no está configurado.\n";
  const lineas = productos
    .slice(0, 200)
    .map(
      (p) =>
        `- [${p.titulo.replace(/[[\]]/g, "")}](${config.urlBase}/p/${encodeURIComponent(p.handle)}): ${rangoPrecio(p, n.moneda)}`,
    );
  return `# ${n.nombre}

> ${n.descripcion || `Negocio${n.ciudad ? ` en ${n.ciudad}` : ""} que vende por WhatsApp.`}

- Ciudad: ${[n.ciudad, n.provincia].filter(Boolean).join(", ") || "no indicada"}
- Horario: ${horarioTexto(n) || "no indicado"}
- Pedidos: por WhatsApp (https://wa.me/${n.whatsapp}); el pago se acuerda con el negocio.

## Para agentes

- Perfil UCP: ${config.urlBase}/.well-known/ucp
- Catálogo UCP (REST): POST ${config.urlBase}/ucp/catalog/search, /ucp/catalog/lookup, /ucp/catalog/product
- Servidor MCP (HTTP): ${config.urlBase}/mcp (herramientas search_catalog, lookup_catalog, get_product, pedido_whatsapp, info_negocio)

## Productos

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
 * Estilos de la vitrina: limpio y sobrio (fondo claro, tarjetas blancas, un solo acento verde para
 * pedir por WhatsApp), con modo oscuro automático. Sin estilos en línea (la CSP solo permite 'self').
 */
export const ESTILOS = `@font-face{font-family:"Plus Jakarta Sans";src:url(${RUTA_FUENTE}) format("woff2");font-weight:200 800;font-style:normal;font-display:swap}
:root{--fondo:#f6f6f3;--superficie:#fff;--superficie-2:#f0f0ec;--texto:#15171c;--suave:#5c6170;--tenue:#8a8f9c;--borde:#e6e5df;--acento:#0d7a44;--acento-hover:#0a6638;--acento-texto:#fff;--acento-suave:#e5f3ea;--sombra:0 1px 2px rgba(21,23,28,.05),0 8px 24px -12px rgba(21,23,28,.12);--radio:18px;--radio-chico:12px
;--t0:#fde9db;--t0i:#9a4a17;--t1:#e5ebfc;--t1i:#2f47a3;--t2:#e2f3e8;--t2i:#1d6b3e;--t3:#fbe5ee;--t3i:#9b2e5b;--t4:#fdf1c7;--t4i:#7f6200;--t5:#ece6fb;--t5i:#5a3aa6;--banda:#15171c;--banda-texto:#f6f6f3;--banda-borde:rgba(246,246,243,.28)}
@media (prefers-color-scheme:dark){:root{--fondo:#0f1012;--superficie:#17181b;--superficie-2:#1e2024;--texto:#eef0f3;--suave:#a5aab4;--tenue:#7b808b;--borde:#272a30;--acento:#3fcf82;--acento-hover:#5ad995;--acento-texto:#06180d;--acento-suave:#15291e;--sombra:0 1px 2px rgba(0,0,0,.4),0 8px 24px -12px rgba(0,0,0,.6)
;--t0:#2b1f17;--t0i:#f4b088;--t1:#1b2133;--t1i:#9db1f5;--t2:#162a1f;--t2i:#86d7a5;--t3:#2c1a23;--t3i:#f0a0c2;--t4:#2a2512;--t4i:#e9cf6a;--t5:#221c33;--t5i:#c2adf3;--banda:#1b2a21;--banda-texto:#eef0f3;--banda-borde:rgba(238,240,243,.22)}}
*,*::before,*::after{box-sizing:border-box}
html{-webkit-text-size-adjust:100%;scroll-behavior:smooth;scroll-padding-top:76px}
body{margin:0;font-family:"Plus Jakarta Sans",system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;background:var(--fondo);color:var(--texto);line-height:1.55;font-size:16px;-webkit-font-smoothing:antialiased}
a{color:inherit}img{max-width:100%;display:block}
h1,h2{letter-spacing:-.025em;line-height:1.15;margin:0}
.contenedor{width:100%;max-width:1160px;margin:0 auto;padding:0 20px}
.oculto{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
.icono{width:18px;height:18px;flex:none}
a:focus-visible,button:focus-visible,input:focus-visible{outline:3px solid var(--acento);outline-offset:2px;border-radius:8px}
.boton{display:inline-flex;align-items:center;justify-content:center;gap:8px;padding:12px 20px;border-radius:999px;background:var(--acento);color:var(--acento-texto);text-decoration:none;font-weight:700;font-size:.95rem;white-space:nowrap;transition:background .15s}
.boton:hover{background:var(--acento-hover)}
.boton-chico{padding:9px 16px;font-size:.9rem}
.solo-angosto{display:none}
.barra{position:sticky;top:0;z-index:10;background:color-mix(in srgb,var(--fondo) 85%,transparent);backdrop-filter:saturate(180%) blur(12px);-webkit-backdrop-filter:saturate(180%) blur(12px);border-bottom:1px solid var(--borde)}
.barra-in{display:flex;align-items:center;justify-content:space-between;gap:16px;height:64px}
.marca{display:flex;align-items:center;gap:10px;text-decoration:none;font-weight:800;letter-spacing:-.02em;min-width:0}
.marca-logo{display:grid;place-items:center;width:36px;height:36px;border-radius:11px;background:var(--texto);color:var(--fondo);font-size:.85rem;font-weight:800;flex:none}
.marca-nombre{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.portada{padding:56px 0 40px}
.ceja{display:flex;align-items:center;gap:6px;margin:0 0 12px;color:var(--suave);font-size:.8rem;font-weight:700;letter-spacing:.08em;text-transform:uppercase}
.ceja .icono{width:16px;height:16px}
.portada h1{font-size:clamp(2.4rem,6vw,4.25rem);font-weight:800;max-width:14ch}
.intro{margin:16px 0 0;max-width:60ch;font-size:1.125rem;color:var(--suave)}
.datos{list-style:none;padding:0;margin:24px 0 0;display:flex;flex-wrap:wrap;gap:8px}
.datos li{display:inline-flex;align-items:center;gap:8px;padding:8px 14px;border:1px solid var(--borde);border-radius:999px;background:var(--superficie);font-size:.9rem;font-weight:600;color:var(--suave)}
.datos .icono{width:16px;height:16px;color:var(--acento)}
.buscar{position:relative;display:flex;align-items:center;max-width:640px;margin:32px 0 0;background:var(--superficie);border:1px solid var(--borde);border-radius:999px;box-shadow:var(--sombra);padding:6px}
.buscar>.icono{position:absolute;left:20px;color:var(--tenue);pointer-events:none}
.buscar input{flex:1;min-width:0;border:0;background:transparent;color:inherit;font:inherit;padding:10px 12px 10px 44px;outline:none}
.buscar input::placeholder{color:var(--tenue)}
.buscar:focus-within{border-color:var(--acento)}
.buscar button{border:0;border-radius:999px;background:var(--texto);color:var(--fondo);font:inherit;font-weight:700;padding:10px 20px;cursor:pointer}
.categorias{position:sticky;top:64px;z-index:9;background:color-mix(in srgb,var(--fondo) 92%,transparent);backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px);border-bottom:1px solid var(--borde)}
.categorias-in{display:flex;gap:8px;overflow-x:auto;padding-top:12px;padding-bottom:12px;scrollbar-width:none}
.categorias-in::-webkit-scrollbar{display:none}
.categorias a{flex:none;display:inline-flex;align-items:center;gap:8px;padding:8px 14px;border-radius:999px;background:var(--superficie);border:1px solid var(--borde);text-decoration:none;font-weight:650;font-size:.9rem}
.categorias a:hover{border-color:var(--texto)}
.categorias span{font-size:.75rem;color:var(--tenue);font-weight:700}
.catalogo{padding-top:8px;padding-bottom:64px}
.conteo{margin:24px 0 0;color:var(--suave)}.conteo a{color:var(--acento);font-weight:700}
.seccion{padding-top:40px}
.seccion-cab{display:flex;align-items:baseline;justify-content:space-between;gap:12px;margin-bottom:18px}
.seccion-cab h2{font-size:1.5rem;font-weight:800}
.cuenta{color:var(--tenue);font-size:.9rem;font-weight:600}
.rejilla{list-style:none;padding:0;margin:0;display:grid;gap:20px;grid-template-columns:repeat(auto-fill,minmax(240px,1fr))}
.tarjeta a{display:flex;flex-direction:column;height:100%;text-decoration:none;background:var(--superficie);border:1px solid var(--borde);border-radius:var(--radio);overflow:hidden;transition:transform .18s,box-shadow .18s,border-color .18s}
.tarjeta a:hover{transform:translateY(-3px);box-shadow:var(--sombra);border-color:transparent}
.tarjeta-portada,.detalle-portada{position:relative;display:grid;place-items:center;aspect-ratio:4/3;overflow:hidden;background:var(--superficie-2)}
.tarjeta-portada img,.detalle-portada img{width:100%;height:100%;object-fit:cover}
.iniciales{font-size:3rem;font-weight:800;letter-spacing:-.04em;opacity:.9}
.tono-0{background:var(--t0);color:var(--t0i)}.tono-1{background:var(--t1);color:var(--t1i)}.tono-2{background:var(--t2);color:var(--t2i)}.tono-3{background:var(--t3);color:var(--t3i)}.tono-4{background:var(--t4);color:var(--t4i)}.tono-5{background:var(--t5);color:var(--t5i)}
.tono-0::after,.tono-1::after,.tono-2::after,.tono-3::after,.tono-4::after,.tono-5::after{content:"";position:absolute;inset:0;background:radial-gradient(circle at 85% 15%,currentColor 0 18%,transparent 18.5%),radial-gradient(circle at 10% 110%,currentColor 0 26%,transparent 26.5%);opacity:.08;pointer-events:none}
.tarjeta-cuerpo{display:flex;flex-direction:column;gap:6px;padding:16px 18px 18px;flex:1}
.nombre{font-weight:750;font-size:1.05rem;letter-spacing:-.01em}
.resumen{color:var(--suave);font-size:.9rem;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.tarjeta-pie{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:auto;padding-top:10px}
.precio{font-weight:800;font-size:1.05rem}
.desde{font-weight:600;font-size:.8rem;color:var(--tenue)}
.etiqueta{display:inline-flex;padding:4px 10px;border-radius:999px;background:var(--superficie-2);color:var(--suave);font-size:.75rem;font-weight:700;white-space:nowrap}
.etiqueta-agotado{background:var(--t3);color:var(--t3i)}
.agotado .tarjeta-portada,.agotado .precio{opacity:.55}
.vacio{margin:48px 0;padding:40px 24px;text-align:center;border:1px dashed var(--borde);border-radius:var(--radio);color:var(--suave)}
.vacio p{margin:4px 0}.vacio a{color:var(--acento);font-weight:700}
.agentes{padding:0 0 64px}
.agentes-in{display:grid;gap:24px;align-items:center;padding-top:36px;padding-bottom:36px;background:var(--banda);color:var(--banda-texto);border-radius:28px;max-width:1120px}
.agentes .ceja{color:inherit;opacity:.7}
.agentes h2{font-size:clamp(1.35rem,2.6vw,1.9rem);font-weight:800;max-width:26ch}
.agentes p{margin:12px 0 0;opacity:.8;max-width:60ch}
.enlaces-agentes{list-style:none;padding:0;margin:0;display:flex;flex-wrap:wrap;gap:10px}
.enlaces-agentes a{display:inline-flex;align-items:center;gap:8px;padding:10px 16px;border-radius:999px;border:1px solid var(--banda-borde);text-decoration:none;font-weight:700;font-size:.9rem}
.enlaces-agentes a:hover{border-color:currentColor}
@media (min-width:860px){.agentes-in{grid-template-columns:1fr auto;padding-left:48px;padding-right:48px}}
.producto{padding-top:24px;padding-bottom:72px}
.migas{display:flex;flex-wrap:wrap;gap:8px;font-size:.9rem;color:var(--tenue);margin-bottom:24px}
.migas a{color:var(--suave);text-decoration:none;font-weight:600}.migas a:hover{color:var(--texto)}
.detalle{display:grid;gap:32px;align-items:start}
@media (min-width:880px){.detalle{grid-template-columns:1.05fr 1fr;gap:56px}.detalle-portada{position:sticky;top:96px}}
.detalle-portada{border-radius:24px;aspect-ratio:1/1}
.detalle-portada .iniciales{font-size:clamp(4.5rem,12vw,8rem)}
.detalle-info h1{font-size:clamp(2rem,4.5vw,3rem);font-weight:800}
.precio-grande{margin:14px 0 0;font-size:1.5rem;font-weight:800}
.descripcion{margin:16px 0 0;color:var(--suave);font-size:1.05rem;max-width:56ch}
.sub{margin:32px 0 12px;font-size:.8rem;font-weight:800;letter-spacing:.08em;text-transform:uppercase;color:var(--suave)}
.variantes{list-style:none;padding:0;margin:24px 0 0;display:grid;gap:10px}
.sub+.variantes{margin-top:0}
.variante{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px 16px;padding:14px 14px 14px 20px;background:var(--superficie);border:1px solid var(--borde);border-radius:var(--radio-chico)}
.variante-datos{display:flex;flex-direction:column}
.variante-nombre{font-weight:700}
.variante-precio{font-weight:800;color:var(--suave)}
.variante.agotado .variante-datos{opacity:.55}
.aviso{display:flex;gap:12px;align-items:flex-start;margin-top:24px;padding:16px 18px;border-radius:var(--radio-chico);background:var(--acento-suave);color:var(--texto);font-size:.92rem}
.aviso .icono{color:var(--acento);margin-top:2px}.aviso p{margin:0}
.no-encontrado{padding:96px 20px;text-align:center}
.no-encontrado .ceja{justify-content:center}.no-encontrado h1{font-size:2.25rem;font-weight:800;margin-bottom:24px}
.pie{border-top:1px solid var(--borde);color:var(--tenue);font-size:.85rem}
.pie-in{display:flex;flex-wrap:wrap;justify-content:space-between;gap:8px 24px;padding-top:24px;padding-bottom:32px}
.pie p{margin:0}.pie a{color:var(--suave)}
@media (max-width:640px){.solo-ancho{display:none}.solo-angosto{display:inline}.portada{padding:36px 0 28px}.intro{font-size:1.02rem}.rejilla{grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}.tarjeta-cuerpo{padding:12px 12px 14px}.resumen{display:none}.nombre{font-size:.95rem}.precio{font-size:.95rem}.tarjeta-pie{flex-direction:column;align-items:flex-start;gap:6px}.iniciales{font-size:2.2rem}.seccion{padding-top:32px}.seccion-cab h2{font-size:1.25rem}.buscar button{padding:10px 16px}.agentes-in{border-radius:0;padding-left:20px;padding-right:20px}.agentes{padding-bottom:0}.variante{padding:14px}.variante .boton{width:100%}}
@media (prefers-reduced-motion:reduce){html{scroll-behavior:auto}.tarjeta a{transition:none}.tarjeta a:hover{transform:none}}`;

export const VERSION_ESTILOS = huella(ESTILOS).slice(0, 10);
