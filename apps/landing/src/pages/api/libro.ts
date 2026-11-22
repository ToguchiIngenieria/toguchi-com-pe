export const prerender = false;

/**
 * POST /api/libro — Libro de Reclamaciones, FASE 1.
 *
 * VALIDA Y NO GUARDA NADA. Este modulo no importa `cloudflare:workers` ni toca
 * ningun binding: ni KV, ni D1, ni nada que persista. Lo que devuelve dice
 * `registrado: false`, y la pagina lo muestra asi. Un libro que no guarda las
 * hojas incumple la ley, de modo que esta version no se publica con el
 * formulario activo: queda en la rama hasta la Fase 2, que conecta la D1 propia
 * del libro (D-154) y asigna el N° de hoja en el servidor.
 *
 * El honeypot `website` es el mismo del formulario de leads: si viene lleno,
 * se responde como si nada para no ensenarle al bot que fue detectado.
 */
import type { APIRoute } from "astro";
import { bienesActivos } from "@toguchi/shared";
import { validarHoja } from "../../lib/libro.ts";
import { fechaLima, fechaLimite, horaLima } from "../../lib/plazo.ts";

const json = (status: number, cuerpo: Record<string, unknown>) =>
	new Response(JSON.stringify(cuerpo), {
		status,
		headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
	});

export const POST: APIRoute = async ({ request }) => {
	let datos: FormData;
	try {
		datos = await request.formData();
	} catch {
		return json(400, { ok: false, errores: { formulario: "No se pudo leer el formulario." } });
	}

	if (String(datos.get("website") || "").length > 0) {
		return json(200, { ok: true, registrado: false });
	}

	const entrada: Record<string, string> = {};
	for (const [k, v] of datos.entries()) {
		if (typeof v === "string") entrada[k] = v;
	}

	const r = validarHoja(entrada, new Set(bienesActivos().map((b) => b.id)));
	if (!r.ok) return json(400, { ok: false, errores: r.errores });

	const ahora = new Date();
	try {
		return json(200, {
			ok: true,
			registrado: false,
			fechaRegistro: fechaLima(ahora),
			horaRegistro: horaLima(ahora),
			fechaLimite: fechaLimite(ahora),
		});
	} catch (err) {
		// El unico fallo esperable aqui es que falten los feriados de un año.
		console.error("Libro de Reclamaciones: no se pudo calcular la fecha limite:", err);
		return json(500, { ok: false, errores: { formulario: "Error interno al calcular el plazo." } });
	}
};
