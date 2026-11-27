import type { RequestHandler } from './$types';
import { PUBLIC_API_URL } from '$env/static/public';

const PAGINA = 1000; // el máximo que acepta la API por pedido

/** Sitemap con las páginas públicas y la ficha de cada comercio, para buscadores. */
export const GET: RequestHandler = async ({ url, fetch }) => {
	const slugs: string[] = [];
	for (let offset = 0; ; offset += PAGINA) {
		const res = await fetch(`${PUBLIC_API_URL}/api/empresas?limit=${PAGINA}&offset=${offset}`);
		if (!res.ok) return new Response('No se pudo armar el sitemap', { status: 503 });
		const pagina: { id: number; slug?: string | null }[] = await res.json();
		slugs.push(...pagina.map((e) => e.slug || String(e.id)));
		if (pagina.length < PAGINA) break;
	}
	// Cada rubro tiene su listado (/comercios?categoria=ID), que también se arma en el servidor.
	const rubrosRes = await fetch(`${PUBLIC_API_URL}/api/rubros`);
	const rubros: { id: number; cantidad?: number }[] = rubrosRes.ok ? await rubrosRes.json() : [];
	const rutas = [
		'/',
		'/comercios',
		'/mapa',
		'/privacidad',
		'/publicitar',
		...rubros.filter((r) => r.cantidad !== 0).map((r) => `/comercios?categoria=${r.id}`),
		...slugs.map((s) => `/comercios/${encodeURIComponent(s)}`)
	];
	const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${rutas.map((r) => `<url><loc>${url.origin}${r}</loc></url>`).join('\n')}
</urlset>`;
	return new Response(xml, {
		headers: {
			'Content-Type': 'application/xml',
			// Vercel lo guarda un día: no se consulta la API en cada visita de un buscador.
			'Cache-Control': 'public, max-age=0, s-maxage=86400'
		}
	});
};
