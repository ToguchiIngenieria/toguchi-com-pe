/**
 * GUARDAR UNA HOJA EN LA D1 DEL LIBRO, con su numero.
 *
 * El numero lo calcula la misma sentencia que inserta, y la base rechaza cualquier
 * otro (migracion 0001): dos envios a la vez dan dos numeros seguidos. El navegador
 * no manda ni el numero, ni la fecha, ni el plazo: todo eso sale del servidor.
 *
 * Modulo del servidor.
 */
import type { Bien } from "@toguchi/shared";
import type { Hoja, TipoDocumento, TipoHoja } from "./libro.ts";
import { DIAS_HABILES_RECORDATORIO, fechaLima, fechaLimite } from "./plazo.ts";

type Valor = string | number | null;

/** Lo que este modulo usa de una D1. */
export interface BaseLibro {
	prepare(sql: string): { bind(...valores: Valor[]): { first<T>(): Promise<T | null> } };
}

/** La hoja tal como quedo en la base, con lo que va en la constancia y nada mas. */
export interface HojaRegistrada {
	numero: string;
	fecha_registro: string;
	hora_registro: string;
	fecha_limite: string;
	nombre: string;
	tipo_documento: TipoDocumento;
	numero_documento: string;
	domicilio: string;
	telefono: string | null;
	email: string | null;
	apoderado: string | null;
	bien_nombre: string;
	bien_tipo: Bien["tipo"];
	monto_centimos: number | null;
	descripcion: string | null;
	tipo: TipoHoja;
	detalle: string;
	pedido: string;
}

const DEVUELVE = [
	"numero", "fecha_registro", "hora_registro", "fecha_limite",
	"nombre", "tipo_documento", "numero_documento", "domicilio", "telefono", "email", "apoderado",
	"bien_nombre", "bien_tipo", "monto_centimos", "descripcion",
	"tipo", "detalle", "pedido",
].join(", ");

/** «150.5» -> 15050, sin pasar por decimales. Vacio -> null. */
export function centimos(monto: string): number | null {
	if (!monto) return null;
	const [enteros, decimales = ""] = monto.split(".");
	return Number(enteros) * 100 + Number(decimales.padEnd(2, "0"));
}

/** La IP del envio, o null si no tiene forma de IP: la hoja se guarda igual. */
export function ipValida(ip: string | null | undefined): string | null {
	return ip && /^[0-9a-fA-F:.]{2,45}$/.test(ip) ? ip : null;
}

/**
 * Registra una hoja ya validada. Falla con error si faltan los feriados de un año
 * que el plazo alcanza, o si la base la rechaza: en los dos casos no se guarda nada
 * y no se consume ningun numero.
 */
export async function registrarHoja(
	db: BaseLibro,
	hoja: Hoja,
	bien: Bien,
	envio: { ahora: Date; ip: string | null },
): Promise<HojaRegistrada> {
	const anio = Number(fechaLima(envio.ahora).slice(0, 4));
	const columnas: Record<string, Valor> = {
		registrada_en: envio.ahora.toISOString(),
		fecha_recordatorio: fechaLimite(envio.ahora, DIAS_HABILES_RECORDATORIO),
		fecha_limite: fechaLimite(envio.ahora),
		nombre: hoja.nombre,
		tipo_documento: hoja.tipo_documento,
		numero_documento: hoja.numero_documento,
		domicilio: hoja.domicilio,
		telefono: hoja.telefono || null,
		email: hoja.email || null,
		apoderado: hoja.apoderado || null,
		bien: bien.id,
		bien_nombre: bien.nombre,
		bien_tipo: bien.tipo,
		monto_centimos: centimos(hoja.monto),
		descripcion: hoja.descripcion || null,
		tipo: hoja.tipo,
		detalle: hoja.detalle,
		pedido: hoja.pedido,
		declaracion: 1,
		ip: ipValida(envio.ip),
	};
	const nombres = Object.keys(columnas);
	const fila = await db
		.prepare(
			`INSERT INTO hojas (anio, correlativo, ${nombres.join(", ")})
			 SELECT ?1, COALESCE((SELECT ultimo FROM correlativos WHERE anio = ?1), 0) + 1, ${nombres.map((_, i) => `?${i + 2}`).join(", ")}
			 RETURNING ${DEVUELVE}`,
		)
		.bind(anio, ...Object.values(columnas))
		.first<HojaRegistrada>();
	if (!fila) throw new Error("la base no devolvio la hoja registrada");
	return fila;
}
