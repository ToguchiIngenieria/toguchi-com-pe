/**
 * Pruebas de la pagina /tienda y del enlace de la portada.
 *
 *     node --test apps/landing/test/tienda.test.ts
 *
 * El registro de @toguchi/shared no se toca: la tienda esta abierta en el, y el
 * caso `activa: false` usa una copia del registro, solo dentro de la prueba.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { PROVEEDOR, SECCIONES, seccionActiva, type SeccionVenta } from "@toguchi/shared";
import { RUTA_TIENDA, enlacesNav } from "../src/lib/navegacion.ts";
import { PRODUCTOS, WHATSAPP, seccionTienda } from "../src/lib/tienda.ts";

const APP = fileURLToPath(new URL("..", import.meta.url));
const leer = (ruta: string) => readFileSync(join(APP, ruta), "utf8");

const activaEn = (secciones: readonly SeccionVenta[]) => (id: string) => secciones.some((s) => s.id === id && s.activa);
const aTienda = (href: string) => href === RUTA_TIENDA || href.startsWith(`${RUTA_TIENDA}/`) || href.startsWith(`${RUTA_TIENDA}#`);

test("con la tienda abierta en el registro real, la barra lleva el enlace a /tienda, una vez", () => {
	assert.equal(seccionTienda().activa, true, "la tienda está en activa:true en el registro");
	assert.deepEqual(enlacesNav(seccionActiva).filter((l) => aTienda(l.href)), [{ href: RUTA_TIENDA, label: "Tienda" }]);
});

test("con activa:false (copia del registro, solo en la prueba), el enlace a /tienda no aparece y los demás no cambian", () => {
	const cerrada = SECCIONES.map((s) => (s.id === "tienda" ? { ...s, activa: false } : s));
	const enlaces = enlacesNav(activaEn(cerrada));
	assert.equal(enlaces.filter((l) => aTienda(l.href)).length, 0);
	assert.deepEqual(enlaces, enlacesNav(seccionActiva).filter((l) => !aTienda(l.href)));
	assert.equal(seccionTienda().activa, true, "el registro real no cambió");
});

test("la portada no enlaza a /tienda por ningún otro lado, y la barra decide con seccionActiva", () => {
	const nav = leer("src/components/Nav.astro");
	assert.match(nav, /enlacesNav\(seccionActiva\)/);
	assert.doesNotMatch(nav, /["'`]\/tienda/);
	const portada = [
		"src/pages/index.astro",
		"src/layouts/BaseLayout.astro",
		...readdirSync(join(APP, "src/components")).map((f) => `src/components/${f}`),
	];
	for (const f of portada) assert.doesNotMatch(leer(f), /["'`(]\/tienda/, f);
	// Si hay una compilación, el HTML de la portada lleva el enlace de la barra, y ninguno a otra parte de /tienda.
	const dist = join(APP, "dist/client/index.html");
	if (existsSync(dist)) {
		const portadaHtml = readFileSync(dist, "utf8");
		assert.match(portadaHtml, /href="\/tienda"/);
		assert.doesNotMatch(portadaHtml, /href="\/tienda[/#]/);
	}
});

test("los productos salen del registro, y cada botón lleva el número y el mensaje de su producto", () => {
	const registro = seccionTienda().bienes;
	assert.deepEqual(PRODUCTOS.map((p) => [p.id, p.nombre]), registro.map((b) => [b.id, b.nombre]));
	for (const p of PRODUCTOS) {
		const url = new URL(p.whatsapp);
		assert.equal(url.host, "wa.me");
		assert.equal(url.pathname, `/${WHATSAPP}`);
		assert.equal(WHATSAPP, "51970130174");
		const texto = url.searchParams.get("text") ?? "";
		assert.equal(texto, p.mensaje);
		assert.ok(texto.includes(p.nombre), `${p.id}: el mensaje nombra su producto`);
		assert.ok(texto.includes(p.precio), `${p.id}: el mensaje lleva su precio`);
		assert.ok(texto.includes("S/29.90 al mes"), `${p.id}: el mensaje lleva el plan mensual`);
		assert.ok(texto.trimEnd().endsWith("?"), `${p.id}: el mensaje cierra con una pregunta`);
		const cifras = texto.match(/S\/\s?\d+(?:[.,]\d+)?/g) ?? [];
		assert.ok(cifras.length >= 2, `${p.id}: el mensaje lleva el precio y el plan`);
		for (const c of cifras) assert.ok(c === p.precio || c === "S/29.90", `${p.id}: cifra ajena en el mensaje: ${c}`);
	}
	assert.notEqual(PRODUCTOS[0].mensaje, PRODUCTOS[1].mensaje);
});

test("precios del encargo, pago del 100 % antes y nada de «pagas ese día»", () => {
	const pagina = leer("src/pages/tienda.astro");
	const datos = leer("src/lib/tienda.ts");
	const todo = pagina + datos;
	assert.doesNotMatch(todo, /pagas ese d[ií]a/i);
	assert.doesNotMatch(todo, /pago contra entrega|al instalar pagas|pagas al final/i);
	assert.match(datos, /S\/79/);
	assert.match(datos, /S\/29\.90 al mes/);
	// Las líneas de precio no hablan de permanencia; eso lo dice la pregunta frecuente.
	for (const p of PRODUCTOS) assert.doesNotMatch(`${p.precio} ${p.precioDetalle}`, /permanencia/i, p.id);
	assert.match(pagina, /Instalación S\/79 · Plan S\/29\.90 al mes<\/p>/);
	assert.match(pagina, /a: "Sí\. El plan mensual no tiene permanencia/);
	assert.match(datos, /S\/39/);
	assert.match(datos, /más S\/29\.90 al mes/);
	assert.match(todo, /100 %/);
	assert.match(datos, /3 días hábiles desde el pago/);
	assert.match(pagina, /Enviamos a Lima y provincias\. El costo depende del destino y del proveedor de envío; te lo confirmamos por WhatsApp antes de que pagues\./);
	assert.match(pagina, /Yape, Plin o transferencia bancaria\./);
	// La descripción del plan de la tarjeta vive una sola vez, en #plan-tarjeta (desde lib/tienda.ts).
	assert.match(datos, /Tu tarjeta digital en toguchi\.com\.pe con tu foto, nombre, cargo y logo/);
	assert.match(pagina, /\{PLAN_TARJETA\.descripcion\}/);
	assert.doesNotMatch(pagina, /\[COMPLETAR/);
	// La tarjeta se despacha en el plazo, no se instala ni se promete en la mano.
	assert.match(pagina, /La tarjeta NFC se prepara y despacha en \$\{PLAZO\}/);
	assert.match(pagina, /la tarjeta NFC se prepara y despacha en \$\{PLAZO\}, y el envío depende del destino/);
	assert.doesNotMatch(pagina, /De tu pedido a tu mostrador/);
	assert.match(pagina, /30 días desde la instalación \(stand\) o desde la recepción \(tarjeta\)/);
	assert.doesNotMatch(pagina, /más IGV|\+ ?IGV/i);
	// La métrica del plan son las aperturas del enlace (enmienda del 2026-08-31), no los escaneos.
	assert.match(pagina, /aperturas del enlace/);
	assert.doesNotMatch(pagina, /Conteo de escaneos/);
	assert.doesNotMatch(pagina, /tocaron o escanearon/);
	const html = join(APP, "dist/client/tienda.html");
	assert.match(pagina, /<AvisoLibro \/>/);
	// Sin el sello de Impactan, ni en la fuente ni en lo compilado.
	assert.doesNotMatch(pagina, /impactan/i);
	if (existsSync(html)) assert.doesNotMatch(readFileSync(html, "utf8"), /impactan/i);
});

test("las fotos son reales: ninguna marca [FOTO, y cada imagen lleva su alt", () => {
	const pagina = leer("src/pages/tienda.astro");
	const datos = leer("src/lib/tienda.ts");
	assert.doesNotMatch(pagina, /\[FOTO/, "marca de foto en la página");
	assert.doesNotMatch(datos, /\[FOTO/, "marca de foto en lib/tienda.ts");
	// Cada <Picture> o <Image> de la página lleva un alt que no está vacío.
	const imagenes = pagina.match(/<(?:Picture|Image|img)\b[\s\S]*?\/?>/g) ?? [];
	assert.ok(imagenes.length >= 2, "la página tiene la foto del hero y la de los productos");
	for (const img of imagenes) assert.match(img, /\balt=(?:"[^"\s][^"]*"|\{[^}\s][^}]*\})/, `sin alt: ${img}`);
	// Cada producto apunta a una foto que existe, con un alt que dice algo.
	for (const p of PRODUCTOS) {
		assert.ok(existsSync(join(APP, "src/assets/tienda", p.foto)), `${p.id}: falta ${p.foto}`);
		assert.ok(p.altFoto.trim().length > 10, `${p.id}: alt vacío`);
	}
	// Si hay una compilación, ninguna foto de /tienda sale sin alt (el logo del pie es decorativo: alt="").
	const html = join(APP, "dist/client/tienda.html");
	if (existsSync(html)) {
		const imgs = (readFileSync(html, "utf8").match(/<img\b[^>]*>/g) ?? []).filter((i) => /\.jpg\b/.test(i));
		assert.equal(imgs.length, 3, "las tres fotos están en el HTML");
		for (const img of imgs) assert.match(img, /\balt="[^"\s][^"]*"/, `sin alt: ${img}`);
	}
});

test("ningún dato del proveedor escrito a mano en la tienda", () => {
	const todo = leer("src/pages/tienda.astro") + leer("src/lib/tienda.ts");
	for (const v of Object.values(PROVEEDOR)) assert.ok(!todo.includes(v), `escrito a mano: ${v}`);
	assert.doesNotMatch(todo, /RUC\s*\d/);
});
