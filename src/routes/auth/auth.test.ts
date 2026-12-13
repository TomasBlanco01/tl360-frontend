import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { goto } from '$app/navigation';
import { ApiError, api } from '$lib/api';
import { auth } from '$lib/stores/auth.svelte';
import Login from './login/+page.svelte';
import Register from './register/+page.svelte';
import Recuperar from './recuperar/+page.svelte';

vi.mock('$lib/api', async (original) => {
	const real = await original<typeof import('$lib/api')>();
	return {
		...real,
		api: { get: vi.fn().mockResolvedValue([]), post: vi.fn(), put: vi.fn(), delete: vi.fn() }
	};
});

const post = api.post as ReturnType<typeof vi.fn>;
const get = api.get as ReturnType<typeof vi.fn>;

beforeEach(() => {
	auth.logout();
	post.mockReset();
	get.mockReset();
	get.mockResolvedValue([]);
	vi.spyOn(console, 'error').mockImplementation(() => {});
});

const escribir = async (campo: string | RegExp, texto: string) =>
	userEvent.type(screen.getByLabelText(campo), texto);

describe('página de login', () => {
	it('con campos vacíos muestra los errores y no llama a la API', async () => {
		render(Login);
		await userEvent.click(screen.getByRole('button', { name: 'Iniciar Sesión' }));
		expect(await screen.findAllByText('Este campo es obligatorio')).toHaveLength(2);
		expect(post).not.toHaveBeenCalled();
	});

	it('rechaza un correo con formato inválido', async () => {
		render(Login);
		await escribir(/Correo/, 'no-es-correo');
		await escribir(/Contraseña/, 'clave123');
		await userEvent.click(screen.getByRole('button', { name: 'Iniciar Sesión' }));
		expect(await screen.findByText('Ingresá un correo electrónico válido')).toBeInTheDocument();
		expect(post).not.toHaveBeenCalled();
	});

	it('un login correcto guarda la sesión y va al inicio', async () => {
		const user = { id: 3, nombre: 'Ana', email: 'ana@test.com', rol: 'cliente' };
		post.mockResolvedValue({ message: 'ok', token: 'tok-abc', user });
		render(Login);
		await escribir(/Correo/, 'ana@test.com');
		await escribir(/Contraseña/, 'clave123');
		await userEvent.click(screen.getByRole('button', { name: 'Iniciar Sesión' }));

		await waitFor(() => expect(goto).toHaveBeenCalledWith('/'));
		expect(post).toHaveBeenCalledWith('/auth/login', {
			email: 'ana@test.com',
			contraseña: 'clave123'
		});
		expect(auth.token).toBe('tok-abc');
		expect(auth.user).toEqual(user);
	});

	it.each([
		['admin', '/negocio'],
		['superadmin', '/admin']
	])('el rol %s entra directo a su panel (%s)', async (rol, destino) => {
		const user = { id: 4, nombre: 'Dueño', email: 'd@test.com', rol, email_verificado: true };
		post.mockResolvedValue({ message: 'ok', token: 'tok-abc', user });
		render(Login);
		await escribir(/Correo/, 'd@test.com');
		await escribir(/Contraseña/, 'clave123');
		await userEvent.click(screen.getByRole('button', { name: 'Iniciar Sesión' }));
		await waitFor(() => expect(goto).toHaveBeenCalledWith(destino));
	});

	it('si la cuenta no está verificada va a verificar el correo (RF-01)', async () => {
		const user = {
			id: 3,
			nombre: 'Ana',
			email: 'ana@test.com',
			rol: 'cliente',
			email_verificado: false
		};
		post.mockResolvedValue({ message: 'ok', token: 'tok-abc', user });
		render(Login);
		await escribir(/Correo/, 'ana@test.com');
		await escribir(/Contraseña/, 'clave123');
		await userEvent.click(screen.getByRole('button', { name: 'Iniciar Sesión' }));

		await waitFor(() => expect(goto).toHaveBeenCalledWith('/auth/verificar?email=ana%40test.com'));
	});

	it('muestra el mensaje del backend si las credenciales son incorrectas', async () => {
		post.mockRejectedValue(new ApiError(401, 'Correo o contraseña incorrectos'));
		render(Login);
		await escribir(/Correo/, 'ana@test.com');
		await escribir(/Contraseña/, 'mala');
		await userEvent.click(screen.getByRole('button', { name: 'Iniciar Sesión' }));
		expect(await screen.findByText('Correo o contraseña incorrectos')).toBeInTheDocument();
		expect(auth.token).toBeNull();
		expect(goto).not.toHaveBeenCalled();
	});

	it('muestra el aviso de demasiados intentos (429)', async () => {
		post.mockRejectedValue(new ApiError(429, 'Demasiados intentos. Probá de nuevo en 14 minutos.'));
		render(Login);
		await escribir(/Correo/, 'ana@test.com');
		await escribir(/Contraseña/, 'mala');
		await userEvent.click(screen.getByRole('button', { name: 'Iniciar Sesión' }));
		expect(await screen.findByText(/Demasiados intentos/)).toBeInTheDocument();
	});

	it('un error inesperado muestra un mensaje genérico', async () => {
		post.mockRejectedValue(new TypeError('Failed to fetch'));
		render(Login);
		await escribir(/Correo/, 'ana@test.com');
		await escribir(/Contraseña/, 'clave123');
		await userEvent.click(screen.getByRole('button', { name: 'Iniciar Sesión' }));
		expect(
			await screen.findByText(
				'No pudimos conectar con el servidor. Esperá unos segundos y volvé a intentar.'
			)
		).toBeInTheDocument();
	});

	it('enlaza a recuperar contraseña y a registrarse', () => {
		render(Login);
		expect(screen.getByRole('link', { name: '¿Olvidaste tu contraseña?' })).toHaveAttribute(
			'href',
			'/auth/recuperar'
		);
		expect(screen.getByRole('link', { name: 'Registrate aquí' })).toHaveAttribute(
			'href',
			'/auth/register'
		);
	});
});

describe('página de registro', () => {
	it('valida nombre, correo, contraseña segura y confirmación', async () => {
		render(Register);
		await escribir(/Correo/, 'mal');
		await escribir(/^Contraseña/, '123');
		await userEvent.click(screen.getByRole('button', { name: /Registr|Crear/ }));
		expect(await screen.findByText('Ingresá un correo electrónico válido')).toBeInTheDocument();
		expect(
			screen.getByText(
				'La contraseña debe tener al menos 8 caracteres e incluir mayúscula, minúscula y número'
			)
		).toBeInTheDocument();
		expect((await screen.findAllByText('Este campo es obligatorio')).length).toBeGreaterThanOrEqual(
			1
		);
		expect(post).not.toHaveBeenCalled();
	});

	it('el teléfono es obligatorio y tiene que ser válido', async () => {
		render(Register);
		await userEvent.click(screen.getByRole('button', { name: /Registr|Crear/ }));
		expect(screen.getByLabelText(/Teléfono/)).toHaveAccessibleDescription(
			expect.stringContaining('obligatorio')
		);
		await escribir(/Teléfono/, 'llamame');
		await userEvent.click(screen.getByRole('button', { name: /Registr|Crear/ }));
		expect(
			await screen.findByText('Ingresá un teléfono válido, por ejemplo 2392 411234')
		).toBeInTheDocument();
		expect(post).not.toHaveBeenCalled();
	});

	it('rechaza una contraseña sin mayúscula, minúscula o número', async () => {
		render(Register);
		await escribir(/Nombre/, 'Ana');
		await escribir(/Correo/, 'ana@test.com');
		await escribir(/^Contraseña/, 'clave123');
		await escribir(/Confirmar clave/, 'clave123');
		await userEvent.click(screen.getByRole('button', { name: /Registr|Crear/ }));
		expect(
			await screen.findByText(
				'La contraseña debe tener al menos 8 caracteres e incluir mayúscula, minúscula y número'
			)
		).toBeInTheDocument();
		expect(post).not.toHaveBeenCalled();
	});

	it('avisa si la confirmación no coincide', async () => {
		render(Register);
		await escribir(/Nombre/, 'Ana');
		await escribir(/Correo/, 'ana@test.com');
		await escribir(/Teléfono/, '2392 411234');
		await escribir(/^Contraseña/, 'Clave123');
		await escribir(/Confirmar clave/, 'Otra1234');
		await userEvent.click(screen.getByRole('button', { name: /Registr|Crear/ }));
		expect(await screen.findByText('Las contraseñas no coinciden')).toBeInTheDocument();
		expect(post).not.toHaveBeenCalled();
	});

	it('ofrece rol cliente por defecto y opción comercio', () => {
		render(Register);
		const select = screen.getByLabelText(/Rol/) as HTMLSelectElement;
		expect(select.value).toBe('cliente');
		const opciones = [...select.querySelectorAll('option')].map((o) => o.getAttribute('value'));
		expect(opciones).toEqual(expect.arrayContaining(['cliente', 'comercio']));
	});

	it('un registro correcto manda los datos y lleva a verificar el correo (RF-01)', async () => {
		post.mockResolvedValue({});
		render(Register);
		await escribir(/Nombre/, 'Ana Pérez');
		await escribir(/Correo/, 'ana@test.com');
		await escribir(/Teléfono/, '2392 411234');
		await escribir(/^Contraseña/, 'Clave123');
		await escribir(/Confirmar clave/, 'Clave123');
		await userEvent.click(screen.getByRole('button', { name: /Registr|Crear/ }));
		await waitFor(() => expect(goto).toHaveBeenCalledWith('/auth/verificar?email=ana%40test.com'));
		expect(post).toHaveBeenCalledWith('/auth/register', {
			nombre: 'Ana Pérez',
			email: 'ana@test.com',
			telefono: '2392 411234',
			contraseña: 'Clave123',
			rol: 'cliente'
		});
	});

	it('permite registrarse como comercio', async () => {
		post.mockResolvedValue({});
		render(Register);
		await escribir(/Nombre/, 'Mi Local');
		await escribir(/Correo/, 'local@test.com');
		await escribir(/Teléfono/, '2392 411234');
		await escribir(/^Contraseña/, 'Clave123');
		await escribir(/Confirmar clave/, 'Clave123');
		await userEvent.selectOptions(screen.getByLabelText(/Rol/), 'comercio');
		await userEvent.click(screen.getByRole('button', { name: /Registr|Crear/ }));
		await waitFor(() =>
			expect(goto).toHaveBeenCalledWith('/auth/verificar?email=local%40test.com')
		);
		expect(post).toHaveBeenCalledWith('/auth/register', {
			nombre: 'Mi Local',
			email: 'local@test.com',
			telefono: '2392 411234',
			contraseña: 'Clave123',
			rol: 'comercio'
		});
	});

	it('muestra el error del backend (correo ya registrado) sin consultar antes si existe', async () => {
		post.mockRejectedValue(new ApiError(409, 'Ese correo ya está registrado'));
		render(Register);
		await escribir(/Nombre/, 'Ana');
		await escribir(/Correo/, 'ana@test.com');
		await escribir(/Teléfono/, '2392 411234');
		await escribir(/^Contraseña/, 'Clave123');
		await escribir(/Confirmar clave/, 'Clave123');
		await userEvent.click(screen.getByRole('button', { name: /Registr|Crear/ }));
		expect(await screen.findByText('Ese correo ya está registrado')).toBeInTheDocument();
		// No hay endpoint para averiguar si un correo tiene cuenta (evita enumerar usuarios).
		expect(get).not.toHaveBeenCalled();
		expect(goto).not.toHaveBeenCalled();
	});
});

describe('página de recuperar contraseña', () => {
	it('pide un correo válido', async () => {
		render(Recuperar);
		await userEvent.click(screen.getByRole('button', { name: 'Enviar enlace' }));
		expect(await screen.findByText('Este campo es obligatorio')).toBeInTheDocument();
		expect(post).not.toHaveBeenCalled();
	});

	it('tras enviar, confirma sin revelar si el correo existe', async () => {
		post.mockResolvedValue({ message: 'ok' });
		render(Recuperar);
		await escribir(/Correo/, 'ana@test.com');
		await userEvent.click(screen.getByRole('button', { name: 'Enviar enlace' }));
		expect(await screen.findByText('Revisá tu correo')).toBeInTheDocument();
		expect(post).toHaveBeenCalledWith('/auth/forgot-password', { email: 'ana@test.com' });
		expect(screen.getByText(/Si el correo/)).toBeInTheDocument();
		expect(screen.getByRole('link', { name: 'Volver a iniciar sesión' })).toHaveAttribute(
			'href',
			'/auth/login'
		);
	});

	it('si el límite de pedidos se supera, muestra el mensaje del backend', async () => {
		post.mockRejectedValue(new ApiError(429, 'Demasiados intentos. Probá de nuevo en 1 hora.'));
		render(Recuperar);
		await escribir(/Correo/, 'ana@test.com');
		await userEvent.click(screen.getByRole('button', { name: 'Enviar enlace' }));
		expect(await screen.findByText(/Demasiados intentos/)).toBeInTheDocument();
		expect(screen.queryByText('Revisá tu correo')).not.toBeInTheDocument();
	});
});
