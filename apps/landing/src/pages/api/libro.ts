export const prerender = false;

/**
 * POST /api/libro — Libro de Reclamaciones. Valida el token de Turnstile, guarda la hoja
 * en la D1 del libro (binding LIBRO, D-154) y devuelve la constancia. Todo lo demas, en
 * lib/envio.ts y lib/turnstile.ts.
 *
 * La IP es la que pone Cloudflare: el cliente no puede escribir esa cabecera.
 * TURNSTILE_SECRET es un secreto del Worker (`wrangler secret put`), nunca una variable
 * de wrangler.jsonc: no vive en el repositorio. En local, en `.dev.vars`, que no se versiona.
 */
import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { recibirEnvio } from "../../lib/envio.ts";
import { verificarTurnstile } from "../../lib/turnstile.ts";

export const POST: APIRoute = ({ request }) =>
	recibirEnvio(request, {
		db: env.LIBRO,
		ahora: new Date(),
		ip: request.headers.get("cf-connecting-ip"),
		verificar: (token) => verificarTurnstile(token, { secreto: env.TURNSTILE_SECRET, host: new URL(request.url).hostname }),
	});
