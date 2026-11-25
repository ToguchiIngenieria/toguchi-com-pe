/**
 * VALIDACION DE LA HOJA DE RECLAMACION VIRTUAL.
 *
 * Un solo modulo para el navegador y para el servidor: las mismas reglas y los
 * mismos mensajes en los dos lados. La validacion del navegador es comodidad;
 * la del servidor es la frontera, porque un POST fabricado a mano salta la
 * primera (lo mismo que se midio en /api/contacto, D-62).
 *
 * LOS CAMPOS SON LOS DEL FORMATO OFICIAL, EN SU ORDEN, Y NINGUNO MAS. La fuente
 * es la Hoja de Reclamacion Virtual generada en Indecopi (carpeta del encargo,
 * `Hoja_Reclamacion_Virtual_TOGUCHI.pdf`). Indecopi ha multado por pedir datos
 * de mas en el libro virtual, asi que aqui no se agrega ninguno y no se vuelve
 * obligatorio ninguno que el formato no necesite para tramitar la hoja.
 *
 * Que es obligatorio y por que. [VERIFICAR con abogado] (Katsumi, 2026-11-22:
 * queda marcado y no bloquea).
 * - Obligatorios: nombre, documento, domicilio, el bien contratado, reclamo o
 *   queja, detalle, pedido y la declaracion de veracidad (la firma, decision de
 *   Katsumi del 2026-11-22). Sin ellos la hoja no identifica a quien reclama ni
 *   dice que reclama, y la respuesta escrita necesita a donde llegar: el
 *   domicilio basta para una carta.
 * - Opcionales: telefono, e-mail, padre/madre/apoderado (solo si es menor de
 *   edad), monto reclamado (una queja puede no tener monto) y descripcion del
 *   bien. Si vienen, se valida su formato.
 *
 * Formatos. DNI: 8 digitos. CE: de 6 a 12 letras o digitos
 * [VERIFICAR con abogado: formato del carne de extranjeria]. Telefono: de 6 a 15 digitos,
 * admitiendo espacios, guiones, parentesis y un + inicial, para no rechazar un
 * fijo con codigo de ciudad ni un numero extranjero. Monto: importe en soles
 * con hasta dos decimales.
 */

export const LIMITES = {
	nombre: 150,
	numero_documento: 12,
	domicilio: 250,
	telefono: 20,
	email: 254,
	apoderado: 150,
	monto: 20,
	descripcion: 500,
	detalle: 3000,
	pedido: 2000,
} as const;

export const TIPOS_DOCUMENTO = ["DNI", "CE"] as const;
export const TIPOS_HOJA = ["reclamo", "queja"] as const;
export const VALOR_DECLARACION = "si";

export type TipoDocumento = (typeof TIPOS_DOCUMENTO)[number];
export type TipoHoja = (typeof TIPOS_HOJA)[number];

export interface Hoja {
	nombre: string;
	tipo_documento: TipoDocumento;
	numero_documento: string;
	domicilio: string;
	telefono: string;
	email: string;
	apoderado: string;
	bien: string;
	monto: string;
	descripcion: string;
	tipo: TipoHoja;
	detalle: string;
	pedido: string;
}

/** Campo -> mensaje. Vacio si la hoja es valida. */
export type Errores = Record<string, string>;

export type Resultado = { ok: true; hoja: Hoja } | { ok: false; errores: Errores };

const RE_DNI = /^\d{8}$/;
const RE_CE = /^[A-Za-z0-9]{6,12}$/;
const RE_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const RE_TELEFONO = /^\d{6,15}$/;
const RE_MONTO = /^\d{1,9}(\.\d{1,2})?$/;

/**
 * El navegador cuenta cada salto de linea como un caracter y lo envia como dos
 * (CRLF): sin volver a LF, un detalle que cabe alli no cabe aqui. Los caracteres de
 * control se quitan porque no se ven, y SQLite deja de contar en el primer nulo.
 */
function texto(v: unknown): string {
	if (typeof v !== "string") return "";
	return v
		.replace(/\r\n?/g, "\n")
		.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "")
		.trim();
}

/** El monto normalizado (sin «S/», con punto decimal), o null si no es un importe. */
export function normalizarMonto(v: string): string | null {
	const s = v.replace(/^S\/\.?\s*/i, "").replace(/\s+/g, "").replace(",", ".");
	return RE_MONTO.test(s) ? s : null;
}

export function validarHoja(entrada: Record<string, unknown>, bienesValidos: ReadonlySet<string>): Resultado {
	const e: Errores = {};
	const v = (k: string) => texto(entrada[k]);

	const nombre = v("nombre");
	const tipoDoc = v("tipo_documento");
	const numDoc = v("numero_documento");
	const domicilio = v("domicilio");
	const telefono = v("telefono");
	const email = v("email");
	const apoderado = v("apoderado");
	const bien = v("bien");
	const monto = v("monto");
	const descripcion = v("descripcion");
	const tipo = v("tipo");
	const detalle = v("detalle");
	const pedido = v("pedido");
	const declaracion = v("declaracion");

	const largo = (k: keyof typeof LIMITES, valor: string) => {
		if (valor.length > LIMITES[k]) e[k] = `Máximo ${LIMITES[k]} caracteres.`;
	};

	// 1. Identificacion del consumidor reclamante
	if (!nombre) e.nombre = "Escribe tu nombre completo.";
	else largo("nombre", nombre);

	if (!(TIPOS_DOCUMENTO as readonly string[]).includes(tipoDoc)) {
		e.tipo_documento = "Elige DNI o CE.";
	}
	if (!numDoc) e.numero_documento = "Escribe el número de tu documento.";
	else if (tipoDoc === "DNI" && !RE_DNI.test(numDoc)) e.numero_documento = "El DNI tiene 8 dígitos.";
	else if (tipoDoc === "CE" && !RE_CE.test(numDoc)) e.numero_documento = "El CE tiene de 6 a 12 letras o dígitos, sin espacios.";

	if (!domicilio) e.domicilio = "Escribe tu domicilio.";
	else largo("domicilio", domicilio);

	if (telefono) {
		const digitos = telefono.replace(/[\s().-]/g, "").replace(/^\+/, "");
		if (telefono.length > LIMITES.telefono || !RE_TELEFONO.test(digitos)) {
			e.telefono = "Escribe un teléfono válido: de 6 a 15 dígitos.";
		}
	}

	if (email) {
		if (email.length > LIMITES.email || !RE_EMAIL.test(email)) e.email = "Escribe un e-mail válido.";
	}

	largo("apoderado", apoderado);

	// 2. Identificacion del bien contratado
	if (!bien) e.bien = "Elige el producto o servicio.";
	else if (!bienesValidos.has(bien)) e.bien = "Elige una opción de la lista.";

	let montoNormalizado = "";
	if (monto) {
		const m = monto.length > LIMITES.monto ? null : normalizarMonto(monto);
		if (m === null) e.monto = "Escribe el monto en soles, con hasta dos decimales (por ejemplo, 150.50).";
		else montoNormalizado = m;
	}

	largo("descripcion", descripcion);

	// 3. Detalle de la reclamacion y pedido del consumidor
	if (!(TIPOS_HOJA as readonly string[]).includes(tipo)) e.tipo = "Elige si es un reclamo o una queja.";

	if (!detalle) e.detalle = "Escribe el detalle.";
	else largo("detalle", detalle);

	if (!pedido) e.pedido = "Escribe tu pedido.";
	else largo("pedido", pedido);

	// Firma del consumidor (decision de Katsumi del 2026-11-22)
	if (declaracion !== VALOR_DECLARACION) e.declaracion = "Marca la declaración para enviar la hoja.";

	if (Object.keys(e).length > 0) return { ok: false, errores: e };

	return {
		ok: true,
		hoja: {
			nombre,
			tipo_documento: tipoDoc as TipoDocumento,
			numero_documento: tipoDoc === "CE" ? numDoc.toUpperCase() : numDoc,
			domicilio,
			telefono,
			email,
			apoderado,
			bien,
			monto: montoNormalizado,
			descripcion,
			tipo: tipo as TipoHoja,
			detalle,
			pedido,
		},
	};
}
