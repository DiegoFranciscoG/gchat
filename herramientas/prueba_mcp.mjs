// Prueba real con el cliente MCP oficial (el mismo SDK que usan los asistentes):
// se conecta por HTTP, lista herramientas, busca, pide detalle y arma un pedido.
// Uso: node herramientas/prueba_mcp.mjs https://gchat.example.workers.dev/mcp
import assert from "node:assert/strict";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

const url = new URL(process.argv[2] ?? "http://localhost:8787/mcp");
const cliente = new Client({ name: "gchat-prueba-real", version: "1.0.0" });
await cliente.connect(new StreamableHTTPClientTransport(url));
console.log(`conectado a ${url.href} → ${JSON.stringify(cliente.getServerVersion())}`);

const { tools } = await cliente.listTools();
const nombres = tools.map((t) => t.name);
for (const n of [
  "search_catalog",
  "lookup_catalog",
  "get_product",
  "pedido_whatsapp",
  "info_negocio",
]) {
  assert.ok(nombres.includes(n), `falta la herramienta ${n}`);
}
console.log(`herramientas: ${nombres.join(", ")}`);

const negocio = await cliente.callTool({ name: "info_negocio", arguments: {} });
assert.equal(negocio.isError, false, "info_negocio falló: ¿el catálogo está cargado?");
console.log(`negocio: ${negocio.structuredContent.nombre} (${negocio.structuredContent.ciudad})`);

const busqueda = await cliente.callTool({
  name: "search_catalog",
  arguments: { catalog: { filters: {} } },
});
const productos = busqueda.structuredContent.products;
assert.ok(productos.length > 0, "el catálogo está vacío");
console.log(`search_catalog: ${busqueda.structuredContent.pagination.total_count} productos`);

const disponible = productos
  .flatMap((p) => p.variants.map((v) => ({ p, v })))
  .find(
    ({ v }) =>
      v.availability.available && !v.metadata["io.github.diegofranciscog.gchat"].billing_period, // se paga una sola vez
  );
assert.ok(disponible, "no hay ninguna variante disponible de pago único");
const detalle = await cliente.callTool({
  name: "get_product",
  arguments: { catalog: { id: disponible.v.id } },
});
assert.equal(detalle.structuredContent.product.id, disponible.p.id);
console.log(`get_product: ${detalle.structuredContent.product.title} → ${disponible.v.title}`);

const pedido = await cliente.callTool({
  name: "pedido_whatsapp",
  arguments: { lineas: [{ variante_id: disponible.v.id, cantidad: 2 }] },
});
assert.equal(pedido.isError, false);
assert.equal(pedido.structuredContent.total.amount, disponible.v.price.amount * 2);
assert.ok(
  pedido.structuredContent.whatsapp_url.startsWith(`${negocio.structuredContent.whatsapp}?text=`),
  "el pedido no va al WhatsApp del negocio",
);
console.log(
  `pedido_whatsapp: total ${pedido.structuredContent.total.amount} ${pedido.structuredContent.total.currency}`,
);

await cliente.close();
console.log("MCP: todo en orden");
