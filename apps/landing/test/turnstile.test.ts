/**
 * Pruebas de la verificacion de Turnstile en el servidor (lib/turnstile.ts) y de la
 * clave del sitio y los textos (lib/verificacion.ts). SIN RED: `siteverify` es un fetch
 * simulado, y nada de aqui llama a Cloudflare.
 *
 *     node --test apps/landing/test/turnstile.test.ts
 *
 * Las claves de prueba son las que publica Cloudflare («Testing», documentacion de
 * Turnstile): no son secretos. Las «reales» de aqui son inventadas y lo dicen. Cada regla
 * lleva su mitad positiva y su mitad negativa (R-31).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { PROVEEDOR } from "@toguchi/shared";
import { HOSTS_PRODUCCION, LARGO_MAXIMO_TOKEN, SITEVERIFY, verificarTurnstile, type Opciones, type Veredicto } from "../src/lib/turnstile.ts";
import { ACCION, CAMPO_TOKEN, CLAVE_SITIO_PRODUCCION, SCRIPT, claveDelSitio, textos } from "../src/lib/verificacion.ts";

const APP = fileURLToPath(new URL("..", import.meta.url));
const SECRETO = "0xSECRETO-FALSO-SOLO-PRUEBAS";
const TOKEN = "TOKEN.INVENTADO";
const SECRETO_PASA = "1x0000000000000000000000000000000AA";
const SECRETO_FALLA = "2x0000000000000000000000000000000AA";
const SECRETO_GASTADO = "3x0000000000000000000000000000000AA";
const BIEN = { success: true, hostname: "toguchi.com.pe", action: ACCION, "error-codes": [] };
const CAIDO = new TypeError("fetch failed");

type Guion = object | number | Error | "lento" | "sin-json";
interface Llamada {
	url: string;
	cuerpo: URLSearchParams;
}

/** Un Cloudflare simulado que contesta, por orden, lo que diga el guion. */
function cloudflare(...guion: Guion[]) {
	const llamadas: Llamada[] = [];
	const f = (async (url: string | URL | Request, init?: RequestInit) => {
		llamadas.push({ url: String(url), cuerpo: new URLSearchParams(init?.body as URLSearchParams) });
		const paso = guion[Math.min(llamadas.length, guion.length) - 1];
		if (paso instanceof Error) throw paso;
		if (paso === "lento") return new Promise<Response>((_, falla) => init?.signal?.addEventListener("abort", () => falla(init.signal!.reason)));
		if (paso === "sin-json") return new Response("<html>no</html>", { status: 200 });
		if (typeof paso === "number") return new Response("error", { status: paso });
		return Response.json(paso);
	}) as typeof fetch;
	return { f, llamadas };
}

const op = (f: typeof fetch, cambios: Partial<Opciones> = {}): Opciones => ({ secreto: SECRETO, host: "toguchi.com.pe", fetch: f, esperaMs: 40, pausaMs: 1, ...cambios });
const motivo = (v: Veredicto) => (v.ok ? "pasa" : v.motivo);

// ---------------------------------------------------------------- lo que pasa

test("pasa con success, el host del sitio y la acción del libro; y a Cloudflare va lo justo", async () => {
	for (const hostname of HOSTS_PRODUCCION) {
		const cf = cloudflare({ ...BIEN, hostname });
		assert.equal(motivo(await verificarTurnstile(TOKEN, op(cf.f))), "pasa", hostname);
		assert.equal(cf.llamadas.length, 1);
		const [{ url, cuerpo }] = cf.llamadas;
		assert.equal(url, SITEVERIFY);
		assert.deepEqual([...cuerpo.keys()].sort(), ["idempotency_key", "response", "secret"], "ni la IP ni nada de la hoja");
		assert.deepEqual([cuerpo.get("secret"), cuerpo.get("response")], [SECRETO, TOKEN]);
		assert.match(cuerpo.get("idempotency_key") ?? "", /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
	}
	assert.deepEqual([...HOSTS_PRODUCCION].sort(), ["toguchi.com.pe", "www.toguchi.com.pe"]);
	assert.equal(SITEVERIFY, "https://challenges.cloudflare.com/turnstile/v0/siteverify");
});

test("un success de otro host o de otra acción no pasa", async () => {
	for (const cambio of [{ hostname: "otro.example" }, { hostname: "toguchi.com.pe.otro.example" }, { hostname: "" }, { action: "otra" }, { action: undefined }]) {
		const cf = cloudflare({ ...BIEN, ...cambio });
		assert.equal(motivo(await verificarTurnstile(TOKEN, op(cf.f))), "rechazado", JSON.stringify(cambio));
		assert.equal(cf.llamadas.length, 1, "no se reintenta");
	}
});

// ---------------------------------------------------------------- lo que no se pregunta

test("sin token no se pregunta a Cloudflare, y uno demasiado largo tampoco", async () => {
	const cf = cloudflare(BIEN);
	assert.equal(motivo(await verificarTurnstile("", op(cf.f))), "sin-token");
	assert.equal(motivo(await verificarTurnstile("x".repeat(LARGO_MAXIMO_TOKEN + 1), op(cf.f))), "rechazado");
	assert.equal(cf.llamadas.length, 0);
	// La mitad positiva: el más largo que Cloudflare emite sí se pregunta.
	assert.equal(motivo(await verificarTurnstile("x".repeat(LARGO_MAXIMO_TOKEN), op(cf.f))), "pasa");
	assert.equal(cf.llamadas.length, 1);
});

test("sin secreto no pasa nada ni se pregunta, aunque tampoco haya token: tiene que verse", async () => {
	const cf = cloudflare(BIEN);
	for (const secreto of [undefined, "", "   "]) {
		for (const token of [TOKEN, ""]) assert.equal(motivo(await verificarTurnstile(token, op(cf.f, { secreto }))), "sin-configurar", `${secreto}/${token}`);
	}
	assert.equal(cf.llamadas.length, 0);
});

test("una clave secreta de prueba solo vale en local, y ahí con el host de prueba", async () => {
	for (const host of ["toguchi.com.pe", "www.toguchi.com.pe", "toguchi-landing.example.workers.dev"]) {
		const cf = cloudflare({ success: true, hostname: "example.com" });
		assert.equal(motivo(await verificarTurnstile(TOKEN, op(cf.f, { secreto: SECRETO_PASA, host }))), "sin-configurar", host);
		assert.equal(cf.llamadas.length, 0);
	}
	for (const host of ["localhost", "127.0.0.1"]) {
		// Lo que devuelve Cloudflare con la clave de prueba: example.com y sin acción.
		assert.equal(motivo(await verificarTurnstile(TOKEN, op(cloudflare({ success: true, hostname: "example.com" }).f, { secreto: SECRETO_PASA, host }))), "pasa", host);
		assert.equal(motivo(await verificarTurnstile(TOKEN, op(cloudflare(BIEN).f, { secreto: SECRETO_PASA, host }))), "rechazado", "con la de prueba, el host es el de prueba");
	}
	// Las otras dos claves de prueba también se reconocen como de prueba.
	for (const secreto of [SECRETO_FALLA, SECRETO_GASTADO]) assert.equal(motivo(await verificarTurnstile(TOKEN, op(cloudflare(BIEN).f, { secreto }))), "sin-configurar");
});

// ---------------------------------------------------------------- lo que contesta Cloudflare

test("un secreto que Cloudflare no reconoce es sin-configurar, y no se reintenta", async () => {
	for (const codigo of ["missing-input-secret", "invalid-input-secret"]) {
		const cf = cloudflare({ success: false, "error-codes": [codigo] });
		assert.equal(motivo(await verificarTurnstile(TOKEN, op(cf.f))), "sin-configurar", codigo);
		assert.equal(cf.llamadas.length, 1);
	}
});

test("un token que Cloudflare rechaza no pasa ni se reintenta", async () => {
	for (const codigo of ["invalid-input-response", "timeout-or-duplicate", "missing-input-response", "bad-request"]) {
		const cf = cloudflare({ success: false, "error-codes": [codigo] });
		assert.equal(motivo(await verificarTurnstile(TOKEN, op(cf.f))), "rechazado", codigo);
		assert.equal(cf.llamadas.length, 1);
	}
});

test("si Cloudflare falla, un reintento con la misma clave de idempotencia; si responde bien, pasa", async () => {
	for (const fallo of [{ success: false, "error-codes": ["internal-error"] }, 500, 502, CAIDO, "lento", "sin-json"] as Guion[]) {
		const cf = cloudflare(fallo, BIEN);
		assert.equal(motivo(await verificarTurnstile(TOKEN, op(cf.f))), "pasa", String(fallo));
		assert.equal(cf.llamadas.length, 2);
		const [a, b] = cf.llamadas.map((l) => l.cuerpo);
		assert.equal(a.toString(), b.toString(), "la misma clave, el mismo token");
	}
});

test("si el reintento también falla, no-responde y no pasa; y nunca hay un tercer intento", async () => {
	for (const fallo of [{ success: false, "error-codes": ["internal-error"] }, { success: false }, { success: false, "error-codes": ["inventado"] }, 503, CAIDO, "lento", "sin-json"] as Guion[]) {
		const cf = cloudflare(fallo, fallo, BIEN);
		const v = await verificarTurnstile(TOKEN, op(cf.f));
		assert.equal(motivo(v), "no-responde", String(fallo));
		assert.equal(cf.llamadas.length, 2);
	}
	// El tiempo agotado se dice como tal.
	const v = await verificarTurnstile(TOKEN, op(cloudflare("lento").f));
	assert.ok(!v.ok && v.detalle === "siteverify no respondio a tiempo", JSON.stringify(v));
});

test("el detalle nunca lleva el token ni el secreto", async () => {
	const casos: [string, Partial<Opciones>, Guion[]][] = [
		["sin secreto", { secreto: "" }, [BIEN]],
		["prueba fuera de local", { secreto: SECRETO_PASA }, [BIEN]],
		["secreto malo", {}, [{ success: false, "error-codes": ["invalid-input-secret"] }]],
		["token malo", {}, [{ success: false, "error-codes": ["invalid-input-response"] }]],
		["otro host", {}, [{ ...BIEN, hostname: "otro.example" }]],
		["caído", {}, [CAIDO]],
		["lento", {}, ["lento"]],
		["500", {}, [500]],
	];
	for (const [nombre, cambios, guion] of casos) {
		const v = await verificarTurnstile(TOKEN, op(cloudflare(...guion).f, cambios));
		assert.equal(v.ok, false, nombre);
		const texto = JSON.stringify(v);
		for (const secreto of [TOKEN, SECRETO, SECRETO_PASA]) assert.equal(texto.includes(secreto), false, `${nombre}: ${secreto}`);
	}
});

// ---------------------------------------------------------------- la clave del sitio

test("la clave del sitio: la de prueba en local, la real si no, y sin clave válida no se compila", () => {
	const REAL = "0xINVENTADA_no-es-de-nadie";
	for (const prueba of ["1x00000000000000000000AA", "2x00000000000000000000AB", "1x00000000000000000000BB", "2x00000000000000000000BB", "3x00000000000000000000FF"]) {
		assert.equal(claveDelSitio(prueba, REAL), prueba);
	}
	assert.equal(claveDelSitio(undefined, REAL), REAL);
	assert.equal(claveDelSitio("  ", REAL), REAL);
	assert.throws(() => claveDelSitio(undefined, ""), /falta la clave del sitio/);
	for (const mala of ["0x", "0xcorta", "clave", "1x0000AA", "4x00000000000000000000AA", "0xINVENTADA no-es-de-nadie"]) {
		assert.throws(() => claveDelSitio(mala, REAL), /no tiene forma de clave/, mala);
	}
});

test("la clave del sitio de producción está puesta y tiene forma de clave real", { todo: CLAVE_SITIO_PRODUCCION === "" ? "falta la que pasa Katsumi al crear el widget" : false }, () => {
	assert.equal(claveDelSitio(undefined), CLAVE_SITIO_PRODUCCION);
	assert.match(CLAVE_SITIO_PRODUCCION, /^0x/);
});

// ---------------------------------------------------------------- lo fijo

test("los textos son los aprobados por Katsumi el 2026-11-25, con el correo del proveedor", () => {
	const c = PROVEEDOR.correo;
	assert.deepEqual(textos(c), {
		noscript: `Para enviar la hoja hace falta JavaScript: lo usa la verificación que separa a las personas de los envíos automáticos. Si no puedes activarlo, escríbenos a ${c}.`,
		sinScript: `No se pudo cargar la verificación contra envíos automáticos, y sin ella la hoja no se puede enviar. Desactiva el bloqueador para esta página o prueba desde otra red; si no puedes, escríbenos a ${c}.`,
		rechazo: `No pudimos comprobar que el envío lo hace una persona, y la hoja no se registró. Vuelve a intentarlo. Si sigue fallando, puede que un bloqueador o tu red impidan la verificación: prueba con otro navegador o desde el teléfono, o escríbenos a ${c}.`,
		faltaUnPaso: "Falta un paso: marca la casilla de verificación, encima del botón Enviar.",
	});
});

test("las constantes del widget, y el secreto fuera de wrangler.jsonc", () => {
	assert.equal(CAMPO_TOKEN, "cf-turnstile-response");
	assert.match(ACCION, /^[A-Za-z0-9_-]{1,32}$/, "la forma que Cloudflare acepta para la acción");
	assert.equal(SCRIPT, "https://challenges.cloudflare.com/turnstile/v0/api.js");
	// Un secreto declarado como variable se publicaría en el repositorio y pisaría el de verdad.
	const config = readFileSync(join(APP, "wrangler.jsonc"), "utf8");
	assert.equal(/turnstile/i.test(config), false);
	// La mitad positiva: el archivo leído es el del Worker.
	assert.match(config, /"name": "toguchi-landing"/);
});
