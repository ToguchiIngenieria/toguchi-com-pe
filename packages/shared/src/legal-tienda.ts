/**
 * TEXTOS LEGALES DE LA TIENDA: su anexo de los Terminos (Anexo C, #tienda), sus
 * planes dentro del Anexo B y su apartado de la Politica de privacidad.
 *
 * Viven aqui, y no escritos en las paginas, para que se publiquen solo a traves
 * del registro de secciones: cada funcion devuelve null mientras la tienda tenga
 * `activa: false`, y las paginas no muestran nada de ella. Las pruebas pasan un
 * registro con la tienda abierta para ver que entonces si aparece.
 *
 * Fuentes, y nada mas:
 * - _encargo/ENCARGO_TIENDA_2026-11-22.md, seccion T2, y la tarea T2 del
 *   orquestador (precios de los planes, plazo, garantia, envios por Shalom);
 * - _encargo/diseno_tienda_Main.dc.html: lo que cubre el plan del stand, que el
 *   pedido llega por WhatsApp con el logo y el nombre del negocio, la respuesta
 *   sobre reseñas y la del comprobante.
 * Lo que ninguna dice va como [COMPLETAR] o [VERIFICAR], y la pagina lo marca.
 */
import { SECCIONES, seccionActiva, type SeccionVenta } from "./secciones.ts";
import { RUTAS_LEGALES } from "./urls.ts";

/** Un trozo de texto: literal, o un enlace. */
export type Parte = string | { readonly enlace: string; readonly texto: string };
export type Texto = string | readonly Parte[];

export interface Item {
	/** Va en negrita delante del texto. */
	readonly etiqueta?: string;
	readonly texto: Texto;
}

export type Bloque = { readonly parrafo: Texto } | { readonly lista: readonly Item[] };

export interface Apartado {
	readonly titulo: string;
	readonly bloques: readonly Bloque[];
}

export interface Anexo {
	/** Ancla en /terminos-y-condiciones: la `anclaTerminos` de la seccion. */
	readonly id: string;
	readonly titulo: string;
	readonly apartados: readonly Apartado[];
}

export interface ApartadoPrivacidad {
	readonly id: string;
	readonly titulo: string;
	readonly items: readonly Item[];
}

/** Las marcas que la pagina resalta: lo pendiente de Katsumi. */
export const MARCA_PENDIENTE = /(\[(?:COMPLETAR|VERIFICAR)[^\]]*\])/;

const ID = "tienda";

function tienda(secciones: readonly SeccionVenta[]): SeccionVenta | null {
	if (!seccionActiva(ID, secciones)) return null;
	return secciones.find((s) => s.id === ID) ?? null;
}

/** Anexo C de los Terminos. Null con la tienda cerrada. */
export function anexoTienda(secciones: readonly SeccionVenta[] = SECCIONES): Anexo | null {
	const s = tienda(secciones);
	if (!s) return null;
	return {
		id: s.anclaTerminos,
		titulo: "Anexo C — Tienda en línea",
		apartados: [
			{
				titulo: "C.1. Alcance",
				bloques: [
					{ parrafo: "Este anexo rige las compras en la tienda de TOGUCHI:" },
					{ lista: s.bienes.map((b) => ({ texto: b.nombre })) },
					{ parrafo: "Donde dice algo distinto de la parte general, prevalece este anexo." },
				],
			},
			{
				titulo: "C.2. Pedido",
				bloques: [
					{
						parrafo:
							"Los pedidos se hacen por WhatsApp, desde el botón de cada producto. Para fabricar tu pieza nos envías el nombre de tu negocio y tu logo.",
					},
				],
			},
			{
				titulo: "C.3. Precios",
				bloques: [{ parrafo: "Los precios de la tienda están en soles. [VERIFICAR con Katsumi si incluyen el IGV]" }],
			},
			{
				titulo: "C.4. Pago",
				bloques: [
					{ parrafo: "Pagas el 100 % del pedido antes de que empecemos a prepararlo." },
					{ parrafo: "Medios de pago: [COMPLETAR]" },
					{
						parrafo:
							"[VERIFICAR con Katsumi: el diseño de la página de la tienda dice «Pagas ese día», el de la instalación]",
					},
				],
			},
			{
				titulo: "C.5. Plazo de instalación",
				bloques: [
					{ parrafo: "Instalamos tu pedido dentro de los tres (3) días hábiles siguientes al pago." },
					{ parrafo: "[VERIFICAR con Katsumi: si el plazo vale igual para la tarjeta, que se entrega y no se instala]" },
				],
			},
			{
				titulo: "C.6. Envíos",
				bloques: [
					{
						parrafo:
							"Enviamos a Lima y a provincia por Shalom. El envío tiene un costo aparte del precio del producto: [COMPLETAR costo].",
					},
				],
			},
			{
				titulo: "C.7. Garantía",
				bloques: [
					{
						parrafo:
							"Damos treinta (30) días de garantía por defectos de fabricación y por el funcionamiento del chip NFC en teléfonos compatibles. [VERIFICAR con Katsumi: desde cuándo se cuentan, el pago, la entrega o la instalación]",
					},
					{
						parrafo:
							"No garantizamos una cantidad de reseñas: el stand le quita pasos a tu cliente, y cuántas reseñas llegan depende de que tu equipo lo ofrezca al atender.",
					},
				],
			},
			{
				titulo: "C.8. Comprobante",
				bloques: [{ parrafo: "Emitimos boleta o factura electrónica a nombre de tu negocio." }],
			},
			{
				titulo: "C.9. Cambios y devoluciones",
				bloques: [{ parrafo: "[COMPLETAR]" }],
			},
			{
				titulo: "C.10. Planes mensuales",
				bloques: [
					{
						parrafo: [
							"Los planes mensuales de los productos de la tienda se rigen por el ",
							{ enlace: "#planes", texto: "Anexo B" },
							", en su apartado B.10.",
						],
					},
				],
			},
			{
				titulo: "C.11. Reclamos",
				bloques: [
					{
						parrafo: [
							"Los reclamos y las quejas sobre compras en la tienda se registran en el mismo ",
							{ enlace: RUTAS_LEGALES.libro, texto: "Libro de Reclamaciones" },
							".",
						],
					},
				],
			},
		],
	};
}

/** Apartado B.10 del Anexo B: los planes de la tienda. Null con la tienda cerrada. */
export function planesTienda(secciones: readonly SeccionVenta[] = SECCIONES): Apartado | null {
	if (!tienda(secciones)) return null;
	return {
		titulo: "B.10. Planes de la tienda",
		bloques: [
			{ parrafo: "Los productos de la tienda tienen estos planes mensuales:" },
			{
				lista: [
					{
						etiqueta: "Plan del stand NFC de reseñas: S/29.90 al mes.",
						texto:
							"Mantiene el enlace del stand funcionando: si cambias de local o de ficha de Google, lo redirigimos sin fabricar otra pieza. Incluye el conteo de escaneos, para que sepas cuántas personas tocaron o escanearon el stand, y un reporte de uso cada mes, por WhatsApp o por correo.",
					},
					{
						etiqueta: "Plan de la tarjeta de presentación NFC: S/25 al mes.",
						texto: "[COMPLETAR qué cubre: el diseño de la tienda no lo describe]",
					},
				],
			},
			{ parrafo: "[VERIFICAR con Katsumi si estos precios incluyen el IGV, como dice B.9]" },
			{
				parrafo:
					"Los planes no tienen permanencia. Para darte de baja, nos avisas por escrito antes del siguiente cobro. El stand es tuyo desde el primer día. [VERIFICAR con Katsumi: si el plan es obligatorio al comprar el producto]",
			},
		],
	};
}

/** Apartado de la Politica de privacidad. Null con la tienda cerrada. */
export function privacidadTienda(secciones: readonly SeccionVenta[] = SECCIONES): ApartadoPrivacidad | null {
	if (!tienda(secciones)) return null;
	return {
		id: ID,
		titulo: "Pedidos de la tienda",
		items: [
			{
				etiqueta: "Qué datos.",
				texto:
					"Los que nos envías por WhatsApp al hacer tu pedido: el nombre de tu negocio, su logo y tu teléfono; y, para la tarjeta de presentación NFC, los enlaces que elijas que abra. [VERIFICAR con Katsumi: la dirección de instalación o de envío y los datos del comprobante, que el pedido también necesita]",
			},
			{
				etiqueta: "Para qué.",
				texto:
					"Para preparar tu pedido: fabricar la pieza con tu marca, programar el chip y el código QR con tus enlaces, y coordinar contigo el pago, la instalación o el envío y la garantía.",
			},
			{
				etiqueta: "Base legal.",
				texto:
					"La ejecución del contrato que celebras con nosotros (Ley 29733, artículo 14, numeral 5). [VERIFICAR con Katsumi, y el banco de datos en que se inscribe]",
			},
			{
				etiqueta: "WhatsApp.",
				texto:
					"El pedido llega por WhatsApp, un servicio de WhatsApp LLC, empresa de Meta Platforms, Inc. El mensaje lo envías tú por ese servicio, sujeto a sus propias condiciones.",
			},
			{
				etiqueta: "Conteo de escaneos.",
				texto:
					"Si contratas un plan, contamos los escaneos de tu stand o de tu tarjeta para tu reporte mensual. [COMPLETAR: qué registra cada escaneo y si identifica a alguien]",
			},
			{ etiqueta: "Cuánto tiempo.", texto: "[COMPLETAR]" },
		],
	};
}
