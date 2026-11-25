/**
 * Una D1 del libro LOCAL Y DESECHABLE, para las pruebas.
 *
 * Se crea en una carpeta temporal, con la misma orden de wrangler que la remota
 * (`d1 migrations apply`, sin `--remote`), y se consulta con la API que usa el Worker.
 * `cerrar` la borra. Nada de aqui toca la base remota (R-49).
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { getPlatformProxy } from "wrangler";

process.env.WRANGLER_SEND_METRICS = "false";
process.env.CLOUDFLARE_CF_FETCH_ENABLED = "false";

export const APP = fileURLToPath(new URL("..", import.meta.url));
export const BASE = "libro-reclamaciones";
const CONFIG = join(APP, "libro.wrangler.jsonc");

export type Valor = string | number | null;
export type Fila = Record<string, Valor>;
export interface Sentencia {
	bind(...v: Valor[]): Sentencia;
	all<T = Fila>(): Promise<{ results: T[] }>;
	first<T = Fila>(): Promise<T | null>;
	run(): Promise<unknown>;
}
export interface Base {
	prepare(sql: string): Sentencia;
	batch(s: Sentencia[]): Promise<unknown>;
}

/** Una orden de wrangler contra la base local de esa carpeta. Nunca la remota. */
export function wranglerLocal(carpeta: string, ...args: string[]): string {
	const bin = join(dirname(createRequire(import.meta.url).resolve("wrangler/package.json")), "bin", "wrangler.js");
	return execFileSync(process.execPath, [bin, ...args, "--local", "-c", CONFIG, "--persist-to", carpeta], {
		cwd: APP,
		encoding: "utf8",
		stdio: ["ignore", "pipe", "pipe"],
	});
}

export async function abrirBase(): Promise<{ db: Base; wrangler: (...args: string[]) => string; cerrar: () => Promise<void> }> {
	// Ruta corta: el archivo de la base lleva 64 caracteres y Windows corta en 260.
	const carpeta = mkdtempSync(join(tmpdir(), "lr-"));
	const wrangler = (...args: string[]): string => wranglerLocal(carpeta, ...args);
	wrangler("d1", "migrations", "apply", BASE);
	const proxy = await getPlatformProxy<{ LIBRO: Base }>({ configPath: CONFIG, persist: { path: join(carpeta, "v3") } });
	return {
		db: proxy.env.LIBRO,
		wrangler,
		cerrar: async () => {
			await proxy.dispose();
			rmSync(carpeta, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
		},
	};
}
