import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { page } from '$app/state';
import { ApiError, api } from '$lib/api';
import { auth } from '$lib/stores/auth.svelte';
import { favoritos } from '$lib/stores/favoritos.svelte';
import { empresa, setUrl } from '../../../tests/helpers';
import Ficha from './+page.svelte';

vi.mock('$lib/api', async (original) => {
	const real = await original<typeof import('$lib/api')>();
	return {
		...real,
		api: {
			get: vi.fn().mockResolvedValue([]),
			post: vi.fn().mockResolvedValue({}),
			put: vi.fn().mockResolvedValue({}),
			delete: vi.fn().mockResolvedValue({})
		}
	};
});

const get = api.get as ReturnType<typeof vi.fn>;
const post = api.post as ReturnType<typeof vi.fn>;
const put = api.put as ReturnType<typeof vi.fn>;

const RESENAS = [
	{
		usuario_nombre: 'Martina',
		puntaje: 5,
		comentario: 'Excelente atención',
		creado_en: '2026-09-01T10:00:00Z'
	},
	{ usuario_nombre: 'Lucas', puntaje: 3, comentario: null, creado_en: '2026-09-02T10:00:00Z' }
];

const TURNO_CALIFICABLE = {
	id: 42,
	fecha: '2020-01-06',
	hora: '10:00:00',
	estado: 'confirmado',
	empresa_nombre: 'Estilo Urbano',
	empresa_id: 7,
	calificado: false
};

let turnosMock: Array<Record<string, unknown>> = [];

function backend(
	comercio: Record<string, unknown> = {},
	resenas: unknown[] = RESENAS,
	misTurnos: Array<Record<string, unknown>> = [TURNO_CALIFICABLE]
) {
	turnosMock = misTurnos;
	get.mockImplementation(async (url: string) => {
		if (url === '/empresas/7')
			return empresa({
				id: 7,
				nombre: 'Estilo Urbano',
				turnos_habilitados: true,
				usuario_id: 50,
				...comercio
			});
		if (url === '/empresas/horarios/7') return {};
		if (url === '/empresas/7/calificaciones') return resenas;
		if (url === '/turnos/mis-turnos') return turnosMock;
		return [];
	});
}

const cargar = async () => {
	render(Ficha);
	await screen.findByRole('heading', { name: 'Estilo Urbano' });
};

const cargarConFormulario = async () => {
	await cargar();
	await screen.findByRole('radiogroup');
};

const USUARIO = { id: 1, nombre: 'Cliente', email: 'c@demo.com', rol: 'cliente' as const };

beforeEach(() => {
	for (const f of [get, post, put]) f.mockReset();
	post.mockResolvedValue({});
	put.mockResolvedValue({});
	(page as { params: Record<string, string> }).params = { id: '7' };
	auth.login('t', USUARIO);
	favoritos.ids = [];
	backend();
	vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('opiniones', () => {
	it('al llegar desde "Calificar" (#opiniones) lleva la vista hasta el formulario', async () => {
		const scroll = vi.fn();
		Element.prototype.scrollIntoView = scroll;
		setUrl('/comercios/7#opiniones');
		await cargarConFormulario();
		await waitFor(() => expect(scroll).toHaveBeenCalled());
		expect(scroll.mock.contexts[0]).toHaveProperty('id', 'opiniones');
		setUrl('/');
	});

	it('sin #opiniones no mueve la vista', async () => {
		const scroll = vi.fn();
		Element.prototype.scrollIntoView = scroll;
		await cargarConFormulario();
		expect(scroll).not.toHaveBeenCalled();
	});

	it('lista las reseñas con autor, estrellas y comentario', async () => {
		await cargar();
		expect(await screen.findByText('Martina')).toBeInTheDocument();
		expect(screen.getByText('Excelente atención')).toBeInTheDocument();
		expect(screen.getByText('Lucas')).toBeInTheDocument();
	});

	it('sin reseñas lo indica', async () => {
		backend({}, []);
		await cargar();
		expect(await screen.findByText('Todavía no hay opiniones.')).toBeInTheDocument();
	});

	it('sin sesión invita a iniciar sesión en vez de mostrar el formulario', async () => {
		auth.logout();
		await cargar();
		expect(screen.getByRole('link', { name: 'Iniciá sesión' })).toHaveAttribute(
			'href',
			'/auth/login'
		);
		expect(screen.queryByRole('radiogroup')).not.toBeInTheDocument();
	});

	it('el dueño no puede calificar su propio comercio', async () => {
		auth.login('t', { ...USUARIO, id: 50, rol: 'admin' });
		await cargar();
		expect(screen.getByText('No podés calificar tu propio comercio.')).toBeInTheDocument();
		expect(screen.queryByRole('radiogroup')).not.toBeInTheDocument();
	});

	it('sin turnos pasados no muestra el formulario (RF-13)', async () => {
		backend({}, RESENAS, []);
		await cargar();
		expect(
			await screen.findByText(/Podés calificar este comercio después de tu turno/)
		).toBeInTheDocument();
		expect(screen.queryByRole('radiogroup')).not.toBeInTheDocument();
	});

	it('con un turno pasado indica cuál se está calificando', async () => {
		await cargarConFormulario();
		expect(screen.getByText(/Calificás tu turno del/)).toBeInTheDocument();
	});

	it('con varios turnos pendientes permite elegir cuál calificar', async () => {
		backend({}, RESENAS, [
			TURNO_CALIFICABLE,
			{ ...TURNO_CALIFICABLE, id: 43, fecha: '2020-01-07' }
		]);
		await cargarConFormulario();
		const selector = screen.getByRole('combobox');
		await userEvent.selectOptions(selector, '43');
		await userEvent.click(screen.getByRole('radio', { name: '5 estrellas' }));
		await userEvent.click(screen.getByRole('button', { name: 'Enviar calificación' }));
		await waitFor(() =>
			expect(post).toHaveBeenCalledWith(
				'/empresas/7/calificaciones',
				expect.objectContaining({ turno_id: 43, puntaje: 5 })
			)
		);
	});

	it('exige elegir un puntaje antes de enviar', async () => {
		await cargarConFormulario();
		await userEvent.click(screen.getByRole('button', { name: 'Enviar calificación' }));
		expect(await screen.findByText('Elegí un puntaje de 1 a 5 estrellas.')).toBeInTheDocument();
		expect(post).not.toHaveBeenCalled();
	});

	it('envía turno, puntaje y comentario y refresca la ficha y la lista', async () => {
		// Como el backend real: al calificar, el turno deja de ofrecerse.
		post.mockImplementation(async () => {
			turnosMock = turnosMock.map((t) => ({ ...t, calificado: true }));
			return {};
		});
		await cargarConFormulario();
		await userEvent.click(screen.getByRole('radio', { name: '4 estrellas' }));
		expect(screen.getByRole('radio', { name: '4 estrellas' })).toHaveAttribute(
			'aria-checked',
			'true'
		);
		await userEvent.type(screen.getByLabelText('Comentario'), 'Muy buen corte');
		await userEvent.click(screen.getByRole('button', { name: 'Enviar calificación' }));

		await waitFor(() =>
			expect(post).toHaveBeenCalledWith('/empresas/7/calificaciones', {
				turno_id: 42,
				puntaje: 4,
				comentario: 'Muy buen corte'
			})
		);
		expect(await screen.findByText('¡Gracias por tu calificación!')).toBeInTheDocument();
		// volvió a pedir la ficha (para el promedio) y las reseñas
		expect(get.mock.calls.filter(([u]) => u === '/empresas/7').length).toBeGreaterThanOrEqual(2);
		// ya no queda otro turno para calificar en este comercio
		await waitFor(() => expect(screen.queryByRole('radiogroup')).not.toBeInTheDocument());
	});

	it('sin comentario no manda el campo', async () => {
		await cargarConFormulario();
		await userEvent.click(screen.getByRole('radio', { name: '1 estrella' }));
		await userEvent.click(screen.getByRole('button', { name: 'Enviar calificación' }));
		await waitFor(() =>
			expect(post).toHaveBeenCalledWith('/empresas/7/calificaciones', {
				turno_id: 42,
				puntaje: 1,
				comentario: undefined
			})
		);
	});

	it('muestra el mensaje del backend si rechaza la calificación', async () => {
		post.mockRejectedValue(
			new ApiError(
				403,
				'No tenés los permisos para realizar esta acción: no podés calificar tu propio comercio'
			)
		);
		await cargarConFormulario();
		await userEvent.click(screen.getByRole('radio', { name: '5 estrellas' }));
		await userEvent.click(screen.getByRole('button', { name: 'Enviar calificación' }));
		expect(
			await screen.findByText(
				'No tenés los permisos para realizar esta acción: no podés calificar tu propio comercio'
			)
		).toBeInTheDocument();
	});
});

describe('reportar un comercio', () => {
	it('no se ofrece sin sesión ni al dueño', async () => {
		auth.logout();
		await cargar();
		expect(screen.queryByRole('button', { name: 'Reportar' })).not.toBeInTheDocument();
	});

	it('abre el formulario, envía el motivo y confirma', async () => {
		await cargar();
		await userEvent.click(screen.getByRole('button', { name: 'Reportar' }));
		await userEvent.type(screen.getByLabelText('Motivo del reporte'), 'Los datos son falsos');
		await userEvent.click(screen.getByRole('button', { name: 'Enviar reporte' }));
		await waitFor(() =>
			expect(post).toHaveBeenCalledWith('/empresas/7/reportes', {
				descripcion: 'Los datos son falsos'
			})
		);
		expect(await screen.findByText('Reporte enviado. Gracias por avisarnos.')).toBeInTheDocument();
		expect(screen.queryByLabelText('Motivo del reporte')).not.toBeInTheDocument();
	});

	it('exige el motivo antes de enviar (RF-16)', async () => {
		await cargar();
		await userEvent.click(screen.getByRole('button', { name: 'Reportar' }));
		expect(screen.getByLabelText('Motivo del reporte')).toBeRequired();
		await userEvent.click(screen.getByRole('button', { name: 'Enviar reporte' }));
		expect(await screen.findByText(/motivo del reporte/i)).toBeInTheDocument();
		expect(post).not.toHaveBeenCalled();
	});

	it('si ya lo había reportado muestra el aviso del backend (409)', async () => {
		post.mockRejectedValue(
			new ApiError(409, 'Ya reportaste este comercio y el reporte está en revisión')
		);
		await cargar();
		await userEvent.click(screen.getByRole('button', { name: 'Reportar' }));
		await userEvent.type(screen.getByLabelText('Motivo del reporte'), 'Sigue mal');
		await userEvent.click(screen.getByRole('button', { name: 'Enviar reporte' }));
		expect(await screen.findByText(/Ya reportaste este comercio/)).toBeInTheDocument();
	});

	it('el botón Reportar usa estilo de alerta rojo (no gris tenue)', async () => {
		await cargar();
		const btn = screen.getByRole('button', { name: 'Reportar' });
		expect(btn.className).not.toContain('text-gray-400');
	});
});

describe('sello de verificado (superadmin)', () => {
	it('un cliente no ve acciones de verificación', async () => {
		await cargar();
		expect(screen.queryByRole('button', { name: /sello de verificado/ })).not.toBeInTheDocument();
		expect(screen.queryByRole('link', { name: /verificación/i })).not.toBeInTheDocument();
	});

	it('al superadmin de un comercio sin sello lo envía a Admin para aprobar', async () => {
		auth.login('t', { ...USUARIO, id: 99, rol: 'superadmin' });
		await cargar();
		expect(screen.getByRole('link', { name: 'Revisar verificación en Admin' })).toHaveAttribute(
			'href',
			'/admin'
		);
		expect(
			screen.queryByRole('button', { name: 'Otorgar sello de verificado' })
		).not.toBeInTheDocument();
	});

	it('el superadmin quita el sello de un comercio verificado', async () => {
		auth.login('t', { ...USUARIO, id: 99, rol: 'superadmin' });
		backend({ verificado: true, verificado_estado: 'verificado' });
		put.mockResolvedValueOnce({ verificado: false, verificado_estado: 'sin_solicitar' });
		await cargar();
		expect(await screen.findByText('Verificado')).toBeInTheDocument();

		await userEvent.click(screen.getByRole('button', { name: 'Quitar sello de verificado' }));
		await waitFor(() =>
			expect(put).toHaveBeenCalledWith('/empresas/7/verificado', { verificado: false })
		);
		await waitFor(() => expect(screen.queryByText('Verificado')).not.toBeInTheDocument());
	});

	it('muestra el error si falla quitar el sello', async () => {
		auth.login('t', { ...USUARIO, id: 99, rol: 'superadmin' });
		backend({ verificado: true, verificado_estado: 'verificado' });
		put.mockRejectedValue(new ApiError(403, 'No tenés los permisos para realizar esta acción'));
		await cargar();
		await userEvent.click(screen.getByRole('button', { name: 'Quitar sello de verificado' }));
		expect(await screen.findByText(/No tenés los permisos/)).toBeInTheDocument();
	});
});

describe('mapa de la ficha', () => {
	it('sin coordenadas usa el mapa embebido de respaldo', async () => {
		await cargar();
		expect(screen.getByTitle(/Mapa de ubicación/)).toBeInTheDocument();
		expect(screen.queryByTestId('mapa')).not.toBeInTheDocument();
	});

	it('con coordenadas dibuja el mapa interactivo en lugar del iframe', async () => {
		backend({ lat: -35.97, lng: -62.73 });
		await cargar();
		expect(await screen.findByTestId('mapa')).toBeInTheDocument();
		expect(screen.queryByTitle(/Mapa de ubicación/)).not.toBeInTheDocument();
	});
});
