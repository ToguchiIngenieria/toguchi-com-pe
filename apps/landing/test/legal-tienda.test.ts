/**
 * La tienda esta abierta en el registro (`activa: true`, lanzamiento de la
 * tienda) y aparece en los tres sitios a la vez: el Anexo C y el B.10 de los
 * Terminos, el apartado de la Politica de privacidad y las opciones del Libro de
 * Reclamaciones. Cerrada, no publica nada: eso se prueba con una copia del
 * registro, solo dentro de esta prueba.
 *
 *     node --test apps/landing/test/legal-tienda.test.ts
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import {
	SECCIONES,
	anexoTienda,
	bienesActivos,
	notaFaltaPagoTienda,
	opcionesLibro,
	notaBajaTienda,
	planesTienda,
	privacidadTienda,
	seccionActiva,
	type SeccionVenta,
} from "../../../packages/shared/src/index.ts"; // por ruta: ver el comentario de las paginas legales

const TIENDA = SECCIONES.find((s) => s.id === "tienda")!;
const IDS_BIENES = ["tienda-stand-resenas", "tienda-tarjeta-nfc"];

/** El registro real: la tienda abierta. */
const ABIERTA: readonly SeccionVenta[] = SECCIONES;
/** El registro con la tienda cerrada: una copia, solo para esta prueba. */
const CERRADA: readonly SeccionVenta[] = SECCIONES.map((s) => (s.id === "tienda" ? { ...s, activa: false } : s));

const pagina = (nombre: string): string =>
	readFileSync(new URL(`../src/pages/${nombre}.astro`, import.meta.url), "utf8");

/** Frases que solo pueden venir de los textos de la tienda. */
const SEÑALES = ["Shalom", "S/29.90", "Anexo C", "chip NFC", "Pedidos de la tienda", "aperturas del enlace", "ficha de Google"];

const MARCA = /\[(?:COMPLETAR|VERIFICAR)/;

test("los ids y nombres de la tienda no cambian, y en el registro real está abierta", () => {
	assert.equal(TIENDA.id, "tienda");
	assert.equal(TIENDA.anclaTerminos, "tienda");
	assert.deepEqual(
		TIENDA.bienes.map((b) => b.id),
		IDS_BIENES,
	);
	assert.equal(TIENDA.activa, true);
	assert.equal(seccionActiva("tienda"), true);
});

test("con el registro real, los anexos y la privacidad de la tienda se publican en los documentos y en el libro", () => {
	assert.ok(anexoTienda());
	assert.ok(planesTienda());
	assert.ok(notaFaltaPagoTienda());
	assert.ok(privacidadTienda());
	assert.ok(opcionesLibro().some((g) => g.grupo === TIENDA.nombre));
	const ids = new Set(bienesActivos().map((b) => b.id));
	for (const id of IDS_BIENES) assert.ok(ids.has(id), id);
});

test("con activa:false (copia, solo aquí), nada de la tienda aparece en los documentos ni en el libro", () => {
	assert.equal(anexoTienda(CERRADA), null);
	assert.equal(planesTienda(CERRADA), null);
	assert.equal(notaFaltaPagoTienda(CERRADA), null);
	assert.equal(notaBajaTienda(CERRADA), null);
	assert.equal(privacidadTienda(CERRADA), null);
	assert.equal(opcionesLibro(CERRADA).some((g) => g.grupo === TIENDA.nombre), false);
	const ids = new Set(bienesActivos(CERRADA).map((b) => b.id));
	for (const id of IDS_BIENES) assert.equal(ids.has(id), false, id);
	// Las paginas no escriben nada de la tienda a mano: todo pasa por las funciones.
	for (const nombre of ["terminos-y-condiciones", "politica-de-privacidad", "libro-de-reclamaciones"]) {
		const fuente = pagina(nombre);
		for (const s of [...SEÑALES, ...TIENDA.bienes.map((b) => b.nombre)]) {
			assert.equal(fuente.includes(s), false, `${nombre} escribe «${s}» a mano`);
		}
	}
});

test("con activa:true, la tienda aparece en los documentos y en el libro con sus textos", () => {
	const anexo = anexoTienda(ABIERTA);
	assert.ok(anexo);
	assert.equal(anexo.id, "tienda");
	const textoAnexo = JSON.stringify(anexo);
	for (const s of [
		"WhatsApp",
		"Lima y provincias",
		"Yape, Plin o transferencia bancaria",
		"incluyen el IGV",
		"chip NFC",
		"tres (3) días hábiles",
		"100 %",
		"treinta (30) días",
		"arrepentimiento",
	]) {
		assert.ok(textoAnexo.includes(s), `falta «${s}» en el Anexo C`);
	}
	for (const b of TIENDA.bienes) assert.ok(textoAnexo.includes(b.nombre), b.nombre);

	const planes = JSON.stringify(planesTienda(ABIERTA));
	for (const s of [
		"S/29.90 al mes",
		"obligatorio",
		"sin penalidad",
		"Google Maps",
		"aperturas del enlace",
		"Si cancelas el plan o dejas de pagarlo",
		"destino fijo",
	]) {
		assert.ok(planes.includes(s), `falta «${s}» en los planes`);
	}
	// El plan anual vale para el stand y la tarjeta, y «sin penalidad» es solo del mensual.
	const parrafos = (planesTienda(ABIERTA)?.bloques ?? []).flatMap((b) => ("parrafo" in b ? [JSON.stringify(b.parrafo)] : []));
	const anual = parrafos.filter((p) => p.includes("anual"));
	assert.ok(anual.some((p) => p.includes("S/299") && p.includes("stand") && p.includes("tarjeta")), "anual: stand y tarjeta");
	assert.ok(anual.some((p) => p.includes("te devolvemos lo no usado") && p.includes("S/29.90")), "anual: devolución");
	for (const p of anual) {
		assert.doesNotMatch(p, /sin penalidad|cuando quieras|no tiene permanencia/, "el anual no es «sin penalidad»");
	}
	assert.ok(parrafos.some((p) => p.includes("plan mensual no tiene permanencia") && p.includes("sin penalidad")));
	assert.ok(anual.some((p) => p.includes("prevalece sobre B.7")), "la cancelación del anual prevalece sobre B.7");
	assert.ok(notaBajaTienda(ABIERTA)?.includes("S/29.90"), "B.7: ejemplo del plan anual");
	assert.ok(pagina("terminos-y-condiciones").includes("prevalece sobre este apartado B.7"), "B.7: salvedad en la página");

	const privacidad = privacidadTienda(ABIERTA);
	assert.ok(privacidad);
	const textoPrivacidad = JSON.stringify(privacidad);
	for (const s of [
		"dirección de envío",
		"DNI o RUC",
		"teléfono",
		"logo",
		"Meta",
		"aperturas del enlace",
		"No registramos la dirección IP",
		"treinta (30) días de que lo canceles",
	]) {
		assert.ok(textoPrivacidad.includes(s), `falta «${s}» en la privacidad`);
	}

	const grupo = opcionesLibro(ABIERTA).find((g) => g.grupo === TIENDA.nombre);
	assert.ok(grupo, "el libro ofrece la tienda");
	assert.deepEqual(
		grupo.bienes.map((b) => b.id),
		IDS_BIENES,
	);
	const ids = new Set(bienesActivos(ABIERTA).map((b) => b.id));
	for (const id of IDS_BIENES) assert.ok(ids.has(id), id);
});

test("los textos de la tienda ya no llevan ninguna marca, y el banco de datos es «Clientes», como en la política", () => {
	const todo = JSON.stringify([
		anexoTienda(ABIERTA),
		planesTienda(ABIERTA),
		notaFaltaPagoTienda(ABIERTA),
		privacidadTienda(ABIERTA),
	]);
	assert.doesNotMatch(todo, MARCA);
	assert.equal(todo.includes("Shalom"), false);
	const banco = privacidadTienda(ABIERTA)!.items.find((i) => i.etiqueta === "Banco de datos:");
	assert.equal(banco?.texto, "«Clientes», inscrito con el código PJ-2026-6499.");
	// Idéntico a BANCOS.clientes de la política (constante local, no importable).
	const politica = pagina("politica-de-privacidad");
	assert.match(politica, /clientes: \{ nombre: "Clientes", codigo: "PJ-2026-6499" \}/);
});

test("nada de lo que publica la tienda lleva [COMPLETAR ni [VERIFICAR", () => {
	const leer = (ruta: string) => readFileSync(new URL(ruta, import.meta.url), "utf8");
	assert.doesNotMatch(leer("../src/pages/tienda.astro"), MARCA, "tienda.astro");
	assert.doesNotMatch(leer("../src/lib/tienda.ts"), MARCA, "lib/tienda.ts");
	// Los textos de legal-tienda.ts (no sus comentarios): lo que devuelven sus funciones.
	const textos = JSON.stringify([anexoTienda(), planesTienda(), notaFaltaPagoTienda(), privacidadTienda()]);
	assert.doesNotMatch(textos, MARCA, "legal-tienda.ts");
	// Y lo compilado, si hay una compilación: /tienda entera, y las partes de la tienda en términos y privacidad.
	const dist = (nombre: string) => new URL(`../dist/client/${nombre}.html`, import.meta.url);
	/** Desde `desde` hasta el siguiente id="…" (el de la sección que sigue). */
	const tramo = (html: string, desde: string): string => {
		const i = html.indexOf(desde);
		assert.ok(i >= 0, `falta ${desde}`);
		const fin = html.indexOf(' id="', i + desde.length);
		return html.slice(i, fin < 0 ? undefined : fin);
	};
	if (existsSync(dist("tienda"))) assert.doesNotMatch(leer("../dist/client/tienda.html"), MARCA, "tienda.html");
	if (existsSync(dist("terminos-y-condiciones"))) {
		const html = leer("../dist/client/terminos-y-condiciones.html");
		const anexoC = tramo(html, 'id="tienda"');
		assert.ok(anexoC.includes("Anexo C"));
		assert.doesNotMatch(anexoC, MARCA, "Anexo C compilado");
		const b10 = html.slice(html.indexOf("B.10. Planes de la tienda"), html.indexOf('id="tienda"'));
		assert.ok(b10.includes("S/29.90"));
		assert.doesNotMatch(b10, MARCA, "B.10 compilado");
		const nota = notaFaltaPagoTienda()!;
		const i = html.indexOf(nota.slice(0, 60));
		assert.ok(i >= 0, "la nota de B.6 está en el HTML");
		assert.doesNotMatch(html.slice(i, i + nota.length + 200), MARCA, "nota de B.6 compilada");
	}
	if (existsSync(dist("politica-de-privacidad"))) {
		const apartado = tramo(leer("../dist/client/politica-de-privacidad.html"), 'id="tienda"');
		assert.ok(apartado.includes("Pedidos de la tienda"));
		assert.ok(apartado.includes("PJ-2026-6499"));
		assert.doesNotMatch(apartado, MARCA, "privacidad compilada");
	}
});

test("el conteo se llama «aperturas del enlace» en todos los textos de la tienda, y ninguno dice «escaneo»", () => {
	const textos = {
		anexo: JSON.stringify(anexoTienda(ABIERTA)),
		planes: JSON.stringify(planesTienda(ABIERTA)),
		notaB6: JSON.stringify(notaFaltaPagoTienda(ABIERTA)),
		privacidad: JSON.stringify(privacidadTienda(ABIERTA)),
	};
	for (const [nombre, texto] of Object.entries(textos)) {
		assert.doesNotMatch(texto, /escane/i, `${nombre} dice «escaneo»`);
	}
	assert.ok(textos.planes.includes("aperturas del enlace"));
	assert.ok(textos.privacidad.includes("aperturas del enlace"));
});

test("cancelar o dejar de pagar tienen el mismo efecto en B.6 y en B.10", () => {
	const nota = notaFaltaPagoTienda(ABIERTA);
	const planes = JSON.stringify(planesTienda(ABIERTA));
	assert.ok(nota);
	const efecto = "tu stand o tu tarjeta siguen abriendo un destino fijo —tu ficha de Google o tu WhatsApp—, pero pierdes la página, los cambios y los reportes";
	assert.ok(nota.includes(efecto), "B.6");
	assert.ok(planes.includes(efecto), "B.10");
	assert.equal(planes.includes("deja de funcionar"), false);
});
