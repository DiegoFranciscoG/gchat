/**
 * Vitrina para negocios de servicios. No hay foto de producto que mostrar, así que la página es una
 * lista de precios: a la izquierda para qué sirve cada grupo, a la derecha el servicio y su valor.
 * La ficha enseña el mensaje exacto que se abrirá en WhatsApp. Sin JavaScript ni íconos.
 */
import type { Config } from "../config.js";
import { COBRO, formatearCentavos } from "../dominio/precio.js";
import { escaparHtml as h, huella } from "../dominio/texto.js";
import type { Negocio, Producto, Variante } from "../dominio/tipos.js";
import { tituloLinea } from "../ucp/catalogo.js";
import { enlaceWhatsapp, mensajePedido } from "../whatsapp/enlace.js";
import {
  anclaCategoria,
  enlaceProducto,
  fechaLarga,
  type Hoja,
  horarioFrase,
  listaLd,
  masBarata,
  negocioLd,
  pagina,
  porCategoria,
  productoLd,
} from "./vitrina.js";

/** El monto grande y, en letra chica, lo que evita leerlo mal: "desde" y "al mes". */
function precio(v: Variante, n: Negocio, varias = false): string {
  const antes = v.desde || varias ? '<span class="precio-nota">desde</span> ' : "";
  const despues = v.periodo ? ` <span class="precio-nota">${COBRO[v.periodo]}</span>` : "";
  return `${antes}<span class="precio-monto">${h(formatearCentavos(v.precioCentavos, n.moneda, true))}</span>${despues}`;
}

function precioDe(p: Producto, n: Negocio): string {
  return precio(masBarata(p), n, new Set(p.variantes.map((v) => v.precioCentavos)).size > 1);
}

function cabecera(n: Negocio, categorias: string[]): string {
  const logo = n.logo ? `<img src="${h(n.logo)}" alt="" width="44" height="44">` : "";
  const menu = categorias.length
    ? `<nav class="menu" aria-label="Servicios">${categorias
        .map((c) => `<a href="/#${anclaCategoria(c)}">${h(c)}</a>`)
        .join("")}</nav>`
    : "";
  return `<header class="cabecera"><div class="ancho cabecera-in">
  <a class="marca" href="/">${logo}<span>${h(n.nombre)}</span></a>
  ${menu}
</div></header>`;
}

function fila(p: Producto, n: Negocio): string {
  const cerrado = p.variantes.every((v) => !v.disponible);
  return `<li><a class="fila${cerrado ? " fila-cerrada" : ""}" href="${enlaceProducto(p)}">
  <span class="fila-texto"><span class="fila-nombre">${h(p.titulo)}</span>${p.descripcion ? `<span class="fila-detalle">${h(p.descripcion)}</span>` : ""}</span>
  <span class="fila-precio">${cerrado ? '<span class="precio-nota">Por ahora no</span>' : precioDe(p, n)}</span>
</a></li>`;
}

const REDES: Record<string, string> = {
  "instagram.com": "Instagram",
  "facebook.com": "Facebook",
  "tiktok.com": "TikTok",
  "youtube.com": "YouTube",
  "linkedin.com": "LinkedIn",
};

/** "https://www.instagram.com/aldaba.pro/" se lee "Instagram @aldaba.pro". */
export function nombreRed(url: string): string {
  const { hostname, pathname } = new URL(url);
  const dominio = hostname.replace(/^www\./, "");
  const cuenta = /^\/@?([\w.]+)\/?$/.exec(pathname)?.[1];
  return `${REDES[dominio] ?? dominio}${cuenta ? ` @${cuenta}` : ""}`;
}

/** 593981228046 se lee "+593 98 122 8046"; otros países quedan sin partir. */
export function telefonoLegible(n: string): string {
  return `+${n.replace(/^(593)(9\d)(\d{3})(\d{4})$/, "$1 $2 $3 $4")}`;
}

function pie(n: Negocio, actualizado: string | null): string {
  const lugar = [n.direccion, n.ciudad, n.provincia].filter(Boolean).join(", ");
  const horario = horarioFrase(n);
  return `<footer class="pie"><div class="ancho pie-in">
  <div>
    <p class="pie-nombre">${h(n.nombre)}</p>
    ${lugar ? `<p>${h(lugar)}</p>` : ""}
    ${horario ? `<p>${h(horario)}</p>` : ""}
  </div>
  <ul>
    <li><a href="${h(enlaceWhatsapp(n.whatsapp))}" rel="noopener">WhatsApp ${h(telefonoLegible(n.whatsapp))}</a></li>
    ${n.correo ? `<li><a href="mailto:${h(n.correo)}">${h(n.correo)}</a></li>` : ""}
    ${n.web ? `<li><a href="${h(n.web)}" rel="noopener">${h(new URL(n.web).hostname)}</a></li>` : ""}
    ${n.redes.map((r) => `<li><a href="${h(r)}" rel="noopener">${h(nombreRed(r))}</a></li>`).join("")}
  </ul>
  <ul>
    <li><a href="/llms.txt">Lista para asistentes (llms.txt)</a></li>
    <li><a href="/.well-known/ucp">Perfil UCP</a></li>
    <li><a href="https://github.com/DiegoFranciscoG/gchat" rel="noopener">Publicado con GChat</a></li>
    ${actualizado ? `<li>Precios al ${h(fechaLarga(actualizado))}</li>` : ""}
  </ul>
</div></footer>`;
}

const HOJA = (): Hoja => ({
  estilos: `/servicios.css?v=${VERSION_SERVICIOS}`,
  fuentes: ["/fuentes/young-serif.woff2", "/fuentes/bricolage-grotesque.woff2"],
  esquema: "light",
});

export function inicioServicios(
  n: Negocio,
  servicios: Producto[],
  config: Config,
  busqueda: string,
  total: number,
  actualizado: string | null = null,
): string {
  const grupos = porCategoria(servicios);
  const horario = horarioFrase(n);
  const hechos = [
    ["Dónde", n.cobertura],
    ["Horario", horario],
    ["Precios", n.notaPrecios],
  ].filter(([, valor]) => valor);
  const portada = `<section class="portada${n.portada ? " con-foto" : ""}">
  ${n.portada ? `<img class="portada-foto" src="${h(n.portada)}" alt="" width="2000" height="1125" fetchpriority="high">` : ""}
  <div class="ancho portada-in">
    <h1>${h(n.lema || n.nombre)}</h1>
    ${n.descripcion ? `<p>${h(n.descripcion)}</p>` : ""}
    <div class="portada-acciones">
      <a class="boton" href="${h(enlaceWhatsapp(n.whatsapp))}" rel="noopener">Escribir por WhatsApp</a>
      <a class="enlace" href="#precios">Ver los precios</a>
    </div>
  </div>
</section>
${hechos.length ? `<dl class="hechos ancho">${hechos.map(([titulo, valor]) => `<div><dt>${titulo}</dt><dd>${h(valor as string)}</dd></div>`).join("")}</dl>` : ""}`;
  const lista = [...grupos.entries()]
    .map(
      ([grupo, items]) => `<section class="grupo" id="${anclaCategoria(grupo)}">
  <h3>${h(grupo)}</h3>
  <ul>${items.map((p) => fila(p, n)).join("")}</ul>
</section>`,
    )
    .join("\n");
  const vacio = busqueda
    ? `<p class="vacio">Nada con "${h(busqueda)}". <a href="/#precios">Vuelve a la lista</a> o cuéntalo por WhatsApp.</p>`
    : '<p class="vacio">Todavía no hay servicios publicados.</p>';
  const cuerpo = `${cabecera(n, busqueda ? [] : [...grupos.keys()])}
<main>
${busqueda ? "" : portada}
<div class="ancho precios" id="precios">
  <div class="precios-cab">
    <h2>${busqueda ? "Lo que encontramos" : "Cuánto cuesta"}</h2>
    <form method="get" action="/" role="search">
      <label for="q">Busca por lo que necesitas</label>
      <span class="buscar"><input id="q" name="q" type="search" value="${h(busqueda)}" maxlength="200" placeholder="citas, inventario, facturas"><button type="submit">Buscar</button></span>
    </form>
  </div>
  ${busqueda ? `<p class="conteo">${total} de la lista con "${h(busqueda)}". <a href="/#precios">Ver todo</a></p>` : ""}
  ${servicios.length ? lista : vacio}
</div>
<section class="cierre"><div class="ancho">
  ${n.logo ? `<img class="cierre-logo" src="${h(n.logo)}" alt="" width="420" height="420" loading="lazy">` : ""}
  <h2>¿Lo tuyo no está en la lista?</h2>
  <p>Cuéntalo por WhatsApp como lo dirías en persona.</p>
  <a class="boton" href="${h(enlaceWhatsapp(n.whatsapp, `Hola ${n.nombre}, necesito algo que no está en su lista: `))}" rel="noopener">Escribir a ${h(n.nombre)}</a>
</div></section>
</main>
${pie(n, actualizado)}`;
  return pagina(n, config, HOJA(), {
    titulo: `${n.nombre}${n.ciudad ? ` en ${n.ciudad}` : ""}: servicios y precios`,
    descripcion: n.descripcion || `Servicios y precios de ${n.nombre}`,
    cuerpo,
    ld: [negocioLd(n, config), listaLd(servicios, config)],
    ruta: "/",
  });
}

export function fichaServicio(
  n: Negocio,
  p: Producto,
  config: Config,
  relacionados: Producto[] = [],
  actualizado: string | null = null,
): string {
  const horario = horarioFrase(n);
  const mensajes = p.variantes
    .map((v) => {
      const mensaje = mensajePedido(n, [{ ...v, titulo: tituloLinea(p, v), cantidad: 1 }]);
      const titulo = v.opciones.length
        ? `<p class="mensaje-opcion">${h(v.titulo)}, ${precio(v, n)}</p>`
        : "";
      if (!v.disponible) return `${titulo}<p class="vacio">Por ahora no se ofrece.</p>`;
      return `${titulo}<blockquote class="mensaje">${h(mensaje).replace(/\n/g, "<br>")}</blockquote>
      <a class="boton" href="${h(enlaceWhatsapp(n.whatsapp, mensaje))}" rel="noopener">Abrir en WhatsApp</a>`;
    })
    .join("\n");
  const otros = relacionados.filter((r) => r.id !== p.id);
  const cuerpo = `${cabecera(n, [])}
<main>
<section class="ficha"><div class="ancho ficha-in">
  <div>
    <p class="ficha-ruta"><a href="/#${p.categoria ? anclaCategoria(p.categoria) : "precios"}">${h(p.categoria ?? "Todos los servicios")}</a></p>
    <h1>${h(p.titulo)}</h1>
    <p class="ficha-precio">${precioDe(p, n)}</p>
    ${p.descripcion ? `<p class="ficha-detalle">${h(p.descripcion)}</p>` : ""}
  </div>
  <div class="ficha-mensaje">
    <h2>Este es el mensaje que nos llega</h2>
    ${mensajes}
    <p class="ficha-aclara">Puedes cambiarlo antes de enviarlo. GChat no guarda lo que escribes.</p>
  </div>
</div></section>
<dl class="hechos ancho">
  ${n.notaPrecios ? `<div><dt>Precio</dt><dd>${h(n.notaPrecios)}</dd></div>` : ""}
  ${n.cobertura ? `<div><dt>Dónde</dt><dd>${h(n.cobertura)}</dd></div>` : ""}
  ${horario ? `<div><dt>Horario</dt><dd>${h(horario)}</dd></div>` : ""}
</dl>
${otros.length ? `<section class="ancho precios"><div class="grupo"><h3>${h(p.categoria ?? "Otros servicios")}</h3><ul>${otros.map((r) => fila(r, n)).join("")}</ul></div></section>` : ""}
</main>
${pie(n, actualizado)}`;
  return pagina(n, config, HOJA(), {
    titulo: `${p.titulo} · ${n.nombre}`,
    descripcion: p.descripcion || p.titulo,
    cuerpo,
    ld: [negocioLd(n, config), productoLd(p, n, config)],
    ruta: enlaceProducto(p),
  });
}

/** Crema, azul de puerta y latón. Young Serif para lo que se dice; Bricolage para lo que se lee. */
export const ESTILOS_SERVICIOS = `@font-face{font-family:"Young Serif";src:url(/fuentes/young-serif.woff2) format("woff2");font-display:swap}
@font-face{font-family:"Bricolage Grotesque";src:url(/fuentes/bricolage-grotesque.woff2) format("woff2");font-weight:200 800;font-display:swap}
:root{--crema:#f3eee5;--linea:#d9d0c0;--tinta:#22262b;--gris:#5b5a55;--puerta:#1f4b69;--puerta-honda:#153549;--laton:#b8873a;--laton-claro:#e3b768}
*,*::before,*::after{box-sizing:border-box}
html{-webkit-text-size-adjust:100%;scroll-behavior:smooth;scroll-padding-top:24px}
body{margin:0;background:var(--crema);color:var(--tinta);font:400 1.0625rem/1.55 "Bricolage Grotesque",system-ui,sans-serif;-webkit-font-smoothing:antialiased}
h1,h2,h3,p,ul,dl,dd,blockquote{margin:0;padding:0}ul{list-style:none}img{display:block}a{color:inherit}
h1,h2,h3,.precio-monto,.pie-nombre,.marca{font-family:"Young Serif",Georgia,serif;font-weight:400}
.ancho{width:100%;max-width:1240px;margin-inline:auto;padding-inline:40px}
:focus-visible{outline:3px solid var(--laton);outline-offset:3px}
.boton{display:inline-flex;align-items:center;min-height:52px;padding:0 26px;background:var(--laton-claro);color:#22190a;font-weight:650;text-decoration:none;border-radius:3px;transition:background .15s}
.boton:hover{background:#f0cb86}
.enlace{font-weight:600;text-underline-offset:6px;text-decoration-thickness:2px;text-decoration-color:var(--laton-claro)}
.cabecera{position:absolute;inset:0 0 auto;z-index:2;color:var(--crema)}.marca img{width:52px;height:52px;margin:-6px -4px -6px -12px}
.cabecera-in{display:flex;align-items:center;justify-content:space-between;gap:32px;padding-block:22px}
.marca{display:flex;align-items:center;gap:10px;font-size:1.375rem;text-decoration:none;white-space:nowrap}
.menu{display:flex;gap:28px}.menu a{text-decoration:none;font-weight:500}.menu a:hover{text-decoration:underline;text-underline-offset:6px;text-decoration-thickness:2px;text-decoration-color:var(--laton-claro)}
.portada{position:relative;overflow:hidden;background:var(--puerta-honda);color:var(--crema)}
.portada-foto{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:78% 40%}
.portada.con-foto::after{content:"";position:absolute;inset:0;background:linear-gradient(90deg,rgba(12,32,45,.86) 0%,rgba(12,32,45,.62) 38%,rgba(12,32,45,0) 66%)}
.portada-in{position:relative;z-index:1;display:flex;flex-direction:column;justify-content:flex-end;min-height:min(92vh,800px);padding-block:140px 72px}
.portada h1{font-size:clamp(3.1rem,7.1vw,6.4rem);line-height:.98;letter-spacing:-.015em;max-width:9.2ch;text-wrap:balance}
.portada p{margin-top:28px;max-width:44ch;font-size:1.1875rem}
.portada-acciones{display:flex;flex-wrap:wrap;align-items:center;gap:20px 32px;margin-top:36px}
.hechos{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:28px 56px;padding-block:44px}
.hechos dt{font-weight:700;color:var(--puerta);margin-bottom:4px}
.hechos dd{color:var(--gris);max-width:38ch}
.precios{padding-block:56px 104px}.ficha~.precios{padding-top:0}.ficha~.hechos{padding-bottom:20px}
.precios-cab{display:flex;flex-wrap:wrap;align-items:flex-end;justify-content:space-between;gap:28px 48px;margin-bottom:28px}
.precios-cab h2,.cierre h2{font-size:clamp(2.5rem,5.2vw,4.5rem);line-height:1;letter-spacing:-.01em;color:var(--puerta)}
.precios-cab form{width:100%;max-width:400px}.precios-cab label{display:block;font-weight:600;margin-bottom:8px}
.buscar{display:flex;border-bottom:2px solid var(--tinta)}
.buscar input{flex:1;min-width:0;height:46px;border:0;background:none;color:inherit;font:inherit;padding:0}.buscar input::placeholder{color:#77736a}
.buscar input:focus{outline:none}.buscar:focus-within{border-color:var(--laton);box-shadow:0 2px 0 var(--laton)}
.buscar button{border:0;background:none;font:inherit;font-weight:700;color:var(--puerta);cursor:pointer;padding:0 0 0 16px}
.conteo,.vacio{padding-block:12px 28px}
.grupo{display:grid;grid-template-columns:minmax(0,4fr) minmax(0,9fr);gap:20px 48px;padding-top:40px}
.grupo h3{font-size:clamp(1.75rem,2.7vw,2.375rem);line-height:1.1;color:var(--laton-texto,#8a5f1c);position:sticky;top:28px;align-self:start;padding-top:20px;text-wrap:balance}
.fila{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:6px 40px;align-items:baseline;padding:24px 28px;margin-inline:-28px;text-decoration:none;border-top:1px solid var(--linea);transition:background .12s,color .12s}
.grupo li:last-child .fila{border-bottom:1px solid var(--linea)}
.fila-texto{display:block}.fila-nombre{display:block;font-size:1.375rem;font-weight:650;line-height:1.25;letter-spacing:-.01em}
.fila-detalle{display:block;margin-top:6px;color:var(--gris);max-width:54ch}
.fila-precio{white-space:nowrap;text-align:right}
.precio-monto{font-size:2.125rem;line-height:1;color:var(--puerta);font-variant-numeric:lining-nums}
.precio-nota{font-size:.9375rem;color:var(--gris)}
.fila:hover,.fila:focus-visible{background:var(--puerta);color:var(--crema);border-color:var(--puerta)}
.fila:hover *,.fila:focus-visible *{color:var(--crema)}.fila:hover .precio-monto,.fila:focus-visible .precio-monto{color:var(--laton-claro)}
.fila-cerrada{opacity:.6}
.cierre{background:var(--puerta);color:var(--crema);overflow:hidden}.cierre .ancho{position:relative;padding-block:104px 112px}.cierre-logo{position:absolute;right:24px;top:50%;transform:translateY(-50%)}
.cierre h2{color:inherit;max-width:14ch}.cierre p{margin:20px 0 32px;font-size:1.1875rem}
.ficha{background:var(--puerta);color:var(--crema)}
.ficha-in{display:grid;grid-template-columns:minmax(0,1.15fr) minmax(0,1fr);gap:56px 88px;align-items:end;padding-block:148px 80px}
.ficha-ruta{margin-bottom:20px;font-weight:600}.ficha-ruta a{text-decoration-color:var(--laton-claro);text-decoration-thickness:2px;text-underline-offset:6px}
.ficha h1{font-size:clamp(2.6rem,5vw,4.6rem);line-height:1.02;letter-spacing:-.012em;text-wrap:balance}
.ficha-precio{margin-top:28px}.ficha .precio-monto{font-size:clamp(2.75rem,4.4vw,3.75rem);color:var(--laton-claro)}.ficha .precio-nota{font-size:1.25rem;color:inherit}
.ficha-detalle{margin-top:24px;font-size:1.1875rem;max-width:42ch}
.ficha-mensaje h2{font:600 1.0625rem/1.4 "Bricolage Grotesque",system-ui,sans-serif;margin-bottom:14px}
.mensaje{position:relative;background:var(--crema);color:var(--tinta);padding:24px 28px;margin-bottom:44px;border-radius:14px 14px 14px 0;overflow-wrap:anywhere}
.mensaje::after{content:"";position:absolute;left:0;top:calc(100% - 1px);width:30px;height:24px;background:inherit;clip-path:polygon(0 0,100% 0,0 100%)}
.mensaje-opcion{font-weight:650;margin-block:20px 10px}
.mensaje-opcion .precio-monto,.mensaje-opcion .precio-nota{font:inherit;color:inherit}
.ficha-aclara{margin-top:16px;font-size:.9375rem;opacity:.86}
.pie{background:var(--tinta);color:#d8d2c6}.pie-in{display:grid;grid-template-columns:minmax(0,1.5fr) repeat(2,minmax(0,1fr));gap:36px 48px;padding-block:60px}
.pie-nombre{font-size:1.625rem;color:var(--crema);margin-bottom:12px}.pie li+li{margin-top:8px}.pie a{text-decoration:none}.pie a:hover{text-decoration:underline;text-underline-offset:4px}
@media (max-width:860px){.menu{display:none}.grupo{grid-template-columns:minmax(0,1fr)}.grupo h3{position:static;padding-top:0}.cierre-logo{position:static;transform:none;width:150px;height:150px;margin:-40px 0 12px -34px}.ficha-in{grid-template-columns:minmax(0,1fr);padding-block:120px 64px}.pie-in{grid-template-columns:minmax(0,1fr)}}
@media (max-width:620px){.ancho{padding-inline:22px}.fila{padding:20px 22px;margin-inline:-22px;grid-template-columns:minmax(0,1fr)}.fila-precio{text-align:left}.portada-foto{object-position:80% 0;height:62%}.portada.con-foto::after{background:linear-gradient(180deg,rgba(12,32,45,.1) 0%,rgba(12,32,45,0) 26%,#153549 60%)}.portada-in{min-height:min(100vh,760px);padding-block:300px 48px}.portada h1{font-size:clamp(2.9rem,13.4vw,4rem)}.portada p{font-size:1.0625rem;margin-top:20px}.portada-acciones{margin-top:28px}}
@media (prefers-reduced-motion:reduce){html{scroll-behavior:auto}.fila,.boton{transition:none}}`;

export const VERSION_SERVICIOS = huella(ESTILOS_SERVICIOS).slice(0, 10);
