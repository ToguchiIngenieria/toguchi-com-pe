/**
 * REGISTRO DE SECCIONES DE VENTA.
 *
 * Cada seccion que vende algo declara aqui su nombre, el ancla de su anexo en
 * /terminos-y-condiciones, si esta activa y lo que vende. De este registro salen:
 * - las opciones de «producto o servicio» del Libro de Reclamaciones (seccion 2
 *   del formato oficial), agrupadas por seccion;
 * - los anexos publicados de los Terminos y condiciones;
 * - los apartados publicados de la Politica de privacidad.
 *
 * UNA SECCION CON `activa: false` NO APARECE EN NINGUNO DE LOS TRES. Su anexo y
 * su apartado quedan escritos detras de esa marca, sin publicarse, porque la
 * politica tiene que describir lo que se hace de verdad. Pasarla a `true` es
 * abrir la seccion, y eso lo aprueba Katsumi.
 *
 * Los pasos para sumar una seccion estan en el README de este paquete.
 */
export type TipoBien = "producto" | "servicio";

export interface Bien {
	/** Identificador estable: es lo que viaja en el formulario del libro. */
	readonly id: string;
	readonly nombre: string;
	/** La casilla del formato oficial: PRODUCTO o SERVICIO. */
	readonly tipo: TipoBien;
}

export interface SeccionVenta {
	readonly id: string;
	readonly nombre: string;
	/** Ancla de su anexo en /terminos-y-condiciones. */
	readonly anclaTerminos: string;
	readonly activa: boolean;
	readonly bienes: readonly Bien[];
}

export const SECCIONES: readonly SeccionVenta[] = [
	{
		id: "servicios",
		nombre: "Servicios de ingeniería",
		anclaTerminos: "servicios",
		activa: true,
		// Los ocho servicios que publica la portada (apps/landing/src/components/Services.astro).
		bienes: [
			{ id: "instalaciones-electricas", nombre: "Instalaciones eléctricas", tipo: "servicio" },
			{ id: "cctv-seguridad", nombre: "CCTV y seguridad electrónica", tipo: "servicio" },
			{ id: "redes-cableado", nombre: "Redes y cableado estructurado", tipo: "servicio" },
			{ id: "tableros-control", nombre: "Tableros y control industrial", tipo: "servicio" },
			{ id: "domotica-iot", nombre: "Domótica e IoT", tipo: "servicio" },
			{ id: "mecatronica-prototipado", nombre: "Mecatrónica y prototipado", tipo: "servicio" },
			{ id: "remodelacion", nombre: "Remodelación y acondicionamiento", tipo: "servicio" },
			{ id: "consultoria", nombre: "Consultoría e ingeniería técnica", tipo: "servicio" },
		],
	},
	{
		id: "tienda",
		nombre: "Tienda TOGUCHI",
		anclaTerminos: "tienda",
		// Sin codigo todavia: tendra su propio encargo. No se publica nada suyo.
		activa: false,
		// Nombres comerciales: decision de Katsumi, 2026-11-23, tomados del diseño.
		bienes: [
			{ id: "tienda-stand-resenas", nombre: "Stand NFC de reseñas", tipo: "producto" },
			{ id: "tienda-tarjeta-nfc", nombre: "Tarjeta de presentación NFC", tipo: "producto" },
		],
	},
];

/**
 * Siempre disponibles en el libro, para que nadie quede sin poder reclamar por
 * algo que no esta en la lista. No piden ningun dato nuevo: son las dos
 * casillas del formato, PRODUCTO y SERVICIO.
 */
export const BIENES_OTROS: readonly Bien[] = [
	{ id: "otro-servicio", nombre: "Otro servicio", tipo: "servicio" },
	{ id: "otro-producto", nombre: "Otro producto", tipo: "producto" },
];

export function seccionesActivas(): readonly SeccionVenta[] {
	return SECCIONES.filter((s) => s.activa);
}

export function seccionActiva(id: string): boolean {
	return SECCIONES.some((s) => s.id === id && s.activa);
}

export interface GrupoBienes {
	readonly grupo: string;
	readonly bienes: readonly Bien[];
}

/** Las opciones del libro, agrupadas por seccion, sin las secciones inactivas. */
export function opcionesLibro(): readonly GrupoBienes[] {
	return [
		...seccionesActivas().map((s) => ({ grupo: s.nombre, bienes: s.bienes })),
		{ grupo: "Otro", bienes: BIENES_OTROS },
	];
}

/** Todo lo que el libro acepta hoy, en una lista plana. */
export function bienesActivos(): readonly Bien[] {
	return opcionesLibro().flatMap((g) => g.bienes);
}
