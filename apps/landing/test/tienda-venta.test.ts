/**
 * Pruebas de las mejoras de venta de /tienda: enlace a la demo de la tarjeta,
 * sección «Tu plan trabaja cada mes» y preguntas nuevas.
 *
 *     node --test apps/landing/test/tienda-venta.test.ts
 *
 * Lee la fuente de tienda.astro, como tienda.test.ts; si hay una compilación,
 * revisa también dist/client/tienda.html.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { TARJETA } from "../src/lib/tienda.ts";

const APP = fileURLToPath(new URL("..", import.meta.url));
const pagina = readFileSync(join(APP, "src/pages/tienda.astro"), "utf8");
const HTML = join(APP, "dist/client/tienda.html");
const DEMO = "https://toguchi.com.pe/tarjeta";

/** Pares { q, a } del arreglo `preguntas` de la fuente. */
function preguntasFuente(): { q: string; a: string }[] {
	const inicio = pagina.indexOf("const preguntas");
	const fin = pagina.indexOf("const preguntasVisibles");
	assert.ok(inicio >= 0 && fin > inicio, "el arreglo preguntas y su filtro están en la fuente");
	const bloque = pagina.slice(inicio, fin);
	return [...bloque.matchAll(/q:\s*"([^"]*)",\s*a:\s*(?:"([^"]*)"|`([^`]*)`)/g)].map((m) => ({
		q: m[1],
		a: m[2] ?? m[3] ?? "",
	}));
}

test("la tarjeta lleva un enlace secundario a la demo, con su texto, target y rel", () => {
	assert.match(pagina, /const DEMO_TARJETA = "https:\/\/toguchi\.com\.pe\/tarjeta";/);
	assert.match(pagina, /import \{[^}]*\bTARJETA\b[^}]*\} from "\.\.\/lib\/tienda\.ts";/);
	const demo = pagina.match(/\{p\.id === TARJETA\.id && \(\s*<a([\s\S]*?)>([^<]*)<\/a>/);
	assert.ok(demo, "el enlace demo solo sale cuando p.id es TARJETA.id");
	const [, attrs, texto] = demo;
	assert.equal(texto.trim(), "Mira una tarjeta real funcionando");
	assert.match(attrs, /href=\{DEMO_TARJETA\}/);
	assert.match(attrs, /target="_blank"/);
	assert.match(attrs, /rel="noopener"/);
	assert.doesNotMatch(attrs, /bg-primary/, "es un enlace secundario, no el botón primario");
	assert.equal(TARJETA.id, "tienda-tarjeta-nfc");
});

test("la sección «Tu plan trabaja cada mes» va junto a #plan, sin el reporte en la tarjeta, y cierra sin penalidad", () => {
	const plan = pagina.indexOf('id="plan"');
	const seccion = pagina.indexOf('id="plan-cada-mes"');
	const preguntas = pagina.indexOf('id="preguntas"');
	assert.ok(plan >= 0 && seccion > plan && preguntas > seccion, "la sección va entre #plan y #preguntas");
	assert.match(pagina, /Tu plan trabaja cada mes/);
	assert.match(pagina, /Lo cancelas cuando quieras, sin penalidad\./);
	assert.match(pagina, /Si cambian tus datos, los actualizamos\./);
	assert.match(pagina, /lo redirigimos sin fabricar otra pieza/);
	// El reporte mensual es del plan del stand (B.10): nunca en una línea de la tarjeta.
	const trabaja = pagina.slice(pagina.indexOf("const trabaja"), pagina.indexOf("const preguntas"));
	for (const linea of trabaja.split("\n").filter((l) => /reporte/i.test(l))) {
		assert.match(linea, /stand/i, `reporte sin stand: ${linea}`);
		assert.doesNotMatch(linea, /tarjeta/i, `reporte atribuido a la tarjeta: ${linea}`);
	}
	// Sin promesas de soporte que no estén en los Términos.
	assert.doesNotMatch(pagina, /soporte|24\/7|horario de atenci[oó]n|tiempo de respuesta/i);
});

test("las tres preguntas nuevas están en la fuente; la demo lleva a toguchi.com.pe/tarjeta", () => {
	const ps = preguntasFuente();
	const q = (re: RegExp) => ps.find((p) => re.test(p.q));
	assert.ok(q(/pierdo|perd|rob/i), "pregunta de pérdida o robo");
	assert.ok(q(/iPhone/), "pregunta de iPhone");
	const demo = q(/^¿Puedo verlo funcionando antes de comprar\?$/);
	assert.ok(demo, "pregunta de la demo");
	assert.match(demo.a, /toguchi\.com\.pe\/tarjeta/);
	assert.match(pagina, /enlace: DEMO_TARJETA/);
});

test("las preguntas con respuesta vacía no se muestran", () => {
	assert.match(pagina, /const preguntasVisibles = preguntas\.filter\(\(f\) => f\.a\.trim\(\) !== ""\);/);
	assert.match(pagina, /\{preguntasVisibles\.map\(/);
	assert.doesNotMatch(pagina, /\{preguntas\.map\(/);
});

test("ninguna cifra S/ fuera de S/79, S/39, S/29.90 y S/299", () => {
	const permitidas = new Set(["S/79", "S/39", "S/29.90", "S/299"]);
	for (const m of pagina.matchAll(/S\/\s*[\d.,]+\d/g)) {
		assert.ok(permitidas.has(m[0].replace(/\s/g, "")), `cifra no permitida: ${m[0]}`);
	}
});

test("si hay compilación: el enlace demo está en el HTML y ninguna pregunta sale con la respuesta vacía", (t) => {
	if (!existsSync(HTML)) {
		t.skip("no hay dist/client/tienda.html");
		return;
	}
	const html = readFileSync(HTML, "utf8");
	assert.match(html, new RegExp(`<a[^>]*href="${DEMO.replace(/[./]/g, "\\$&")}"[^>]*>\\s*Mira una tarjeta real funcionando\\s*</a>`));
	const detalles = html.match(/<details\b[\s\S]*?<\/details>/g) ?? [];
	assert.ok(detalles.length > 0, "hay preguntas en el HTML");
	for (const d of detalles) {
		const r = d.match(/<\/summary>\s*<p\b[^>]*>([\s\S]*?)<\/p>/);
		assert.ok(r, `pregunta sin respuesta: ${d.slice(0, 120)}`);
		assert.ok(r[1].replace(/<[^>]*>/g, "").trim().length > 0, `respuesta vacía: ${d.slice(0, 120)}`);
	}
	for (const p of preguntasFuente().filter((x) => x.a.trim() === "")) {
		assert.ok(!html.includes(p.q), `sale una pregunta sin respuesta: ${p.q}`);
	}
});
