/**
 * Pruebas de guardar una hoja y dar su constancia: el envio entero, desde el POST
 * hasta la fila, contra una D1 local y desechable (`base-local.ts`):
 *
 *     node --test apps/landing/test/libro-registro.test.ts
 *
 * TODOS LOS DATOS SON INVENTADOS y lo dicen. Cada regla lleva su mitad positiva y su
 * mitad negativa (R-31).
 */
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { experimental_readRawConfig } from "wrangler";
import { APP, BASE, abrirBase, type Base, type Fila, type Valor } from "./base-local.ts";
import { PROVEEDOR, bienesActivos, SECCIONES } from "@toguchi/shared";
import { escapar, hojaHTML, soles } from "../src/lib/constancia.ts";
import { recibirEnvio, type Contexto } from "../src/lib/envio.ts";
import { LIMITES, validarHoja } from "../src/lib/libro.ts";
import { NOTAS } from "../src/lib/notas.ts";
import { verificarTurnstile, type Motivo } from "../src/lib/turnstile.ts";
import { ACCION, CAMPO_TOKEN, textos } from "../src/lib/verificacion.ts";
import { fechaLimite } from "../src/lib/plazo.ts";
import { LIMITE_POR_CONEXION, centimos, ipCanonica, registrarHoja, type BaseLibro, type HojaRegistrada } from "../src/lib/registro.ts";

let db: Base;
let cerrar: () => Promise<void> = async () => {};

before(async () => {
	({ db, cerrar } = await abrirBase());
});

after(() => cerrar());

// ---------------------------------------------------------------- utilidades

const AHORA = new Date("2026-11-25T03:30:09.500Z"); // 24 de noviembre, 22:30:09 en Lima
const JSON_ = "application/json";
const HTML = "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8";

const CAMPOS: Record<string, string> = {
	nombre: "PRUEBA INVENTADA",
	tipo_documento: "DNI",
	numero_documento: "00000000",
	domicilio: "Calle Inventada 000, Ninguna Parte",
	telefono: "+51 000 000",
	email: "prueba@ejemplo.invalid",
	apoderado: "",
	bien: "cctv-seguridad",
	monto: "S/ 1 234,5",
	descripcion: "",
	tipo: "reclamo",
	detalle: "Detalle inventado",
	pedido: "Pedido inventado",
	declaracion: "si",
	website: "",
};

/** La verificación de Turnstile que pasa: estas pruebas son del registro. Las de la verificación, abajo. */
const PASA: Contexto["verificar"] = async () => ({ ok: true });

/** Una IP distinta en cada envío, del rango reservado para pruebas: el límite es por conexión. */
let vistas = 0;
const otraIp = () => `198.18.${Math.floor(++vistas / 250)}.${vistas % 250}`;

/** Un POST como el del navegador: el cuerpo se serializa y se vuelve a leer. */
function peticion(cambios: Record<string, string> = {}, accept = JSON_): Request {
	const fd = new FormData();
	for (const [k, v] of Object.entries({ ...CAMPOS, ...cambios })) fd.append(k, v);
	return new Request("http://localhost/api/libro", { method: "POST", body: fd, headers: { Accept: accept } });
}

interface Cuerpo {
	ok: boolean;
	registrado?: boolean;
	numero?: string;
	fechaLimite?: string;
	constancia?: string;
	errores?: Record<string, string>;
	motivo?: string;
}

async function enviar(cambios: Record<string, string> = {}, ctx: Partial<Contexto> = {}) {
	const r = await recibirEnvio(peticion(cambios), { db, ahora: AHORA, ip: otraIp(), verificar: PASA, ...ctx });
	return { status: r.status, cabeceras: r.headers, cuerpo: (await r.json()) as Cuerpo };
}

async function enviarSinJs(cambios: Record<string, string> = {}, ctx: Partial<Contexto> = {}) {
	const r = await recibirEnvio(peticion(cambios, HTML), { db, ahora: AHORA, ip: otraIp(), verificar: PASA, ...ctx });
	return { status: r.status, cabeceras: r.headers, texto: await r.text() };
}

const consulta = async (sql: string, ...v: Valor[]) => (await db.prepare(sql).bind(...v).all()).results;
const fila = async (numero: string | undefined) => (await consulta("SELECT * FROM hojas WHERE numero = ?", numero ?? ""))[0];
const estado = async () => (await consulta("SELECT (SELECT count(*) FROM hojas) AS hojas, (SELECT sum(ultimo) FROM correlativos) AS ultimo"))[0];

/** Corre algo con la consola capturada, y devuelve lo que se escribio en ella. */
async function conConsola<T>(f: () => Promise<T>): Promise<{ r: T; escrito: string }> {
	const original = { error: console.error, log: console.log, warn: console.warn };
	const lineas: string[] = [];
	for (const k of ["error", "log", "warn"] as const) console[k] = (...a: unknown[]) => void lineas.push(a.map(String).join(" "));
	try {
		return { r: await f(), escrito: lineas.join("\n") };
	} finally {
		Object.assign(console, original);
	}
}

/** Los valores de un envio que no pueden salir por la consola. */
const DEL_RECLAMANTE = ["PRUEBA INVENTADA", "00000000", "Calle Inventada", "+51 000 000", "prueba@ejemplo.invalid", "Detalle inventado", "Pedido inventado", "192.0.2.1"];

// ---------------------------------------------------------------- el envio entero

test("el primer envío es la hoja 00001-2026, y la fila guarda lo enviado y lo del servidor", async () => {
	const { status, cabeceras, cuerpo } = await enviar({}, { ip: "192.0.2.1" });
	assert.equal(status, 200);
	assert.equal(cabeceras.get("cache-control"), "no-store");
	assert.equal(cabeceras.get("content-type"), "application/json; charset=utf-8");
	assert.deepEqual(Object.keys(cuerpo), ["ok", "registrado", "numero", "fechaLimite", "constancia"]);
	assert.deepEqual([cuerpo.ok, cuerpo.registrado, cuerpo.numero, cuerpo.fechaLimite], [true, true, "00001-2026", "2026-12-17"]);

	const f = await fila(cuerpo.numero);
	const { id, ...resto } = f;
	assert.equal(typeof id, "number");
	assert.deepEqual(resto, {
		anio: 2026,
		correlativo: 1,
		numero: "00001-2026",
		registrada_en: "2026-11-25T03:30:09.500Z",
		fecha_registro: "2026-11-24",
		hora_registro: "22:30:09",
		fecha_recordatorio: "2026-12-10",
		fecha_limite: "2026-12-17",
		conservar_hasta: "2028-11-24",
		nombre: "PRUEBA INVENTADA",
		tipo_documento: "DNI",
		numero_documento: "00000000",
		domicilio: "Calle Inventada 000, Ninguna Parte",
		telefono: "+51 000 000",
		email: "prueba@ejemplo.invalid",
		apoderado: null,
		bien: "cctv-seguridad",
		bien_nombre: "CCTV y seguridad electrónica",
		bien_tipo: "servicio",
		monto_centimos: 123450,
		descripcion: null,
		tipo: "reclamo",
		detalle: "Detalle inventado",
		pedido: "Pedido inventado",
		declaracion: 1,
		ip: "192.0.2.1",
		observaciones: null,
		fecha_respuesta: null,
		avisada_en: null,
		recordada_en: null,
		rectificada_en: null,
		retenida_desde: null,
	});
	// Contado a mano desde el martes 24: mié 25 (1), jue 26, vie 27, lun 30 (4), mar 1 ... vie 4 (8),
	// lun 7 (9), mar 8 y mié 9 feriados, jue 10 (10), vie 11, lun 14 (12), mar 15, mié 16, jue 17 (15).
	assert.deepEqual([fechaLimite("2026-11-24", 10), fechaLimite("2026-11-24")], ["2026-12-10", "2026-12-17"]);
});

test("dos envíos seguidos dan números consecutivos y distintos, y treinta a la vez también", async () => {
	const a = await enviar();
	const b = await enviar();
	const n = (x: Cuerpo) => Number(x.numero?.slice(0, 5));
	assert.deepEqual([a.cuerpo.numero, b.cuerpo.numero], ["00002-2026", "00003-2026"]);
	const lote = await Promise.all(Array.from({ length: 30 }, () => enviar()));
	assert.ok(lote.every((x) => x.status === 200));
	assert.deepEqual(lote.map((x) => n(x.cuerpo)).sort((x, y) => x - y), Array.from({ length: 30 }, (_, i) => 4 + i));
});

test("el número, la fecha y el plazo salen del servidor: lo que mande el navegador se ignora", async () => {
	const antes = Number((await estado()).ultimo);
	const { cuerpo } = await enviar({ numero: "99999-2026", correlativo: "99999", anio: "2020", registrada_en: "2020-01-01T00:00:00.000Z", fecha_limite: "2020-01-01", ip: "203.0.113.9", observaciones: "x", retenida_desde: "2026-11-24" }, { ip: "192.0.2.1" });
	const f = await fila(cuerpo.numero);
	assert.deepEqual([f.correlativo, f.fecha_registro, f.fecha_limite, f.ip, f.observaciones, f.retenida_desde], [antes + 1, "2026-11-24", "2026-12-17", "192.0.2.1", null, null]);
});

test("la hoja de las 00:00 de Lima del 1 de enero es la primera de su año", async () => {
	const antes = await enviar({}, { ahora: new Date("2027-01-01T04:59:59.999Z") });
	const despues = await enviar({}, { ahora: new Date("2027-01-01T05:00:00.000Z") });
	assert.match(antes.cuerpo.numero ?? "", /-2026$/);
	assert.equal(despues.cuerpo.numero, "00001-2027");
});

test("todo bien activo se registra con su nombre y su casilla, y uno que no está en el registro no", async () => {
	// La tienda esta abierta: sus productos estan entre los activos y se registran.
	const activos = bienesActivos();
	for (const b of SECCIONES.find((s) => s.id === "tienda")!.bienes) assert.ok(activos.some((x) => x.id === b.id), b.id);
	for (const b of activos) {
		const { cuerpo } = await enviar({ bien: b.id });
		const f = await fila(cuerpo.numero);
		assert.deepEqual([f.bien, f.bien_nombre, f.bien_tipo], [b.id, b.nombre, b.tipo]);
	}
	const antes = await estado();
	for (const id of ["tienda-inexistente", "otro"]) {
		const r = await enviar({ bien: id });
		assert.equal(r.status, 400, id);
		assert.ok(r.cuerpo.errores?.bien);
	}
	assert.deepEqual(await estado(), antes);
});

test("los opcionales vacíos se guardan como nulos, y llenos como llegan", async () => {
	const vacios = await fila((await enviar({ telefono: "", email: "", apoderado: "  ", monto: "", descripcion: "" })).cuerpo.numero);
	assert.deepEqual([vacios.telefono, vacios.email, vacios.apoderado, vacios.monto_centimos, vacios.descripcion], [null, null, null, null, null]);
	const llenos = await fila((await enviar({ apoderado: "APODERADO INVENTADO", monto: "999999999.99", descripcion: "Inventada", tipo_documento: "CE", numero_documento: "ab0000" })).cuerpo.numero);
	assert.deepEqual([llenos.apoderado, llenos.monto_centimos, llenos.descripcion, llenos.numero_documento], ["APODERADO INVENTADO", 99999999999, "Inventada", "AB0000"]);
});

test("el monto pasa a céntimos sin perder ninguno", () => {
	for (const [v, n] of [["", null], ["0", 0], ["80", 8000], ["150.5", 15050], ["150.05", 15005], ["0.07", 7], ["1.15", 115], ["999999999.99", 99999999999]] as const) {
		assert.equal(centimos(v), n, v);
	}
});

test("la IP se guarda si tiene forma de IP, y si no, la hoja entra sin ella", async () => {
	for (const [ip, queda] of [
		["192.0.2.255", "192.0.2.255"], ["::ffff:192.0.2.7", "192.0.2.7"],
		["2001:db8::1", "2001:0db8:0000:0000:0000:0000:0000:0001"], ["2001:DB8:1:2:3:4:5:6", "2001:0db8:0001:0002:0003:0004:0005:0006"],
		["::", "0000:0000:0000:0000:0000:0000:0000:0000"], ["fe80::", "fe80:0000:0000:0000:0000:0000:0000:0000"], ["::1", "0000:0000:0000:0000:0000:0000:0000:0001"],
		["64:ff9b::192.0.2.33", "0064:ff9b:0000:0000:0000:0000:c000:0221"],
	] as const) assert.equal(ipCanonica(ip), queda, ip);
	for (const ip of [null, undefined, "", "1", "<script>", "192.0.2.1, 192.0.2.2", "192.0.2.256", "192.0.2", "1:2:3:4:5:6:7", "1:2:3:4:5:6:7:8:9", "1::2::3", "1:2:3:4::5:6:7:8", "12345::", "g::", "::ffff:192.0.2.256", "x".repeat(46)]) assert.equal(ipCanonica(ip), null, String(ip));
	for (const [ip, queda] of [[null, null], ["no es una ip", null], ["2001:db8::1", "2001:0db8:0000:0000:0000:0000:0000:0001"]] as const) {
		assert.equal((await fila((await enviar({}, { ip })).cuerpo.numero)).ip, queda);
	}
});

// ---------------------------------------------------------------- lo que no se registra

test("una hoja inválida no se guarda ni consume número, y dice qué campo falló", async () => {
	const antes = await estado();
	for (const [campo, valor] of [["nombre", ""], ["numero_documento", "1234567"], ["domicilio", " "], ["email", "x"], ["telefono", "x"], ["bien", "inventado"], ["monto", "-1"], ["tipo", "otro"], ["detalle", ""], ["pedido", ""], ["declaracion", ""], ["declaracion", "no"]] as const) {
		const r = await enviar({ [campo]: valor });
		assert.equal(r.status, 400, campo);
		assert.equal(r.cuerpo.ok, false);
		assert.deepEqual(Object.keys(r.cuerpo.errores ?? {}), [campo]);
	}
	const sinForma = await recibirEnvio(new Request("http://localhost/api/libro", { method: "POST", body: "{}", headers: { "Content-Type": "application/json" } }), { db, ahora: AHORA, ip: null, verificar: PASA });
	assert.equal(sinForma.status, 400);
	assert.deepEqual(((await sinForma.json()) as Cuerpo).errores, { formulario: "No se pudo leer el formulario." });
	assert.deepEqual(await estado(), antes);
});

test("un envío con el honeypot lleno no se registra, y no dice que se registró", async () => {
	const antes = await estado();
	const r = await enviar({ website: "http://ejemplo.invalid" });
	assert.deepEqual([r.status, r.cuerpo], [200, { ok: true, registrado: false }]);
	const sinJs = await enviarSinJs({ website: "http://ejemplo.invalid" });
	assert.match(sinJs.texto, /La hoja no se registró/);
	assert.deepEqual(await estado(), antes);
});

test("si la base falla, se dice que no se registró, se da el correo y no sale nada del reclamante", async () => {
	const rota = (mensaje: string): BaseLibro => ({ prepare: () => ({ bind: () => ({ first: () => Promise.reject(new Error(mensaje)) }) }) });
	const vacia: BaseLibro = { prepare: () => ({ bind: () => ({ first: async () => null }) }) };
	for (const [base, motivo] of [[undefined, "falta el binding LIBRO"], [rota("D1_ERROR: inventado"), "D1_ERROR: inventado"], [vacia, "la base no devolvio la hoja registrada"]] as const) {
		const { r, escrito } = await conConsola(() => enviar({}, { db: base, ip: null }));
		assert.equal(r.status, 500);
		assert.deepEqual([r.cuerpo.ok, r.cuerpo.registrado], [false, undefined]);
		assert.ok(r.cuerpo.errores?.formulario.includes(PROVEEDOR.correo));
		assert.equal(escrito, `Libro de Reclamaciones: la hoja no se registro: ${motivo}`);
		for (const dato of DEL_RECLAMANTE) assert.equal(escrito.includes(dato), false, dato);
	}
});

test("un rechazo de la base de verdad no lleva a la consola ningún valor de la hoja", async () => {
	const antes = await estado();
	// Un identificador que la validación no conoce, para llegar al CHECK de la base.
	const r = validarHoja(CAMPOS, new Set([CAMPOS.bien]));
	assert.ok(r.ok);
	await assert.rejects(
		registrarHoja(db, r.hoja, { id: "Con Mayúsculas", nombre: "Inventado", tipo: "servicio" }, { ahora: AHORA, ip: "192.0.2.1" }),
		(e: Error) => {
			assert.match(e.message, /CHECK constraint failed/);
			for (const dato of DEL_RECLAMANTE) assert.equal(e.message.includes(dato), false, dato);
			return true;
		},
	);
	assert.deepEqual(await estado(), antes);
});

test("sin los feriados de 2028, desde el 2027-12-13 la hoja no entra, y lo dice; el día antes sí", async () => {
	const ultimo = await enviar({}, { ahora: new Date("2027-12-13T04:59:59.000Z") }); // 12 de diciembre en Lima
	assert.equal(ultimo.status, 200);
	const antes = await estado();
	const { r, escrito } = await conConsola(() => enviar({}, { ahora: new Date("2027-12-13T05:00:00.000Z") }));
	assert.equal(r.status, 500);
	assert.match(escrito, /Faltan los feriados de 2028/);
	assert.ok(r.cuerpo.errores?.formulario.includes(PROVEEDOR.correo));
	assert.deepEqual(await estado(), antes);
});

// ---------------------------------------------------------------- la verificacion (Turnstile)

const RECHAZO = textos(PROVEEDOR.correo).rechazo;
const NO_PASA = (motivo: Motivo): Contexto["verificar"] => async () => ({ ok: false, motivo, detalle: `inventado: ${motivo}` });

test("sin verificación no se registra nada, y se mira antes que los campos", async () => {
	const antes = await estado();
	for (const cambios of [{}, { nombre: "", declaracion: "" }]) {
		const r = await enviar(cambios, { verificar: NO_PASA("sin-token") });
		assert.equal(r.status, 403, "el rechazo de la verificación, no el de los campos");
		assert.deepEqual(r.cuerpo, { ok: false, motivo: "sin-token", errores: { verificacion: RECHAZO } });
	}
	const sinJs = await enviarSinJs({}, { verificar: NO_PASA("sin-token") });
	assert.equal(sinJs.status, 403);
	assert.match(sinJs.texto, /La hoja no se registró/);
	assert.ok(sinJs.texto.includes(escapar(RECHAZO)));
	assert.deepEqual(await estado(), antes);
	// La mitad positiva: con la verificación que pasa, la misma hoja entra.
	assert.equal((await enviar({})).status, 200);
});

test("un token rechazado da 403; si Cloudflare no responde o falta el secreto, 503 y queda en la consola", async () => {
	const antes = await estado();
	for (const [motivo, status, consola] of [["rechazado", 403, false], ["no-responde", 503, true], ["sin-configurar", 503, true]] as const) {
		const { r, escrito } = await conConsola(() => enviar({}, { verificar: NO_PASA(motivo) }));
		assert.equal(r.status, status, motivo);
		assert.equal(r.cuerpo.motivo, motivo);
		assert.deepEqual(r.cuerpo.errores, { verificacion: RECHAZO });
		assert.equal(escrito, consola ? `Libro de Reclamaciones: la verificacion no se pudo hacer (${motivo}): inventado: ${motivo}` : "", motivo);
		for (const dato of DEL_RECLAMANTE) assert.equal(escrito.includes(dato), false, dato);
	}
	// Sin verificador no pasa nada: es un error de configuración, y se ve.
	const { r, escrito } = await conConsola(() => enviar({}, { verificar: undefined }));
	assert.deepEqual([r.status, r.cuerpo.motivo], [503, "sin-configurar"]);
	assert.match(escrito, /sin verificador/);
	assert.deepEqual(await estado(), antes);
});

test("al verificador le llega el token del formulario, y el honeypot va antes y no pregunta", async () => {
	const vistos: string[] = [];
	const anota: Contexto["verificar"] = async (t) => (vistos.push(t), { ok: true });
	await enviar({ [CAMPO_TOKEN]: "TOKEN.INVENTADO" }, { verificar: anota });
	await enviar({}, { verificar: anota });
	await enviar({ website: "http://ejemplo.invalid", [CAMPO_TOKEN]: "OTRO.INVENTADO" }, { verificar: anota });
	assert.deepEqual(vistos, ["TOKEN.INVENTADO", ""]);
});

test("con la verificación de verdad y Cloudflare simulado, entra lo que Cloudflare valida y nada más", async () => {
	const con = (respuesta: object): Contexto["verificar"] => (t) =>
		verificarTurnstile(t, { secreto: "0xSECRETO-INVENTADO", host: "toguchi.com.pe", fetch: (async () => Response.json(respuesta)) as typeof fetch, pausaMs: 0 });
	const token = { [CAMPO_TOKEN]: "TOKEN.INVENTADO" };
	const antes = await estado();
	for (const malo of [
		{ success: false, "error-codes": ["invalid-input-response"] },
		{ success: false, "error-codes": ["timeout-or-duplicate"] },
		{ success: true, hostname: "otro.example", action: ACCION },
		{ success: true, hostname: "toguchi.com.pe", action: "otra" },
	]) {
		const r = await enviar(token, { verificar: con(malo) });
		assert.deepEqual([r.status, r.cuerpo.motivo], [403, "rechazado"], JSON.stringify(malo));
	}
	assert.deepEqual(await estado(), antes);
	const bueno = await enviar(token, { verificar: con({ success: true, hostname: "www.toguchi.com.pe", action: ACCION }) });
	assert.deepEqual([bueno.status, bueno.cuerpo.registrado], [200, true]);
	const guardada = await fila(bueno.cuerpo.numero);
	assert.ok(guardada);
	assert.equal(JSON.stringify(guardada).includes("TOKEN.INVENTADO"), false, "el token no se guarda");
});

// ---------------------------------------------------------------- el limite por conexion

const { hojas: TOPE, horas: HORAS } = LIMITE_POR_CONEXION;
/** Manda n hojas a la vez y cuenta cuántas entraron. */
const aLaVez = async (n: number, ip: (i: number) => string | null, ahora = AHORA) => {
	const r = await Promise.all(Array.from({ length: n }, (_, i) => enviar({}, { ip: ip(i), ahora })));
	return { entran: r.filter((x) => x.status === 200).length, no: r.filter((x) => x.status === 429) };
};

test("de una misma conexión entran cinco hojas en 24 horas, aunque lleguen todas a la vez", async () => {
	assert.deepEqual([TOPE, HORAS], [5, 24]);
	const antes = await estado();
	const { entran, no } = await aLaVez(40, () => "192.0.2.50");
	assert.deepEqual([entran, no.length], [5, 35]);
	for (const x of no) {
		assert.deepEqual(Object.keys(x.cuerpo), ["ok", "errores"]);
		assert.ok(x.cuerpo.errores?.formulario.includes(PROVEEDOR.correo), "da otra vía");
		assert.equal(x.cabeceras.get("cache-control"), "no-store");
	}
	// Los rechazados no consumen número: cinco hojas, cinco números.
	const despues = await estado();
	assert.deepEqual([Number(despues.hojas) - Number(antes.hojas), Number(despues.ultimo) - Number(antes.ultimo)], [5, 5]);
	// Y las demás conexiones siguen entrando, también una que empieza igual.
	assert.equal((await aLaVez(1, () => "192.0.2.5")).entran, 1);
	assert.equal((await aLaVez(1, () => "192.0.2.51")).entran, 1);
});

test("el límite se libera a las 24 horas, y no antes", async () => {
	const ip = "192.0.2.60";
	const a = (ms: number) => new Date(AHORA.getTime() + ms);
	assert.equal((await aLaVez(5, () => ip)).entran, 5);
	assert.equal((await aLaVez(1, () => ip, a(HORAS * 3_600_000 - 1))).entran, 0);
	assert.equal((await aLaVez(1, () => ip, a(HORAS * 3_600_000))).entran, 1);
});

test("una IPv6 se cuenta por su red /64, y otra red entra", async () => {
	const { entran } = await aLaVez(8, (i) => `2001:db8:0:7::${i + 1}`);
	assert.equal(entran, 5);
	assert.equal((await aLaVez(1, () => "2001:db8:0:8::1")).entran, 1);
	// La misma red, escrita de otra forma.
	assert.equal((await aLaVez(1, () => "2001:db8::7:0:0:0:99")).entran, 0);
});

test("sin una IP reconocible no hay límite: la hoja entra", async () => {
	assert.equal((await aLaVez(8, () => null)).entran, 8);
	assert.equal((await aLaVez(8, () => "no es una ip")).entran, 8);
});

test("un envío inválido no gasta el límite, y sin JavaScript el 429 es una página", async () => {
	const ip = "192.0.2.70";
	for (let i = 0; i < 8; i++) assert.equal((await enviar({ nombre: "" }, { ip })).status, 400);
	assert.equal((await aLaVez(5, () => ip)).entran, 5);
	const r = await recibirEnvio(peticion({}, HTML), { db, ahora: AHORA, ip, verificar: PASA });
	assert.equal(r.status, 429);
	assert.match(await r.text(), /La hoja no se registró[\s\S]*Ya registramos varias hojas/);
});

// ---------------------------------------------------------------- el texto que llega

test("un detalle que cabe en el navegador cabe en el servidor, aunque cada salto viaje como dos", async () => {
	const justo = "línea\n".repeat(500);
	assert.equal(justo.length, LIMITES.detalle);
	// El último salto se recorta; se completa con una letra para llegar justo al límite.
	const detalle = justo.slice(0, -1) + "x";
	const { status, cuerpo } = await enviar({ detalle: detalle.replaceAll("\n", "\r\n") });
	assert.equal(status, 200);
	const f = await fila(cuerpo.numero);
	assert.equal(f.detalle, detalle);
	assert.equal((await enviar({ detalle: detalle + "x" })).status, 400);
});

test("los caracteres de control no cuentan como texto, y los saltos y las tabulaciones quedan", async () => {
	const antes = await estado();
	assert.equal((await enviar({ detalle: "\u0000\u0007\u007f" })).status, 400);
	assert.deepEqual(await estado(), antes);
	const f = await fila((await enviar({ detalle: "uno\u0000 dos\n\ttres" })).cuerpo.numero);
	assert.equal(f.detalle, "uno dos\n\ttres");
});

// ---------------------------------------------------------------- la constancia

const HOJA: HojaRegistrada = {
	numero: "00001-2026", fecha_registro: "2026-11-24", hora_registro: "22:30:09", fecha_limite: "2026-12-17",
	nombre: "PRUEBA INVENTADA", tipo_documento: "DNI", numero_documento: "00000000", domicilio: "Calle Inventada 000",
	telefono: "+51 000 000", email: "prueba@ejemplo.invalid", apoderado: "APODERADO INVENTADO",
	bien_nombre: "CCTV y seguridad electrónica", bien_tipo: "servicio", monto_centimos: 123450, descripcion: "Descripción inventada",
	tipo: "reclamo", detalle: "Primera línea\nSegunda línea", pedido: "Pedido inventado",
};

/** El texto visible del fragmento, sin estilos ni etiquetas. */
const visible = (html: string) => html.replace(/<style>[\s\S]*?<\/style>/g, "").replace(/<[^>]+>/g, "|").replace(/\|+/g, "|");

test("la constancia lleva la hoja completa, en el orden del formato, y sale de lo registrado", async () => {
	const texto = visible(hojaHTML(HOJA));
	const orden = [
		"Libro de Reclamaciones", "Fecha: 24/11/2026, 22:30:09 (hora de Lima)", "Hoja de reclamación", "N° |00001-2026",
		`Proveedor:|${PROVEEDOR.razonSocial}`, `RUC:|${PROVEEDOR.ruc}`, `Domicilio:|${PROVEEDOR.domicilio}`,
		"1. Identificación del consumidor reclamante", "Nombre:|PRUEBA INVENTADA", "DNI / CE:|DNI 00000000", "Domicilio:|Calle Inventada 000", "Teléfono:|+51 000 000", "E-mail:|prueba@ejemplo.invalid", "Si es menor de edad, nombre del padre, madre o apoderado:|APODERADO INVENTADO",
		"2. Identificación del bien contratado", "Servicio:|CCTV y seguridad electrónica", "Monto reclamado:|S/ 1,234.50", "Descripción:|Descripción inventada",
		"3. Detalle de la reclamación y pedido del consumidor", "Reclamo o queja:|RECLAMO (1)", "Detalle:|Primera línea\nSegunda línea", "Pedido:|Pedido inventado", "Firma del consumidor:|Declaró que la información es verídica al enviar esta hoja, el 24/11/2026, 22:30:09 (hora de Lima).",
		"4. Observaciones y acciones adoptadas por el proveedor", "con la fecha de comunicación de la respuesta",
		"1 |RECLAMO|: Disconformidad", "2 |QUEJA|: Disconformidad", "*La formulación del reclamo", "* El proveedor debe dar respuesta", "HOJA DE RECLAMACIÓN VIRTUAL",
	];
	let desde = 0;
	for (const t of orden) {
		const i = texto.indexOf(t, desde);
		assert.ok(i >= 0, `falta, o está fuera de su sitio: «${t}»`);
		desde = i + t.length;
	}
	for (const n of NOTAS) assert.ok(texto.includes(n.texto), n.texto);

	assert.ok(visible(hojaHTML({ ...HOJA, monto_centimos: 0 })).includes("Monto reclamado:|S/ 0.00"), "cero no es vacío");
	const { cuerpo } = await enviar({ tipo: "queja", monto: "", bien: "otro-producto" });
	const real = visible(cuerpo.constancia ?? "");
	for (const t of [`N° |${cuerpo.numero}`, "Nombre:|PRUEBA INVENTADA", "Producto:|Otro producto", "Monto reclamado:|—", "Reclamo o queja:|QUEJA (2)", "Si es menor de edad, nombre del padre, madre o apoderado:|—"]) assert.ok(real.includes(t), t);
});

test("la constancia no lleva la IP ni nada que no sea del formato", async () => {
	const { cuerpo } = await enviar({}, { ip: "192.0.2.9" });
	assert.equal(JSON.stringify(cuerpo).includes("192.0.2.9"), false);
	const f = await fila(cuerpo.numero);
	assert.equal(f.ip, "192.0.2.9", "y en la base sí está");
	const r = validarHoja(CAMPOS, new Set([CAMPOS.bien]));
	assert.ok(r.ok);
	const devuelta = await registrarHoja(db, r.hoja, bienesActivos().find((b) => b.id === CAMPOS.bien)!, { ahora: AHORA, ip: null });
	assert.ok(devuelta);
	assert.deepEqual(Object.keys(devuelta).sort(), Object.keys(HOJA).sort(), "la base no devuelve más que la constancia");
	for (const c of ["conservar_hasta", "fecha_recordatorio", "registrada_en"]) assert.equal(JSON.stringify(cuerpo).includes(String(f[c])), false, c);
});

test("ningún texto del reclamante entra como HTML, en ningún campo ni en ninguna respuesta", async () => {
	const ataque = `<img src=x onerror="alert(1)">'&`;
	const campos = ["nombre", "domicilio", "apoderado", "descripcion", "detalle", "pedido"];
	const { cuerpo } = await enviar(Object.fromEntries(campos.map((c) => [c, ataque])));
	const sinJs = await enviarSinJs(Object.fromEntries(campos.map((c) => [c, ataque])));
	for (const html of [cuerpo.constancia ?? "", sinJs.texto]) {
		assert.equal(html.includes("<img"), false);
		assert.equal(html.split(escapar(ataque)).length - 1, campos.length);
	}
	// Los que no pasan por la validación del formulario, también.
	for (const c of Object.keys(HOJA) as (keyof HojaRegistrada)[]) {
		if (["bien_tipo", "tipo", "monto_centimos", "fecha_limite"].includes(c)) continue;
		assert.equal(hojaHTML({ ...HOJA, [c]: ataque }).includes("<img"), false, c);
	}
	assert.equal(escapar(`&<>"'`), "&#38;&#60;&#62;&#34;&#39;");
});

test("los soles llevan dos decimales y miles", () => {
	for (const [c, s] of [[0, "S/ 0.00"], [7, "S/ 0.07"], [15050, "S/ 150.50"], [123450, "S/ 1,234.50"], [99999999999, "S/ 999,999,999.99"]] as const) assert.equal(soles(c), s);
});

test("sin JavaScript, la respuesta es una página con la constancia o con los errores", async () => {
	const bien = await enviarSinJs();
	assert.equal(bien.status, 200);
	assert.equal(bien.cabeceras.get("content-type"), "text/html; charset=utf-8");
	assert.equal(bien.cabeceras.get("cache-control"), "no-store");
	const numero = /N° <strong>(\d{5}-2026)<\/strong>/.exec(bien.texto)?.[1];
	assert.equal((await fila(numero)).nombre, "PRUEBA INVENTADA");
	assert.match(bien.texto, /<meta name="robots" content="noindex">/);
	assert.match(bien.texto, /a más tardar el 17\/12\/2026/);
	assert.match(bien.texto, /class="hoja-lr"/);

	const antes = await estado();
	const mal = await enviarSinJs({ nombre: "", detalle: "" });
	assert.equal(mal.status, 400);
	for (const t of ["La hoja no se registró", "Escribe tu nombre completo.", "Escribe el detalle.", PROVEEDOR.correo]) assert.ok(mal.texto.includes(t), t);
	assert.deepEqual(await estado(), antes);
});

// ---------------------------------------------------------------- el binding

test("la D1 del libro está solo en producción: nivel superior, y en ningún otro entorno", () => {
	const { rawConfig: worker } = experimental_readRawConfig({ config: join(APP, "wrangler.jsonc") });
	const { rawConfig: migraciones } = experimental_readRawConfig({ config: join(APP, "libro.wrangler.jsonc") });
	assert.equal(worker.name, "toguchi-landing");
	assert.equal(worker.d1_databases?.length, 1);
	const d1 = worker.d1_databases![0];
	assert.deepEqual(Object.keys(d1).sort(), ["binding", "database_id", "database_name", "migrations_dir"], "ni preview_database_id ni remote");
	assert.deepEqual([d1.binding, d1.database_name, d1.migrations_dir], ["LIBRO", BASE, "migrations"]);
	assert.match(d1.database_id ?? "", /^86226fbc-/);
	for (const clave of ["env", "previews"]) assert.equal(clave in worker, false, clave);
	assert.equal(worker.preview_urls, false, "una versión sin desplegar no tiene dirección");
	assert.equal(worker.workers_dev, false, "sin dirección en *.workers.dev");
	// La configuración de las migraciones nombra la misma base.
	const m = migraciones.d1_databases![0];
	assert.deepEqual([m.binding, m.database_name, m.migrations_dir], [d1.binding, d1.database_name, d1.migrations_dir]);
	assert.equal("name" in migraciones || "main" in migraciones, false, "la de migraciones no puede desplegar");
	// La de prueba nombra otra base, y solo esa.
	const { rawConfig: pruebas } = experimental_readRawConfig({ config: join(APP, "pruebas.wrangler.jsonc") });
	assert.deepEqual(pruebas.d1_databases, [{ binding: "LIBRO", database_name: "libro-pruebas", migrations_dir: "migrations" }]);
	assert.equal("name" in pruebas || "main" in pruebas, false, "la de prueba no puede desplegar");
});
