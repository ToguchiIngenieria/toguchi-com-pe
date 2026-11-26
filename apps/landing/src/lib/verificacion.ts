/**
 * LA VERIFICACION CONTRA ENVIOS AUTOMATICOS DEL LIBRO (Cloudflare Turnstile): lo que
 * comparten la pagina y el servidor.
 *
 * Decisiones de Katsumi del 2026-11-25 (INFORME_TURNSTILE_2026-11-25.md, carpeta del
 * encargo):
 * - CERRADO. Sin un token que Cloudflare valide no se guarda nada, tampoco si Cloudflare
 *   no responde. Un envio sin token es igual venga de una persona o de un bot, y este
 *   repositorio es publico: un carril para los envios sin token lo leeria el bot.
 * - Modo Managed, apariencia «interaction-only» y el reto se pide al enviar.
 * - Los textos de `textos()`, aprobados tal cual.
 *
 * Este modulo lo importa tambien el JavaScript de la pagina, asi que NO IMPORTA NADA:
 * con @toguchi/shared entraria en el navegador el registro de secciones, cerradas
 * incluidas. El correo llega como argumento.
 *
 * Nada de aqui es secreto. La clave del sitio es publica y queda en el HTML; la secreta
 * es TURNSTILE_SECRET, un secreto del Worker, y solo la lee lib/turnstile.ts.
 */

/** El campo donde viaja el token. Es el nombre por defecto de Turnstile. */
export const CAMPO_TOKEN = "cf-turnstile-response";

/** La accion del widget: Cloudflare la devuelve al validar, y el servidor la exige. */
export const ACCION = "libro";

/** El script, de la direccion exacta: Cloudflare pide no copiarlo ni servirlo desde otro sitio. */
export const SCRIPT = "https://challenges.cloudflare.com/turnstile/v0/api.js";

/**
 * La clave del sitio de produccion: la del widget «Libro de Reclamaciones», modo Managed,
 * host toguchi.com.pe, sin pre-clearance, que Katsumi creo el 2026-11-25. Es publica.
 * Sin ella la compilacion falla (`claveDelSitio`), y un despliegue fallido deja en
 * produccion la version anterior. En localhost no funciona, a proposito: alli, la de prueba.
 */
export const CLAVE_SITIO_PRODUCCION = "0x4AAAAAAGTdjjX-sJNgK_kI";

/** Las claves de sitio de prueba que publica Cloudflare: pasa, falla, invisibles y reto forzado. */
const CLAVE_SITIO_DE_PRUEBA = /^[123]x0{20}(AA|AB|BB|FF)$/;
/** La forma de una clave de sitio de verdad. */
const CLAVE_SITIO_REAL = /^0x[0-9A-Za-z_-]{16,}$/;

/**
 * La clave que se publica. En local, una de prueba por PUBLIC_TURNSTILE_SITE_KEY; si no
 * hay, la de produccion. Lo que no tenga forma de clave detiene la compilacion: un libro
 * publicado sin una clave valida no dejaria registrar ninguna hoja.
 */
export function claveDelSitio(enLocal: string | undefined, produccion: string = CLAVE_SITIO_PRODUCCION): string {
	const clave = (enLocal ?? "").trim() || produccion;
	if (CLAVE_SITIO_DE_PRUEBA.test(clave) || CLAVE_SITIO_REAL.test(clave)) return clave;
	throw new Error(
		clave
			? "Libro de Reclamaciones: la clave del sitio de Turnstile no tiene forma de clave."
			: "Libro de Reclamaciones: falta la clave del sitio de Turnstile (CLAVE_SITIO_PRODUCCION).",
	);
}

/** Los textos que ve la persona. Aprobados por Katsumi el 2026-11-25; no se cambian sin ella. */
export function textos(correo: string) {
	return {
		/** El <noscript>: sin JavaScript no hay token, y sin token no se registra nada. */
		noscript: `Para enviar la hoja hace falta JavaScript: lo usa la verificación que separa a las personas de los envíos automáticos. Si no puedes activarlo, escríbenos a ${correo}.`,
		/** Arriba del formulario, en cuanto el script no carga: antes de que la persona escriba la hoja entera. */
		sinScript: `No se pudo cargar la verificación contra envíos automáticos, y sin ella la hoja no se puede enviar. Desactiva el bloqueador para esta página o prueba desde otra red; si no puedes, escríbenos a ${correo}.`,
		/** El rechazo: del servidor, y de la pagina cuando el reto falla. */
		rechazo: `No pudimos comprobar que el envío lo hace una persona, y la hoja no se registró. Vuelve a intentarlo. Si sigue fallando, puede que un bloqueador o tu red impidan la verificación: prueba con otro navegador o desde el teléfono, o escríbenos a ${correo}.`,
		/**
		 * Para quien usa lector de pantalla: con «interaction-only» la casilla de Cloudflare
		 * aparece de golpe al enviar, y no se la ve aparecer. Propuesto en la seccion 2 del
		 * informe; no es uno de los tres textos de A.2.
		 */
		faltaUnPaso: "Falta un paso: marca la casilla de verificación, encima del botón Enviar.",
	} as const;
}
