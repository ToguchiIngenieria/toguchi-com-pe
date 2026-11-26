/**
 * RECIBIR UN ENVIO DEL LIBRO: validar, registrar y responder.
 *
 * Vive fuera de /api/libro para poder probarlo entero contra una D1 local: la ruta
 * solo le pasa la base, el instante y la IP.
 *
 * - UN ERROR NO SE DISFRAZA DE EXITO. Si la hoja no quedo en la base, la respuesta lo
 *   dice y da el correo: un reclamo que se pierde en silencio incumple la ley.
 * - NADA DEL RECLAMANTE VA A LA CONSOLA. Se escribe el mensaje del error, que nombra la
 *   regla rota y no los valores.
 * - El honeypot `website` es el del formulario de leads: si viene lleno se responde
 *   como si nada, con `registrado: false`, para no enseñarle al bot que fue detectado.
 *   La pagina muestra eso como lo que es: no se registro.
 * - LA VERIFICACION VA ANTES QUE LOS CAMPOS (lib/turnstile.ts). Asi la comprobacion
 *   despues de publicar no puede registrar una hoja: un envio con campos invalidos y sin
 *   token tiene que dar el rechazo de la verificacion, y si diera el de los campos, ni
 *   asi se guardaria nada. Y un secreto que falta da 503 y no 403: se ve desde fuera.
 */
import { PROVEEDOR, bienesActivos } from "@toguchi/shared";
import { hojaHTML, paginaConstancia, paginaRechazo } from "./constancia.ts";
import { validarHoja, type Errores } from "./libro.ts";
import { LIMITE_POR_CONEXION, registrarHoja, type BaseLibro } from "./registro.ts";
import type { Veredicto } from "./turnstile.ts";
import { CAMPO_TOKEN, textos } from "./verificacion.ts";

export interface Contexto {
	readonly db: BaseLibro | undefined;
	readonly ahora: Date;
	readonly ip: string | null;
	/** Valida el token de Turnstile. Sin ella no pasa ningun envio. */
	readonly verificar: ((token: string) => Promise<Veredicto>) | undefined;
}

const NO_VERIFICADO: Errores = { verificacion: textos(PROVEEDOR.correo).rechazo };

const NO_SE_REGISTRO: Errores = {
	formulario: `No pudimos registrar tu hoja. Inténtalo de nuevo y, si vuelve a fallar, escríbenos a ${PROVEEDOR.correo}.`,
};

const DEMASIADAS: Errores = {
	formulario: `Ya registramos varias hojas desde tu conexión en las últimas ${LIMITE_POR_CONEXION.horas} horas. Si necesitas presentar otra, escríbenos a ${PROVEEDOR.correo}.`,
};

/** Un formulario sin JavaScript pide una pagina; el de la pagina pide JSON. */
function quierePagina(request: Request): boolean {
	return (request.headers.get("accept") ?? "").includes("text/html");
}

export async function recibirEnvio(request: Request, { db, ahora, ip, verificar }: Contexto): Promise<Response> {
	const html = quierePagina(request);
	const responder = (status: number, cuerpo: Record<string, unknown>, pagina: string) =>
		new Response(html ? pagina : JSON.stringify(cuerpo), {
			status,
			headers: {
				"Content-Type": html ? "text/html; charset=utf-8" : "application/json; charset=utf-8",
				"Cache-Control": "no-store",
			},
		});
	const rechazar = (status: number, errores: Errores) => responder(status, { ok: false, errores }, paginaRechazo(errores));

	let datos: FormData;
	try {
		datos = await request.formData();
	} catch {
		return rechazar(400, { formulario: "No se pudo leer el formulario." });
	}

	if (String(datos.get("website") || "").length > 0) {
		return responder(200, { ok: true, registrado: false }, paginaRechazo(NO_SE_REGISTRO));
	}

	const token = datos.get(CAMPO_TOKEN);
	const veredicto: Veredicto = verificar
		? await verificar(typeof token === "string" ? token : "")
		: { ok: false, motivo: "sin-configurar", detalle: "sin verificador" };
	if (!veredicto.ok) {
		const roto = veredicto.motivo === "sin-configurar" || veredicto.motivo === "no-responde";
		// El detalle nombra la regla o el codigo de Cloudflare: nunca el token ni el secreto.
		if (roto) console.error(`Libro de Reclamaciones: la verificacion no se pudo hacer (${veredicto.motivo}):`, veredicto.detalle);
		return responder(roto ? 503 : 403, { ok: false, motivo: veredicto.motivo, errores: NO_VERIFICADO }, paginaRechazo(NO_VERIFICADO));
	}

	const entrada: Record<string, string> = {};
	for (const [k, v] of datos.entries()) {
		if (typeof v === "string") entrada[k] = v;
	}

	const bienes = new Map(bienesActivos().map((b) => [b.id, b]));
	const r = validarHoja(entrada, new Set(bienes.keys()));
	if (!r.ok) return rechazar(400, r.errores);

	try {
		if (!db) throw new Error("falta el binding LIBRO");
		const hoja = await registrarHoja(db, r.hoja, bienes.get(r.hoja.bien)!, { ahora, ip });
		if (!hoja) return rechazar(429, DEMASIADAS);
		return responder(
			200,
			{ ok: true, registrado: true, numero: hoja.numero, fechaLimite: hoja.fecha_limite, constancia: hojaHTML(hoja) },
			paginaConstancia(hoja),
		);
	} catch (err) {
		console.error("Libro de Reclamaciones: la hoja no se registro:", err instanceof Error ? err.message : "error desconocido");
		return rechazar(500, NO_SE_REGISTRO);
	}
}
