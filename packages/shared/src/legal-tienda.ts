/**
 * TEXTOS LEGALES DE LA TIENDA: su anexo de los Terminos (Anexo C, #tienda), sus
 * planes dentro del Anexo B y su apartado de la Politica de privacidad.
 *
 * Viven aqui, y no escritos en las paginas, para que se publiquen solo a traves
 * del registro de secciones: cada funcion devuelve null si la tienda tiene
 * `activa: false`, y entonces las paginas no muestran nada de ella. Desde su
 * lanzamiento (T4) la tienda esta activa en el registro y sus textos se publican.
 * Las pruebas pasan una copia del registro con la tienda cerrada para ver que
 * entonces no aparece.
 *
 * Fuentes, y nada mas:
 * - _encargo/ENCARGO_TIENDA_2026-11-22.md, seccion T2, y la tarea T2 del
 *   orquestador (precios de los planes, plazo, garantia);
 * - _encargo/diseno_tienda_Main.dc.html: lo que cubre el plan del stand, que el
 *   pedido llega por WhatsApp con el logo y el nombre del negocio, la respuesta
 *   sobre reseñas y la del comprobante;
 * - decisiones de Katsumi de la tarea T4 (envio, medios de pago, IGV, plazos,
 *   garantia, cambios y devoluciones, plan obligatorio, plan de la tarjeta con el
 *   texto de /tienda, datos del pedido y su conservacion). La base legal es la del
 *   apartado 2.4 publicado («Si nos contratas»), y el banco de datos es el
 *   mismo de ese apartado: «Clientes», PJ-2026-6499.
 * - decisiones de Katsumi de la tarea T7: cancelar o dejar de pagar tienen el
 *   mismo efecto (B.6 y B.10); el telefono y la direccion se guardan como los datos
 *   de la pagina; y el termino «aperturas del enlace», no «escaneos» (enmienda del
 *   2026-08-31 en la base de planes). Lo que se registra por cada apertura sale del
 *   Worker toguchi-review-redirector (repo NFC_Review_Stands, base D1
 *   toguchi_review), que no esta en este repositorio.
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
				bloques: [{ parrafo: "Los precios de la tienda están en soles e incluyen el IGV." }],
			},
			{
				titulo: "C.4. Pago",
				bloques: [
					{ parrafo: "Pagas el 100 % del pedido antes de que empecemos a prepararlo." },
					{ parrafo: "Medios de pago: Yape, Plin o transferencia bancaria." },
				],
			},
			{
				titulo: "C.5. Plazos",
				bloques: [
					{
						lista: [
							{
								etiqueta: "Stand NFC de reseñas:",
								texto: "lo instalamos dentro de los tres (3) días hábiles siguientes al pago.",
							},
							{
								etiqueta: "Tarjeta de presentación NFC:",
								texto:
									"la preparamos y la despachamos dentro de los tres (3) días hábiles siguientes al pago. El tiempo de envío depende del destino.",
							},
						],
					},
				],
			},
			{
				titulo: "C.6. Envíos",
				bloques: [
					{
						parrafo:
							"Enviamos a Lima y provincias. El costo depende del destino y del proveedor de envío; te lo confirmamos por WhatsApp antes de que pagues.",
					},
				],
			},
			{
				titulo: "C.7. Garantía",
				bloques: [
					{
						parrafo:
							"Damos treinta (30) días de garantía por defectos de fabricación y por el funcionamiento del chip NFC en teléfonos compatibles. Se cuentan desde la instalación, en el stand, y desde que la recibes, en la tarjeta.",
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
				bloques: [
					{
						parrafo:
							"Los productos de la tienda se hacen a tu medida, con tu marca y tus datos: no se devuelven por arrepentimiento. Si tu producto llega con una falla o no funciona, lo cambiamos o lo reparamos dentro de la garantía.",
					},
				],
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
			{ parrafo: "Cada producto de la tienda se compra con su plan mensual:" },
			{
				lista: [
					{
						etiqueta: "Plan del stand NFC de reseñas: S/29.90 al mes.",
						texto:
							"Mantiene el enlace del stand funcionando: si cambias de local o de ficha de Google, lo redirigimos sin fabricar otra pieza. Incluye el conteo de aperturas del enlace, para que sepas cuántas veces se abrió el enlace de tu stand, y un reporte de uso cada mes, por WhatsApp o por correo.",
					},
					{
						etiqueta: "Plan de la tarjeta NFC: S/29.90 al mes.",
						texto:
							"Tu tarjeta digital en toguchi.com.pe con tu foto, nombre, cargo y logo; botón para guardar tu contacto; WhatsApp, llamada, correo, web y tus redes sociales; tu ubicación en Google Maps. Si cambian tus datos, los actualizamos. Incluye un reporte mensual de las aperturas del enlace de tu tarjeta y el conteo de contactos guardados, es decir, cuántas veces se tocó el botón de guardar contacto. Incluye también una (1) reposición de la tarjeta al año sin costo, con el envío a cargo del cliente, y hasta dos (2) cambios de destino al mes.",
					},
				],
			},
			{
				parrafo:
					"Plan anual: S/299 (equivale a dos meses libres), para el stand NFC de reseñas o para la tarjeta NFC. Cada plan conserva sus coberturas; el anual solo suma la opción de pagar el año de una vez.",
			},
			{ parrafo: "Los precios de los planes están en soles e incluyen el IGV." },
			{ parrafo: "Estos planes rigen desde su publicación." },
			{
				parrafo:
					"El plan es obligatorio al comprar el producto. El plan mensual no tiene permanencia: lo cancelas cuando quieras, sin penalidad, avisándonos por escrito antes del siguiente cobro. El stand es tuyo desde el primer día.",
			},
			{
				parrafo:
					"Si cancelas el plan anual antes de terminar el año, te devolvemos lo no usado, y los meses usados se cobran a S/29.90 cada uno. Esta cláusula prevalece sobre B.7.",
			},
			{
				parrafo:
					"Si cancelas el plan o dejas de pagarlo, pasa lo mismo que dice B.6: tu stand o tu tarjeta siguen abriendo un destino fijo —tu ficha de Google o tu WhatsApp—, pero pierdes la página, los cambios y los reportes.",
			},
		],
	};
}

/**
 * Frase que se suma al final de B.6 (falta de pago) para que B.6 y B.10 digan lo
 * mismo en los planes de la tienda. Null con la tienda cerrada.
 */
export function notaFaltaPagoTienda(secciones: readonly SeccionVenta[] = SECCIONES): string | null {
	if (!tienda(secciones)) return null;
	return "En los planes de la tienda pasa lo mismo si cancelas el plan: tu stand o tu tarjeta siguen abriendo un destino fijo —tu ficha de Google o tu WhatsApp—, pero pierdes la página, los cambios y los reportes (B.10).";
}

/**
 * Ejemplo que se suma a la salvedad de B.7 (Baja): el plan anual de la tienda
 * devuelve lo no usado, y por eso el anexo del producto prevalece sobre B.7.
 * Null con la tienda cerrada.
 */
export function notaBajaTienda(secciones: readonly SeccionVenta[] = SECCIONES): string | null {
	if (!tienda(secciones)) return null;
	return "Por ejemplo, el plan anual de la Tienda (B.10), que devuelve lo no usado y cobra los meses usados a S/29.90.";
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
					"Los que nos envías por WhatsApp al hacer tu pedido: tu nombre, tu teléfono, tu dirección de envío, los datos para la boleta o la factura (DNI o RUC), y el nombre y el logo de tu negocio. Para la tarjeta NFC, además, los datos de tu página: tu foto, tu nombre, tu cargo, tu logo, tu WhatsApp, tu teléfono, tu correo, tu web, tus redes sociales y tu ubicación en Google Maps.",
			},
			{
				etiqueta: "Para qué.",
				texto:
					"Para preparar tu pedido: fabricar la pieza con tu marca, programar el chip y el código QR, coordinar contigo el pago, la instalación o el envío y la garantía, y emitir tu comprobante. Los datos de la página de tu tarjeta se publican en tu tarjeta digital en toguchi.com.pe.",
			},
			{
				etiqueta: "Base legal.",
				texto: "La ejecución del contrato que celebras con nosotros (Ley 29733, artículo 14, numeral 5).",
			},
			{
				etiqueta: "Banco de datos:",
				// Literal e identico al banco Clientes de BANCOS en politica-de-privacidad.astro.
				texto: "«Clientes», inscrito con el código PJ-2026-6499.",
			},
			{
				etiqueta: "WhatsApp.",
				texto:
					"El pedido llega por WhatsApp, un servicio de WhatsApp LLC, empresa de Meta Platforms, Inc. El mensaje lo envías tú por ese servicio, sujeto a sus propias condiciones.",
			},
			{
				etiqueta: "Aperturas del enlace.",
				texto:
					"Los planes del stand y de la tarjeta cuentan las aperturas del enlace de tu stand o de tu tarjeta para tu reporte mensual. Por cada apertura registramos el código, la fecha y la hora, el tipo de dispositivo, el sistema operativo, el país y la ciudad aproximados y el dominio de origen. No registramos la dirección IP ni datos que identifiquen a la persona que abre el enlace.",
			},
			{
				etiqueta: "Contactos guardados.",
				texto:
					"El plan de la tarjeta cuenta cuántas veces se toca el botón de guardar contacto de tu tarjeta, para tu reporte mensual. Por cada toque registramos los mismos datos que por cada apertura del enlace: el código, la fecha y la hora, el tipo de dispositivo, el sistema operativo, el país y la ciudad aproximados y el dominio de origen. No registramos la dirección IP ni datos que identifiquen a la persona que toca el botón.",
			},
			{
				etiqueta: "Cuánto tiempo.",
				texto:
					"Los datos de la página de tu producto, tu teléfono y tu dirección de envío, mientras tu plan esté activo; los borramos a los treinta (30) días de que lo canceles. Si constan en una boleta o una factura, y los demás datos de tus comprobantes, el tiempo que exige la normativa tributaria.",
			},
		],
	};
}
