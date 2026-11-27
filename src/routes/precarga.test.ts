import { afterEach, describe, expect, it, vi } from 'vitest';
import { empresa, respuesta } from '../tests/helpers';
import { load as cargarPortada } from './+page';
import { load as cargarDirectorio } from './comercios/+page';
import { load as cargarFicha } from './comercios/[id]/+page';
import { GET as sitemap } from './sitemap.xml/+server';

// Se corre como en el servidor: precargar() pide al backend (acá, un fetch simulado).
vi.mock('$app/environment', () => ({ browser: false }));

// Cada load espera el evento de su ruta: el test arma solo los campos que usa.
const evento = (e: Partial<{ params: Record<string, string>; url: URL }>) => e as never;

/** Backend simulado: responde según el comienzo de la ruta pedida. */
function backend(rutas: Record<string, unknown>) {
	const fetchMock = vi.fn(async (url: string) => {
		const ruta = url.replace('http://api.test/api', '');
		const clave = Object.keys(rutas).find((r) => ruta.startsWith(r));
		return clave ? respuesta(200, rutas[clave]) : respuesta(500, { error: 'caído' });
	});
	vi.stubGlobal('fetch', fetchMock);
	return fetchMock;
}

afterEach(() => vi.unstubAllGlobals());

describe('precarga en el servidor (SSR)', () => {
	it('la portada trae rubros y comercios destacados', async () => {
		const fetchMock = backend({ '/rubros': ['r'], '/empresas': ['e'] });
		expect(await cargarPortada(evento({}))).toEqual({ rubros: ['r'], empresas: ['e'] });
		expect(fetchMock.mock.calls.map(([u]) => u)).toContain('http://api.test/api/empresas?limit=6');
	});

	it('el directorio pide la primera página con los filtros de la URL', async () => {
		const fetchMock = backend({ '/rubros': [], '/empresas': [] });
		await cargarDirectorio(
			evento({ url: new URL('http://x/comercios?q=corte&categoria=3&etiquetas=wifi') })
		);
		const pedido = fetchMock.mock.calls.map(([u]) => u).find((u) => u.includes('/empresas'))!;
		expect(pedido).toContain('q=corte');
		expect(pedido).toContain('rubro_id=3');
		expect(pedido).toContain('offset=0');
	});

	it('la ficha trae comercio, horarios y servicios', async () => {
		const e = empresa({ slug: 'peluqueria-central' });
		const oferta = { servicios: [], profesionales: [] };
		backend({
			'/empresas/horarios/': { lunes: [] },
			'/empresas/peluqueria-central/servicios': oferta,
			'/empresas/peluqueria-central': e
		});
		expect(await cargarFicha(evento({ params: { id: 'peluqueria-central' } }))).toEqual({
			empresa: e,
			horarios: { lunes: [] },
			oferta
		});
	});

	it('la ficha pedida por número redirige (301) a la URL con el nombre', async () => {
		backend({ '/empresas/1': empresa({ slug: 'peluqueria-central' }) });
		await expect(cargarFicha(evento({ params: { id: '1' } }))).rejects.toMatchObject({
			status: 301,
			location: '/comercios/peluqueria-central'
		});
	});

	it('si el backend no responde (Render dormido), la ficha la arma el navegador', async () => {
		backend({});
		expect(await cargarFicha(evento({ params: { id: '1' } }))).toEqual({
			empresa: undefined,
			horarios: undefined
		});
	});
});

describe('sitemap.xml', () => {
	const pedirSitemap = (fetchMock: (url: string) => Promise<Response>) =>
		sitemap({
			url: new URL('https://tl360.test/sitemap.xml'),
			fetch: fetchMock
		} as unknown as Parameters<typeof sitemap>[0]);

	it('lista páginas públicas, rubros con comercios y cada ficha', async () => {
		const res = await pedirSitemap(async (url) =>
			respuesta(
				200,
				url.includes('/rubros')
					? [
							{ id: 3, cantidad: 2 },
							{ id: 4, cantidad: 0 }
						]
					: [{ id: 1, slug: 'peluqueria-central' }, { id: 2 }]
			)
		);
		const xml = await res.text();
		expect(xml).toContain('<loc>https://tl360.test/publicitar</loc>');
		expect(xml).toContain('/comercios?categoria=3');
		expect(xml).not.toContain('categoria=4');
		expect(xml).toContain('/comercios/peluqueria-central');
		expect(xml).toContain('/comercios/2</loc>');
	});

	it('si la API falla responde 503 y no un sitemap vacío', async () => {
		const res = await pedirSitemap(async () => respuesta(500));
		expect(res.status).toBe(503);
	});
});
