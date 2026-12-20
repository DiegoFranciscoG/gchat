import type { Config } from "../config.js";
import { CAP_BUSQUEDA, CAP_CONSULTA, UCP_VERSION } from "./catalogo.js";

const SPEC = `https://ucp.dev/${UCP_VERSION}/specification`;

/** Perfil de negocio publicado en /.well-known/ucp: dice a los agentes qué puede hacer esta tienda. */
export function perfilUcp(config: Config) {
  return {
    ucp: {
      version: UCP_VERSION,
      services: {
        "dev.ucp.shopping": [
          {
            version: UCP_VERSION,
            spec: `${SPEC}/shopping/catalog/rest/`,
            transport: "rest",
            endpoint: `${config.urlBase}/ucp`,
          },
          {
            version: UCP_VERSION,
            spec: `${SPEC}/shopping/catalog/mcp/`,
            transport: "mcp",
            endpoint: `${config.urlBase}/mcp`,
          },
        ],
      },
      capabilities: {
        [CAP_BUSQUEDA]: [{ version: UCP_VERSION, spec: `${SPEC}/shopping/catalog/search/` }],
        [CAP_CONSULTA]: [{ version: UCP_VERSION, spec: `${SPEC}/shopping/catalog/lookup/` }],
      },
      // Sin cobro dentro de GChat: el pago se acuerda en WhatsApp con el negocio.
      payment_handlers: {},
    },
  };
}
