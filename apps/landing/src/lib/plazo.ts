/**
 * PLAZO DEL LIBRO DE RECLAMACIONES: quince (15) dias habiles desde el registro.
 *
 * Dia habil: de lunes a viernes, y que no sea feriado nacional del Peru. Los
 * dias NO LABORABLES del sector publico NO son feriados y NO se descuentan
 * (decision de Katsumi, 2026-11-22).
 *
 * Como se cuenta: el dia del registro no cuenta; se cuenta desde el dia habil
 * siguiente, y la fecha limite es el decimoquinto dia habil.
 * [VERIFICAR con un abogado: computo desde el dia siguiente al registro]
 *
 * LA LISTA DE FERIADOS ES UN DATO, POR AÑO. Fuente: el chat PANEL la comprobo
 * en la web el 2026-11-22 (16 feriados nacionales en 2026) y Katsumi la dicto
 * a Code ese dia; 2027 lleva las mismas fechas fijas y Jueves y Viernes Santo
 * el 25 y el 26 de marzo. La norma de cada feriado queda marcada
 * [VERIFICAR norma]; donde Code no tiene la norma, [COMPLETAR]. La del 7 de
 * junio la resolvio Katsumi el 2026-11-23: Ley 31788.
 *
 * Este modulo es del servidor. El navegador toma la fecha y la hora de Lima de
 * `lima.ts`, para no publicar esta lista ni sus marcas.
 *
 * Si el calculo necesita un año que no esta en la lista, FALLA CON ERROR. Contar
 * sin feriados daria una fecha limite falsa y nadie lo notaria; un error se ve.
 * Agregar el año siguiente es parte del mantenimiento anual: Jueves y Viernes
 * Santo cambian cada año y el resto puede cambiar por ley.
 *
 * COMPROMISO CON FECHA (Katsumi, 2026-11-24): los feriados de 2028 se cargan ANTES
 * DEL 2027-12-13. Ese dia el plazo ya llega a enero de 2028, y sin la lista el
 * servidor no puede registrar ninguna hoja.
 */
import { fechaLima } from "./lima.ts";

export { fechaLima, horaLima } from "./lima.ts";

export interface Feriado {
	/** AAAA-MM-DD */
	readonly fecha: string;
	readonly nombre: string;
	readonly norma: string;
}

const DL713 = "D. Leg. 713 [VERIFICAR norma]";
const SIN_NORMA = "[COMPLETAR norma] [VERIFICAR norma]";

function fijos(anio: number): Feriado[] {
	return [
		{ fecha: `${anio}-01-01`, nombre: "Año Nuevo", norma: DL713 },
		{ fecha: `${anio}-05-01`, nombre: "Día del Trabajo", norma: DL713 },
		{ fecha: `${anio}-06-07`, nombre: "Batalla de Arica y Día de la Bandera", norma: "Ley 31788" },
		{ fecha: `${anio}-06-29`, nombre: "San Pedro y San Pablo", norma: DL713 },
		{ fecha: `${anio}-07-23`, nombre: "Día de la Fuerza Aérea del Perú", norma: SIN_NORMA },
		{ fecha: `${anio}-07-28`, nombre: "Fiestas Patrias", norma: DL713 },
		{ fecha: `${anio}-07-29`, nombre: "Fiestas Patrias", norma: DL713 },
		{ fecha: `${anio}-08-06`, nombre: "Batalla de Junín", norma: SIN_NORMA },
		{ fecha: `${anio}-08-30`, nombre: "Santa Rosa de Lima", norma: DL713 },
		{ fecha: `${anio}-10-08`, nombre: "Combate de Angamos", norma: DL713 },
		{ fecha: `${anio}-11-01`, nombre: "Todos los Santos", norma: DL713 },
		{ fecha: `${anio}-12-08`, nombre: "Inmaculada Concepción", norma: DL713 },
		{ fecha: `${anio}-12-09`, nombre: "Batalla de Ayacucho", norma: SIN_NORMA },
		{ fecha: `${anio}-12-25`, nombre: "Navidad", norma: DL713 },
	];
}

function semanaSanta(jueves: string, viernes: string): Feriado[] {
	return [
		{ fecha: jueves, nombre: "Jueves Santo", norma: DL713 },
		{ fecha: viernes, nombre: "Viernes Santo", norma: DL713 },
	];
}

export const FERIADOS: Readonly<Record<number, readonly Feriado[]>> = {
	2026: [...fijos(2026), ...semanaSanta("2026-04-02", "2026-04-03")].sort((a, b) => a.fecha.localeCompare(b.fecha)),
	2027: [...fijos(2027), ...semanaSanta("2027-03-25", "2027-03-26")].sort((a, b) => a.fecha.localeCompare(b.fecha)),
};

export const DIAS_HABILES_PLAZO = 15;
/** Cuando avisar de que una hoja sigue sin respuesta (encargo, Fase 2, punto 4). */
export const DIAS_HABILES_RECORDATORIO = 10;

function aUTC(fecha: string): number {
	const [a, m, d] = fecha.split("-").map(Number);
	return Date.UTC(a, m - 1, d);
}

function deUTC(ms: number): string {
	return new Date(ms).toISOString().slice(0, 10);
}

const conjuntos = new Map<number, Set<string>>();

function feriadosDe(anio: number): Set<string> {
	let s = conjuntos.get(anio);
	if (!s) {
		const lista = FERIADOS[anio];
		if (!lista) {
			throw new Error(`Faltan los feriados de ${anio}: agrégalos en apps/landing/src/lib/plazo.ts antes de calcular un plazo que llega a ese año.`);
		}
		s = new Set(lista.map((f) => f.fecha));
		conjuntos.set(anio, s);
	}
	return s;
}

/** true si la fecha (AAAA-MM-DD) es de lunes a viernes y no es feriado nacional. */
export function esDiaHabil(fecha: string): boolean {
	const dia = new Date(aUTC(fecha)).getUTCDay();
	if (dia === 0 || dia === 6) return false;
	return !feriadosDe(Number(fecha.slice(0, 4))).has(fecha);
}

/**
 * La fecha limite (AAAA-MM-DD) para responder una hoja registrada en `registro`.
 * Acepta un instante (se toma su fecha de Lima) o una fecha AAAA-MM-DD.
 */
export function fechaLimite(registro: Date | string, dias: number = DIAS_HABILES_PLAZO): string {
	let actual = aUTC(typeof registro === "string" ? registro : fechaLima(registro));
	let contados = 0;
	while (contados < dias) {
		actual += 86_400_000;
		if (esDiaHabil(deUTC(actual))) contados++;
	}
	return deUTC(actual);
}
