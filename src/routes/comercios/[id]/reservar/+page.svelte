<script lang="ts">
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import { api, ApiError } from '$lib/api';
	import type { Empresa, HorariosPorDia, Ocupado, Oferta } from '$lib/types';
	import { fechaMaxima, horaLibre, motivoSinTurnos, slotsDelDia } from '$lib/turnos';
	import { hoyISO } from '$lib/utils/fechas';
	import { urlEmpresa } from '$lib/slug';
	import { exigirAcceso } from '$lib/auth/guard';
	import { auth } from '$lib/stores/auth.svelte';
	import { toast } from '$lib/components/toast.svelte';
	import Card from '$lib/components/ui/Card.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import EmptyState from '$lib/components/ui/EmptyState.svelte';
	import AgregarAlCalendario from '$lib/components/AgregarAlCalendario.svelte';
	import type { EventoTurno } from '$lib/utils/ics';

	// 1.1 Acepta id numérico o slug.
	const slugOId = $derived(page.params.id);

	let empresa = $state<Empresa | null>(null);
	let errorCarga = $state('');
	let horarios = $state<HorariosPorDia>({});
	let ocupados = $state<Ocupado[]>([]);
	let oferta = $state<Oferta>({ servicios: [], profesionales: [] });
	let servicioId = $state<number | null>(null);
	// null = sin preferencia: el backend asigna al primero libre.
	let profesionalId = $state<number | null>(null);
	let fecha = $state('');
	let horaSeleccionada = $state<string | null>(null);
	let paso = $state<'fecha' | 'confirmar' | 'exito'>('fecha');
	let error = $state('');
	let reservando = $state(false);
	let evento = $state<EventoTurno | null>(null);
	// RF-01: el backend exige correo verificado (403). Se muestra el atajo en vez del formulario.
	let sinVerificar = $state(false);

	const cuentaSinVerificar = $derived(auth.user?.email_verificado === false);

	$effect(() => {
		exigirAcceso('auth');
	});

	$effect(() => {
		const param = slugOId;
		errorCarga = '';
		api
			.get<Empresa>(`/empresas/${param}`)
			.then((e) => {
				if (e.turnos_habilitados === false) {
					goto(urlEmpresa(e), { replaceState: true });
					return;
				}
				empresa = e;
				api
					.get<HorariosPorDia>(`/empresas/horarios/${e.id}`)
					.then((h) => (horarios = h))
					.catch((err) => console.error(err));
				api
					.get<Oferta>(`/empresas/${e.id}/servicios`)
					.then(
						(o) =>
							(oferta = { servicios: o?.servicios ?? [], profesionales: o?.profesionales ?? [] })
					)
					.catch(() => {});
			})
			.catch((err) => {
				console.error(err);
				errorCarga =
					err instanceof ApiError && err.status === 404
						? 'No encontramos ese comercio.'
						: 'No pudimos cargar el comercio. Revisá tu conexión y volvé a intentar.';
			});
	});

	async function cargarOcupados() {
		if (!fecha || !empresa) return;
		const pedida = fecha;
		try {
			const res = await api.get<Partial<Ocupado>[]>(
				`/turnos/ocupados?empresa_id=${empresa.id}&fecha=${pedida}`
			);
			// Si mientras tanto eligió otro día, esta respuesta ya no corresponde.
			if (pedida !== fecha) return;
			ocupados = res.map((t) => ({
				hora: t.hora!,
				duracion_min: t.duracion_min ?? pasoMin,
				profesional_id: t.profesional_id ?? null
			}));
		} catch (err) {
			console.error(err);
		}
	}

	$effect(() => {
		if (fecha) cargarOcupados();
	});

	const pasoMin = $derived(empresa?.duracion_turno_min || 30);
	const servicio = $derived(oferta.servicios.find((s) => s.id === servicioId) ?? null);
	const duracion = $derived(servicio?.duracion_min ?? pasoMin);
	// Con servicios cargados, primero se elige uno: de eso depende cuánto dura el turno.
	const falta = $derived(oferta.servicios.length > 0 && !servicio);
	const candidatos = $derived(
		profesionalId != null
			? [profesionalId]
			: oferta.profesionales.length > 0
				? oferta.profesionales.map((p) => p.id!)
				: [null]
	);
	const slots = $derived(falta ? [] : slotsDelDia(fecha, horarios, pasoMin, duracion));
	const libre = (hora: string) => horaLibre(hora, duracion, ocupados, candidatos);

	function reiniciarHora() {
		horaSeleccionada = null;
		paso = 'fecha';
	}

	function elegirHora(hora: string) {
		if (!libre(hora)) return;
		horaSeleccionada = hora;
		paso = 'confirmar';
	}

	async function confirmar() {
		if (!horaSeleccionada || !empresa) return;
		error = '';
		reservando = true;
		try {
			const res = await api.post<{ id?: number }>('/turnos/reservar', {
				empresa_id: empresa.id,
				fecha,
				hora: horaSeleccionada,
				...(servicio && { servicio_id: servicio.id }),
				...(profesionalId != null && { profesional_id: profesionalId })
			});
			evento = {
				id: res?.id ?? `${empresa.id}-${fecha}-${horaSeleccionada}`,
				titulo: servicio ? `${servicio.nombre} en ${empresa.nombre}` : `Turno en ${empresa.nombre}`,
				fecha,
				hora: horaSeleccionada,
				duracionMin: duracion,
				lugar: empresa.direccion
			};
			paso = 'exito';
			toast.exito('Turno reservado correctamente.');
		} catch (err) {
			console.error(err);
			// 1.5 Si otro cliente ganó la carrera por el slot (409), avisar y refrescar la grilla
			// manteniendo el paso de confirmación para que pueda elegir otro horario.
			if (err instanceof ApiError && err.status === 409) {
				error = err.message || 'Ese horario se acaba de ocupar. Elegí otro disponible.';
				cargarOcupados();
			} else if (err instanceof ApiError && err.status === 403 && /verific/.test(err.message)) {
				// RF-01: cuenta sin verificar. Se guía al paso pendiente en vez de mostrar solo el error.
				error = '';
				sinVerificar = true;
			} else {
				error = err instanceof ApiError ? err.message : 'No se pudo reservar el turno.';
			}
			if (error) toast.error(error);
		} finally {
			reservando = false;
		}
	}
</script>

<div class="mx-auto max-w-xl px-4 py-8">
	{#if empresa}
		<h1 class="mb-1 text-2xl font-bold text-gray-800 dark:text-gray-100">Reservar turno</h1>
		<p class="mb-6 text-gray-500 dark:text-gray-400">{empresa.nombre}</p>
	{/if}

	{#if errorCarga}
		<EmptyState title="No se puede reservar" description={errorCarga}>
			<Button href="/comercios">Ver directorio</Button>
		</EmptyState>
	{:else if paso === 'exito'}
		<EmptyState
			title="¡Turno reservado!"
			description="Te esperamos en la fecha y horario elegidos."
		>
			{#if evento}
				<p class="mb-2 text-sm text-gray-600 dark:text-gray-400">Agregalo a tu calendario:</p>
				<AgregarAlCalendario {evento} class="mb-5" />
			{/if}
			<div class="flex gap-3">
				<Button href="/cuenta" size="lg">Ver mis turnos</Button>
				<Button href="/comercios" variant="outline" size="lg">Seguir explorando</Button>
			</div>
		</EmptyState>
	{:else if auth.user && auth.user.rol !== 'cliente'}
		<!-- Igual que el backend: reservar online es de clientes. -->
		<Card class="p-6">
			<p class="text-sm font-semibold text-gray-800 dark:text-gray-100">
				Las reservas online se hacen con una cuenta de cliente
			</p>
			<p class="mt-1 text-sm text-gray-500 dark:text-gray-400">
				{auth.isAdmin
					? 'Los turnos de tu comercio se agendan desde Mi Negocio.'
					: 'La cuenta de administración de la plataforma no reserva turnos.'}
			</p>
			<div class="mt-4">
				<Button href={auth.isAdmin ? '/negocio' : '/admin'} size="lg">
					{auth.isAdmin ? 'Ir a Mi Negocio' : 'Ir al panel'}
				</Button>
			</div>
		</Card>
	{:else if cuentaSinVerificar || sinVerificar}
		<Card class="p-6">
			<p class="text-sm font-semibold text-gray-800 dark:text-gray-100">
				Verificá tu correo para reservar
			</p>
			<p class="mt-1 text-sm text-gray-500 dark:text-gray-400">
				Por seguridad, solo las cuentas con correo verificado pueden reservar turnos.
			</p>
			<div class="mt-4">
				<Button href="/auth/verificar?email={encodeURIComponent(auth.user?.email ?? '')}" size="lg">
					Verificar mi cuenta
				</Button>
			</div>
		</Card>
	{:else}
		<Card class="p-6">
			{#if oferta.servicios.length > 0}
				<label class="mb-4 block text-sm font-medium text-gray-700 dark:text-gray-200">
					Servicio <span class="text-danger-600">*</span>
					<select
						bind:value={servicioId}
						onchange={reiniciarHora}
						class="mt-1 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-gray-800 outline-none focus:ring-2 focus:ring-brand-300 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100"
					>
						<option value={null} disabled>Elegí un servicio</option>
						{#each oferta.servicios as s (s.id)}
							<option value={s.id}>
								{s.nombre} · {s.duracion_min} min{s.precio != null
									? ` · $${s.precio.toLocaleString('es-AR')}`
									: ''}
							</option>
						{/each}
					</select>
				</label>
			{/if}
			{#if oferta.profesionales.length > 0}
				<label class="mb-4 block text-sm font-medium text-gray-700 dark:text-gray-200">
					Profesional
					<select
						bind:value={profesionalId}
						onchange={reiniciarHora}
						class="mt-1 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-gray-800 outline-none focus:ring-2 focus:ring-brand-300 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100"
					>
						<option value={null}>Cualquiera disponible</option>
						{#each oferta.profesionales as p (p.id)}
							<option value={p.id}>{p.nombre}</option>
						{/each}
					</select>
				</label>
			{/if}
			<label class="mb-4 block text-sm font-medium text-gray-700 dark:text-gray-200">
				Elegí una fecha <span class="text-danger-600">*</span>
				<input
					type="date"
					bind:value={fecha}
					min={hoyISO()}
					max={fechaMaxima()}
					onchange={() => (horaSeleccionada = null)}
					class="mt-1 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-gray-800 outline-none focus:ring-2 focus:ring-brand-300 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100"
				/>
			</label>

			{#if fecha && falta}
				<p class="text-center text-sm text-gray-500 dark:text-gray-400">
					Elegí un servicio para ver los horarios.
				</p>
			{:else if fecha}
				{#if slots.length === 0}
					<p class="text-center text-sm text-danger-600">
						{motivoSinTurnos(fecha) ?? 'No hay turnos disponibles para este día.'}
					</p>
				{:else}
					<div class="grid grid-cols-3 gap-2 sm:grid-cols-4">
						{#each slots as hora (hora)}
							{@const ocupado = !libre(hora)}
							<button
								class="rounded-lg p-2.5 text-center text-sm font-semibold transition {ocupado
									? 'cursor-not-allowed bg-danger-50 text-danger-600 opacity-60 dark:bg-danger-600/15'
									: horaSeleccionada === hora
										? 'bg-brand-500 text-white'
										: 'hover:bg-success-100 bg-success-50 text-success-600 dark:bg-success-600/15 dark:hover:bg-success-600/25'}"
								disabled={ocupado}
								onclick={() => elegirHora(hora)}
							>
								{hora}
							</button>
						{/each}
					</div>
				{/if}
			{/if}
		</Card>

		{#if paso === 'confirmar' && horaSeleccionada}
			<Card class="mt-4 p-6">
				<p class="mb-1 text-sm text-gray-500 dark:text-gray-400">Vas a reservar:</p>
				<p class="text-lg font-bold text-gray-800 dark:text-gray-100">
					{new Date(fecha + 'T00:00:00').toLocaleDateString('es-AR', {
						weekday: 'long',
						day: 'numeric',
						month: 'long'
					})} — {horaSeleccionada} hs
				</p>
				{#if servicio}
					<p class="mt-1 text-sm text-gray-600 dark:text-gray-300">
						{servicio.nombre} ({servicio.duracion_min} min){profesionalId != null
							? ` · con ${oferta.profesionales.find((p) => p.id === profesionalId)?.nombre}`
							: ''}
					</p>
				{/if}

				{#if error}
					<p class="mt-3 text-sm text-danger-600">{error}</p>
				{/if}

				<div class="mt-4 flex flex-col gap-3">
					<Button size="lg" disabled={reservando} onclick={confirmar}>
						{reservando ? 'Reservando...' : 'Confirmar reserva'}
					</Button>
				</div>
			</Card>
		{/if}
	{/if}
</div>
