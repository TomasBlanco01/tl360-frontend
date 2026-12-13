import { browser } from '$app/environment';
import type { Usuario } from '$lib/types';

function loadStoredUser(): Usuario | null {
	if (!browser) return null;
	try {
		const raw = localStorage.getItem('user');
		return raw ? JSON.parse(raw) : null;
	} catch {
		return null;
	}
}

class AuthStore {
	user = $state<Usuario | null>(loadStoredUser());
	token = $state<string | null>(browser ? localStorage.getItem('token') : null);

	isAdmin = $derived(this.user?.rol?.toLowerCase() === 'admin');
	isSuperAdmin = $derived(this.user?.rol?.toLowerCase() === 'superadmin');

	login(token: string, user: Usuario) {
		this.token = token;
		this.user = user;
		if (browser) {
			localStorage.setItem('token', token);
			localStorage.setItem('user', JSON.stringify(user));
		}
	}

	/** RF-01: marca la cuenta como verificada sin cerrar la sesión. */
	setVerificado() {
		if (!this.user) return;
		this.user = { ...this.user, email_verificado: true };
		if (browser) localStorage.setItem('user', JSON.stringify(this.user));
	}

	logout() {
		this.token = null;
		this.user = null;
		if (browser) {
			localStorage.removeItem('token');
			localStorage.removeItem('user');
		}
	}

	actualizar(datos: Partial<Usuario>) {
		if (!this.user) return;
		this.user = { ...this.user, ...datos };
		if (browser) {
			try {
				localStorage.setItem('user', JSON.stringify(this.user));
			} catch {
				// almacenamiento no disponible (SSR/tests)
			}
		}
	}
}

export const auth = new AuthStore();

// Cerrar sesión (o entrar con otra cuenta) en una pestaña vale para todas: las demás se recargan y no
// siguen mostrando los datos de la cuenta anterior.
if (browser) {
	window.addEventListener('storage', (e) => {
		if (e.key === 'token' || e.key === null) location.reload();
	});
}
