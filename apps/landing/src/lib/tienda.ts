/**
 * Datos de la pagina /tienda.
 *
 * Los ids y los nombres de los productos salen del registro SECCIONES de
 * @toguchi/shared (la seccion `tienda`). Se lee el registro entero, no
 * `seccionesActivas()`: la pagina existe aunque la tienda se cierre.
 *
 * Precios, plazo y envios: encargo de la tienda, decisiones de Katsumi del
 * 2026-11-25. Lo que no esta decidido no se inventa.
 */
import { SECCIONES, type Bien, type SeccionVenta } from "@toguchi/shared";

export const WHATSAPP = "51970130174";

/** Número para mostrar, derivado de WHATSAPP: «+51 970 130 174». */
export const WHATSAPP_VISIBLE = `+${WHATSAPP.slice(0, 2)} ${WHATSAPP.slice(2, 5)} ${WHATSAPP.slice(5, 8)} ${WHATSAPP.slice(8)}`;

export function enlaceWhatsApp(mensaje: string): string {
	return `https://wa.me/${WHATSAPP}?text=${encodeURIComponent(mensaje)}`;
}

export function seccionTienda(secciones: readonly SeccionVenta[] = SECCIONES): SeccionVenta {
	const s = secciones.find((x) => x.id === "tienda");
	if (!s) throw new Error("Falta la sección «tienda» en el registro de @toguchi/shared.");
	return s;
}

function bien(id: string): Bien {
	const b = seccionTienda().bienes.find((x) => x.id === id);
	if (!b) throw new Error(`Falta el producto «${id}» en la sección tienda del registro.`);
	return b;
}

export interface ProductoTienda {
	readonly id: string;
	readonly nombre: string;
	/** Archivo en src/assets/tienda/ (1:1); la pagina lo optimiza con astro:assets. */
	readonly foto: string;
	readonly altFoto: string;
	readonly paraQuien: string;
	readonly puntos: readonly string[];
	readonly precio: string;
	readonly precioDetalle: string;
	readonly boton: string;
	readonly mensaje: string;
	readonly whatsapp: string;
}

function producto(p: Omit<ProductoTienda, "nombre" | "mensaje" | "whatsapp">): ProductoTienda {
	const { nombre } = bien(p.id);
	const mensaje = `Hola, quiero pedir «${nombre}» de la Tienda TOGUCHI: ${p.precio} ${p.precioDetalle}. ¿Qué necesitas de mí para empezar?`;
	return { ...p, nombre, mensaje, whatsapp: enlaceWhatsApp(mensaje) };
}

export const STAND = producto({
	id: "tienda-stand-resenas",
	foto: "stand-frontal_1x1.jpg",
	altFoto:
		"Stand negro de reseñas, visto de frente: dice «Déjanos una reseña», con cinco estrellas, un ícono para acercar el teléfono y un código QR para escanear.",
	paraQuien: "Para restaurantes, salones, clínicas y tiendas que quieren subir su puntaje en Google.",
	puntos: [
		"Impreso en 3D con tu logo en relieve",
		"Chip NFC y código QR en la misma pieza",
		"Enlace que puedes cambiar sin reimprimir",
		"Instalado y probado en tu local",
	],
	precio: "S/79",
	precioDetalle: "instalado, más plan de S/29.90 al mes",
	boton: "Pedir mi stand por WhatsApp",
});

export const TARJETA = producto({
	id: "tienda-tarjeta-nfc",
	foto: "tarjeta-mano-reloj_1x1.jpg",
	altFoto: "Una mano sostiene la tarjeta NFC negra con el logo de TOGUCHI y la dirección toguchi.com.pe en relieve celeste.",
	paraQuien: "Para profesionales y vendedores que entregan su contacto todos los días.",
	puntos: [
		"Impresa en 3D con tu nombre y tu logo",
		"Comparte tu contacto al tocar un teléfono",
		"Una sola tarjeta, sin volver a imprimir",
		"Al tocarla abre lo que elijas: tu WhatsApp, tu correo, tu página o tus redes sociales",
	],
	precio: "S/39",
	precioDetalle: "más S/29.90 al mes",
	boton: "Pedir mi tarjeta por WhatsApp",
});

export const PRODUCTOS: readonly ProductoTienda[] = [STAND, TARJETA];

/**
 * Plan de la tarjeta NFC y plan anual: decididos por Katsumi, vigentes desde su
 * publicación (sin fecha de inicio). La métrica son las «aperturas del enlace».
 */
export const PLAN_TARJETA = {
	precio: "S/29.90",
	detalle: "al mes, igual que el plan del stand",
	descripcion:
		"Tu tarjeta digital en toguchi.com.pe con tu foto, nombre, cargo y logo; botón para guardar tu contacto; WhatsApp, llamada, correo, web y tus redes sociales; tu ubicación en Google Maps. Si cambian tus datos, los actualizamos.",
	incluye: [
		{
			t: "Reporte mensual de aperturas del enlace",
			d: "Cada mes, cuántas veces se abrió el enlace de tu tarjeta.",
		},
		{
			t: "Conteo de contactos guardados",
			d: "Cuántas veces se tocó el botón de guardar contacto.",
		},
		{
			t: "1 reposición al año sin costo",
			d: "Si pierdes tu tarjeta o te la roban, te la reponemos una vez al año sin costo. El envío corre por tu cuenta.",
		},
		{
			t: "Hasta 2 cambios de destino al mes",
			d: "Cambia a dónde lleva tu tarjeta, hasta 2 veces al mes, sin fabricar otra.",
		},
	],
} as const;

export const PLAN_ANUAL = {
	precio: "S/299",
	detalle: "al año, con 2 meses libres",
	cancelacion: "Si cancelas antes de terminar el año, te devolvemos lo no usado: los meses usados se cobran a S/29.90.",
} as const;

export const REPOSICION =
	"Tu plan incluye 1 reposición al año sin costo; el envío corre por tu cuenta. Escríbenos por WhatsApp y la preparamos.";

export const PLAZO = "3 días hábiles desde el pago";
export const PAGO = "Pagas el 100 % antes de iniciar";
