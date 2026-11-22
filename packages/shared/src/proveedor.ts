/**
 * DATOS DEL PROVEEDOR: el unico sitio donde se escriben.
 *
 * La empresa es una sola, con un solo RUC, asi que estos datos existen una vez.
 * Toda pagina o componente que los muestre los importa de aqui; una copia
 * escrita a mano en `apps/` es un defecto, y la prueba 6 del encargo del Libro
 * de Reclamaciones la busca: un `git grep` del RUC en `apps/` no debe encontrar
 * ninguna fuera de `apps/landing/public/tarjeta/`, que es la excepcion declarada
 * por Katsumi el 2026-11-22 (tarjetas estaticas que no pueden importar).
 *
 * Fuente de cada dato:
 * - razon social, RUC y domicilio: la Hoja de Reclamacion Virtual generada en
 *   Indecopi (carpeta del encargo, `Hoja_Reclamacion_Virtual_TOGUCHI.pdf`) y el
 *   propio encargo, que coinciden;
 * - correo: el encargo, y es el que ya publica la tarjeta del sitio.
 */
export const PROVEEDOR = {
	razonSocial: "TOGUCHI INGENIERÍA Y SERVICIOS S.A.C.",
	ruc: "20616012798",
	domicilio: "Jr. Federico Gallese 536, San Miguel",
	correo: "katsumi@toguchi.com.pe",
} as const;
