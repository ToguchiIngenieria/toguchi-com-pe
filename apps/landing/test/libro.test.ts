/**
 * Pruebas del Libro de Reclamaciones, Fase 1. Sin dependencias:
 *
 *     node --test apps/landing/test/libro.test.ts
 *
 * (Node 22.18 o posterior, que quita los tipos de TypeScript sin bandera.)
 *
 * Cada regla lleva al menos un caso que debe pasar y uno que debe fallar (R-31),
 * y las fechas limite esperadas estan contadas a mano en el comentario de cada
 * caso, no calculadas con el codigo que se prueba.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { DIAS_HABILES_PLAZO, FERIADOS, esDiaHabil, fechaLima, fechaLimite, horaLima } from "../src/lib/plazo.ts";
import { LIMITES, normalizarMonto, validarHoja } from "../src/lib/libro.ts";
import { MARCA_PRIVACIDAD, paginasDeTarjeta, ponerEnlace } from "../src/integrations/tarjetas.mjs";
import { PROVEEDOR, RUTAS_LEGALES, SECCIONES, URLS_LEGALES, bienesActivos, opcionesLibro } from "@toguchi/shared";

// ---------------------------------------------------------------- feriados y plazo

/** Domingo de Pascua, algoritmo anonimo gregoriano: control independiente de la lista. */
function pascua(anio: number): string {
	const a = anio % 19, b = Math.floor(anio / 100), c = anio % 100;
	const d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25);
	const g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
	const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7;
	const m = Math.floor((a + 11 * h + 22 * l) / 451);
	const mes = Math.floor((h + l - 7 * m + 114) / 31), dia = ((h + l - 7 * m + 114) % 31) + 1;
	return `${anio}-${String(mes).padStart(2, "0")}-${String(dia).padStart(2, "0")}`;
}

function sumarDias(fecha: string, n: number): string {
	const [a, m, d] = fecha.split("-").map(Number);
	return new Date(Date.UTC(a, m - 1, d) + n * 86_400_000).toISOString().slice(0, 10);
}

test("2026: los 16 feriados que dictó Katsumi, uno por uno y ninguno más", () => {
	const dictados = ["01-01", "02-04", "03-04", "01-05", "07-06", "29-06", "23-07", "28-07", "29-07", "06-08", "30-08", "08-10", "01-11", "08-12", "09-12", "25-12"]
		.map((dm) => `2026-${dm.slice(3)}-${dm.slice(0, 2)}`)
		.sort();
	assert.deepEqual(FERIADOS[2026].map((f) => f.fecha), dictados);
});

// Por nombre exacto: un `includes("Santo")` atrapa tambien «Todos los Santos».
const esSemanaSanta = (f: { nombre: string }) => f.nombre === "Jueves Santo" || f.nombre === "Viernes Santo";

test("2027: las mismas fechas fijas, con Jueves y Viernes Santo el 25 y el 26 de marzo", () => {
	const fijos2026 = FERIADOS[2026].filter((f) => !esSemanaSanta(f)).map((f) => f.fecha.slice(5));
	const fijos2027 = FERIADOS[2027].filter((f) => !esSemanaSanta(f)).map((f) => f.fecha.slice(5));
	assert.equal(fijos2026.length, 14);
	assert.deepEqual(fijos2027, fijos2026);
	assert.deepEqual(FERIADOS[2027].filter(esSemanaSanta).map((f) => f.fecha), ["2027-03-25", "2027-03-26"]);
	assert.equal(FERIADOS[2027].length, 16);
});

test("Jueves y Viernes Santo de la lista caen 3 y 2 días antes de Pascua, calculada aparte", () => {
	for (const anio of [2026, 2027]) {
		const p = pascua(anio);
		const lista = FERIADOS[anio];
		assert.equal(lista.find((f) => f.nombre === "Jueves Santo")?.fecha, sumarDias(p, -3), `Jueves Santo ${anio}`);
		assert.equal(lista.find((f) => f.nombre === "Viernes Santo")?.fecha, sumarDias(p, -2), `Viernes Santo ${anio}`);
	}
	// El instrumento tiene que poder fallar: Pascua 2026 es el 5 de abril, no el 12.
	assert.equal(pascua(2026), "2026-04-05");
	assert.notEqual(pascua(2026), "2026-04-12");
});

test("cada feriado lleva su norma marcada para verificar, salvo el 7 de junio, que es la Ley 31788", () => {
	for (const anio of [2026, 2027]) {
		for (const f of FERIADOS[anio]) {
			if (f.fecha === `${anio}-06-07`) assert.equal(f.norma, "Ley 31788", f.fecha);
			else assert.match(f.norma, /\[VERIFICAR norma\]/, f.fecha);
		}
	}
});

test("día hábil: lunes sí; sábado, domingo y feriado no", () => {
	assert.equal(esDiaHabil("2026-11-23"), true); // lunes
	assert.equal(esDiaHabil("2026-11-21"), false); // sábado
	assert.equal(esDiaHabil("2026-11-22"), false); // domingo
	assert.equal(esDiaHabil("2026-12-08"), false); // martes, Inmaculada Concepción
});

test("plazo: registrada el domingo 2026-11-22, vence el martes 2026-12-15", () => {
	// Contado a mano: lun 23 (1), 24, 25, 26, vie 27 (5), lun 30 (6), 1, 2, 3, vie 4 dic (10),
	// lun 7 (11), mar 8 y mié 9 feriados, jue 10 (12), vie 11 (13), lun 14 (14), mar 15 (15).
	assert.equal(DIAS_HABILES_PLAZO, 15);
	assert.equal(fechaLimite("2026-11-22"), "2026-12-15");
	assert.notEqual(fechaLimite("2026-11-22"), "2026-12-11"); // lo que daría contando sin feriados
});

test("plazo: cruza el año. Registrada el lunes 2026-12-28, vence el martes 2027-01-19", () => {
	// mar 29 (1), mié 30 (2), jue 31 (3), vie 1 ene feriado, lun 4 (4) ... vie 15 (13), lun 18 (14), mar 19 (15).
	assert.equal(fechaLimite("2026-12-28"), "2027-01-19");
});

test("plazo: si falta el año siguiente en la lista, falla con error y no calcula", () => {
	assert.throws(() => fechaLimite("2027-12-20"), /Faltan los feriados de 2028/);
});

test("fecha y hora de Lima: 04:59Z es todavía el día anterior en Lima, 05:00Z ya no", () => {
	assert.equal(fechaLima(new Date("2026-11-23T04:59:00Z")), "2026-11-22");
	assert.equal(horaLima(new Date("2026-11-23T04:59:00Z")), "23:59");
	assert.equal(fechaLima(new Date("2026-11-23T05:00:00Z")), "2026-11-23");
	assert.equal(horaLima(new Date("2026-11-23T05:00:00Z")), "00:00");
	// Un instante pasa por su fecha de Lima: el domingo 22 a las 23:59 vence igual que el 22.
	assert.equal(fechaLimite(new Date("2026-11-23T04:59:00Z")), "2026-12-15");
});

// ---------------------------------------------------------------- validacion

const validos = new Set(bienesActivos().map((b) => b.id));

const HOJA_VALIDA = {
	nombre: "Persona de Prueba",
	tipo_documento: "DNI",
	numero_documento: "12345678",
	domicilio: "Calle Ficticia 123, Lima",
	telefono: "",
	email: "",
	apoderado: "",
	bien: "instalaciones-electricas",
	monto: "",
	descripcion: "",
	tipo: "reclamo",
	detalle: "Detalle de prueba.",
	pedido: "Pedido de prueba.",
	declaracion: "si",
};

const con = (cambios: Record<string, string>) => ({ ...HOJA_VALIDA, ...cambios });

test("una hoja válida pasa, con los opcionales vacíos", () => {
	const r = validarHoja(HOJA_VALIDA, validos);
	assert.equal(r.ok, true);
});

test("una hoja válida con todos los opcionales llenos pasa", () => {
	const r = validarHoja(con({ telefono: "+51 970 130 174", email: "prueba@ejemplo.pe", apoderado: "Apoderado de Prueba", monto: "S/ 150,50", descripcion: "Algo." }), validos);
	assert.equal(r.ok, true);
	if (r.ok) assert.equal(r.hoja.monto, "150.50");
});

test("cada obligatorio vacío se rechaza, y con su propio campo", () => {
	const obligatorios = ["nombre", "numero_documento", "domicilio", "bien", "tipo", "detalle", "pedido", "declaracion"];
	for (const campo of obligatorios) {
		const r = validarHoja(con({ [campo]: "" }), validos);
		assert.equal(r.ok, false, campo);
		if (!r.ok) assert.ok(r.errores[campo], `falta el error de ${campo}`);
	}
	// Solo espacios cuenta como vacío.
	const r = validarHoja(con({ nombre: "   " }), validos);
	assert.equal(r.ok, false);
});

test("tipo de documento: solo DNI o CE", () => {
	assert.equal(validarHoja(con({ tipo_documento: "PASAPORTE" }), validos).ok, false);
	assert.equal(validarHoja(con({ tipo_documento: "" }), validos).ok, false);
});

test("DNI: 8 dígitos exactos", () => {
	assert.equal(validarHoja(con({ numero_documento: "12345678" }), validos).ok, true);
	for (const malo of ["1234567", "123456789", "1234567A", "1234 5678"]) {
		const r = validarHoja(con({ numero_documento: malo }), validos);
		assert.equal(r.ok, false, malo);
		if (!r.ok) assert.ok(r.errores.numero_documento, malo);
	}
});

test("CE: de 6 a 12 letras o dígitos, y se guarda en mayúsculas", () => {
	const r = validarHoja(con({ tipo_documento: "CE", numero_documento: "abc123456" }), validos);
	assert.equal(r.ok, true);
	if (r.ok) assert.equal(r.hoja.numero_documento, "ABC123456");
	for (const malo of ["12345", "1234567890123", "ABC 12345", "ABC-12345"]) {
		assert.equal(validarHoja(con({ tipo_documento: "CE", numero_documento: malo }), validos).ok, false, malo);
	}
});

test("e-mail: si viene, tiene que tener forma de e-mail", () => {
	for (const malo of ["prueba", "prueba@", "@ejemplo.pe", "prueba@ejemplo", "pru eba@ejemplo.pe"]) {
		const r = validarHoja(con({ email: malo }), validos);
		assert.equal(r.ok, false, malo);
		if (!r.ok) assert.ok(r.errores.email, malo);
	}
});

test("teléfono: si viene, de 6 a 15 dígitos", () => {
	for (const bueno of ["970130174", "+51 970 130 174", "(01) 456-7890"]) {
		assert.equal(validarHoja(con({ telefono: bueno }), validos).ok, true, bueno);
	}
	for (const malo of ["12345", "1234567890123456", "97013O174", "llámame"]) {
		const r = validarHoja(con({ telefono: malo }), validos);
		assert.equal(r.ok, false, malo);
		if (!r.ok) assert.ok(r.errores.telefono, malo);
	}
});

test("monto: si viene, soles con hasta dos decimales", () => {
	assert.equal(normalizarMonto("S/ 1 200.5"), "1200.5");
	assert.equal(normalizarMonto("S/. 80"), "80");
	for (const malo of ["-5", "1.234", "cien", "12,345.6", "1e3"]) {
		assert.equal(validarHoja(con({ monto: malo }), validos).ok, false, malo);
	}
});

test("reclamo o queja: ninguna otra cosa", () => {
	assert.equal(validarHoja(con({ tipo: "queja" }), validos).ok, true);
	assert.equal(validarHoja(con({ tipo: "sugerencia" }), validos).ok, false);
});

test("la declaración de veracidad tiene que venir marcada con su valor", () => {
	assert.equal(validarHoja(con({ declaracion: "on" }), validos).ok, false);
});

test("los largos máximos se aplican en el servidor", () => {
	const r = validarHoja(con({ detalle: "x".repeat(LIMITES.detalle + 1) }), validos);
	assert.equal(r.ok, false);
	assert.equal(validarHoja(con({ detalle: "x".repeat(LIMITES.detalle) }), validos).ok, true);
});

// ---------------------------------------------------------------- registro de secciones

test("con la tienda en activa:false (copia del registro), sus productos no se aceptan ni se ofrecen", () => {
	const tienda = SECCIONES.find((s) => s.id === "tienda");
	assert.ok(tienda, "el registro tiene la tienda");
	// En el registro real la tienda esta abierta: se ofrece y se acepta.
	assert.equal(tienda.activa, true);
	assert.equal(opcionesLibro().some((g) => g.grupo === tienda.nombre), true);
	for (const b of tienda.bienes) assert.equal(validarHoja(con({ bien: b.id }), validos).ok, true, b.id);
	// Cerrada, solo en esta prueba: ni se ofrece ni se acepta.
	const cerrada = SECCIONES.map((s) => (s.id === "tienda" ? { ...s, activa: false } : s));
	const validosCerrada = new Set(bienesActivos(cerrada).map((b) => b.id));
	for (const b of tienda.bienes) {
		assert.equal(validosCerrada.has(b.id), false, b.id);
		assert.equal(validarHoja(con({ bien: b.id }), validosCerrada).ok, false, b.id);
	}
	assert.equal(opcionesLibro(cerrada).some((g) => g.grupo === tienda.nombre), false);
	// Mitad positiva: un bien de una sección activa sí se ofrece y se acepta.
	assert.equal(opcionesLibro(cerrada).some((g) => g.grupo === "Servicios de ingeniería"), true);
	assert.equal(validosCerrada.has("instalaciones-electricas"), true);
});

test("«Otro producto» y «Otro servicio» siempre están, para que nadie quede sin poder reclamar", () => {
	assert.equal(validos.has("otro-producto"), true);
	assert.equal(validos.has("otro-servicio"), true);
});

test("datos del proveedor y direcciones canónicas, en un solo sitio", () => {
	// El RUC no se escribe aqui: esta prueba vive en apps/ y la prueba 6 del encargo
	// exige que el RUC no tenga ninguna copia escrita a mano en apps/.
	assert.match(PROVEEDOR.ruc, /^20\d{9}$/);
	assert.equal(URLS_LEGALES.libro, "https://toguchi.com.pe" + RUTAS_LEGALES.libro);
	assert.equal(URLS_LEGALES.privacidad, "https://toguchi.com.pe/politica-de-privacidad");
	assert.equal(URLS_LEGALES.terminos, "https://toguchi.com.pe/terminos-y-condiciones");
});

test("cada ruta canónica tiene su página: Astro enruta por nombre de archivo", () => {
	// El nombre del archivo es una segunda copia de la ruta. Si alguien cambia
	// RUTAS_LEGALES sin renombrar la pagina, el enlace del pie da 404: esto lo para.
	for (const ruta of Object.values(RUTAS_LEGALES)) {
		const pagina = new URL(`../src/pages${ruta}.astro`, import.meta.url);
		assert.equal(existsSync(pagina), true, `falta la página de ${ruta}`);
	}
	assert.equal(existsSync(new URL("../src/pages/no-existe.astro", import.meta.url)), false);
});

test("las dos tarjetas enlazan a la política, una vez y con la ruta de shared", () => {
	const carpeta = fileURLToPath(new URL("../public/tarjeta", import.meta.url));
	const paginas = paginasDeTarjeta(carpeta);
	assert.deepEqual(
		paginas.map((p) => p.slice(carpeta.length + 1).replaceAll("\\", "/")),
		["civil/index.html", "index.html"],
	);
	const ancla = `<a href="${RUTAS_LEGALES.privacidad}"`;
	for (const p of paginas) {
		const fuente = readFileSync(p, "utf8");
		assert.equal(fuente.includes(RUTAS_LEGALES.privacidad), false, `${p}: la ruta está escrita a mano`);
		const html = ponerEnlace(fuente, p);
		assert.equal(html.split(ancla).length - 1, 1, `${p}: falta el enlace`);
		assert.match(html, /<a href="[^"]+"[^>]*>Privacidad<\/a>\s*<\/footer>/);
		assert.equal(html.includes(MARCA_PRIVACIDAD), false);
		// Fuera del enlace, nada cambia.
		assert.equal(html.replace(RUTAS_LEGALES.privacidad, MARCA_PRIVACIDAD), fuente);
	}
});

test("una tarjeta sin su marca, o con la marca repetida, detiene la compilación", () => {
	assert.throws(() => ponerEnlace("<footer></footer>", "sin"), /aparece 0 veces/);
	assert.throws(() => ponerEnlace(MARCA_PRIVACIDAD + MARCA_PRIVACIDAD, "doble"), /aparece 2 veces/);
});

// ---------------------------------------------------------------- clases del formulario

/**
 * Los campos de la hoja y sus bloques, con sus clases ya resueltas: la de cada
 * uno, con las constantes de la cabecera puestas. Si una no se puede leer, lanza:
 * un campo sin clases no puede pasar por correcto.
 */
function clasesDelFormulario(fuente: string): { campos: Map<string, string[]>; bloques: string[][] } {
	const cabecera = /^---\n([\s\S]*?)\n---\n/.exec(fuente);
	assert.ok(cabecera, "la página no tiene cabecera");
	const constantes = new Map<string, string>();
	for (const [, nombre, valor] of cabecera[1].matchAll(/^const (\w+) =\s*["`]([^"`]*)["`];$/gm)) constantes.set(nombre, valor);
	const poner = (texto: string): string =>
		texto.replace(/\$\{(\w+)\}/g, (_, nombre: string) => {
			const valor = constantes.get(nombre);
			assert.ok(valor !== undefined, `${nombre} no está en la cabecera`);
			return poner(valor);
		});
	const leer = (nombre: string, atributos: string): string[] => {
		const clase = /\sclass=(?:"([^"]*)"|\{`([^`]*)`\}|\{(\w+)\})/.exec(atributos);
		assert.ok(clase, `${nombre}: no se pudo leer su clase`);
		return poner(clase[1] ?? clase[2] ?? "${" + clase[3] + "}").split(/\s+/).filter(Boolean);
	};
	const cuerpo = fuente.slice(cabecera[0].length);
	const campos = new Map<string, string[]>();
	for (const [, id, resto] of cuerpo.matchAll(/<(?:input|select|textarea)\s+id="(lr-[\w-]+)"([^<]*)/g)) campos.set(id, leer(id, resto));
	const bloques = [...cuerpo.matchAll(/<fieldset\b([^<]*)/g)].map(([, resto], i) => leer(`bloque ${i + 1}`, resto));
	return { campos, bloques };
}

const PAGINA_LIBRO = readFileSync(fileURLToPath(new URL("../src/pages/libro-de-reclamaciones.astro", import.meta.url)), "utf8").replaceAll("\r\n", "\n");

/** Las clases de ancho, con cualquier variante delante (`sm:`) y con `!` o sin él. */
const anchos = (clases: string[]) => clases.filter((c) => /(?:^|:)!?(?:w|size|basis)-/.test(c));

test("el tipo de documento tiene ancho fijo, y el número ocupa el resto de la fila", () => {
	const { campos } = clasesDelFormulario(PAGINA_LIBRO);
	const tipo = campos.get("lr-tipo-doc") ?? [];
	const numero = campos.get("lr-num-doc") ?? [];
	assert.deepEqual(anchos(tipo), ["w-28"], "el select no puede llevar w-full");
	assert.ok(tipo.includes("shrink-0"));
	assert.deepEqual(anchos(numero), [], "el número no lleva ancho: toma el que sobra");
	assert.ok(numero.includes("min-w-0") && numero.includes("flex-1"));
	// Fuera de su lugar en la fila, se ven como los demás campos.
	const aspecto = (clases: string[]) => clases.filter((c) => !/^(?:mt-|w-|min-w-|flex-1$|shrink-0$)/.test(c));
	const delNombre = aspecto(campos.get("lr-nombre") ?? []);
	assert.ok(delNombre.length > 0);
	assert.deepEqual(aspecto(tipo), delNombre);
	assert.deepEqual(aspecto(numero), delNombre);
});

test("ningún campo lleva dos anchos ni dos márgenes superiores que se pisen", () => {
	const { campos } = clasesDelFormulario(PAGINA_LIBRO);
	assert.deepEqual(
		[...campos.keys()],
		["lr-nombre", "lr-tipo-doc", "lr-num-doc", "lr-domicilio", "lr-telefono", "lr-email", "lr-apoderado", "lr-bien", "lr-monto", "lr-descripcion", "lr-detalle", "lr-pedido"],
	);
	for (const [id, clases] of campos) {
		if (id !== "lr-tipo-doc" && id !== "lr-num-doc") assert.deepEqual(anchos(clases), ["w-full"], id);
		const margenes = clases.filter((c) => /^-?m[ty]?-/.test(c));
		assert.ok(margenes.length <= 1, `${id}: ${margenes.join(" ")}`);
	}
});

test("los bloques pueden encogerse: un fieldset no desborda la página en el teléfono", () => {
	const { bloques } = clasesDelFormulario(PAGINA_LIBRO);
	assert.equal(bloques.length, 4);
	for (const [i, clases] of bloques.entries()) assert.ok(clases.includes("min-w-0"), `bloque ${i + 1}: falta min-w-0`);
});
