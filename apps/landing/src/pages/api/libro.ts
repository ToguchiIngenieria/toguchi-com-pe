export const prerender = false;

/**
 * POST /api/libro — Libro de Reclamaciones. Guarda la hoja en la D1 del libro
 * (binding LIBRO, D-154) y devuelve la constancia. Todo lo demas, en lib/envio.ts.
 *
 * La IP es la que pone Cloudflare: el cliente no puede escribir esa cabecera.
 */
import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { recibirEnvio } from "../../lib/envio.ts";

export const POST: APIRoute = ({ request }) =>
	recibirEnvio(request, { db: env.LIBRO, ahora: new Date(), ip: request.headers.get("cf-connecting-ip") });
