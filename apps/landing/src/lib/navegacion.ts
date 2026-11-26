/**
 * Enlaces de la barra de navegacion de la landing.
 *
 * El enlace a /tienda solo aparece si la seccion `tienda` esta activa en el
 * registro de @toguchi/shared. La pagina /tienda existe igual; lo que se
 * decide aqui es si la portada la anuncia. Nav.astro pasa `seccionActiva`; la
 * prueba pasa otra funcion para ver los dos casos sin tocar el registro.
 */
export interface EnlaceNav {
	readonly href: string;
	readonly label: string;
}

export const RUTA_TIENDA = "/tienda";

// Con "/" delante: la barra tambien vive en las paginas legales y en el libro,
// donde un "#servicios" relativo no lleva a ningun sitio (o, en los terminos,
// salta al Anexo A, que tiene ese id). En la portada sigue siendo un salto
// dentro de la misma pagina, sin recarga.
const ENLACES_BASE: readonly EnlaceNav[] = [
	{ href: "/#servicios", label: "Servicios" },
	{ href: "/#proceso", label: "Proceso" },
	{ href: "/#nosotros", label: "Nosotros" },
	{ href: "/#portafolio", label: "Portafolio" },
	{ href: "/#contacto", label: "Contacto" },
];

export function enlacesNav(activa: (id: string) => boolean): readonly EnlaceNav[] {
	return activa("tienda") ? [...ENLACES_BASE, { href: RUTA_TIENDA, label: "Tienda" }] : ENLACES_BASE;
}
