/**
 * Pruebas del script de aviso de la PC (`aviso-reclamos.ps1`), entero y EN LOCAL: una D1
 * desechable, un Telegram falso en 127.0.0.1 y, para los fallos, un wrangler falso.
 *
 *     $env:AVISO_RECLAMOS = 'C:\ruta\aviso-reclamos.ps1'
 *     node --test apps/landing/test/aviso-reclamos.test.ts
 *
 * EJECUTAN EL SCRIPT, Y ESO LO DECIDE QUIEN LAS CORRE: sin AVISO_RECLAMOS se saltan y lo
 * dicen, tambien cuando se corre la carpeta entera. Las corre Katsumi: el control de
 * permisos de Claude Code no lo autoriza (2026-11-25). El script no vive en este
 * repositorio, que es publico.
 *
 * Los datos del reclamante son inventados y llevan una marca unica. La prueba central es
 * buscarla despues en todo lo que el script pudo tocar.
 */
import { after, before, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { APP, BASE, wranglerLocal } from "./base-local.ts";

const SCRIPT = process.env.AVISO_RECLAMOS ?? "";
const FALTA = process.platform !== "win32" ? "solo Windows" : !SCRIPT ? "falta AVISO_RECLAMOS" : existsSync(SCRIPT) ? false : `no está ${SCRIPT}`;
const prueba = (nombre: string, f: () => Promise<void>) => test(nombre, { skip: FALTA, timeout: 180_000 }, f);

const MARCA = "ZZDATODELRECLAMANTEZZ";
const CARPETA = mkdtempSync(join(tmpdir(), "ar-"));
const PLANTILLA = join(CARPETA, "plantilla");
let dir = "";
let cuenta = 0;

// ---------------------------------------------------------------- Telegram falso

interface Recibido {
	ruta: string;
	texto: string;
	chat: string;
	campos: string[];
}
let recibidos: Recibido[] = [];
let estadoTelegram = 200;
const servidor = http.createServer((req, res) => {
	let cuerpo = "";
	req.setEncoding("utf8");
	req.on("data", (d: string) => (cuerpo += d));
	req.on("end", () => {
		const p = new URLSearchParams(cuerpo);
		recibidos.push({ ruta: `${req.method} ${req.url}`, texto: p.get("text") ?? "", chat: p.get("chat_id") ?? "", campos: [...p.keys()].sort() });
		res.writeHead(estadoTelegram, { "Content-Type": "application/json" });
		res.end(JSON.stringify({ ok: estadoTelegram === 200 }));
	});
});
const telegram = () => `http://127.0.0.1:${(servidor.address() as AddressInfo).port}`;

before(async () => {
	if (FALTA) return;
	await new Promise<void>((ok) => servidor.listen(0, "127.0.0.1", ok));
	mkdirSync(join(PLANTILLA, "d1"), { recursive: true });
	wranglerLocal(join(PLANTILLA, "d1"), "d1", "migrations", "apply", BASE);
});

after(() => {
	servidor.close();
	rmSync(CARPETA, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});

beforeEach(() => {
	if (FALTA) return;
	// Cada prueba, con su carpeta y su copia de la base recién migrada.
	dir = join(CARPETA, `c${++cuenta}`);
	spawnSync("robocopy", [PLANTILLA, dir, "/E", "/NFL", "/NDL", "/NJH", "/NJS"]);
	recibidos = [];
	estadoTelegram = 200;
});

// ---------------------------------------------------------------- utilidades

interface Corrida {
	codigo: number | null;
	salida: string;
}

/**
 * El script corre sin credenciales: ni el token de Telegram ni el acceso de wrangler, cuyo
 * perfil apunta a una carpeta vacia. Aunque una guarda fallara, no habria con que tocar
 * nada remoto.
 */
const PERFIL = join(CARPETA, "perfil");
const SIN_CREDENCIALES: Record<string, string | undefined> = {
	...Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(CLOUDFLARE_|CF_)/i.test(k))),
	TOGUCHI_TELEGRAM_TOKEN: "TOKENREAL",
	TOGUCHI_TELEGRAM_CHAT_ID: "99",
	APPDATA: PERFIL,
	HOME: PERFIL,
	XDG_CONFIG_HOME: PERFIL,
	USERPROFILE: PERFIL,
};
mkdirSync(PERFIL);

function corre(...args: string[]): Promise<Corrida> {
	return correEn({}, "-Local", dir, "-TelegramLocal", telegram(), ...args);
}

function correEn(env: Record<string, string>, ...args: string[]): Promise<Corrida> {
	return new Promise((ok, mal) => {
		const p = spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", SCRIPT, ...args], {
			env: { ...SIN_CREDENCIALES, ...env },
		});
		let salida = "";
		for (const s of [p.stdout, p.stderr]) s.on("data", (d: Buffer) => (salida += d.toString("utf8")));
		p.on("error", mal);
		p.on("close", (codigo) => ok({ codigo, salida }));
	});
}

function conBase<T>(f: (db: DatabaseSync) => T): T {
	const d = join(dir, "d1", "v3", "d1", "miniflare-D1DatabaseObject");
	const archivo = readdirSync(d).find((n) => n.endsWith(".sqlite") && n !== "metadata.sqlite");
	assert.ok(archivo, "la base local existe");
	const db = new DatabaseSync(join(d, archivo));
	try {
		return f(db);
	} finally {
		db.close();
	}
}

const dia = (n: number) => new Date(Date.now() - 5 * 3_600_000 + n * 86_400_000).toISOString().slice(0, 10);

/** Una hoja inventada, registrada hace tantos días. Devuelve su número. */
function hoja(hace = 0, cambios: Record<string, string | number | null> = {}): string {
	const fecha = dia(-hace);
	const anio = Number(fecha.slice(0, 4));
	const c: Record<string, string | number | null> = {
		anio,
		registrada_en: `${fecha}T17:00:00.000Z`,
		fecha_recordatorio: dia(-hace + 14),
		fecha_limite: dia(-hace + 21),
		nombre: MARCA, tipo_documento: "DNI", numero_documento: "00000000", domicilio: MARCA, telefono: MARCA.slice(0, 20),
		email: `${MARCA}@ejemplo.invalid`, apoderado: MARCA, bien: "otro-servicio", bien_nombre: "Otro servicio", bien_tipo: "servicio",
		monto_centimos: 12345, descripcion: MARCA, tipo: "reclamo", detalle: MARCA, pedido: MARCA, declaracion: 1, ip: "192.0.2.77",
		...cambios,
	};
	const k = Object.keys(c);
	return conBase((db) => {
		const f = db
			.prepare(`INSERT INTO hojas (${k.join(", ")}, correlativo) SELECT ${k.map(() => "?").join(", ")}, COALESCE((SELECT ultimo FROM correlativos WHERE anio = ${anio}), 0) + 1 RETURNING numero`)
			.get(...k.map((x) => c[x])) as { numero: string };
		return f.numero;
	});
}

const ejecuta = (sql: string, ...v: (string | number | null)[]) => conBase((db) => void db.prepare(sql).run(...v));
const lee = (sql: string, ...v: (string | number | null)[]) => conBase((db) => db.prepare(sql).all(...v).map((f) => ({ ...f })) as Record<string, string | number | null>[]);
const responde = (n: string) => ejecuta("UPDATE hojas SET observaciones = 'Inventada', fecha_respuesta = fecha_registro WHERE numero = ?", n);
const registro = () => (existsSync(join(dir, "_aviso_reclamos.log")) ? readFileSync(join(dir, "_aviso_reclamos.log"), "utf8") : "");
const escritorio = () => (existsSync(join(dir, "escritorio.txt")) ? readFileSync(join(dir, "escritorio.txt"), "utf8").replace(/^\uFEFF/, "").trim().split(/\r?\n/) : []);
const dma = (f: string) => f.split("-").reverse().join("/");

/** Un wrangler falso: responde lo que diga el plan, en orden, y anota con qué se le llamó. */
function falso(plan: { salida?: string; error?: string; codigo?: number; espera?: number }[]): string {
	const ruta = join(dir, "falso.mjs");
	writeFileSync(join(dir, "plan.json"), JSON.stringify(plan));
	writeFileSync(
		ruta,
		`import { readFileSync, writeFileSync, appendFileSync, existsSync } from "node:fs";
const d = ${JSON.stringify(dir)};
const plan = JSON.parse(readFileSync(d + "/plan.json", "utf8"));
const n = existsSync(d + "/veces") ? Number(readFileSync(d + "/veces", "utf8")) : 0;
writeFileSync(d + "/veces", String(n + 1));
appendFileSync(d + "/llamadas.jsonl", JSON.stringify(process.argv.slice(2)) + "\\n");
const r = plan[Math.min(n, plan.length - 1)];
if (r.espera) await new Promise((x) => setTimeout(x, r.espera));
process.stdout.write(r.salida ?? "");
process.stderr.write(r.error ?? "");
process.exitCode = r.codigo ?? 0;
`,
	);
	return ruta;
}
const llamadas = () => readFileSync(join(dir, "llamadas.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l) as string[]);
const json = (...listas: unknown[][]) => JSON.stringify(listas.map((results) => ({ results, success: true, meta: { duration: 1 } })));
const fila = (numero = "00001-2026") => ({ numero, tipo: "reclamo", fecha_registro: "2026-11-25", fecha_limite: "2026-12-18" });

/** Todos los archivos de una carpeta, hasta el fondo. */
function archivos(d: string): string[] {
	if (!existsSync(d)) return [];
	return readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? archivos(join(d, e.name)) : [join(d, e.name)]));
}

// ---------------------------------------------------------------- los avisos

prueba("sin hojas no avisa nada, y lo anota", async () => {
	const r = await corre();
	assert.deepEqual([r.codigo, recibidos.length, escritorio().length], [0, 0, 0]);
	assert.match(r.salida, /OK: 0 nueva\(s\), 0 sin respuesta, 0 vencida\(s\) sin respuesta, 0 por eliminar/);
	assert.match(registro(), /\| OK: 0 nueva/);
});

prueba("una hoja nueva se avisa con sus cuatro datos, se marca en la D1 y no se repite", async () => {
	const n = hoja();
	const r = await corre();
	assert.equal(r.codigo, 0, r.salida);
	assert.deepEqual(recibidos, [
		{
			ruta: "POST /botPRUEBA/sendMessage",
			chat: "1",
			campos: ["chat_id", "text"],
			texto: `[PRUEBA] TOGUCHI - Libro de Reclamaciones\nHOJA NUEVA\n\nN ${n} - reclamo\nRegistrada: ${dma(dia(0))}\nResponder hasta: ${dma(dia(21))}`,
		},
	]);
	const [f] = lee("SELECT avisada_en, recordada_en FROM hojas WHERE numero = ?", n);
	assert.match(String(f.avisada_en), /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
	assert.ok(Math.abs(Date.parse(String(f.avisada_en)) - Date.now()) < 120_000, "la marca está en UTC");
	assert.equal(f.recordada_en, null);
	recibidos = [];
	assert.equal((await corre()).codigo, 0);
	assert.equal(recibidos.length, 0, "la segunda corrida no repite");
});

prueba("tres hojas salen en un mensaje, y cuarenta y cinco en tres, sin perder ninguna", async () => {
	const tres = [hoja(), hoja(0, { tipo: "queja" }), hoja()];
	await corre();
	assert.equal(recibidos.length, 1);
	for (const n of tres) assert.equal(recibidos[0].texto.split(`N ${n} - `).length, 2, n);
	assert.match(recibidos[0].texto, /N 00002-\d{4} - queja/);
	recibidos = [];
	const muchas = Array.from({ length: 45 }, () => hoja());
	const r = await corre();
	assert.equal(r.codigo, 0, r.salida);
	assert.equal(recibidos.length, 3);
	const todo = recibidos.map((m) => m.texto).join("\n");
	for (const n of muchas) assert.equal(todo.split(`N ${n} - `).length, 2, n);
	for (const m of recibidos) assert.ok(m.texto.length < 4096, "cabe en un mensaje de Telegram");
	assert.equal(lee("SELECT count(*) AS n FROM hojas WHERE avisada_en IS NULL")[0].n, 0);
});

prueba("el recordatorio sale una vez, si la hoja sigue sin respuesta", async () => {
	const tarde = hoja(16);
	const respondida = hoja(16);
	const reciente = hoja(2);
	responde(respondida);
	await corre();
	assert.deepEqual(recibidos.map((m) => m.texto.split("\n")[1]), ["HOJA NUEVA", "SIGUE SIN RESPUESTA"]);
	assert.ok(recibidos[1].texto.includes(tarde));
	for (const n of [respondida, reciente]) assert.equal(recibidos[1].texto.includes(n), false, n);
	recibidos = [];
	await corre();
	assert.equal(recibidos.length, 0);
});

prueba("una vencida sin respuesta se avisa cada siete días y no se borra; la retenida y la respondida, no", async () => {
	const vieja = 365 * 2 + 5;
	const sin = hoja(vieja);
	const retenida = hoja(vieja);
	const respondida = hoja(vieja);
	ejecuta("UPDATE hojas SET retenida_desde = fecha_registro WHERE numero = ?", retenida);
	responde(respondida);
	ejecuta("UPDATE hojas SET avisada_en = '2026-01-01T00:00:00.000Z', recordada_en = '2026-01-01T00:00:00.000Z'");
	assert.equal((await corre("-HoyLocal", "2026-11-25 08:00")).codigo, 0);
	assert.equal(recibidos.length, 2);
	assert.match(recibidos[0].texto, /VENCIDA SIN RESPUESTA: decide si se elimina o se retiene/);
	assert.deepEqual([recibidos[0].texto.includes(sin), recibidos[0].texto.includes(retenida), recibidos[0].texto.includes(respondida)], [true, false, false]);
	assert.match(recibidos[1].texto, /VENCIDAS Y RESPONDIDAS, POR ELIMINAR: 1/);
	for (const [hoy, esperados] of [["2026-11-25 08:30", 0], ["2026-12-02 07:59", 0], ["2026-12-02 08:00", 2]] as const) {
		recibidos = [];
		await corre("-HoyLocal", hoy);
		assert.equal(recibidos.length, esperados, hoy);
	}
	assert.equal(lee("SELECT count(*) AS n FROM hojas")[0].n, 3, "no se borró ninguna");
	// Al retenerla, deja de salir.
	ejecuta("UPDATE hojas SET retenida_desde = fecha_registro WHERE numero = ?", sin);
	recibidos = [];
	await corre("-HoyLocal", "2026-12-20 08:00");
	assert.deepEqual(recibidos.map((m) => m.texto.includes("VENCIDA SIN RESPUESTA")), [false]);
});

prueba("los feriados del año siguiente se recuerdan desde el 1 de noviembre, una vez por semana", async () => {
	const casos = [["2027-10-31 23:59", 0], ["2027-11-01 00:00", 1], ["2027-11-07 23:59", 0], ["2027-11-08 00:00", 1]] as const;
	for (const [hoy, n] of casos) {
		recibidos = [];
		assert.equal((await corre("-HoyLocal", hoy)).codigo, 0);
		assert.equal(recibidos.length, n, hoy);
		if (n) assert.equal(recibidos[0].texto, "[PRUEBA] TOGUCHI - Libro de Reclamaciones\nFALTAN LOS FERIADOS DE 2028\nCargarlos en plazo.ts antes del 13/12/2027. Sin ellos, ninguna hoja entra.");
	}
});

prueba("el ensayo muestra lo que saldría, y ni envía, ni marca, ni deja nada", async () => {
	const n = hoja(16);
	const r = await corre("-Ensayo");
	assert.equal(r.codigo, 0, r.salida);
	assert.match(r.salida, new RegExp(`HOJA NUEVA[\\s\\S]*N ${n} - reclamo[\\s\\S]*SIGUE SIN RESPUESTA`));
	assert.deepEqual([recibidos.length, registro(), existsSync(join(dir, "_aviso_reclamos.estado.json"))], [0, "", false]);
	assert.equal(lee("SELECT count(*) AS n FROM hojas WHERE avisada_en IS NOT NULL OR recordada_en IS NOT NULL")[0].n, 0);
});

// ---------------------------------------------------------------- nada del reclamante

prueba("ningún dato del reclamante queda en la PC ni sale de ella, en ninguno de los modos", async () => {
	const inicio = Date.now() - 1000;
	const n = hoja(16);
	const vieja = hoja(365 * 2 + 5);
	responde(vieja);
	let consola = "";
	for (const args of [["-Ensayo"], [], [], ["-Vencidas"], ["-BorrarVencidas", "-Cuantas", "1"], ["-HoyLocal", "2027-11-02 08:00"]]) {
		const r = await corre(...args);
		assert.equal(r.codigo, 0, r.salida);
		consola += r.salida;
	}
	assert.ok(recibidos.length >= 3 && recibidos.some((m) => m.texto.includes(n)));
	const prohibido = [MARCA, "00000000", "192.0.2.77", "12345", "Otro servicio", "otro-servicio"];
	const donde: [string, string][] = [["consola", consola], ["Telegram", JSON.stringify(recibidos)]];
	// Todo lo escrito por el script, salvo la propia base.
	for (const a of archivos(dir).filter((a) => !a.startsWith(join(dir, "d1")))) donde.push([a, readFileSync(a, "utf8")]);
	// Lo que wrangler deja en su perfil, con sus registros.
	for (const a of archivos(PERFIL)) donde.push([a, readFileSync(a, "latin1")]);
	// Y lo que haya aparecido mientras tanto en la aplicación y en el temporal.
	const nuevos = [...archivos(join(APP, ".wrangler")), ...readdirSync(tmpdir()).map((x) => join(tmpdir(), x)).filter((x) => x !== CARPETA)]
		.filter((x) => {
			try {
				const s = statSync(x);
				return s.isFile() && s.mtimeMs >= inicio && s.size < 5_000_000;
			} catch {
				return false;
			}
		});
	for (const a of nuevos) {
		try {
			donde.push([a, readFileSync(a, "latin1")]);
		} catch {
			// Otro proceso lo tiene abierto, o ya no está.
		}
	}
	for (const [sitio, texto] of donde) for (const p of prohibido.slice(0, sitio.startsWith(dir) || sitio === "consola" || sitio === "Telegram" ? 6 : 1)) assert.equal(texto.includes(p), false, `${p} en ${sitio}`);
	assert.ok(donde.some(([a]) => a.startsWith(PERFIL)), "el registro de wrangler está entre lo mirado");
	// La mitad positiva: la marca sí está en la base, y el buscador la habría visto.
	assert.equal(lee("SELECT nombre FROM hojas WHERE numero = ?", n)[0].nombre, MARCA);
});

prueba("si la base devolviera otra cosa que los cuatro datos, no se envía nada de ella", async () => {
	const buena = fila();
	const malas = [
		{ ...buena, nombre: MARCA },
		{ tipo: "reclamo", numero: "00001-2026", fecha_registro: "2026-11-25", fecha_limite: "2026-12-18" },
		{ ...buena, numero: "00001-2026'); DROP TABLE hojas; --" },
		{ ...buena, numero: MARCA },
		{ ...buena, tipo: MARCA },
		{ ...buena, fecha_registro: MARCA },
		{ ...buena, fecha_limite: `2026-12-18 ${MARCA}` },
		{ numero: buena.numero },
		null,
	];
	for (const [i, mala] of malas.entries()) {
		for (const lista of [0, 1, 2]) {
			rmSync(join(dir, "veces"), { force: true });
			rmSync(join(dir, "_aviso_reclamos.estado.json"), { force: true });
			recibidos = [];
			const listas: unknown[][] = [[buena], [], []];
			listas[lista] = [mala];
			const r = await corre("-WranglerLocal", falso([{ salida: json(...listas, [{ n: 0 }]) }]));
			assert.equal(r.codigo, 1, `${i}/${lista}: ${r.salida}`);
			assert.deepEqual(recibidos.map((m) => m.texto.split("\n")[0]), ["[PRUEBA] FALLO DEL AVISO DE RECLAMOS"], `${i}/${lista}`);
			assert.match(recibidos[0].texto, /La base responde algo inesperado/);
			assert.equal((r.salida + JSON.stringify(recibidos) + registro()).includes(MARCA), false);
			if (i > 0 && lista > 0) break; // Todas las formas en la primera lista, y una en las otras.
		}
	}
});

// ---------------------------------------------------------------- los fallos

const LOGIN = "X [ERROR] In a non-interactive environment, it's necessary to set a CLOUDFLARE_API_TOKEN environment variable for wrangler to work.";

prueba("cada fallo se reconoce y se dice por escritorio y por Telegram, sin copiar la salida", async () => {
	const casos: [string, Parameters<typeof falso>[0], RegExp, number][] = [
		["login", [{ error: `${LOGIN} ${MARCA}`, codigo: 1 }], /El acceso de wrangler no vale/, 1],
		["login", [{ error: `Authentication error [code: 10000] ${MARCA}`, codigo: 1 }], /El acceso de wrangler no vale/, 1],
		["base", [{ error: `Couldn't find a D1 DB with name or binding ${MARCA}`, codigo: 1 }], /No se encuentra la base libro-reclamaciones/, 1],
		["red", [{ error: `fetch failed ENOTFOUND ${MARCA}`, codigo: 1 }], /No hay red, o Cloudflare no responde/, 3],
		["consulta", [{ salida: `{"error":{"text":"${MARCA}"}}`, codigo: 1 }], /La consulta falla/, 3],
		["respuesta", [{ salida: `esto no es JSON ${MARCA}` }], /La base responde algo inesperado/, 1],
		["respuesta", [{ salida: "" }], /La base responde algo inesperado/, 1],
		["respuesta", [{ salida: json([]) }], /La base responde algo inesperado/, 1],
		["respuesta", [{ salida: JSON.stringify([{ results: [fila()], success: false }]) }], /La base responde algo inesperado/, 1],
		["respuesta", [{ salida: json([], [], [], [{ n: MARCA }]) }], /La base responde algo inesperado/, 1],
	];
	for (const [clase, plan, texto, intentos] of casos) {
		for (const f of ["veces", "llamadas.jsonl", "_aviso_reclamos.estado.json", "_aviso_reclamos.log", "escritorio.txt"]) rmSync(join(dir, f), { force: true });
		recibidos = [];
		const r = await corre("-WranglerLocal", falso(plan));
		assert.equal(r.codigo, 1, clase);
		assert.equal(llamadas().length, intentos, `${clase}: intentos`);
		assert.deepEqual(recibidos.length, 1, clase);
		assert.match(recibidos[0].texto, texto);
		assert.match(recibidos[0].texto, /^\[PRUEBA\] FALLO DEL AVISO DE RECLAMOS\n[\s\S]+\nMientras dure, un reclamo nuevo no se avisa\.$/);
		assert.equal(escritorio().length, 1, clase);
		assert.match(escritorio()[0], texto);
		assert.match(registro(), new RegExp(`\\| FALLO: ${clase} \\(linea \\d+\\)`));
		const dejado = archivos(dir).filter((a) => !a.startsWith(join(dir, "d1")) && !/plan\.json$/.test(a)).map((a) => readFileSync(a, "utf8")).join("\n");
		assert.equal((r.salida + JSON.stringify(recibidos) + dejado).includes(MARCA), false, clase);
	}
});

prueba("un fallo pasajero se reintenta, y si sale bien no avisa", async () => {
	const r = await corre("-WranglerLocal", falso([{ error: "fetch failed", codigo: 1 }, { error: "fetch failed", codigo: 1 }, { salida: json([], [], [], [{ n: 0 }]) }]));
	assert.deepEqual([r.codigo, recibidos.length, escritorio().length, llamadas().length], [0, 0, 0, 3]);
});

prueba("una consulta que no termina se corta, y no deja procesos", async () => {
	const t = Date.now();
	const r = await corre("-Segundos", "3", "-WranglerLocal", falso([{ espera: 60_000, salida: json([], [], [], [{ n: 0 }]) }]));
	assert.equal(r.codigo, 1);
	assert.ok(Date.now() - t < 30_000);
	assert.match(recibidos[0].texto, /La consulta no termina/);
	const quedan = spawnSync("powershell.exe", ["-NoProfile", "-Command", "(Get-CimInstance Win32_Process -Filter \"Name='node.exe'\").CommandLine"], { encoding: "utf8" }).stdout;
	assert.match(quedan, /node/, "la lista de procesos se pudo leer");
	assert.equal(quedan.includes(join(dir, "falso.mjs")), false);
});

prueba("el mismo fallo no se repite en seis horas, uno distinto sí, y al volver se dice", async () => {
	const mal = { error: LOGIN, codigo: 1 };
	const pasos: [string, Parameters<typeof falso>[0], number, RegExp | null][] = [
		["2026-11-25 08:00", [mal], 1, /El acceso de wrangler no vale/],
		["2026-11-25 08:20", [mal], 0, null],
		["2026-11-25 13:59", [mal], 0, null],
		["2026-11-25 14:00", [mal], 1, /El acceso de wrangler no vale/],
		["2026-11-25 14:20", [{ error: "Couldn't find a D1 DB", codigo: 1 }], 1, /No se encuentra la base/],
		["2026-11-25 14:40", [{ salida: json([], [], [], [{ n: 0 }]) }], 1, /^\[PRUEBA\] El aviso de reclamos vuelve a funcionar\.$/],
		["2026-11-25 15:00", [{ salida: json([], [], [], [{ n: 0 }]) }], 0, null],
	];
	for (const [hoy, plan, n, texto] of pasos) {
		recibidos = [];
		rmSync(join(dir, "veces"), { force: true });
		await corre("-HoyLocal", hoy, "-WranglerLocal", falso(plan));
		assert.equal(recibidos.length, n, hoy);
		if (texto) assert.match(recibidos[0].texto, texto);
	}
	assert.equal(escritorio().length, 3);
});

prueba("si Telegram falla, la hoja no se marca, lo dice el escritorio y sale en la corrida siguiente", async () => {
	const n = hoja();
	estadoTelegram = 500;
	const r = await corre();
	assert.equal(r.codigo, 1);
	assert.equal(recibidos.length, 1, "un intento, sin reintentos");
	assert.deepEqual(escritorio(), ["TOGUCHI - fallo del aviso de reclamos | Telegram no acepta el aviso. Hojas por avisar: 1."]);
	assert.equal(lee("SELECT avisada_en FROM hojas WHERE numero = ?", n)[0].avisada_en, null);
	assert.match(registro(), /Telegram no acepta el envio \(HTTP 500\)/);
	estadoTelegram = 200;
	recibidos = [];
	assert.equal((await corre()).codigo, 0);
	assert.deepEqual(recibidos.map((m) => m.texto.split("\n")[1] ?? m.texto), ["HOJA NUEVA", "[PRUEBA] El aviso de reclamos vuelve a funcionar."]);
	assert.notEqual(lee("SELECT avisada_en FROM hojas WHERE numero = ?", n)[0].avisada_en, null);
});

prueba("si la marca no queda, el aviso ya salió y se dice que puede repetirse", async () => {
	const bien = { salida: json([fila()], [], [], [{ n: 0 }]) };
	for (const [nombre, segunda] of [["la marca falla", { error: "consulta", codigo: 1 }], ["la marca no se puso", { salida: json([], [{ n: 1 }]) }]] as const) {
		for (const f of ["veces", "llamadas.jsonl", "_aviso_reclamos.estado.json"]) rmSync(join(dir, f), { force: true });
		recibidos = [];
		const r = await corre("-WranglerLocal", falso([bien, segunda]));
		assert.equal(r.codigo, 1, nombre);
		assert.equal(recibidos.length, 2, nombre);
		assert.match(recibidos[0].texto, /HOJA NUEVA/);
		assert.match(recibidos[1].texto, /El aviso sale, pero la marca no queda: puede repetirse/);
		const orden = llamadas()[1].at(-1) ?? "";
		assert.match(orden, /^UPDATE hojas SET avisada_en = '\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z' WHERE avisada_en IS NULL AND numero IN \('00001-2026'\); SELECT count\(\*\) AS n FROM hojas WHERE avisada_en IS NULL AND numero IN \('00001-2026'\)$/);
	}
});

prueba("dos corridas a la vez: una avisa y la otra se omite", async () => {
	hoja();
	const lento = falso([{ espera: 6000, salida: json([], [], [], [{ n: 0 }]) }]);
	const a = corre("-WranglerLocal", lento);
	await new Promise((ok) => setTimeout(ok, 3500));
	const b = await corre("-WranglerLocal", lento);
	assert.equal(b.codigo, 0);
	assert.match(b.salida, /Otra corrida en curso/);
	assert.equal((await a).codigo, 0);
	assert.equal(llamadas().length, 1);
});

prueba("un estado ilegible no detiene el aviso", async () => {
	const n = hoja();
	writeFileSync(join(dir, "_aviso_reclamos.estado.json"), "{roto");
	assert.equal((await corre()).codigo, 0);
	assert.ok(recibidos[0].texto.includes(n));
});

// ---------------------------------------------------------------- las vencidas

prueba("las vencidas se listan sin borrar, y solo se eliminan las respondidas, si son las que se vieron", async () => {
	const vieja = 365 * 2 + 5;
	const elimina = [hoja(vieja), hoja(vieja)];
	const sin = hoja(vieja);
	const retenida = hoja(vieja);
	const viva = hoja(30);
	for (const n of [...elimina, retenida, viva]) responde(n);
	ejecuta("UPDATE hojas SET retenida_desde = fecha_registro WHERE numero = ?", retenida);
	const total = () => Number(lee("SELECT count(*) AS n FROM hojas")[0].n);

	const v = await corre("-Vencidas");
	assert.equal(v.codigo, 0);
	for (const n of elimina) assert.match(v.salida, new RegExp(`${n}  conservar hasta \\d{4}-\\d{2}-\\d{2}  por eliminar`));
	assert.match(v.salida, new RegExp(`${sin} .*SIN RESPUESTA: decidir a mano`));
	assert.match(v.salida, new RegExp(`${retenida} .*retenida desde`));
	assert.equal(v.salida.includes(viva), false);
	assert.match(v.salida, /Vencidas: 4\. Por eliminar: 2\./);

	for (const mal of ["0", "1", "3"]) {
		const r = await corre("-BorrarVencidas", "-Cuantas", mal);
		assert.equal(r.codigo, 1);
		assert.match(r.salida, new RegExp(`Hay 2 por eliminar, no ${mal}\\. No se borra nada\\.`));
	}
	assert.equal(total(), 5);
	const r = await corre("-BorrarVencidas", "-Cuantas", "2");
	assert.equal(r.codigo, 0, r.salida);
	assert.match(r.salida, /Eliminadas: 2\. Quedan por eliminar: 0\./);
	assert.deepEqual(lee("SELECT numero FROM hojas ORDER BY id").map((f) => f.numero), [sin, retenida, viva]);
	assert.equal(recibidos.length, 0, "estos modos no avisan");
	const otra = await corre("-BorrarVencidas", "-Cuantas", "0");
	assert.equal(otra.codigo, 0);
	assert.equal(total(), 3);
	// Sin -Cuantas no se puede.
	assert.notEqual((await corre("-BorrarVencidas")).codigo, 0);
	assert.equal(total(), 3);
});

// ---------------------------------------------------------------- las guardas

prueba("las opciones de prueba no valen sin -Local, y el Telegram de prueba es de esta máquina", async () => {
	for (const args of [["-TelegramLocal", telegram()], ["-WranglerLocal", "x.js"], ["-HoyLocal", "2026-01-01 00:00"]]) {
		const r = await correEn({}, ...args);
		assert.equal(r.codigo, 2, args[0]);
		assert.match(r.salida, /solo valen con -Local/);
	}
	for (const url of ["", "https://api.telegram.org", "http://127.0.0.1.ejemplo.invalid:80", "http://127.0.0.1", "http://ejemplo.invalid:80"]) {
		const r = await correEn({}, "-Local", dir, ...(url ? ["-TelegramLocal", url] : []));
		assert.equal(r.codigo, 2, url);
	}
	assert.equal((await correEn({}, "-Local", join(dir, "no-existe"), "-TelegramLocal", telegram())).codigo, 2);
	assert.notEqual((await correEn({}, "-Local", dir, "-TelegramLocal", telegram(), "-Base", "gestion")).codigo, 0);
	assert.equal(recibidos.length, 0);
});

prueba("en local no se usa el token de verdad, y la orden va a la base local", async () => {
	await corre("-WranglerLocal", falso([{ salida: json([fila()], [], [], [{ n: 0 }]) }, { salida: json([], [{ n: 0 }]) }]));
	assert.equal(recibidos[0].ruta, "POST /botPRUEBA/sendMessage");
	assert.equal(JSON.stringify(recibidos).includes("TOKENREAL"), false);
	for (const l of llamadas()) {
		assert.deepEqual(l.slice(0, 6), ["d1", "execute", BASE, "--json", "-y", "--local"]);
		assert.equal(l.includes("--remote"), false);
	}
});

prueba("leído en el script: ASCII, un solo --remote, y ninguna columna del reclamante", async () => {
	const bytes = readFileSync(SCRIPT);
	assert.equal(bytes.some((b) => b > 127), false, "PowerShell 5.1 leería mal los acentos");
	const t = bytes.toString("ascii").replaceAll("\r\n", "\n");
	const codigo = t.split("\n").filter((l) => !/^\s*#/.test(l)).join("\n");
	assert.equal(codigo.split('"--remote"').length, 2);
	assert.match(codigo, /\} else \{\n\t\t\$lista \+= "--remote"\n\t\}/);
	assert.equal(/SELECT \*/i.test(codigo), false);
	for (const c of ["nombre", "numero_documento", "tipo_documento", "domicilio", "telefono", "email", "apoderado", "monto_centimos", "descripcion", "detalle,", "pedido", "bien_nombre", " ip", "observaciones"]) {
		for (const s of codigo.match(/"[^"]*(?:SELECT|UPDATE|DELETE)[^"]*"/g) ?? []) assert.equal(s.includes(c), false, `${c} en ${s}`);
	}
	// Ni el mensaje de una excepción ni la salida de wrangler van al registro, a la consola o a un aviso.
	for (const l of codigo.split("\n").filter((x) => /Write-Registro|Write-Host|Send-Telegram|Send-Escritorio/.test(x))) assert.equal(/Exception|\$texto\b.*salida|\$errores|StackTrace|\$token/.test(l), false, l);
	assert.equal(codigo.split("libro-reclamaciones").length - 1, 3, "la base real, en la lista, por defecto y en el sufijo");
});
