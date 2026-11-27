import { PUBLIC_API_URL, PUBLIC_MOCK_MODE } from '$env/static/public';
import { api } from '$lib/api';

/** Lado mayor de la imagen guardada: alcanza para la galería y la portada en pantallas grandes. */
const LADO_MAX = 1280;
/** El backend acepta hasta 256 KB; se deja margen. */
const PESO_MAX = 240 * 1024;
const CALIDADES = [0.8, 0.65, 0.5];

const aBlob = (canvas: HTMLCanvasElement, tipo: string, calidad: number) =>
	new Promise<Blob>((ok, mal) =>
		canvas.toBlob(
			(b) => (b ? ok(b) : mal(new Error('No se pudo procesar la imagen.'))),
			tipo,
			calidad
		)
	);

/**
 * Achica la imagen (lado mayor de hasta 1280 px) y la pasa a WebP, o a JPEG si el navegador no sabe
 * codificar WebP (Safari viejo). Si todavía pesa de más, baja la calidad y después el tamaño.
 */
export async function comprimirImagen(archivo: Blob): Promise<Blob> {
	const imagen = await createImageBitmap(archivo);
	let escala = Math.min(1, LADO_MAX / Math.max(imagen.width, imagen.height));
	for (let intento = 0; intento < 3; intento++, escala *= 0.7) {
		const canvas = document.createElement('canvas');
		canvas.width = Math.max(1, Math.round(imagen.width * escala));
		canvas.height = Math.max(1, Math.round(imagen.height * escala));
		canvas.getContext('2d')!.drawImage(imagen, 0, 0, canvas.width, canvas.height);
		for (const calidad of CALIDADES) {
			let blob = await aBlob(canvas, 'image/webp', calidad);
			// Sin soporte de WebP, toBlob devuelve PNG (pesado): se usa JPEG.
			if (blob.type !== 'image/webp') blob = await aBlob(canvas, 'image/jpeg', calidad);
			if (blob.size <= PESO_MAX) return blob;
		}
	}
	throw new Error('No pudimos achicar la imagen lo suficiente. Probá con otra foto.');
}

const aDataUrl = (blob: Blob) =>
	new Promise<string>((ok, mal) => {
		const lector = new FileReader();
		lector.onload = () => ok(String(lector.result));
		lector.onerror = () => mal(new Error('No se pudo leer la imagen.'));
		lector.readAsDataURL(blob);
	});

/** Comprime la imagen, la sube y devuelve la URL con la que se muestra. */
export async function subirImagen(archivo: File): Promise<string> {
	if (!archivo.type.startsWith('image/')) throw new Error('Elegí un archivo de imagen.');
	const blob = await comprimirImagen(archivo);
	// En modo mock no hay backend: la imagen queda guardada en la misma URL (data:).
	if (PUBLIC_MOCK_MODE === 'true') return aDataUrl(blob);
	const { id } = await api.subir<{ id: number }>('/imagenes', blob);
	return `${PUBLIC_API_URL}/api/imagenes/${id}`;
}
