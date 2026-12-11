import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { conModoMock, respuesta } from '../tests/helpers';

// jsdom no dibuja: el canvas falso "codifica" con un peso proporcional a los píxeles y la calidad.
let soportaWebp = true;
let bytesPorPixel = 0.1;
const lienzos: { width: number; height: number }[] = [];

beforeEach(() => {
	soportaWebp = true;
	bytesPorPixel = 0.1;
	lienzos.length = 0;
	vi.stubGlobal('createImageBitmap', async () => ({ width: 4000, height: 3000 }));
	const crear = document.createElement.bind(document);
	vi.spyOn(document, 'createElement').mockImplementation((tag: string) => {
		if (tag !== 'canvas') return crear(tag);
		const lienzo = {
			width: 0,
			height: 0,
			getContext: () => ({ drawImage: () => {} }),
			toBlob(cb: (b: Blob) => void, tipo: string, calidad: number) {
				const real = tipo === 'image/webp' && !soportaWebp ? 'image/png' : tipo;
				const peso = Math.round(lienzo.width * lienzo.height * bytesPorPixel * calidad);
				cb(new Blob([new Uint8Array(peso)], { type: real }));
			}
		};
		lienzos.push(lienzo);
		return lienzo as unknown as HTMLElement;
	});
});
afterEach(() => {
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

describe('comprimirImagen', () => {
	it('achica a 1280 px de lado mayor, respeta la proporción y la pasa a WebP', async () => {
		const { comprimirImagen } = await conModoMock('false', () => import('./imagenes'));
		const blob = await comprimirImagen(new Blob(['x'], { type: 'image/jpeg' }));
		expect(lienzos[0]).toMatchObject({ width: 1280, height: 960 });
		expect(blob.type).toBe('image/webp');
		expect(blob.size).toBeLessThanOrEqual(240 * 1024);
	});

	it('sin WebP usa JPEG, y si pesa de más baja la calidad y después el tamaño', async () => {
		soportaWebp = false;
		bytesPorPixel = 0.5; // 1280x960 a 0.5 sigue pesando más de 240 KB
		const { comprimirImagen } = await conModoMock('false', () => import('./imagenes'));
		const blob = await comprimirImagen(new Blob(['x'], { type: 'image/png' }));
		expect(blob.type).toBe('image/jpeg');
		expect(blob.size).toBeLessThanOrEqual(240 * 1024);
		expect(lienzos.length).toBeGreaterThan(1);
		expect(lienzos.at(-1)!.width).toBeLessThan(1280);
	});

	it('si no hay forma de achicarla, avisa', async () => {
		bytesPorPixel = 50;
		const { comprimirImagen } = await conModoMock('false', () => import('./imagenes'));
		await expect(comprimirImagen(new Blob(['x']))).rejects.toThrow(/No pudimos achicar/);
	});
});

describe('subirImagen', () => {
	it('sube la imagen comprimida tal cual y devuelve la URL de Cloudinary', async () => {
		const enCloudinary = 'https://res.cloudinary.com/demo/image/upload/v1/tl360/a.webp';
		const fetchMock = vi.fn(async () => respuesta(201, { url: enCloudinary }));
		vi.stubGlobal('fetch', fetchMock);
		const { subirImagen } = await conModoMock('false', () => import('./imagenes'));
		const url = await subirImagen(new File(['x'], 'foto.jpg', { type: 'image/jpeg' }));
		expect(url).toBe(enCloudinary);
		const [destino, opciones] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
		expect(destino).toBe('http://api.test/api/imagenes');
		expect(opciones.method).toBe('POST');
		expect(opciones.body).toBeInstanceOf(Blob);
		expect(new Headers(opciones.headers).get('Content-Type')).toBe('image/webp');
	});

	it('rechaza lo que no es una imagen sin subir nada', async () => {
		const fetchMock = vi.fn();
		vi.stubGlobal('fetch', fetchMock);
		const { subirImagen } = await conModoMock('false', () => import('./imagenes'));
		await expect(
			subirImagen(new File(['x'], 'a.pdf', { type: 'application/pdf' }))
		).rejects.toThrow('Elegí un archivo de imagen.');
		expect(fetchMock).not.toHaveBeenCalled();
	});

	it('en modo mock la deja como data URL, sin backend', async () => {
		const { subirImagen } = await conModoMock('true', () => import('./imagenes'));
		const url = await subirImagen(new File(['x'], 'foto.jpg', { type: 'image/jpeg' }));
		expect(url).toMatch(/^data:image\/webp;base64,/);
	});
});
