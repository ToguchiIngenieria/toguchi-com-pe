/**
 * Pruebas del esquema de la D1 del libro, contra una D1 local y desechable
 * (`base-local.ts`):
 *
 *     node --test apps/landing/test/libro-d1.test.ts
 *
 * TODOS LOS DATOS SON INVENTADOS y lo dicen en el nombre. Cada regla lleva su
 * mitad positiva y su mitad negativa (R-31), y la negativa comprueba el texto
 * exacto del rechazo: un rechazo por otro motivo no prueba la regla.
 */
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { APP, BASE, abrirBase, type Base, type Fila, type Sentencia, type Valor } from "./base-local.ts";
import { FERIADOS, fechaLima, fechaLimite } from "../src/lib/plazo.ts";
import { LIMITES, validarHoja } from "../src/lib/libro.ts";
import { BIENES_OTROS, SECCIONES } from "@toguchi/shared";

let db: Base;
let wrangler: (...args: string[]) => string;
let cerrar: () => Promise<void> = async () => {};

before(async () => {
	({ db, wrangler, cerrar } = await abrirBase());
});

after(() => cerrar());

// ---------------------------------------------------------------- utilidades

const consulta = async (sql: string, ...v: Valor[]) => (await db.prepare(sql).bind(...v).all()).results;
const ejecuta = (sql: string, ...v: Valor[]) => db.prepare(sql).bind(...v).run();

/** Una hoja inventada. El correlativo lo calcula la sentencia, no quien la llama. */
function hoja(cambios: Fila = {}): Fila {
	const registrada = String(cambios.registrada_en ?? "2026-11-24T22:15:03.123Z");
	const instante = new Date(registrada);
	const fecha = fechaLima(instante);
	const enLista = Boolean(FERIADOS[Number(fecha.slice(0, 4))]) && Boolean(FERIADOS[Number(fecha.slice(0, 4)) + 1]);
	return {
		anio: Number(fecha.slice(0, 4)),
		registrada_en: registrada,
		// Fuera de los años con feriados declarados, una fecha de relleno dentro del rango.
		fecha_recordatorio: enLista ? fechaLimite(instante, 10) : masDias(fecha, 14),
		fecha_limite: enLista ? fechaLimite(instante) : masDias(fecha, 21),
		nombre: "PRUEBA INVENTADA",
		tipo_documento: "DNI",
		numero_documento: "00000000",
		domicilio: "Calle Inventada 000, Ninguna Parte",
		telefono: "000000",
		email: "prueba@ejemplo.invalid",
		apoderado: null,
		bien: "cctv-seguridad",
		bien_nombre: "CCTV y seguridad electrónica",
		bien_tipo: "servicio",
		monto_centimos: 15050,
		descripcion: "Descripción inventada",
		tipo: "reclamo",
		detalle: "Detalle inventado",
		pedido: "Pedido inventado",
		declaracion: 1,
		ip: "192.0.2.1",
		...cambios,
	};
}

function masDias(fecha: string, dias: number): string {
	return new Date(Date.parse(`${fecha}T00:00:00Z`) + dias * 86_400_000).toISOString().slice(0, 10);
}

function sentencia(h: Fila, verbo = "INSERT"): Sentencia {
	const { correlativo, ...resto } = h;
	const columnas = Object.keys(resto);
	const marcas = columnas.map(() => "?").join(", ");
	if (correlativo !== undefined) {
		return db.prepare(`${verbo} INTO hojas (${columnas.join(", ")}, correlativo) VALUES (${marcas}, ?) RETURNING *`).bind(...columnas.map((c) => resto[c]), correlativo);
	}
	return db
		.prepare(
			`${verbo} INTO hojas (${columnas.join(", ")}, correlativo)
			 SELECT ${marcas}, COALESCE((SELECT ultimo FROM correlativos WHERE anio = ?), 0) + 1 RETURNING *`,
		)
		.bind(...columnas.map((c) => resto[c]), h.anio);
}

const registra = async (cambios: Fila = {}) => (await sentencia(hoja(cambios)).all()).results[0];

async function rechaza(promesa: Promise<unknown>, motivo: string | RegExp, caso = ""): Promise<void> {
	await assert.rejects(promesa, (e: Error) => {
		const ok = typeof motivo === "string" ? e.message.includes(motivo) : motivo.test(e.message);
		assert.ok(ok, `${caso}: se esperaba «${motivo}» y llegó «${e.message}»`);
		return true;
	}, caso);
}

const CHECK = /CHECK constraint failed/;
/** Como rechaza SQLite una fecha que no puede leer, o «now», que no es determinista. */
const SIN_FECHA = /NOT NULL constraint failed: hojas\.fecha_registro|non-deterministic use of|CHECK constraint failed/;
const ultimo = async (anio: number) => Number((await consulta("SELECT ultimo FROM correlativos WHERE anio = ?", anio))[0]?.ultimo ?? 0);
const cuenta = async () => Number((await consulta("SELECT count(*) AS n FROM hojas"))[0].n);

// ---------------------------------------------------------------- la migracion

test("las migraciones crean lo declarado y nada más, y quedan anotadas", async () => {
	const filas = await consulta("SELECT type, name FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' ORDER BY type, name");
	assert.deepEqual(filas.map((f) => `${f.type} ${f.name}`), [
		"table correlativos",
		"table d1_migrations",
		"table hojas",
		"trigger correlativos_avanza_con_su_hoja",
		"trigger correlativos_nace_con_su_hoja",
		"trigger correlativos_sin_delete",
		"trigger hojas_aviso_una_vez",
		"trigger hojas_nace_limpia",
		"trigger hojas_no_se_modifica",
		"trigger hojas_numero_avanza",
		"trigger hojas_numero_siguiente",
		"trigger hojas_rectificacion_con_fecha",
		"trigger hojas_retenida_se_conserva",
		"trigger hojas_se_conserva",
		"trigger hojas_sin_reemplazo",
		"view hojas_por_avisar",
		"view hojas_por_recordar",
		"view hojas_vencidas",
	]);
	assert.deepEqual((await consulta("SELECT name FROM d1_migrations")).map((f) => f.name), ["0001_libro_de_reclamaciones.sql", "0002_hojas_retenidas.sql"]);
	assert.match(wrangler("d1", "migrations", "list", BASE), /No migrations to apply/);
});

test("una migración ya aplicada en remoto no se edita: lo nuevo va en otra", () => {
	// Los 16 primeros caracteres del sha256, con finales de línea LF.
	const APLICADAS = { "0001_libro_de_reclamaciones.sql": "aa096158ec7fc4a7" };
	for (const [nombre, huella] of Object.entries(APLICADAS)) {
		const texto = readFileSync(join(APP, "migrations", nombre), "utf8").replaceAll("\r\n", "\n");
		assert.equal(createHash("sha256").update(texto).digest("hex").slice(0, 16), huella, nombre);
	}
});

// ---------------------------------------------------------------- el correlativo

test("el primer número de un año es 00001, y dos envíos seguidos dan consecutivos", async () => {
	const a = await registra();
	const b = await registra({ tipo: "queja" });
	assert.equal(a.numero, "00001-2026");
	assert.equal(b.numero, "00002-2026");
	assert.equal(await ultimo(2026), 2);
});

test("cuarenta envíos a la vez dan cuarenta números consecutivos y distintos", async () => {
	const desde = await ultimo(2026);
	const filas = await Promise.all(Array.from({ length: 40 }, () => registra()));
	const numeros = filas.map((f) => Number(f.correlativo)).sort((x, y) => x - y);
	assert.deepEqual(numeros, Array.from({ length: 40 }, (_, i) => desde + 1 + i));
	assert.equal(new Set(filas.map((f) => f.numero)).size, 40);
});

test("un envío rechazado no consume número, ni solo ni dentro de un lote", async () => {
	const desde = await ultimo(2026);
	const filas = await cuenta();
	await rechaza(registra({ tipo: "otro" }), CHECK, "tipo inválido");
	await rechaza(db.batch([sentencia(hoja()), sentencia(hoja({ detalle: "" }))]), CHECK, "lote");
	assert.equal(await ultimo(2026), desde);
	assert.equal(await cuenta(), filas);
	assert.equal((await registra()).correlativo, desde + 1);
});

test("el año es el de Lima, y el correlativo vuelve a 00001 cada año", async () => {
	const antes = await registra({ registrada_en: "2027-01-01T04:59:59.999Z" });
	assert.equal(antes.anio, 2026);
	assert.equal(antes.fecha_registro, "2026-12-31");
	const despues = await registra({ registrada_en: "2027-01-01T05:00:00.000Z", fecha_recordatorio: "2027-01-15", fecha_limite: "2027-01-22" });
	assert.equal(despues.numero, "00001-2027");
	assert.equal(despues.hora_registro, "00:00:00");
	await rechaza(registra({ anio: 2027 }), CHECK, "un año que no es el de su fecha");
});

test("el número no se elige: ni se salta, ni se repite, ni se escribe a mano", async () => {
	const desde = await ultimo(2026);
	const motivo = "el numero de una hoja es el siguiente de su año";
	for (const correlativo of [desde, desde + 2, 1, 99999]) await rechaza(sentencia(hoja({ correlativo })).all(), motivo, String(correlativo));
	const bien = (await sentencia(hoja({ correlativo: desde + 1 })).all()).results[0];
	assert.equal(bien.correlativo, desde + 1);
	await rechaza(ejecuta("INSERT INTO hojas (numero) VALUES ('00009-2026')"), /generated column/i, "escribir el número");
});

test("la tabla de correlativos no se toca por fuera", async () => {
	const desde = await ultimo(2026);
	const motivo = "el correlativo solo avanza con una hoja";
	await rechaza(ejecuta("INSERT INTO correlativos (anio, ultimo) VALUES (2031, 1)"), motivo, "año sin hojas");
	await rechaza(ejecuta("INSERT INTO correlativos (anio, ultimo) VALUES (2031, 7)"), motivo, "año que nace en 7");
	await rechaza(ejecuta("REPLACE INTO correlativos (anio, ultimo) VALUES (2026, 1)"), motivo, "reemplazo");
	await rechaza(ejecuta("UPDATE correlativos SET ultimo = ultimo + 1 WHERE anio = 2026"), motivo, "avanzar sin hoja");
	await rechaza(ejecuta("UPDATE correlativos SET ultimo = 1 WHERE anio = 2026"), motivo, "volver atrás");
	await rechaza(ejecuta("UPDATE correlativos SET anio = 2030 WHERE anio = 2026"), motivo, "cambiar de año");
	await rechaza(ejecuta("DELETE FROM correlativos WHERE anio = 2026"), "el correlativo no se borra");
	assert.equal(await ultimo(2026), desde);
});

// ---------------------------------------------------------------- fechas

test("la fecha y la hora de Lima salen del instante, y el plazo de conservación también", async () => {
	const f = await registra({ registrada_en: "2026-11-25T03:30:09.500Z" });
	assert.equal(f.fecha_registro, "2026-11-24");
	assert.equal(f.hora_registro, "22:30:09");
	assert.equal(f.conservar_hasta, "2028-11-24");
	assert.equal(f.fecha_registro, fechaLima(new Date("2026-11-25T03:30:09.500Z")));
	// 29 de febrero: dos años despues no existe, y se conserva un dia mas, no uno menos.
	const bisiesto = await registra({ registrada_en: "2028-02-29T15:00:00.000Z" });
	assert.equal(bisiesto.conservar_hasta, "2030-03-01");
});

test("una fecha que no es real, o con otro formato, no entra", async () => {
	for (const malo of ["2026-11-24", "2026-11-24T22:15:03Z", "2026-02-30T10:00:00.000Z", "2026-11-24 22:15:03.123", "2461369.5"]) {
		await rechaza(sentencia({ ...hoja(), registrada_en: malo }).all(), CHECK, `registrada_en ${malo}`);
	}
	// Lo que SQLite no sabe leer como fecha deja sin valor la fecha calculada, y «now»
	// no es determinista: se rechazan antes de llegar al CHECK.
	for (const malo of ["hoy", "", "now"]) {
		await rechaza(sentencia({ ...hoja(), registrada_en: malo }).all(), SIN_FECHA, `registrada_en ${malo}`);
	}
	for (const malo of ["2026-12-32", "16/12/2026", "2026-12-16T00:00:00.000Z", "now", ""]) {
		const motivo = malo === "now" ? SIN_FECHA : CHECK;
		await rechaza(registra({ fecha_limite: malo }), motivo, `fecha_limite ${malo}`);
		await rechaza(registra({ fecha_recordatorio: malo }), motivo, `fecha_recordatorio ${malo}`);
	}
});

test("los rangos del plazo admiten lo que calcula plazo.ts en todos los días que cubre", async () => {
	const dias = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
	const todos: { f: string; l: number; r: number }[] = [];
	for (let f = "2026-01-01"; f <= "2027-11-30"; f = masDias(f, 1)) todos.push({ f, l: dias(f, fechaLimite(f)), r: dias(f, fechaLimite(f, 10)) });
	assert.equal(todos.length, 699);
	// Los extremos se registran de verdad: una hoja legítima que la base rechazara es
	// un reclamo perdido, y eso no lo ve una comparación de números.
	const extremos = [
		todos.reduce((a, b) => (b.l < a.l ? b : a)), todos.reduce((a, b) => (b.l > a.l ? b : a)),
		todos.reduce((a, b) => (b.r < a.r ? b : a)), todos.reduce((a, b) => (b.r > a.r ? b : a)),
	];
	assert.deepEqual([extremos[0].l, extremos[2].r], [19, 12], "los pisos son los de un domingo sin feriados");
	for (const { f } of extremos) {
		const h = await registra({ registrada_en: `${f}T17:00:00.000Z`, fecha_recordatorio: fechaLimite(f, 10), fecha_limite: fechaLimite(f) });
		assert.deepEqual([h.fecha_registro, h.fecha_limite], [f, fechaLimite(f)]);
	}
	// El techo tiene que admitir holgura sobre el peor caso de hoy: un feriado nuevo lo alarga.
	assert.ok(extremos[1].l + 10 <= 45 && extremos[3].r + 10 <= 38, `${extremos[1].l} y ${extremos[3].r}`);
	await registra({ fecha_recordatorio: masDias("2026-11-24", 38), fecha_limite: masDias("2026-11-24", 45) });
	await rechaza(registra({ fecha_limite: masDias("2026-11-24", 18) }), CHECK, "límite demasiado pronto");
	await rechaza(registra({ fecha_limite: masDias("2026-11-24", 46) }), CHECK, "límite demasiado tarde");
	await rechaza(registra({ fecha_recordatorio: masDias("2026-11-24", 11) }), CHECK, "recordatorio demasiado pronto");
	await rechaza(registra({ fecha_recordatorio: "2026-12-16", fecha_limite: "2026-12-16" }), CHECK, "recordatorio el día del límite");
});

// ---------------------------------------------------------------- los campos

test("los campos obligatorios no admiten nulo ni vacío, y los opcionales admiten nulo y no vacío", async () => {
	for (const c of ["nombre", "domicilio", "bien", "bien_nombre", "detalle", "pedido"]) {
		await rechaza(registra({ [c]: null }), /NOT NULL constraint failed/, `${c} nulo`);
		await rechaza(registra({ [c]: "" }), CHECK, `${c} vacío`);
	}
	for (const c of ["tipo_documento", "numero_documento", "bien_tipo", "tipo", "declaracion", "registrada_en", "fecha_limite", "fecha_recordatorio"]) {
		await rechaza(sentencia({ ...hoja(), [c]: null }).all(), /NOT NULL constraint failed/, `${c} nulo`);
	}
	for (const c of ["telefono", "email", "apoderado", "descripcion", "ip"]) {
		assert.equal((await registra({ [c]: null }))[c], null);
		await rechaza(registra({ [c]: "" }), CHECK, `${c} vacío`);
	}
	assert.equal((await registra({ monto_centimos: null })).monto_centimos, null);
});

test("el documento, la declaración, el monto y la IP llevan su forma", async () => {
	for (const n of ["0000000", "000000000", "0000000A", " 0000000"]) await rechaza(registra({ numero_documento: n }), CHECK, `DNI ${n}`);
	for (const n of ["00000", "0000000000000", "abc123", "AB 123", "AB-1234"]) await rechaza(registra({ tipo_documento: "CE", numero_documento: n }), CHECK, `CE ${n}`);
	assert.equal((await registra({ tipo_documento: "CE", numero_documento: "AB0000" })).numero_documento, "AB0000");
	await rechaza(registra({ tipo_documento: "RUC" }), CHECK, "otro documento");
	await rechaza(registra({ declaracion: 0 }), CHECK, "sin declaración");
	for (const m of [-1, 100000000000]) await rechaza(registra({ monto_centimos: m }), CHECK, `monto ${m}`);
	await rechaza(registra({ monto_centimos: 1.5 }), /cannot store REAL value in INTEGER column/, "monto con decimales");
	assert.equal((await registra({ monto_centimos: 99999999999 })).monto_centimos, 99999999999);
	for (const ip of ["1", "<script>", "192.0.2.1 ", "x".repeat(46)]) await rechaza(registra({ ip }), CHECK, `ip ${ip}`);
	assert.equal((await registra({ ip: "2001:db8::ffff:192.0.2.255" })).ip, "2001:db8::ffff:192.0.2.255");
});

test("los límites de la base son los de la validación, ni uno más ni uno menos", async () => {
	const maximos: Record<string, number> = { nombre: LIMITES.nombre, domicilio: LIMITES.domicilio, telefono: LIMITES.telefono, email: LIMITES.email, apoderado: LIMITES.apoderado, descripcion: LIMITES.descripcion, detalle: LIMITES.detalle, pedido: LIMITES.pedido };
	for (const [c, n] of Object.entries(maximos)) {
		assert.equal(String((await registra({ [c]: "ñ".repeat(n) }))[c]).length, n, c);
		await rechaza(registra({ [c]: "ñ".repeat(n + 1) }), CHECK, `${c} con ${n + 1}`);
	}
	assert.equal((await registra({ tipo_documento: "CE", numero_documento: "A".repeat(LIMITES.numero_documento) })).tipo_documento, "CE");
});

test("todo lo que la validación acepta en lo opcional cabe en la base", async () => {
	const base = { nombre: "PRUEBA INVENTADA", tipo_documento: "DNI", numero_documento: "00000000", domicilio: "Inventado", bien: "otro-servicio", tipo: "queja", detalle: "Inventado", pedido: "Inventado", declaracion: "si" };
	const bienes = new Set(["otro-servicio"]);
	for (const [c, v] of [["telefono", "000000"], ["telefono", "+51 (01) 000-0000"], ["email", "a@b.co"], ["monto", "999999999.99"], ["monto", "0"]] as const) {
		const r = validarHoja({ ...base, [c]: v }, bienes);
		assert.ok(r.ok, `${c} ${v}`);
		if (c === "monto") assert.equal((await registra({ monto_centimos: Math.round(Number(r.hoja.monto) * 100) })).declaracion, 1);
		else assert.equal((await registra({ [c]: r.hoja[c] }))[c], v);
	}
});

test("todo bien del registro de secciones, activo o no, cabe en la hoja", async () => {
	const bienes = [...SECCIONES.flatMap((s) => s.bienes), ...BIENES_OTROS];
	assert.equal(bienes.length, 12);
	for (const b of bienes) assert.equal((await registra({ bien: b.id, bien_nombre: b.nombre, bien_tipo: b.tipo })).bien, b.id);
	await rechaza(registra({ bien: "Con Mayúsculas" }), CHECK);
	await rechaza(registra({ bien_tipo: "otro" }), CHECK);
});

// ---------------------------------------------------------------- lo registrado no cambia

const RECTIFICABLES = ["nombre", "tipo_documento", "numero_documento", "domicilio", "telefono", "email", "apoderado"];
const POSTERIORES = ["observaciones", "fecha_respuesta", "avisada_en", "recordada_en", "rectificada_en", "retenida_desde"];
const CALCULADAS = ["numero", "fecha_registro", "hora_registro", "conservar_hasta"];

test("lo registrado no se modifica: cada columna está en una lista, y ninguna queda suelta", async () => {
	const f = await registra();
	const columnas = Object.keys(f);
	const fijas = columnas.filter((c) => ![...RECTIFICABLES, ...POSTERIORES, ...CALCULADAS].includes(c));
	assert.deepEqual(fijas, ["id", "anio", "correlativo", "registrada_en", "fecha_recordatorio", "fecha_limite", "bien", "bien_nombre", "bien_tipo", "monto_centimos", "descripcion", "tipo", "detalle", "pedido", "declaracion", "ip"]);
	for (const c of fijas) await rechaza(ejecuta(`UPDATE hojas SET ${c} = ${c} WHERE id = ?`, f.id), "una hoja registrada no se modifica", c);
	for (const c of CALCULADAS) await rechaza(ejecuta(`UPDATE hojas SET ${c} = 'x' WHERE id = ?`, f.id), /generated column/i, c);
	for (const c of RECTIFICABLES) await rechaza(ejecuta(`UPDATE hojas SET ${c} = ${c} WHERE id = ?`, f.id), "una rectificacion lleva su fecha", c);
	assert.deepEqual((await consulta("SELECT * FROM hojas WHERE id = ?", f.id))[0], f);
});

test("una rectificación entra con su fecha, y cada una con la suya", async () => {
	const f = await registra();
	const primera = "2026-11-30T15:00:00.000Z", segunda = "2026-12-01T15:00:00.000Z";
	await ejecuta("UPDATE hojas SET email = ?, rectificada_en = ? WHERE id = ?", "otra@ejemplo.invalid", primera, f.id);
	await rechaza(ejecuta("UPDATE hojas SET domicilio = 'Otro inventado' WHERE id = ?", f.id), "una rectificacion lleva su fecha", "sin fecha nueva");
	await rechaza(ejecuta("UPDATE hojas SET domicilio = 'Otro inventado', rectificada_en = ? WHERE id = ?", primera, f.id), "una rectificacion lleva su fecha", "con la misma fecha");
	await ejecuta("UPDATE hojas SET domicilio = 'Otro inventado', rectificada_en = ? WHERE id = ?", segunda, f.id);
	await rechaza(ejecuta("UPDATE hojas SET numero_documento = '0', rectificada_en = '2026-12-02T15:00:00.000Z' WHERE id = ?", f.id), CHECK, "un documento sin forma");
	const g = (await consulta("SELECT * FROM hojas WHERE id = ?", f.id))[0];
	assert.deepEqual([g.email, g.domicilio, g.rectificada_en], ["otra@ejemplo.invalid", "Otro inventado", segunda]);
});

test("una hoja nace sin respuesta ni avisos, y un REPLACE no la pisa", async () => {
	const iso = "2026-11-25T15:00:00.000Z";
	for (const c of ["observaciones", "fecha_respuesta", "avisada_en", "recordada_en", "rectificada_en"]) {
		await rechaza(registra({ [c]: c === "fecha_respuesta" ? "2026-11-30" : c === "observaciones" ? "Inventada" : iso }), "una hoja nace sin respuesta ni avisos", c);
	}
	const f = await registra();
	await rechaza(sentencia(hoja({ id: f.id, detalle: "Otro inventado" }), "REPLACE").all(), "una hoja no se reemplaza");
	await rechaza(sentencia(hoja({ correlativo: f.correlativo, detalle: "Otro inventado" }), "REPLACE").all(), "el numero de una hoja es el siguiente de su año");
	assert.equal((await consulta("SELECT detalle FROM hojas WHERE id = ?", f.id))[0].detalle, "Detalle inventado");
});

test("la respuesta se escribe después, con su texto, y no antes del registro", async () => {
	const f = await registra();
	await rechaza(ejecuta("UPDATE hojas SET fecha_respuesta = '2026-12-01' WHERE id = ?", f.id), CHECK, "fecha sin texto");
	await rechaza(ejecuta("UPDATE hojas SET observaciones = 'Inventada', fecha_respuesta = '2026-11-23' WHERE id = ?", f.id), CHECK, "antes del registro");
	await rechaza(ejecuta("UPDATE hojas SET observaciones = 'Inventada', fecha_respuesta = '01/12/2026' WHERE id = ?", f.id), CHECK, "otro formato");
	await ejecuta("UPDATE hojas SET observaciones = 'Inventada', fecha_respuesta = '2026-12-01' WHERE id = ?", f.id);
	assert.equal((await consulta("SELECT fecha_respuesta FROM hojas WHERE id = ?", f.id))[0].fecha_respuesta, "2026-12-01");
});

// ---------------------------------------------------------------- los avisos

const CUATRO = ["numero", "tipo", "fecha_registro", "fecha_limite"];

test("las vistas del aviso dan los cuatro datos permitidos y ninguno más", async () => {
	const f = await registra({ registrada_en: "2025-03-03T15:00:00.000Z" });
	for (const vista of ["hojas_por_avisar", "hojas_por_recordar"]) {
		const fila = (await consulta(`SELECT * FROM ${vista} WHERE numero = ?`, f.numero))[0];
		assert.deepEqual(Object.keys(fila), CUATRO, vista);
		assert.deepEqual(fila, { numero: f.numero, tipo: "reclamo", fecha_registro: "2025-03-03", fecha_limite: f.fecha_limite });
	}
});

test("una hoja sale de los avisos al marcarla, y la marca no se mueve ni se quita", async () => {
	const f = await registra();
	const esta = async () => (await consulta("SELECT numero FROM hojas_por_avisar WHERE numero = ?", f.numero)).length;
	assert.equal(await esta(), 1);
	const iso = "2026-11-25T15:00:00.000Z";
	for (const c of ["avisada_en", "recordada_en"]) {
		await rechaza(ejecuta(`UPDATE hojas SET ${c} = 'ayer' WHERE numero = ?`, f.numero), CHECK, c);
		await ejecuta(`UPDATE hojas SET ${c} = ? WHERE numero = ?`, iso, f.numero);
		await rechaza(ejecuta(`UPDATE hojas SET ${c} = NULL WHERE numero = ?`, f.numero), "un aviso se marca una vez", c);
		await rechaza(ejecuta(`UPDATE hojas SET ${c} = '2026-11-26T15:00:00.000Z' WHERE numero = ?`, f.numero), "un aviso se marca una vez", c);
	}
	assert.equal(await esta(), 0);
});

test("el recordatorio sale desde su día, y no si ya se respondió o se recordó", async () => {
	const [{ hoy }] = await consulta("SELECT date('now', '-5 hours') AS hoy");
	const conRecordatorio = async (dia: string, hace: number) => registra({ registrada_en: `${masDias(String(hoy), -hace)}T15:00:00.000Z`, fecha_recordatorio: dia, fecha_limite: masDias(dia, 7) });
	const enLista = async (n: Valor) => (await consulta("SELECT numero FROM hojas_por_recordar WHERE numero = ?", n)).length;
	const manana = await conRecordatorio(masDias(String(hoy), 1), 13);
	const deHoy = await conRecordatorio(String(hoy), 14);
	const deAyer = await conRecordatorio(masDias(String(hoy), -1), 15);
	const respondida = await conRecordatorio(masDias(String(hoy), -1), 15);
	assert.deepEqual([await enLista(manana.numero), await enLista(deHoy.numero), await enLista(deAyer.numero), await enLista(respondida.numero)], [0, 1, 1, 1]);
	await ejecuta("UPDATE hojas SET observaciones = 'Inventada', fecha_respuesta = ? WHERE numero = ?", hoy, respondida.numero);
	await ejecuta("UPDATE hojas SET recordada_en = '2026-11-25T15:00:00.000Z' WHERE numero = ?", deAyer.numero);
	assert.deepEqual([await enLista(deHoy.numero), await enLista(deAyer.numero), await enLista(respondida.numero)], [1, 0, 0]);
});

// ---------------------------------------------------------------- la conservacion

test("una hoja se conserva dos años enteros, y solo después se puede eliminar", async () => {
	const [{ hace, uno }] = await consulta("SELECT date('now', '-5 hours', '-2 years') AS hace, date('now', '-5 hours', '-2 years', '-1 day') AS uno");
	const reciente = await registra();
	const justo = await registra({ registrada_en: `${hace}T17:00:00.000Z` });
	const vencida = await registra({ registrada_en: `${uno}T17:00:00.000Z` });
	const motivo = "una hoja se conserva al menos dos años";
	const vista = (await consulta("SELECT * FROM hojas_vencidas")).map((f) => f.numero);
	assert.ok(vista.includes(vencida.numero) && !vista.includes(justo.numero) && !vista.includes(reciente.numero));
	await rechaza(ejecuta("DELETE FROM hojas WHERE numero = ?", reciente.numero), motivo, "reciente");
	await rechaza(ejecuta("DELETE FROM hojas WHERE numero = ?", justo.numero), motivo, "el último día");
	await rechaza(ejecuta("DELETE FROM hojas"), motivo, "todas");
	const antes = await cuenta();
	// La orden propuesta: solo las vencidas que se respondieron y nadie retuvo.
	const BORRAR = "DELETE FROM hojas WHERE numero IN (SELECT numero FROM hojas_vencidas WHERE respondida = 1 AND retenida_desde IS NULL)";
	await ejecuta(BORRAR);
	assert.equal(await cuenta(), antes, "una vencida sin respuesta no se borra sola");
	await ejecuta("UPDATE hojas SET observaciones = 'Inventada', fecha_respuesta = ? WHERE numero = ?", uno, vencida.numero);
	await ejecuta(BORRAR);
	assert.equal(await cuenta(), antes - 1);
	assert.equal((await consulta("SELECT count(*) AS n FROM hojas WHERE numero = ?", vencida.numero))[0].n, 0);
});

test("una hoja retenida no se elimina aunque haya vencido, y al quitar la marca sí", async () => {
	const [{ hoy, uno }] = await consulta("SELECT date('now', '-5 hours') AS hoy, date('now', '-5 hours', '-2 years', '-1 day') AS uno");
	const motivo = "una hoja retenida no se elimina";
	const retenida = await registra({ registrada_en: `${uno}T17:00:00.000Z` });
	const libre = await registra({ registrada_en: `${uno}T17:00:00.000Z` });
	assert.equal(retenida.retenida_desde, null, "nace sin marca");
	for (const f of [retenida, libre]) await ejecuta("UPDATE hojas SET observaciones = 'Inventada', fecha_respuesta = ? WHERE numero = ?", uno, f.numero);

	const MARCAR = "UPDATE hojas SET retenida_desde = date('now', '-5 hours') WHERE numero = ? RETURNING numero, retenida_desde";
	assert.deepEqual(await consulta(MARCAR, retenida.numero), [{ numero: retenida.numero, retenida_desde: hoy }]);
	const vista = async () => (await consulta("SELECT * FROM hojas_vencidas WHERE numero IN (?, ?) ORDER BY numero", retenida.numero, libre.numero));
	assert.deepEqual(await vista(), [
		{ numero: retenida.numero, conservar_hasta: retenida.conservar_hasta, respondida: 1, retenida_desde: hoy },
		{ numero: libre.numero, conservar_hasta: libre.conservar_hasta, respondida: 1, retenida_desde: null },
	]);

	// Ni nombrandola, ni con la orden que olvida la marca: se rechaza entera y no borra la otra.
	await rechaza(ejecuta("DELETE FROM hojas WHERE numero = ?", retenida.numero), motivo, "por su número");
	await rechaza(ejecuta("DELETE FROM hojas WHERE numero IN (SELECT numero FROM hojas_vencidas WHERE respondida = 1)"), motivo, "sin mirar la marca");
	assert.equal((await vista()).length, 2);

	const BORRAR = "DELETE FROM hojas WHERE numero IN (SELECT numero FROM hojas_vencidas WHERE respondida = 1 AND retenida_desde IS NULL)";
	await ejecuta(BORRAR);
	assert.deepEqual((await vista()).map((f) => f.numero), [retenida.numero]);
	assert.deepEqual(await consulta("UPDATE hojas SET retenida_desde = NULL WHERE numero = ? RETURNING retenida_desde", retenida.numero), [{ retenida_desde: null }]);
	await ejecuta(BORRAR);
	assert.deepEqual(await vista(), []);
});

test("las vencidas que Katsumi decide a mano son las que nadie respondió ni retuvo, con los cuatro datos", async () => {
	const [{ hoy, uno }] = await consulta("SELECT date('now', '-5 hours') AS hoy, date('now', '-5 hours', '-2 years', '-1 day') AS uno");
	const vencida = () => registra({ registrada_en: `${uno}T17:00:00.000Z` });
	const [sin, retenida, respondida] = [await vencida(), await vencida(), await vencida()];
	await ejecuta("UPDATE hojas SET retenida_desde = ? WHERE numero = ?", hoy, retenida.numero);
	await ejecuta("UPDATE hojas SET observaciones = 'Inventada', fecha_respuesta = ? WHERE numero = ?", uno, respondida.numero);
	// La consulta del script de aviso, tal cual.
	const POR_DECIDIR = "SELECT numero, tipo, fecha_registro, fecha_limite FROM hojas WHERE numero IN (SELECT numero FROM hojas_vencidas WHERE respondida = 0 AND retenida_desde IS NULL) ORDER BY fecha_registro, numero";
	const filas = (await consulta(POR_DECIDIR)).filter((f) => [sin.numero, retenida.numero, respondida.numero].includes(f.numero));
	assert.deepEqual(filas, [{ numero: sin.numero, tipo: "reclamo", fecha_registro: uno, fecha_limite: sin.fecha_limite }]);
	// Retenerla la saca de la lista; borrarla a mano, también.
	await ejecuta("UPDATE hojas SET retenida_desde = ? WHERE numero = ?", hoy, sin.numero);
	assert.equal((await consulta(POR_DECIDIR)).some((f) => f.numero === sin.numero), false);
	await ejecuta("UPDATE hojas SET retenida_desde = NULL WHERE numero = ?", sin.numero);
	assert.deepEqual(await consulta("DELETE FROM hojas WHERE numero = ? RETURNING numero", sin.numero), [{ numero: sin.numero }]);
});

test("la marca de retención es una fecha, y no anterior a la hoja", async () => {
	const f = await registra();
	for (const malo of ["", "si", "now", "24/11/2026", "2026-11-31", "2026-11-25T15:00:00.000Z"]) {
		await rechaza(ejecuta("UPDATE hojas SET retenida_desde = ? WHERE id = ?", malo, f.id), malo === "now" ? SIN_FECHA : CHECK, `«${malo}»`);
	}
	await rechaza(ejecuta("UPDATE hojas SET retenida_desde = '2026-11-23' WHERE id = ?", f.id), CHECK, "antes del registro");
	await ejecuta("UPDATE hojas SET retenida_desde = '2026-11-24' WHERE id = ?", f.id);
	// De noche, el día de Lima no es el de UTC: la marca del mismo día entra.
	const noche = await registra({ registrada_en: "2026-11-25T03:30:00.000Z" });
	await ejecuta("UPDATE hojas SET retenida_desde = '2026-11-24' WHERE id = ?", noche.id);
	// Retenida o no, dentro de sus dos años sigue mandando el plazo.
	await ejecuta("UPDATE hojas SET retenida_desde = NULL WHERE id = ?", f.id);
	await rechaza(ejecuta("DELETE FROM hojas WHERE id = ?", f.id), "una hoja se conserva al menos dos años");
});

test("un número eliminado no se vuelve a dar", async () => {
	const f = await registra({ registrada_en: "2019-05-06T15:00:00.000Z" });
	assert.equal(f.numero, "00001-2019");
	await ejecuta("DELETE FROM hojas WHERE numero = ?", f.numero);
	assert.equal((await registra({ registrada_en: "2019-05-06T15:00:00.000Z" })).numero, "00002-2019");
});
