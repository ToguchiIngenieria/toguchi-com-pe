// @ts-check
import { defineConfig } from 'astro/config';

import tailwindcss from '@tailwindcss/vite';

import cloudflare from '@astrojs/cloudflare';

import tarjetas from './src/integrations/tarjetas.mjs';

// https://astro.build/config
export default defineConfig({
  // Cada pagina como archivo (`libro-de-reclamaciones.html`) y no como carpeta
  // (`libro-de-reclamaciones/index.html`). Con carpeta, los assets de Cloudflare
  // responden 307 a la direccion sin barra y la mandan a la que lleva barra, y
  // las direcciones canonicas del Libro de Reclamaciones y de los textos legales
  // son sin barra (medido el 2026-11-22). La portada sigue siendo `index.html`.
  build: {
    format: 'file'
  },

  vite: {
    plugins: [tailwindcss()]
  },

  // Pone en las tarjetas el enlace a la politica, con la ruta de @toguchi/shared.
  integrations: [tarjetas()],

  adapter: cloudflare()
});