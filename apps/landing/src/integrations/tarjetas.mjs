// @ts-check
/**
 * Enlace «Privacidad» de las tarjetas (`public/tarjeta/**`).
 *
 * Las tarjetas son HTML suelto: Astro las copia de `public` sin procesarlas y no
 * pueden importar `@toguchi/shared`. Por eso llevan una marca en el `href`, y al
 * terminar la compilacion este paso la cambia por la ruta del paquete, que es la
 * unica fuente. Una tarjeta nueva sin su marca, o con la marca repetida, detiene
 * la compilacion: asi no se publica ninguna sin enlace ni con uno roto.
 *
 * `astro dev` no compila: ahi el enlace se ve sin resolver. `astro preview` si.
 */
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";
import { enlaceLegal } from "@toguchi/shared";

export const MARCA_PRIVACIDAD = "%RUTA_PRIVACIDAD%";

/**
 * Las paginas de tarjeta que hay bajo una carpeta, en orden.
 * @param {string} carpeta
 */
export function paginasDeTarjeta(carpeta) {
	return readdirSync(carpeta, { recursive: true })
		.map(String)
		.filter((n) => basename(n) === "index.html")
		.sort()
		.map((n) => join(carpeta, n));
}

/**
 * @param {string} html
 * @param {string} nombre de la tarjeta, para el mensaje de error
 */
export function ponerEnlace(html, nombre) {
	const veces = html.split(MARCA_PRIVACIDAD).length - 1;
	if (veces !== 1) {
		throw new Error(`${nombre}: la marca ${MARCA_PRIVACIDAD} aparece ${veces} veces y tiene que aparecer una`);
	}
	return html.replace(MARCA_PRIVACIDAD, enlaceLegal("privacidad"));
}

/** @returns {import("astro").AstroIntegration} */
export default function tarjetas() {
	return {
		name: "tarjetas-enlace-privacidad",
		hooks: {
			"astro:build:done": ({ dir, logger }) => {
				const paginas = paginasDeTarjeta(join(fileURLToPath(dir), "tarjeta"));
				if (paginas.length === 0) throw new Error("no hay ninguna tarjeta en la compilacion");
				for (const p of paginas) writeFileSync(p, ponerEnlace(readFileSync(p, "utf8"), p));
				logger.info(`enlace a la politica en ${paginas.length} tarjetas`);
			},
		},
	};
}
