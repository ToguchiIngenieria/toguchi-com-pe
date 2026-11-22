/**
 * DIRECCIONES CANONICAS de los tres documentos legales.
 *
 * Viven en toguchi.com.pe y en ningun otro sitio: un proveedor, un juego de
 * documentos, un libro. Toda seccion de venta enlaza a estas.
 *
 * - Una seccion en la MISMA app (p. ej. toguchi.com.pe/tienda) usa las rutas.
 * - Una seccion en OTRA app o subdominio (p. ej. tienda.toguchi.com.pe) usa las
 *   URL absolutas, que salen de las mismas rutas: una sola fuente.
 */
export const SITIO = "https://toguchi.com.pe";

export const RUTAS_LEGALES = {
	libro: "/libro-de-reclamaciones",
	privacidad: "/politica-de-privacidad",
	terminos: "/terminos-y-condiciones",
} as const;

export type DocumentoLegal = keyof typeof RUTAS_LEGALES;

export const URLS_LEGALES: Readonly<Record<DocumentoLegal, string>> = {
	libro: SITIO + RUTAS_LEGALES.libro,
	privacidad: SITIO + RUTAS_LEGALES.privacidad,
	terminos: SITIO + RUTAS_LEGALES.terminos,
};

/** «internos» dentro de toguchi.com.pe; «absolutos» desde cualquier otro dominio. */
export type ModoEnlaces = "internos" | "absolutos";

export function enlaceLegal(doc: DocumentoLegal, modo: ModoEnlaces = "internos"): string {
	return modo === "absolutos" ? URLS_LEGALES[doc] : RUTAS_LEGALES[doc];
}
