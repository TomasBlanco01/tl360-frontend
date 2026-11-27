import type { PageLoad } from './$types';
import { api } from '$lib/api';
import { precargar } from '$lib/ssr';
import type { Empresa, Rubro } from '$lib/types';

// Página pública: se arma en el servidor para los buscadores (ver +layout.ts).
export const ssr = true;

export const load: PageLoad = async () => {
	const [rubros, empresas] = await Promise.all([
		precargar(() => api.get<Rubro[]>('/rubros')),
		precargar(() => api.get<Empresa[]>('/empresas?limit=6'))
	]);
	return { rubros, empresas };
};
