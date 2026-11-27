# @toguchi/shared

Fuente única de lo que todas las secciones de venta de TOGUCHI comparten:

| Qué | Dónde |
|---|---|
| Datos del proveedor: razón social, RUC, domicilio y correo | `src/proveedor.ts` |
| Direcciones canónicas del Libro de Reclamaciones, la Política de privacidad y los Términos y condiciones | `src/urls.ts` |
| Registro de secciones de venta: nombre, ancla en los términos, si está activa y qué vende | `src/secciones.ts` |
| `PieLegal`: los tres enlaces legales, juntos | `src/PieLegal.astro` |
| `AvisoLibro`: el aviso oficial de Indecopi, enlazado al libro | `src/AvisoLibro.astro` |

**Principio: un proveedor, un juego de documentos, un libro.** La empresa tiene un solo RUC, así
que hay un solo Libro de Reclamaciones, con un solo correlativo, una Política de privacidad y unos
Términos y condiciones. Viven en `toguchi.com.pe` y ninguna sección los copia: todas enlazan a ellos.

Los textos legales se muestran solo en sus direcciones canónicas, dentro de `apps/landing`, y toda
otra sección enlaza a ellas. El paquete guarda sus URL y el registro del que dependen sus anexos y
apartados. Excepción: los textos de la tienda (su anexo C, el apartado B.10 de sus planes y su
apartado de privacidad) están en `src/legal-tienda.ts`, cuyas funciones devuelven `null` mientras la
tienda tenga `activa: false`; las páginas los pintan con `ApartadoLegal.astro` y `TextoLegal.astro`,
y `apps/landing/test/legal-tienda.test.ts` comprueba que no aparecen cerrada y sí abierta.

## Cómo se usa

```astro
---
import { PROVEEDOR } from "@toguchi/shared";
import PieLegal from "@toguchi/shared/PieLegal.astro";
import AvisoLibro from "@toguchi/shared/AvisoLibro.astro";
---
<p>{PROVEEDOR.razonSocial} · RUC {PROVEEDOR.ruc}</p>
<PieLegal />                       <!-- dentro de toguchi.com.pe -->
<PieLegal enlaces="absolutos" />   <!-- desde otro dominio o subdominio -->
```

Una app que consuma este paquete:

- lo declara como dependencia (`"@toguchi/shared": "*"`) y regenera `package-lock.json` en la raíz;
- es una app de Astro, porque los componentes son `.astro` y la imagen del aviso la procesa su build;
- escanea el paquete con Tailwind, porque Tailwind solo mira la app que compila: en su CSS,
  `@source "<ruta relativa>/packages/shared/src";` (en `apps/landing` es `../../../../packages/shared/src`);
- define en su `@theme` los colores `silver`, `primary` y `darker`, que usan los componentes.

## Cómo se suma una sección de venta

1. **Agregarla al registro** en `src/secciones.ts`, con `activa: false`: su `id`, su `nombre`, su
   `anclaTerminos` y sus `bienes`. Cada bien declara si es `producto` o `servicio`, que son las dos
   casillas del formato oficial de la hoja.
2. **Escribir su anexo de términos** en `apps/landing/src/pages/terminos-y-condiciones.astro`, con
   `id` igual a su `anclaTerminos` y detrás de `seccionActiva("<id>")`, y su línea en el índice de
   anexos de la parte general.
3. **Escribir su apartado de privacidad** en `apps/landing/src/pages/politica-de-privacidad.astro`,
   detrás de `seccionActiva("<id>")`, si la sección recoge datos: qué datos, para qué, base legal,
   encargados y transferencia internacional, y plazo de conservación. Lo que no conste se marca
   `[COMPLETAR]`.
4. **Declarar sus productos o servicios para el libro.** No hace falta nada más: el formulario
   arma sus opciones con `opcionesLibro()`, que agrupa por sección y omite las inactivas, y el
   servidor acepta lo que devuelve `bienesActivos()`. El libro no lleva campos nuevos.
5. **Usar `PieLegal`** en el pie de todas sus páginas.
6. **Si vive en otro dominio o subdominio**, usar `<PieLegal enlaces="absolutos" />` y poner
   `<AvisoLibro enlaces="absolutos" />` en su propia portada, porque Indecopi pide el aviso en la
   página de inicio de cada portal.
   `[VERIFICAR con Katsumi o un abogado: que un portal en otro dominio cumpla enlazando al libro alojado en toguchi.com.pe]`
7. **Abrirla:** cambiar `activa` a `true` cuando la sección abra, **con la aprobación de Katsumi**.
   Con eso aparecen a la vez su anexo, su apartado de privacidad y sus opciones en el libro, y
   ninguno antes.

Comprobación antes de abrirla: compilar con la sección en `false` y buscar en `apps/landing/dist/client`
su anexo, su apartado y sus productos (cero); compilar con `true` y volver a buscar (presentes).

## Vistas previas de ramas: nunca contra los datos de producción

Hoy las builds de ramas de vista previa están **apagadas**: en Workers Builds, pestaña Builds →
*Previews Base*, «Builds for Preview branches» está desactivado (captura de Katsumi del
2026-11-22). Empujar una rama que no sea `main` no compila ni publica nada.

**Condición, decidida por Katsumi el 2026-11-22:** si alguna vez se encienden, **antes** se
configuran bindings de prueba para las vistas previas, con un KV y una D1 aparte. Sin eso, una
vista previa del Libro de Reclamaciones o del formulario de contacto escribiría en el KV `LEADS` y
en la D1 del libro de producción. La Fase 2 del libro no arranca sin tener esto resuelto.

**Resuelto el 2026-11-24 (Katsumi): esta es la condición vigente para la Fase 2.** Las builds de
ramas siguen apagadas, y el binding de la D1 del libro va solo en el entorno de producción del
wrangler, sin binding por defecto para otros entornos: en el nivel superior de
`apps/landing/wrangler.jsonc`, que es producción, y nunca en un bloque `env` ni en `previews`, ni con
`preview_database_id`. Wrangler no hereda `d1_databases` a un `env`, y `previews` declara los suyos
(leído en wrangler 4.120.0). Lo que no cubre: `wrangler versions upload` usa el nivel superior y
llevaría ese binding, y por eso las builds de ramas no se encienden sin cambiar esto antes.
