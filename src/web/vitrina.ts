/**
 * Vitrina web: HTML liviano, sin JavaScript, con datos estructurados schema.org (Store, Product,
 * Offer) para buscadores y agentes que leen páginas. Todo texto del comerciante pasa por
 * escaparHtml; el JSON-LD por jsonParaScript.
 */
import type { Config } from "../config.js";
import { formatearCentavos } from "../dominio/precio.js";
import { escaparHtml as h, jsonParaScript } from "../dominio/texto.js";
import type { Negocio, Producto } from "../dominio/tipos.js";
import { tituloLinea } from "../ucp/catalogo.js";
import { enlaceWhatsapp, mensajePedido } from "../whatsapp/enlace.js";

const DIAS_ES: Record<string, string> = {
  Monday: "lun",
  Tuesday: "mar",
  Wednesday: "mié",
  Thursday: "jue",
  Friday: "vie",
  Saturday: "sáb",
  Sunday: "dom",
};

function rangoPrecio(p: Producto, moneda: string): string {
  const precios = p.variantes.map((v) => v.precioCentavos);
  const min = Math.min(...precios);
  const max = Math.max(...precios);
  return min === max
    ? formatearCentavos(min, moneda)
    : `${formatearCentavos(min, moneda)} a ${formatearCentavos(max, moneda)}`;
}

export function horarioTexto(n: Negocio): string {
  return n.horario
    .map((t) => `${t.dias.map((d) => DIAS_ES[d]).join(", ")} ${t.abre}–${t.cierra}`)
    .join(" · ");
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

function pagina(
  titulo: string,
  descripcion: string,
  cuerpo: string,
  ld: unknown,
  canonica: string,
): string {
  return `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${h(titulo)}</title>
<meta name="description" content="${h(descripcion.slice(0, 160))}">
<link rel="canonical" href="${h(canonica)}">
<link rel="stylesheet" href="/estilos.css">
<script type="application/ld+json">${jsonParaScript({ "@context": "https://schema.org", "@graph": ld })}</script>
</head>
<body>
${cuerpo}
<footer class="pie">Catálogo publicado con GChat · <a href="/llms.txt">Para agentes de IA</a></footer>
</body>
</html>`;
}

function cabecera(n: Negocio, enlace: boolean): string {
  const nombre = enlace ? `<a href="/">${h(n.nombre)}</a>` : h(n.nombre);
  const lugar = [n.ciudad, n.provincia].filter(Boolean).join(", ");
  return `<header class="cabecera">
  <p class="marca">${nombre}</p>
  ${lugar ? `<p class="lugar">${h(lugar)}</p>` : ""}
  ${n.horario.length ? `<p class="horario">${h(horarioTexto(n))}</p>` : ""}
  <a class="boton" href="${h(enlaceWhatsapp(n.whatsapp))}" rel="noopener">Escribir por WhatsApp</a>
</header>`;
}

function tarjeta(p: Producto, n: Negocio): string {
  const agotado = p.variantes.every((v) => !v.disponible);
  return `<li class="tarjeta${agotado ? " agotado" : ""}">
  <a href="/p/${encodeURIComponent(p.handle)}">
    ${p.imagenUrl ? `<img src="${h(p.imagenUrl)}" alt="${h(p.titulo)}" loading="lazy" width="320" height="240">` : '<div class="sin-foto" aria-hidden="true"></div>'}
    <span class="nombre">${h(p.titulo)}</span>
    <span class="precio">${h(rangoPrecio(p, n.moneda))}${agotado ? " · agotado" : ""}</span>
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
      ([cat, lista]) => `<section>
  <h2>${h(cat)}</h2>
  <ul class="rejilla">${lista.map((p) => tarjeta(p, n)).join("")}</ul>
</section>`,
    )
    .join("\n");
  const vacio = busqueda
    ? `<p class="vacio">No encontramos "${h(busqueda)}". Escríbenos por WhatsApp y te ayudamos.</p>`
    : '<p class="vacio">El catálogo todavía está vacío.</p>';
  const cuerpo = `${cabecera(n, false)}
<main>
  ${n.descripcion ? `<p class="intro">${h(n.descripcion)}</p>` : ""}
  <form class="buscar" method="get" action="/" role="search">
    <label for="q">Buscar en el catálogo</label>
    <input id="q" name="q" type="search" value="${h(busqueda)}" maxlength="200" placeholder="Ej.: torta de chocolate">
    <button type="submit">Buscar</button>
  </form>
  ${busqueda ? `<p class="conteo">${total} resultado${total === 1 ? "" : "s"} para "${h(busqueda)}"</p>` : ""}
  ${productos.length ? secciones : vacio}
</main>`;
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
  const lugar = n.ciudad ? ` en ${n.ciudad}` : "";
  return pagina(
    `${n.nombre}${lugar}: catálogo`,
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
      return `<li class="variante">
  <span>${v.opciones.length ? h(v.titulo) : "Precio"}</span>
  <strong>${h(formatearCentavos(v.precioCentavos, n.moneda))}</strong>
  ${v.disponible ? `<a class="boton" href="${h(enlace)}" rel="noopener">Pedir por WhatsApp</a>` : '<span class="agotado-texto">Agotado</span>'}
</li>`;
    })
    .join("\n");
  const cuerpo = `${cabecera(n, true)}
<main class="detalle">
  ${p.imagenUrl ? `<img class="foto" src="${h(p.imagenUrl)}" alt="${h(p.titulo)}" width="640" height="480">` : ""}
  <div>
    ${p.categoria ? `<p class="categoria">${h(p.categoria)}</p>` : ""}
    <h1>${h(p.titulo)}</h1>
    ${p.descripcion ? `<p>${h(p.descripcion)}</p>` : ""}
    <ul class="variantes">${filas}</ul>
    <p class="nota">El pedido se confirma y se paga directamente con ${h(n.nombre)} por WhatsApp.</p>
  </div>
</main>`;
  const url = `${config.urlBase}/p/${encodeURIComponent(p.handle)}`;
  return pagina(
    `${p.titulo} · ${n.nombre}`,
    p.descripcion || p.titulo,
    cuerpo,
    [tienda(n, config), productoLd(p, n, config)],
    url,
  );
}

export function paginaNoEncontrada(): string {
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>No encontrado</title><link rel="stylesheet" href="/estilos.css"></head><body><main><h1>No encontramos esa página</h1><p><a href="/">Volver al catálogo</a></p></main></body></html>`;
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

export const ESTILOS = `:root{--fondo:#fbf8f3;--texto:#1d2a26;--suave:#5b6a64;--acento:#1f6f5c;--acento-2:#e8f2ee;--borde:#e4ddd2;--radio:14px}
@media (prefers-color-scheme:dark){:root{--fondo:#141a18;--texto:#eef2ef;--suave:#a6b3ad;--acento:#5fc3a3;--acento-2:#1f2b27;--borde:#2c3833}}
*{box-sizing:border-box}body{margin:0;font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;background:var(--fondo);color:var(--texto);line-height:1.5}
a{color:inherit}main{max-width:1040px;margin:0 auto;padding:1rem}
.cabecera{background:var(--acento-2);border-bottom:1px solid var(--borde);padding:1.25rem 1rem;text-align:center}
.marca{font-size:1.6rem;font-weight:800;margin:0;letter-spacing:-.02em}.marca a{text-decoration:none}
.lugar,.horario{margin:.15rem 0;color:var(--suave);font-size:.95rem}
.boton{display:inline-block;margin-top:.6rem;padding:.6rem 1rem;border-radius:999px;background:var(--acento);color:#fff;text-decoration:none;font-weight:700}
.boton:focus-visible,a:focus-visible,button:focus-visible,input:focus-visible{outline:3px solid var(--acento);outline-offset:2px}
.intro{font-size:1.05rem;color:var(--suave)}
.buscar{display:flex;flex-wrap:wrap;gap:.5rem;align-items:center;margin:1rem 0}.buscar label{width:100%;font-weight:600}
.buscar input{flex:1;min-width:12rem;padding:.65rem .8rem;border:1px solid var(--borde);border-radius:var(--radio);background:transparent;color:inherit;font:inherit}
.buscar button{padding:.65rem 1rem;border:0;border-radius:var(--radio);background:var(--texto);color:var(--fondo);font:inherit;font-weight:700}
h2{margin:1.5rem 0 .5rem;font-size:1.15rem}
.rejilla{list-style:none;padding:0;margin:0;display:grid;gap:.9rem;grid-template-columns:repeat(auto-fill,minmax(160px,1fr))}
.tarjeta a{display:block;text-decoration:none;border:1px solid var(--borde);border-radius:var(--radio);overflow:hidden;height:100%}
.tarjeta img,.sin-foto{display:block;width:100%;aspect-ratio:4/3;object-fit:cover;background:var(--acento-2)}
.nombre{display:block;padding:.55rem .7rem 0;font-weight:650}.precio{display:block;padding:0 .7rem .7rem;color:var(--acento);font-weight:700}
.agotado{opacity:.55}.vacio,.conteo,.nota,.categoria{color:var(--suave)}
.detalle{display:grid;gap:1.25rem}@media (min-width:760px){.detalle{grid-template-columns:1fr 1fr;align-items:start}}
.foto{width:100%;height:auto;border-radius:var(--radio)}
.variantes{list-style:none;padding:0}.variante{display:flex;flex-wrap:wrap;gap:.5rem 1rem;align-items:center;justify-content:space-between;padding:.75rem 0;border-bottom:1px solid var(--borde)}
.variante .boton{margin:0}.agotado-texto{color:var(--suave)}
.pie{text-align:center;color:var(--suave);font-size:.85rem;padding:2rem 1rem}`;
