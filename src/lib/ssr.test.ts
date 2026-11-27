import { afterEach, describe, expect, it, vi } from 'vitest';

async function cargar(browser: boolean) {
	vi.resetModules();
	vi.doMock('$app/environment', () => ({ browser }));
	return import('./ssr');
}

afterEach(() => vi.useRealTimers());

describe('precargar', () => {
	it('en el servidor devuelve los datos del backend', async () => {
		const { precargar } = await cargar(false);
		expect(await precargar(async () => [1, 2])).toEqual([1, 2]);
	});

	it('si el backend tarda más de 3 s (Render dormido) o falla, sigue sin datos', async () => {
		const { precargar } = await cargar(false);
		vi.useFakeTimers();
		const lento = precargar(() => new Promise(() => {}));
		await vi.advanceTimersByTimeAsync(3000);
		expect(await lento).toBeUndefined();
		expect(await precargar(() => Promise.reject(new Error('caído')))).toBeUndefined();
	});

	it('en el navegador no pide nada: cada pantalla trae sus datos', async () => {
		const { precargar } = await cargar(true);
		const pedir = vi.fn();
		expect(await precargar(pedir)).toBeUndefined();
		expect(pedir).not.toHaveBeenCalled();
	});
});
