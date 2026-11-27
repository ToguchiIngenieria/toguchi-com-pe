/**
 * La tienda no publica nada mientras este cerrada, y al abrirla aparece en los
 * tres sitios a la vez: el Anexo C y el B.10 de los Terminos, el apartado de la
 * Politica de privacidad y las opciones del Libro de Reclamaciones.
 *
 *     node --test apps/landing/test/legal-tienda.test.ts
 *
 * La tienda se abre SOLO dentro de esta prueba, con una copia del registro: en
 * el codigo sigue en `activa: false`.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
	SECCIONES,
	anexoTienda,
	bienesActivos,
	notaFaltaPagoTienda,
	opcionesLibro,
	planesTienda,
	privacidadTienda,
	seccionActiva,
	type SeccionVenta,
} from "../../../packages/shared/src/index.ts"; // por ruta: ver el comentario de las paginas legales

const TIENDA = SECCIONES.find((s) => s.id === "tienda")!;
const IDS_BIENES = ["tienda-stand-resenas", "tienda-tarjeta-nfc"];

/** El registro con la tienda abierta: una copia, solo para esta prueba. */
const ABIERTA: readonly SeccionVenta[] = SECCIONES.map((s) => (s.id === "tienda" ? { ...s, activa: true } : s));

const pagina = (nombre: string): string =>
	readFileSync(new URL(`../src/pages/${nombre}.astro`, import.meta.url), "utf8");

/** Frases que solo pueden venir de los textos de la tienda. */
const SEÑALES = ["Shalom", "S/29.90", "S/25", "Anexo C", "chip NFC", "Pedidos de la tienda", "aperturas del enlace", "ficha de Google"];

test("los ids y nombres de la tienda no cambian, y en el código sigue cerrada", () => {
	assert.equal(TIENDA.id, "tienda");
	assert.equal(TIENDA.anclaTerminos, "tienda");
	assert.deepEqual(
		TIENDA.bienes.map((b) => b.id),
		IDS_BIENES,
	);
	assert.equal(TIENDA.activa, false);
	assert.equal(seccionActiva("tienda"), false);
});

test("con activa:false, nada de la tienda aparece en los documentos ni en el libro", () => {
	assert.equal(anexoTienda(), null);
	assert.equal(planesTienda(), null);
	assert.equal(notaFaltaPagoTienda(), null);
	assert.equal(privacidadTienda(), null);
	assert.equal(opcionesLibro().some((g) => g.grupo === TIENDA.nombre), false);
	const ids = new Set(bienesActivos().map((b) => b.id));
	for (const id of IDS_BIENES) assert.equal(ids.has(id), false, id);
	// Las paginas no escriben nada de la tienda a mano: todo pasa por las funciones.
	for (const nombre of ["terminos-y-condiciones", "politica-de-privacidad", "libro-de-reclamaciones"]) {
		const fuente = pagina(nombre);
		for (const s of [...SEÑALES, ...TIENDA.bienes.map((b) => b.nombre)]) {
			assert.equal(fuente.includes(s), false, `${nombre} escribe «${s}» a mano`);
		}
	}
});

test("con activa:true (solo aquí), la tienda aparece en los documentos y en el libro", () => {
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
		"S/25 al mes",
		"obligatorio",
		"sin penalidad",
		"Google Maps",
		"aperturas del enlace",
		"Si cancelas el plan o dejas de pagarlo",
		"destino fijo",
	]) {
		assert.ok(planes.includes(s), `falta «${s}» en los planes`);
	}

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

test("lo que Katsumi no decidió queda marcado, no inventado; lo que decidió ya no lleva marca", () => {
	const todo = JSON.stringify([
		anexoTienda(ABIERTA),
		planesTienda(ABIERTA),
		notaFaltaPagoTienda(ABIERTA),
		privacidadTienda(ABIERTA),
	]);
	// Lo único pendiente: el banco de datos, para el abogado.
	assert.deepEqual(todo.match(/\[(COMPLETAR|VERIFICAR)[^\]]*\]/g), [
		"[COMPLETAR banco de datos en que se inscriben los pedidos de la tienda]",
	]);
	assert.equal(todo.includes("Shalom"), false);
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
