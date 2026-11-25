/**
 * LA CONSTANCIA: la hoja completa, con el orden y los nombres del formato oficial
 * (`Hoja_Reclamacion_Virtual_TOGUCHI.pdf`, carpeta del encargo), lista para imprimir.
 *
 * Sale de la fila que devolvio la base y no de lo que escribio el navegador: lo que
 * se entrega es lo que quedo registrado.
 *
 * Se arma en un solo sitio y sirve para los dos caminos: con JavaScript, la pagina
 * del libro pone el fragmento; sin JavaScript, la respuesta es la pagina entera. Lleva
 * su propio estilo porque la segunda no tiene el del sitio.
 *
 * NO EXISTE UNA DIRECCION PARA VOLVER A VERLA. Los numeros son seguidos: con una, se
 * podria leer la hoja de otra persona probando numeros.
 */
import { PROVEEDOR, RUTAS_LEGALES } from "@toguchi/shared";
import type { HojaRegistrada } from "./registro.ts";
import { NOTAS } from "./notas.ts";

export function escapar(v: string): string {
	return v.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

/** AAAA-MM-DD -> DD/MM/AAAA. */
function dma(fecha: string): string {
	return fecha.split("-").reverse().join("/");
}

/** 1234550 -> «S/ 12,345.50». */
export function soles(centimos: number): string {
	const enteros = String(Math.floor(centimos / 100)).replace(/\B(?=(\d{3})+$)/g, ",");
	return `S/ ${enteros}.${String(centimos % 100).padStart(2, "0")}`;
}

const ESTILO = `
.hoja-lr{background:#fff;color:#111;border:1px solid #111;font-size:14px;line-height:1.45;overflow-wrap:anywhere;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.hoja-lr *{margin:0}
.hoja-lr header{display:flex;flex-wrap:wrap;border-bottom:1px solid #111}
.hoja-lr header>div{flex:1 1 14rem;padding:10px 12px}
.hoja-lr h2{font-size:14px;font-weight:700;text-transform:uppercase}
.hoja-lr h3{padding:6px 12px;background:#ddd;border-block:1px solid #111;font-size:13px;font-weight:700;text-transform:uppercase;break-after:avoid}
.hoja-lr dl{padding:6px 12px}
.hoja-lr dl>div{display:flex;flex-wrap:wrap;gap:0 8px;padding:3px 0}
.hoja-lr dt{flex:0 0 10rem;font-weight:700}
.hoja-lr dd{flex:1 1 12rem;white-space:pre-wrap}
.hoja-lr p{padding:6px 12px}
.hoja-lr header p{padding:4px 0 0}
.hoja-lr footer{border-top:1px solid #111;font-size:12px}
.hoja-lr footer p{padding:3px 12px}
@media print{
@page{size:A4;margin:12mm}
html,body{background:#fff!important}
body>:not(main){display:none!important}
main>div{max-width:none!important;padding:0!important}
.hoja-lr{font-size:12px}
.hoja-lr h2,.hoja-lr h3{font-size:12px}
.hoja-lr footer{font-size:10px;break-inside:avoid}
}`;

function filas(pares: readonly (readonly [string, string])[]): string {
	return `<dl>${pares.map(([k, v]) => `<div><dt>${k}:</dt><dd>${escapar(v)}</dd></div>`).join("")}</dl>`;
}

/** El fragmento de la hoja. Todo valor pasa por `escapar`. */
export function hojaHTML(h: HojaRegistrada): string {
	const cuando = `${dma(h.fecha_registro)}, ${h.hora_registro} (hora de Lima)`;
	const vacio = "—";
	return `<style>${ESTILO}</style>
<article class="hoja-lr" aria-label="Hoja de Reclamación N° ${escapar(h.numero)}">
<header>
<div><h2>Libro de Reclamaciones</h2><p>Fecha: ${escapar(cuando)}</p></div>
<div><h2>Hoja de reclamación</h2><p>N° <strong>${escapar(h.numero)}</strong></p></div>
</header>
${filas([
	["Proveedor", PROVEEDOR.razonSocial],
	["RUC", PROVEEDOR.ruc],
	["Domicilio", PROVEEDOR.domicilio],
])}
<h3>1. Identificación del consumidor reclamante</h3>
${filas([
	["Nombre", h.nombre],
	["DNI / CE", `${h.tipo_documento} ${h.numero_documento}`],
	["Domicilio", h.domicilio],
	["Teléfono", h.telefono ?? vacio],
	["E-mail", h.email ?? vacio],
	["Si es menor de edad, nombre del padre, madre o apoderado", h.apoderado ?? vacio],
])}
<h3>2. Identificación del bien contratado</h3>
${filas([
	[h.bien_tipo === "producto" ? "Producto" : "Servicio", h.bien_nombre],
	["Monto reclamado", h.monto_centimos === null ? vacio : soles(h.monto_centimos)],
	["Descripción", h.descripcion ?? vacio],
])}
<h3>3. Detalle de la reclamación y pedido del consumidor</h3>
${filas([
	["Reclamo o queja", h.tipo === "reclamo" ? "RECLAMO (1)" : "QUEJA (2)"],
	["Detalle", h.detalle],
	["Pedido", h.pedido],
	["Firma del consumidor", `Declaró que la información es verídica al enviar esta hoja, el ${cuando}.`],
])}
<h3>4. Observaciones y acciones adoptadas por el proveedor</h3>
<p>La completa TOGUCHI al responder, con la fecha de comunicación de la respuesta.</p>
<footer>
${NOTAS.map((n) => `<p>${n.numero ? `${n.numero} <strong>${n.termino}</strong>: ` : ""}${n.texto}</p>`).join("\n")}
<p><strong>HOJA DE RECLAMACIÓN VIRTUAL</strong></p>
</footer>
</article>`;
}

function pagina(titulo: string, cuerpo: string): string {
	return `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${escapar(titulo)}</title>
<style>body{margin:0;background:#f4f4f4;color:#111;font-family:system-ui,sans-serif;line-height:1.5}main>div{max-width:48rem;margin:0 auto;padding:24px 16px}@media print{.no-imprimir{display:none}}</style>
</head>
<body><main><div>${cuerpo}</div></main></body>
</html>`;
}

const CORREO = `<a href="mailto:${PROVEEDOR.correo}">${PROVEEDOR.correo}</a>`;

/** La respuesta a un envio sin JavaScript: la constancia. */
export function paginaConstancia(h: HojaRegistrada): string {
	return pagina(
		`Hoja de Reclamación N° ${h.numero}`,
		`<div class="no-imprimir">
<h1>Tu hoja quedó registrada</h1>
<p>N° <strong>${escapar(h.numero)}</strong>. Te responderemos a más tardar el ${escapar(dma(h.fecha_limite))}.</p>
<p>Guárdala ahora con la opción Imprimir de tu navegador: al cerrar esta página no se puede volver a ver.</p>
</div>
${hojaHTML(h)}`,
	);
}

/** La respuesta a un envio sin JavaScript que no se registro. */
export function paginaRechazo(errores: Readonly<Record<string, string>>): string {
	return pagina(
		"La hoja no se registró",
		`<h1>La hoja no se registró</h1>
<ul>${Object.values(errores).map((m) => `<li>${escapar(m)}</li>`).join("")}</ul>
<p>Vuelve atrás en tu navegador para corregirla y enviarla otra vez, o abre de nuevo el <a href="${RUTAS_LEGALES.libro}">Libro de Reclamaciones</a>. Si no puedes registrarla, escríbenos a ${CORREO}.</p>`,
	);
}
