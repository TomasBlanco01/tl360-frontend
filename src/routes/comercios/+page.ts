import type { PageLoad } from './$types';
import { api } from '$lib/api';
import { consultaDirectorio } from '$lib/busqueda';
import { parsearEtiquetasParam } from '$lib/etiquetas';
import { precargar } from '$lib/ssr';
import type { Empresa, Rubro } from '$lib/types';

// Página pública: se arma en el servidor para los buscadores (ver +layout.ts).
export const ssr = true;

export const load: PageLoad = async ({ url }) => {
	const p = url.searchParams;
	const [rubros, empresas] = await Promise.all([
		precargar(() => api.get<Rubro[]>('/rubros')),
		precargar(() =>
			api.get<Empresa[]>(
				consultaDirectorio(
					p.get('q') ?? '',
					p.get('categoria') ?? '',
					parsearEtiquetasParam(p.get('etiquetas')),
					0
				)
			)
		)
	]);
	return { rubros, empresas };
};
