import { describe, expect, it } from 'vitest';
import { metaFicha } from './og';
import { empresa } from '../tests/helpers';

describe('vista previa de la ficha (Open Graph)', () => {
	it('usa el nombre, la descripción recortada y la primera foto, escapando el HTML', () => {
		const html = metaFicha(
			empresa({
				nombre: 'Café "El Rincón"',
				descripcion: 'x'.repeat(200),
				fotos: ['https://img.test/1.jpg', 'https://img.test/2.jpg']
			}),
			'https://tl360.test/comercios/cafe'
		);
		expect(html).toContain('content="Café &quot;El Rincón&quot; — TL360"');
		expect(html).toContain(`content="${'x'.repeat(157)}..."`);
		expect(html).toContain('property="og:image" content="https://img.test/1.jpg"');
		expect(html).toContain('summary_large_image');
	});

	it('sin descripción ni fotos arma el texto con el rubro y la dirección', () => {
		const html = metaFicha(
			empresa({
				descripcion: undefined,
				slogan: null,
				fotos: [],
				rubro: 'Kioscos',
				direccion: 'Roca 10'
			}),
			'https://tl360.test/comercios/k'
		);
		expect(html).toContain('content="Kioscos en Roca 10"');
		expect(html).not.toContain('og:image');
	});
});
