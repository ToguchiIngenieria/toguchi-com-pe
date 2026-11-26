/**
 * VALIDAR EL TOKEN DE TURNSTILE EN EL SERVIDOR, antes de guardar nada.
 *
 * Solo lo usa el Worker. Es el unico sitio que lee TURNSTILE_SECRET, y el secreto no sale
 * de aqui mas que hacia `siteverify`: ni a la consola, ni a la respuesta.
 *
 * Las reglas, por decision de Katsumi del 2026-11-25 (lib/verificacion.ts):
 * - Sin un `success: true` de Cloudflare, para el host y la accion del libro, no pasa.
 * - Si Cloudflare no responde, da `internal-error` o se agota el tiempo, se reintenta UNA
 *   vez con la misma `idempotency_key`, y si vuelve a fallar NO pasa.
 * - Un secreto que falta o que Cloudflare no reconoce es `sin-configurar`: no deja pasar
 *   nada, y `envio.ts` lo distingue (503 y consola) para que se vea.
 *
 * Lo que va a Cloudflare: el secreto, el token y una clave de idempotencia al azar. No va
 * la IP (`remoteip` es opcional), ni nada de la hoja.
 */
import { SITIO } from "@toguchi/shared";
import { ACCION } from "./verificacion.ts";

export const SITEVERIFY = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

/** Lo mas largo que Cloudflare emite. Uno mas largo no es un token, y no se le pregunta. */
export const LARGO_MAXIMO_TOKEN = 2048;

/** Lo que espera cada intento, y la pausa antes del segundo. */
export const ESPERA_MS = 3000;
export const PAUSA_REINTENTO_MS = 250;

export type Motivo = "sin-token" | "rechazado" | "no-responde" | "sin-configurar";
export type Veredicto = { readonly ok: true } | { readonly ok: false; readonly motivo: Motivo; readonly detalle: string };

export interface Opciones {
	/** TURNSTILE_SECRET, tal como lo da el Worker. */
	readonly secreto: string | undefined;
	/** El host al que llego el envio: una clave secreta de prueba solo vale en local. */
	readonly host: string;
	readonly fetch?: typeof fetch;
	readonly esperaMs?: number;
	readonly pausaMs?: number;
}

/** Las claves secretas de prueba que publica Cloudflare: pasa, falla y token gastado. */
const SECRETO_DE_PRUEBA = /^[123]x0{31}AA$/;
const LOCALES = new Set(["localhost", "127.0.0.1", "[::1]", "::1"]);

/** Los hosts para los que Cloudflare emite el token de produccion: los del widget. */
const HOST_SITIO = new URL(SITIO).hostname;
export const HOSTS_PRODUCCION: ReadonlySet<string> = new Set([HOST_SITIO, `www.${HOST_SITIO}`]);
/** El que devuelven siempre las claves de prueba (documentacion de Turnstile, «Testing»). */
const HOST_DE_PRUEBA = "example.com";

/** Lo que Cloudflare contesta como definitivo sobre el token: no se reintenta. */
const TOKEN_MALO = new Set(["missing-input-response", "invalid-input-response", "timeout-or-duplicate", "bad-request"]);
const SECRETO_MALO = new Set(["missing-input-secret", "invalid-input-secret"]);

const no = (motivo: Motivo, detalle: string): Veredicto => ({ ok: false, motivo, detalle });

interface Respuesta {
	success?: unknown;
	hostname?: unknown;
	action?: unknown;
	"error-codes"?: unknown;
}

export async function verificarTurnstile(token: string, op: Opciones): Promise<Veredicto> {
	const secreto = (op.secreto ?? "").trim();
	if (!secreto) return no("sin-configurar", "falta TURNSTILE_SECRET");
	const prueba = SECRETO_DE_PRUEBA.test(secreto);
	if (prueba && !LOCALES.has(op.host)) return no("sin-configurar", "una clave secreta de prueba fuera de local");

	if (!token) return no("sin-token", "sin token");
	if (token.length > LARGO_MAXIMO_TOKEN) return no("rechazado", "token demasiado largo");

	const pedir = op.fetch ?? fetch;
	const espera = op.esperaMs ?? ESPERA_MS;
	const cuerpo = new URLSearchParams({ secret: secreto, response: token, idempotency_key: crypto.randomUUID() });

	let ultimo = "";
	for (let intento = 1; intento <= 2; intento++) {
		if (intento === 2) await new Promise((r) => setTimeout(r, op.pausaMs ?? PAUSA_REINTENTO_MS));
		let r: Respuesta;
		try {
			const res = await pedir(SITEVERIFY, { method: "POST", body: cuerpo, signal: AbortSignal.timeout(espera) });
			if (!res.ok) {
				ultimo = `siteverify respondio ${res.status}`;
				continue;
			}
			r = (await res.json()) as Respuesta;
		} catch (err) {
			ultimo = err instanceof Error && err.name === "TimeoutError" ? "siteverify no respondio a tiempo" : "siteverify no se pudo consultar";
			continue;
		}

		const codigos = Array.isArray(r["error-codes"]) ? r["error-codes"].map(String) : [];
		if (r.success === true) {
			const hostEsperado = prueba ? HOST_DE_PRUEBA : null;
			const host = String(r.hostname ?? "");
			if (hostEsperado ? host !== hostEsperado : !HOSTS_PRODUCCION.has(host)) return no("rechazado", "token de otro host");
			if (!prueba && r.action !== ACCION) return no("rechazado", "token de otra accion");
			return { ok: true };
		}
		if (codigos.some((c) => SECRETO_MALO.has(c))) return no("sin-configurar", codigos.join(","));
		if (codigos.some((c) => TOKEN_MALO.has(c))) return no("rechazado", codigos.join(","));
		ultimo = codigos.length ? codigos.join(",") : "siteverify sin veredicto";
	}
	return no("no-responde", ultimo);
}
