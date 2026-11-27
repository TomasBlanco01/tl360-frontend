import { redirect } from '@sveltejs/kit';
import type { PageLoad } from './$types';
import { api } from '$lib/api';
import { precargar } from '$lib/ssr';
import type { Empresa, HorariosPorDia, Oferta } from '$lib/types';

// Página pública: se arma en el servidor para los buscadores y la vista previa al compartir.
export const ssr = true;

export const load: PageLoad = async ({ params }) => {
	const [empresa, horarios, oferta] = await Promise.all([
		precargar(() => api.get<Empresa>(`/empresas/${params.id}`)),
		precargar(() => api.get<HorariosPorDia>(`/empresas/horarios/${params.id}`)),
		precargar(() => api.get<Oferta>(`/empresas/${params.id}/servicios`))
	]);
	// SEO: la URL canónica es el slug.
	if (empresa?.slug && params.id !== empresa.slug && /^\d+$/.test(params.id))
		redirect(301, `/comercios/${empresa.slug}`);
	// Sin los horarios la ficha diría "sin agenda": en ese caso la pide entera el navegador.
	return horarios ? { empresa, horarios, oferta } : { empresa: undefined, horarios: undefined };
};
