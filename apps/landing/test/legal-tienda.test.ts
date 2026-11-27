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
const SEÑALES = ["Shalom", "S/29.90", "S/25", "Anexo C", "chip NFC", "Pedidos de la tienda", "Conteo de escaneos"];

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
	for (const s of ["S/29.90 al mes", "S/25 al mes", "obligatorio", "sin penalidad", "deja de funcionar", "Google Maps"]) {
		assert.ok(planes.includes(s), `falta «${s}» en los planes`);
	}

	const privacidad = privacidadTienda(ABIERTA);
	assert.ok(privacidad);
	const textoPrivacidad = JSON.stringify(privacidad);
	for (const s of ["dirección de envío", "DNI o RUC", "teléfono", "logo", "Meta", "escaneos", "treinta (30) días de que lo canceles"]) {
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
	const todo = JSON.stringify([anexoTienda(ABIERTA), planesTienda(ABIERTA), privacidadTienda(ABIERTA)]);
	for (const s of [
		"[COMPLETAR qué registra el conteo de escaneos]",
		"[COMPLETAR banco de datos en que se inscriben los pedidos de la tienda]",
	]) {
		assert.ok(todo.includes(s), `falta la marca «${s}»`);
	}
	// El anexo C y los planes quedan sin marcas; y no se nombra a ningún transportista.
	assert.doesNotMatch(JSON.stringify([anexoTienda(ABIERTA), planesTienda(ABIERTA)]), /\[(COMPLETAR|VERIFICAR)/);
	assert.equal(todo.includes("Shalom"), false);
	assert.equal(todo.includes("VERIFICAR"), false);
});
