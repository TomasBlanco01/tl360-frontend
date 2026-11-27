import type { Empresa } from '$lib/types';

const escapar = (s: string) =>
	s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/**
 * Etiquetas de una ficha para buscadores y para la vista previa al compartir (WhatsApp, redes).
 * `url` es la dirección canónica (con el slug). Devuelve HTML con cada valor escapado.
 */
export function metaFicha(e: Empresa, url: string): string {
	const texto = (e.descripcion || e.slogan || `${e.rubro ?? 'Comercio'} en ${e.direccion}`).trim();
	const descripcion = texto.length > 160 ? `${texto.slice(0, 157)}...` : texto;
	const imagen = e.fotos?.[0];
	const meta = [
		['og:type', 'business.business'],
		['og:title', `${e.nombre} — TL360`],
		['og:description', descripcion],
		['og:url', url],
		...(imagen ? [['og:image', imagen]] : [])
	];
	return [
		...meta.map(([p, c]) => `<meta property="${p}" content="${escapar(c)}" />`),
		`<meta name="description" content="${escapar(descripcion)}" />`,
		`<link rel="canonical" href="${escapar(url)}" />`,
		`<meta name="twitter:card" content="${imagen ? 'summary_large_image' : 'summary'}" />`
	].join('');
}
