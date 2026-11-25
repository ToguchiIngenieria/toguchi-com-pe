/**
 * GUARDAR UNA HOJA EN LA D1 DEL LIBRO, con su numero.
 *
 * El numero lo calcula la misma sentencia que inserta, y la base rechaza cualquier
 * otro (migracion 0001): dos envios a la vez dan dos numeros seguidos. El navegador
 * no manda ni el numero, ni la fecha, ni el plazo: todo eso sale del servidor.
 *
 * EL LIMITE POR CONEXION (Katsumi, 2026-11-25) va en esa misma sentencia: una hoja no se
 * puede borrar en dos años, y sin limite un programa llenaria el libro. Cuenta las hojas
 * ya registradas, asi que es exacto y vale para todo el mundo a la vez. No hay recurso
 * ni servicio nuevo.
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

/** Hojas que admite una misma conexion en ese tiempo. Holgado: un operador movil pone a muchas personas tras una sola IP. */
export const LIMITE_POR_CONEXION = { hojas: 5, horas: 24 } as const;

/**
 * La IP del envio escrita de una sola forma, o null si no es una IP: la hoja se guarda
 * igual. Una IPv6 lleva sus ocho grupos enteros, y asi su red son los 20 primeros
 * caracteres.
 */
export function ipCanonica(ip: string | null | undefined): string | null {
	const v4 = (s: string): string | null => {
		const n = /^\d{1,3}(?:\.\d{1,3}){3}$/.test(s) ? s.split(".").map(Number) : [];
		return n.length === 4 && n.every((x) => x <= 255) ? n.join(".") : null;
	};
	if (!ip) return null;
	if (!ip.includes(":")) return v4(ip);

	let texto = ip.toLowerCase();
	const cola = /^(.*:)(\d+\.[\d.]+)$/.exec(texto);
	if (cola) {
		const cuatro = v4(cola[2]);
		if (!cuatro) return null;
		if (cola[1] === "::ffff:") return cuatro;
		const [a, b, c, d] = cuatro.split(".").map(Number);
		texto = cola[1] + ((a << 8) | b).toString(16) + ":" + ((c << 8) | d).toString(16);
	}
	const mitades = texto.split("::").map((m) => (m ? m.split(":") : []));
	const ceros = 8 - mitades.flat().length;
	if (mitades.length > 2 || (mitades.length === 1 ? ceros !== 0 : ceros < 1)) return null;
	const grupos = [...mitades[0], ...Array<string>(ceros).fill("0"), ...(mitades[1] ?? [])];
	return grupos.every((g) => /^[0-9a-f]{1,4}$/.test(g)) ? grupos.map((g) => g.padStart(4, "0")).join(":") : null;
}

/** Con que se cuenta una conexion: la IPv4 entera, o la red /64 de una IPv6, que es lo que recibe una casa. */
function conexion(ip: string): { largo: number; prefijo: string } {
	return ip.includes(":") ? { largo: 20, prefijo: ip.slice(0, 20) } : { largo: 45, prefijo: ip };
}

/**
 * Registra una hoja ya validada. Devuelve null si su conexion ya llego al limite. Falla
 * con error si faltan los feriados de un año que el plazo alcanza, o si la base la
 * rechaza. En los tres casos no se guarda nada y no se consume ningun numero.
 */
export async function registrarHoja(
	db: BaseLibro,
	hoja: Hoja,
	bien: Bien,
	envio: { ahora: Date; ip: string | null },
): Promise<HojaRegistrada | null> {
	const ip = ipCanonica(envio.ip);
	const de = ip ? conexion(ip) : null;
	const desde = new Date(envio.ahora.getTime() - LIMITE_POR_CONEXION.horas * 3_600_000).toISOString();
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
		ip,
	};
	const nombres = Object.keys(columnas);
	const n = nombres.length + 1;
	// Sin IP, el prefijo es nulo y no casa con ninguna hoja: no hay limite.
	const fila = await db
		.prepare(
			`INSERT INTO hojas (anio, correlativo, ${nombres.join(", ")})
			 SELECT ?1, COALESCE((SELECT ultimo FROM correlativos WHERE anio = ?1), 0) + 1, ${nombres.map((_, i) => `?${i + 2}`).join(", ")}
			 WHERE (SELECT count(*) FROM hojas WHERE registrada_en > ?${n + 2} AND substr(ip, 1, ?${n + 3}) = ?${n + 1}) < ?${n + 4}
			 RETURNING ${DEVUELVE}`,
		)
		.bind(anio, ...Object.values(columnas), de?.prefijo ?? null, desde, de?.largo ?? 45, LIMITE_POR_CONEXION.hojas)
		.first<HojaRegistrada>();
	if (!fila && !de) throw new Error("la base no devolvio la hoja registrada");
	return fila;
}
