import { browser } from '$app/environment';

/** Hasta cuánto se espera al backend para armar el HTML en el servidor. */
const ESPERA_MS = 3000;

/**
 * Datos para el HTML que arma el servidor (lo que leen los buscadores y las vistas previas al
 * compartir). En el navegador devuelve undefined: cada pantalla pide sus datos como siempre. Si el
 * backend tarda (Render dormido) o falla, la página sale sin esos datos y el navegador los pide.
 */
export async function precargar<T>(pedir: () => Promise<T>): Promise<T | undefined> {
	if (browser) return undefined;
	let espera: Parameters<typeof clearTimeout>[0];
	try {
		return await Promise.race([
			pedir(),
			new Promise<undefined>((ok) => (espera = setTimeout(ok, ESPERA_MS)))
		]);
	} catch {
		return undefined;
	} finally {
		clearTimeout(espera);
	}
}
