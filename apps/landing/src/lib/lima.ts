/**
 * LA FECHA Y LA HORA DE LIMA.
 *
 * Vive aparte de `plazo.ts` porque la pagina del libro las usa en el navegador:
 * importarlas de alli publicaba en el JavaScript la lista de feriados entera,
 * con sus marcas internas (medido el 2026-11-23). La lista solo hace falta en el
 * servidor.
 */
const ZONA = "America/Lima";

function partes(instante: Date, opciones: Intl.DateTimeFormatOptions): Record<string, string> {
	const fmt = new Intl.DateTimeFormat("en-CA", { timeZone: ZONA, hourCycle: "h23", ...opciones });
	const r: Record<string, string> = {};
	for (const p of fmt.formatToParts(instante)) r[p.type] = p.value;
	return r;
}

/** La fecha de Lima de un instante, AAAA-MM-DD. */
export function fechaLima(instante: Date): string {
	const p = partes(instante, { year: "numeric", month: "2-digit", day: "2-digit" });
	return `${p.year}-${p.month}-${p.day}`;
}

/** La hora de Lima de un instante, HH:MM. */
export function horaLima(instante: Date): string {
	const p = partes(instante, { hour: "2-digit", minute: "2-digit" });
	return `${p.hour}:${p.minute}`;
}
