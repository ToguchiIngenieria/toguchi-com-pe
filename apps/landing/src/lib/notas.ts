/**
 * LAS NOTAS DEL FORMATO OFICIAL, textuales y en su orden. Van al pie del formulario y
 * al pie de la constancia. Vive aparte para que la constancia no arrastre nada mas.
 */
export interface Nota {
	/** Las dos primeras llevan su numero y su termino; las otras, solo el texto. */
	readonly numero?: string;
	readonly termino?: string;
	readonly texto: string;
}

export const NOTAS: readonly Nota[] = [
	{ numero: "1", termino: "RECLAMO", texto: "Disconformidad relacionada a los productos o servicios." },
	{ numero: "2", termino: "QUEJA", texto: "Disconformidad no relacionada a los productos o servicios; o, malestar o descontento respecto a la atención al público." },
	{ texto: "*La formulación del reclamo no impide acudir a otras vías de solución de controversias ni es requisito previo para interponer una denuncia ante el INDECOPI." },
	{ texto: "* El proveedor debe dar respuesta al reclamo o queja en un plazo no mayor a quince (15) días hábiles, el cual es improrrogable." },
];
