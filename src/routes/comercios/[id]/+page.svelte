<script lang="ts">
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import { api, ApiError } from '$lib/api';
	import type { Empresa, HorariosPorDia, MiTurno, Oferta, Resena } from '$lib/types';
	import { auth } from '$lib/stores/auth.svelte';
	import { favoritos } from '$lib/stores/favoritos.svelte';
	import { estaAbiertoAhora, agruparHorarios } from '$lib/turnos';
	import { enlaceLlamada, enlaceWhatsApp, formatearTelefono } from '$lib/contacto';
	import { urlReservar } from '$lib/slug';
	import { metaFicha } from '$lib/og';
	import { tick, untrack } from 'svelte';
	import type { PageProps } from './$types';
	import { formatearFechaAR } from '$lib/validation';
	import { toast } from '$lib/components/toast.svelte';
	import Card from '$lib/components/ui/Card.svelte';
	import EmptyState from '$lib/components/ui/EmptyState.svelte';
	import Avatar from '$lib/components/ui/Avatar.svelte';
	import Badge from '$lib/components/ui/Badge.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import RatingStars from '$lib/components/ui/RatingStars.svelte';
	import MapaComercios from '$lib/components/MapaComercios.svelte';
	import RutaAlComercio from '$lib/components/RutaAlComercio.svelte';
	import ExternalLink from '@lucide/svelte/icons/external-link';
	import MapPin from '@lucide/svelte/icons/map-pin';
	import Clock from '@lucide/svelte/icons/clock';
	import X from '@lucide/svelte/icons/x';
	import ChevronLeft from '@lucide/svelte/icons/chevron-left';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';

	// 1.1 El parámetro puede ser id numérico o slug SEO (`/comercios/estilo-urbano-peluqueria`).
	const slugOId = $derived(page.params.id ?? '');

	// Lo que vino armado del servidor (SSR); en el navegador no viene y se pide abajo.
	let { data }: PageProps = $props();
	const precarga = untrack(() => data);
	let empresa = $state<Empresa | null>(precarga?.empresa ?? null);
	let horarios = $state<HorariosPorDia>(precarga?.horarios ?? {});
	let cargando = $state(!precarga?.empresa);
	let miUbicacion = $state<[number, number] | null>(null);
	let rutaGeometria = $state<[number, number][] | null>(null);

	const gruposHorario = $derived(agruparHorarios(horarios));
	// Un comercio dado de alta sin horarios (por ejemplo, por el superadmin) todavía no puede
	// recibir reservas: hasta que el dueño los cargue, se ofrece el contacto directo.
	const sinAgenda = $derived(
		empresa?.turnos_habilitados !== false && Object.keys(horarios).length === 0
	);

	$effect(() => {
		const param = slugOId;
		const actual = untrack(() => empresa);
		if (actual && (actual.slug === param || String(actual.id) === param)) return;
		cargando = true;
		miUbicacion = null;
		rutaGeometria = null;
		api
			.get<Empresa>(`/empresas/${param}`)
			.then((e) => {
				empresa = e;
				// SEO: la URL canónica es el slug. Si se entró por id numérico, reemplazar sin recargar.
				if (e.slug && param !== e.slug && /^\d+$/.test(param)) {
					goto(`/comercios/${e.slug}`, { replaceState: true, noScroll: true });
				}
				return api.get<HorariosPorDia>(`/empresas/horarios/${e.id}`);
			})
			.then((h) => {
				horarios = h;
			})
			.catch((err) => {
				console.error('Error cargando comercio:', err);
			})
			.finally(() => (cargando = false));
	});

	let oferta = $state<Oferta>(precarga?.oferta ?? { servicios: [], profesionales: [] });
	$effect(() => {
		const id = empresa?.id;
		if (!id || (precarga?.oferta && id === precarga.empresa?.id)) return;
		api
			.get<Oferta>(`/empresas/${id}/servicios`)
			.then(
				(o) => (oferta = { servicios: o?.servicios ?? [], profesionales: o?.profesionales ?? [] })
			)
			.catch(() => (oferta = { servicios: [], profesionales: [] }));
	});

	// ---------- Reseñas (RF-13) ----------
	let resenas = $state<Resena[]>([]);
	let puntaje = $state(0);
	let comentario = $state('');
	let enviandoResena = $state(false);
	let mensajeResena = $state('');
	let errorResena = $state(false);

	const esDueno = $derived(!!auth.user && empresa?.usuario_id === auth.user.id);
	// Reservar y calificar son acciones de cliente (igual que en el backend): el dueño agenda desde
	// Mi Negocio y el superadmin no opera como cliente.
	const puedeReservar = $derived(!auth.user || auth.user.rol === 'cliente');

	// RF-13: solo se califica un turno propio ya realizado, y una sola vez por turno.
	let turnosCalificables = $state<MiTurno[]>([]);
	let turnoCalificar = $state<number | null>(null);

	/**
	 * El botón "Calificar" de Mi cuenta llega con #opiniones, pero la sección recién existe cuando
	 * termina de cargar la ficha (el navegador ya no la encuentra): se lleva la vista al montarla.
	 */
	function irSiEsElDestino(seccion: HTMLElement) {
		if (page.url.hash === `#${seccion.id}`)
			tick().then(() => seccion.scrollIntoView({ behavior: 'smooth', block: 'start' }));
	}

	function yaPasoSuHorario(fecha: string, hora: string): boolean {
		return new Date(`${fecha}T${hora}`).getTime() < Date.now();
	}

	$effect(() => {
		if (!auth.user || !empresa || esDueno) {
			turnosCalificables = [];
			turnoCalificar = null;
			return;
		}
		const empresaId = empresa.id;
		api
			.get<MiTurno[]>('/turnos/mis-turnos')
			.then((ts) => {
				turnosCalificables = ts.filter(
					(t) =>
						t.empresa_id === empresaId &&
						!t.calificado &&
						(t.estado === 'confirmado' || t.estado === 'completado') &&
						yaPasoSuHorario(t.fecha, t.hora)
				);
				turnoCalificar = turnosCalificables[0]?.id ?? null;
			})
			.catch(() => {
				turnosCalificables = [];
				turnoCalificar = null;
			});
	});

	$effect(() => {
		const id = empresa?.id;
		if (!id) return;
		api
			.get<Resena[]>(`/empresas/${id}/calificaciones`)
			.then((r) => (resenas = r))
			.catch(() => (resenas = []));
	});

	async function enviarResena() {
		if (!empresa) return;
		mensajeResena = '';
		if (puntaje < 1) {
			errorResena = true;
			mensajeResena = 'Elegí un puntaje de 1 a 5 estrellas.';
			return;
		}
		if (turnoCalificar == null) {
			errorResena = true;
			mensajeResena = 'Elegí el turno que querés calificar.';
			return;
		}
		const turnoUsado = turnoCalificar;
		enviandoResena = true;
		try {
			await api.post(`/empresas/${empresa.id}/calificaciones`, {
				turno_id: turnoUsado,
				puntaje,
				comentario: comentario.trim() || undefined
			});
			const [e, r] = await Promise.all([
				api.get<Empresa>(`/empresas/${empresa.id}`),
				api.get<Resena[]>(`/empresas/${empresa.id}/calificaciones`)
			]);
			empresa = e;
			resenas = r;
			turnosCalificables = turnosCalificables.filter((t) => t.id !== turnoUsado);
			turnoCalificar = turnosCalificables[0]?.id ?? null;
			puntaje = 0;
			comentario = '';
			errorResena = false;
			mensajeResena = '¡Gracias por tu calificación!';
			toast.exito('¡Gracias por tu calificación!');
		} catch (err) {
			errorResena = true;
			mensajeResena = err instanceof ApiError ? err.message : 'No se pudo enviar la calificación.';
			toast.error(mensajeResena);
		} finally {
			enviandoResena = false;
		}
	}

	// ---------- Reportar (RF-16) ----------
	let reportando = $state(false);
	let motivoReporte = $state('');
	let mensajeReporte = $state('');
	let errorReporte = $state(false);
	// Reclamo de titularidad: misma bandeja que los reportes, para fichas importadas sin dueño.
	let reclamando = $state(false);
	const puedeReclamar = $derived(auth.isAdmin && empresa?.usuario_id == null);

	function abrirReporte(reclamo: boolean) {
		reportando = !(reportando && reclamando === reclamo);
		reclamando = reclamo;
	}

	async function enviarReporte() {
		if (!empresa) return;
		mensajeReporte = '';
		errorReporte = false;
		if (!motivoReporte.trim()) {
			errorReporte = true;
			mensajeReporte = reclamando
				? 'Contanos cómo podemos comprobar que sos el dueño.'
				: 'Contanos el motivo del reporte antes de enviarlo.';
			toast.error(mensajeReporte);
			return;
		}
		try {
			await api.post(`/empresas/${empresa.id}/reportes`, {
				descripcion: motivoReporte.trim(),
				...(reclamando && { reclamo: true })
			});
			mensajeReporte = reclamando
				? 'Pedido enviado. Te avisamos cuando lo revisemos.'
				: 'Reporte enviado. Gracias por avisarnos.';
			motivoReporte = '';
			reportando = false;
			toast.exito(mensajeReporte);
		} catch (err) {
			errorReporte = true;
			mensajeReporte = err instanceof ApiError ? err.message : 'No se pudo enviar el reporte.';
			toast.error(mensajeReporte);
		}
	}

	// ---------- Sello de verificado (RF-15, solo superadmin) ----------
	// Otorgarlo exige aprobar la solicitud con constancia desde Admin; acá solo se retira.
	let mensajeSello = $state('');
	async function quitarVerificado() {
		if (!empresa?.verificado) return;
		mensajeSello = '';
		try {
			const res = await api.put<{ verificado: boolean }>(`/empresas/${empresa.id}/verificado`, {
				verificado: false
			});
			empresa = { ...empresa, verificado: res.verificado };
			toast.exito('Sello de verificado quitado.');
		} catch (err) {
			mensajeSello = err instanceof ApiError ? err.message : 'No se pudo quitar el sello.';
			toast.error(mensajeSello);
		}
	}

	const abierto = $derived(estaAbiertoAhora(horarios));

	// Uno o varios teléfonos (un local puede tener varios barberos/profesionales); el principal primero.
	const telefonos = $derived(
		[...(empresa?.telefonos ?? [])].sort((a, b) => Number(!!b.principal) - Number(!!a.principal))
	);

	const NOMBRE_RED: Record<string, string> = {
		instagram: 'Instagram',
		facebook: 'Facebook',
		tiktok: 'TikTok',
		x: 'X',
		youtube: 'YouTube',
		web: 'Sitio web'
	};
	const redes = $derived(empresa?.redes_sociales ?? []);

	const mapaSrc = $derived(
		empresa
			? `https://www.google.com/maps?q=${encodeURIComponent(`${empresa.direccion}, Trenque Lauquen, Buenos Aires, Argentina`)}&output=embed`
			: ''
	);

	function toggleFavorito() {
		if (!empresa) return;
		if (!auth.user) {
			goto('/auth/login');
			return;
		}
		const era = favoritos.isFavorito(empresa.id);
		favoritos.toggle(empresa.id);
		if (era) toast.exito('Comercio quitado de favoritos.');
		else toast.exito('Comercio añadido a favoritos.');
	}

	function contactar(modo: 'llamada' | 'mensaje', numero: string) {
		if (modo === 'llamada') {
			window.location.href = enlaceLlamada(numero);
		} else {
			window.open(enlaceWhatsApp(numero), '_blank', 'noopener');
		}
	}

	// ---------- Visor de fotos (lightbox) ----------
	let fotoAbierta = $state<number | null>(null);
	let lightboxEl = $state<HTMLDivElement | undefined>();
	const totalFotos = $derived(empresa?.fotos?.length ?? 0);

	$effect(() => {
		if (fotoAbierta !== null) lightboxEl?.focus();
	});

	function siguienteFoto() {
		if (fotoAbierta !== null) fotoAbierta = (fotoAbierta + 1) % totalFotos;
	}
	function fotoAnterior() {
		if (fotoAbierta !== null) fotoAbierta = (fotoAbierta - 1 + totalFotos) % totalFotos;
	}
	function teclaLightbox(e: KeyboardEvent) {
		if (fotoAbierta === null) return;
		if (e.key === 'Escape') fotoAbierta = null;
		else if (e.key === 'ArrowRight') siguienteFoto();
		else if (e.key === 'ArrowLeft') fotoAnterior();
	}
</script>

<svelte:head>
	<title>{empresa?.nombre ?? 'Comercio'} — TL360</title>
	{#if empresa}
		<!-- eslint-disable-next-line svelte/no-at-html-tags -- metaFicha escapa cada valor -->
		{@html metaFicha(empresa, `${page.url.origin}/comercios/${empresa.slug || empresa.id}`)}
	{/if}
</svelte:head>

{#if cargando || empresa}
	<div class="mx-auto max-w-3xl px-4 pt-6">
		<a
			href="/comercios"
			class="inline-flex items-center gap-1 text-sm font-medium text-brand-600 hover:underline dark:text-brand-400"
		>
			← Volver al directorio
		</a>
	</div>
{/if}
{#if cargando}
	<p class="mx-auto max-w-3xl px-4 py-10 text-center text-sm text-gray-400 dark:text-gray-500">
		Cargando comercio...
	</p>
{:else if !empresa}
	<div class="mx-auto max-w-3xl px-4 py-10">
		<EmptyState
			title="No encontramos ese comercio"
			description="Puede que la ficha haya cambiado de nombre o ya no exista."
		>
			<Button href="/comercios">Ver directorio</Button>
		</EmptyState>
	</div>
{:else}
	<div class="mx-auto max-w-3xl px-4 py-8">
		<Card class="p-6">
			<div class="flex items-start gap-4">
				<Avatar name={empresa.nombre} size={64} />
				<div class="min-w-0 flex-1">
					<div class="flex flex-wrap items-center gap-2">
						<h1 class="text-2xl font-bold text-gray-800 dark:text-gray-100">{empresa.nombre}</h1>
						{#if empresa.verificado}
							<Badge tone="brand">Verificado</Badge>
						{/if}
						<Badge tone={abierto ? 'success' : 'danger'}
							>{abierto ? 'Abierto ahora' : 'Cerrado'}</Badge
						>
						{#if empresa.turnos_habilitados === false}
							<Badge tone="neutral">Solo contacto directo</Badge>
						{/if}
					</div>
					{#if empresa.rubro}
						<p class="text-sm text-gray-400 dark:text-gray-500">{empresa.rubro}</p>
					{/if}
					{#if empresa.calificacion_promedio}
						<div class="mt-1">
							<RatingStars
								value={empresa.calificacion_promedio}
								count={empresa.calificacion_cantidad}
							/>
						</div>
					{/if}
				</div>

				<!-- RF-10: los favoritos son del cliente; el dueño o el superadmin no los ven. -->
				{#if !auth.user || auth.user.rol === 'cliente'}
					<button
						class="text-2xl transition {empresa && favoritos.isFavorito(empresa.id)
							? 'text-danger-600'
							: 'hover:text-danger-400 text-gray-300'}"
						onclick={toggleFavorito}
						aria-label="Marcar como favorito"
					>
						{empresa && favoritos.isFavorito(empresa.id) ? '♥' : '♡'}
					</button>
				{/if}
			</div>

			{#if empresa.slogan}
				<p class="mt-4 text-gray-600 dark:text-gray-300">{empresa.slogan}</p>
			{/if}

			{#if empresa.descripcion}
				<p class="mt-3 text-sm whitespace-pre-line text-gray-500 dark:text-gray-400">
					{empresa.descripcion}
				</p>
			{/if}

			{#if empresa.etiquetas && empresa.etiquetas.length > 0}
				<div class="mt-3 flex flex-wrap gap-2">
					{#each empresa.etiquetas as etiqueta (etiqueta)}
						<Badge tone="neutral">{etiqueta}</Badge>
					{/each}
				</div>
			{/if}

			<div
				class="mt-5 grid grid-cols-1 gap-4 border-t border-gray-100 pt-5 sm:grid-cols-2 dark:border-gray-800"
			>
				<div>
					<p
						class="flex items-center gap-1.5 text-xs font-semibold text-gray-400 uppercase dark:text-gray-500"
					>
						<MapPin class="h-3.5 w-3.5" /> Dirección
					</p>
					<p class="mt-1 text-sm text-gray-700 dark:text-gray-300">{empresa.direccion}</p>
				</div>
				<div>
					<p
						class="flex items-center gap-1.5 text-xs font-semibold text-gray-400 uppercase dark:text-gray-500"
					>
						<Clock class="h-3.5 w-3.5" /> Horarios
					</p>
					{#if Object.keys(horarios).length === 0}
						<p class="mt-1 text-sm text-gray-400 dark:text-gray-500">Sin horarios cargados</p>
					{:else}
						<ul class="mt-1 flex flex-col gap-0.5 text-sm text-gray-700 dark:text-gray-300">
							{#each gruposHorario as grupo (grupo.etiqueta)}
								<li>
									{grupo.etiqueta}: {grupo.rangos.length > 0 ? grupo.rangos.join(', ') : 'Cerrado'}
								</li>
							{/each}
						</ul>
					{/if}
				</div>
			</div>

			{#if oferta.servicios.length > 0}
				<div class="mt-5">
					<p class="text-xs font-semibold text-gray-400 uppercase dark:text-gray-500">Servicios</p>
					<ul class="mt-1 divide-y divide-gray-100 text-sm dark:divide-gray-800">
						{#each oferta.servicios as s (s.id)}
							<li class="flex justify-between gap-3 py-1.5 text-gray-700 dark:text-gray-300">
								<span>{s.nombre} <span class="text-gray-400">· {s.duracion_min} min</span></span>
								{#if s.precio != null}
									<span class="font-medium">${s.precio.toLocaleString('es-AR')}</span>
								{/if}
							</li>
						{/each}
					</ul>
					{#if oferta.profesionales.length > 0}
						<p class="mt-2 text-xs text-gray-500 dark:text-gray-400">
							Atienden: {oferta.profesionales.map((p) => p.nombre).join(', ')}
						</p>
					{/if}
				</div>
			{/if}

			<div class="mt-6 flex flex-wrap items-center gap-3">
				{#if empresa.turnos_habilitados !== false && !sinAgenda && puedeReservar}
					<Button size="lg" onclick={() => empresa && goto(urlReservar(empresa))}>
						Reservar turno
					</Button>
				{:else if empresa.turnos_habilitados !== false && !sinAgenda && esDueno}
					<!-- El dueño no se reserva a sí mismo: agenda desde su panel. -->
					<Button size="lg" href="/negocio">Ver mis turnos en Mi Negocio</Button>
				{:else if empresa.turnos_habilitados !== false && !sinAgenda}
					<p class="text-sm text-gray-500 dark:text-gray-400">
						Las reservas online se hacen con una cuenta de cliente.
					</p>
				{:else if telefonos.length > 0}
					{#if sinAgenda}
						<p class="w-full text-sm text-gray-500 dark:text-gray-400">
							Este comercio todavía no habilitó su agenda online: contactalo directamente.
						</p>
					{/if}
					{#if empresa.modo_contacto !== 'mensaje'}
						<Button size="lg" onclick={() => contactar('llamada', telefonos[0].numero)}
							>Llamar</Button
						>
					{/if}
					{#if empresa.modo_contacto !== 'llamada'}
						<Button
							size="lg"
							variant={empresa.modo_contacto === 'mensaje' ? 'primary' : 'outline'}
							onclick={() => contactar('mensaje', telefonos[0].numero)}
						>
							WhatsApp
						</Button>
					{/if}
				{/if}
				{#if redes.length > 0}
					<span class="mx-1 h-6 w-px bg-gray-200 dark:bg-gray-700"></span>
				{/if}
				{#each redes as red (red.tipo)}
					<a
						href={red.url}
						target="_blank"
						rel="noopener noreferrer"
						class="flex items-center gap-1 text-sm text-brand-600 hover:underline dark:text-brand-400"
					>
						{NOMBRE_RED[red.tipo] ?? red.tipo}
						<ExternalLink class="h-3.5 w-3.5" />
					</a>
				{/each}
			</div>

			{#if telefonos.length > 0}
				<div class="mt-5 border-t border-gray-100 pt-5 dark:border-gray-800">
					<p class="mb-2 text-xs font-semibold text-gray-400 uppercase dark:text-gray-500">
						Contacto
					</p>
					<div class="flex flex-col gap-2">
						{#each telefonos as tel, i (tel.numero + i)}
							{@const canal = tel.canal ?? empresa.modo_contacto ?? 'ambos'}
							<div class="flex flex-wrap items-center gap-3">
								<span class="text-sm text-gray-700 dark:text-gray-300">
									{tel.descripcion ? `${tel.descripcion} — ` : ''}{formatearTelefono(tel.numero)}
								</span>
								{#if canal !== 'mensaje'}
									<Button
										variant="outline"
										size="sm"
										onclick={() => contactar('llamada', tel.numero)}
									>
										Llamar
									</Button>
								{/if}
								{#if canal !== 'llamada'}
									<Button
										variant="outline"
										size="sm"
										onclick={() => contactar('mensaje', tel.numero)}
									>
										WhatsApp
									</Button>
								{/if}
							</div>
						{/each}
					</div>
				</div>
			{/if}

			{#if empresa.fotos && empresa.fotos.length > 0}
				<div class="mt-5 border-t border-gray-100 pt-5 dark:border-gray-800">
					<p class="mb-2 text-xs font-semibold text-gray-400 uppercase dark:text-gray-500">Fotos</p>
					<div class="flex gap-3 overflow-x-auto pb-1">
						{#each empresa.fotos as foto, i (foto)}
							<button
								type="button"
								onclick={() => (fotoAbierta = i)}
								class="shrink-0 cursor-zoom-in"
								aria-label="Ver foto {i + 1} en grande"
							>
								<img
									src={foto}
									alt={empresa.nombre}
									class="h-32 w-44 rounded-lg object-cover"
									loading="lazy"
									decoding="async"
								/>
							</button>
						{/each}
					</div>
				</div>
			{/if}

			{#if empresa.fotos && fotoAbierta !== null}
				<div
					class="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm"
					role="dialog"
					aria-modal="true"
					aria-label="Foto de {empresa.nombre}"
					tabindex="-1"
					bind:this={lightboxEl}
					onkeydown={teclaLightbox}
					onclick={(e) => e.target === e.currentTarget && (fotoAbierta = null)}
				>
					<button
						class="absolute top-4 right-4 text-white/80 hover:text-white"
						onclick={() => (fotoAbierta = null)}
						aria-label="Cerrar"
					>
						<X class="h-7 w-7" />
					</button>
					{#if totalFotos > 1}
						<button
							class="absolute left-2 text-white/80 hover:text-white sm:left-6"
							onclick={fotoAnterior}
							aria-label="Foto anterior"
						>
							<ChevronLeft class="h-9 w-9" />
						</button>
						<button
							class="absolute right-2 text-white/80 hover:text-white sm:right-6"
							onclick={siguienteFoto}
							aria-label="Foto siguiente"
						>
							<ChevronRight class="h-9 w-9" />
						</button>
					{/if}
					<img
						src={empresa.fotos[fotoAbierta]}
						alt="{empresa.nombre} — foto {fotoAbierta + 1}"
						class="max-h-[85vh] max-w-[90vw] rounded-lg object-contain"
						decoding="async"
					/>
					{#if totalFotos > 1}
						<p class="absolute bottom-4 text-sm text-white/80">
							Foto {fotoAbierta + 1} de {totalFotos}
						</p>
					{/if}
				</div>
			{/if}

			<div class="mt-5 border-t border-gray-100 pt-5 dark:border-gray-800">
				<p class="mb-2 text-xs font-semibold text-gray-400 uppercase dark:text-gray-500">
					Ubicación
				</p>
				{#if empresa.lat != null && empresa.lng != null}
					<MapaComercios
						puntos={[
							{ id: empresa.id, nombre: empresa.nombre, lat: empresa.lat, lng: empresa.lng }
						]}
						yo={miUbicacion}
						ruta={rutaGeometria}
						alto="h-56"
					/>
					<RutaAlComercio
						destino={[empresa.lat, empresa.lng]}
						nombre={empresa.nombre}
						onruta={(r) => {
							miUbicacion = r.origen;
							rutaGeometria = r.geometria;
						}}
					/>
				{:else}
					<iframe
						title="Mapa de ubicación de {empresa.nombre}"
						src={mapaSrc}
						class="h-56 w-full rounded-lg border-0"
						loading="lazy"
						referrerpolicy="no-referrer-when-downgrade"
					></iframe>
				{/if}
			</div>

			<div
				id="opiniones"
				use:irSiEsElDestino
				class="mt-5 border-t border-gray-100 pt-5 dark:border-gray-800"
			>
				<p class="mb-3 text-xs font-semibold text-gray-400 uppercase dark:text-gray-500">
					Opiniones
				</p>

				{#if !auth.user}
					<p class="text-sm text-gray-500 dark:text-gray-400">
						<a
							href="/auth/login"
							class="font-medium text-brand-600 hover:underline dark:text-brand-400"
							>Iniciá sesión</a
						> para calificar este comercio.
					</p>
				{:else if esDueno}
					<p class="text-sm text-gray-500 dark:text-gray-400">
						No podés calificar tu propio comercio.
					</p>
				{:else if !puedeReservar}
					<p class="text-sm text-gray-500 dark:text-gray-400">
						Las calificaciones las dejan los clientes después de su turno.
					</p>
				{:else if turnosCalificables.length === 0}
					<p class="text-sm text-gray-500 dark:text-gray-400">
						Podés calificar este comercio después de tu turno.
						{#if empresa.turnos_habilitados !== false}
							<a
								href={urlReservar(empresa)}
								class="font-medium text-brand-600 hover:underline dark:text-brand-400"
								>Reservá uno</a
							> para poder opinar.
						{/if}
					</p>
				{:else}
					<div class="flex flex-col gap-2">
						{#if turnosCalificables.length > 1}
							<label class="text-xs font-medium text-gray-500 dark:text-gray-400">
								¿Qué turno calificás?
								<select
									value={turnoCalificar}
									onchange={(ev) => (turnoCalificar = Number(ev.currentTarget.value))}
									class="mt-1 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-800 outline-none focus:ring-2 focus:ring-brand-300 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100"
								>
									{#each turnosCalificables as t (t.id)}
										<option value={t.id}>
											{formatearFechaAR(t.fecha)} · {t.hora.slice(0, 5)} hs
										</option>
									{/each}
								</select>
							</label>
						{:else}
							<p class="text-xs text-gray-500 dark:text-gray-400">
								Calificás tu turno del {formatearFechaAR(turnosCalificables[0].fecha)} a las
								{turnosCalificables[0].hora.slice(0, 5)} hs.
							</p>
						{/if}
						<div class="flex items-center gap-1" role="radiogroup" aria-label="Tu puntaje">
							{#each [1, 2, 3, 4, 5] as n (n)}
								<button
									type="button"
									role="radio"
									aria-checked={puntaje === n}
									aria-label="{n} {n === 1 ? 'estrella' : 'estrellas'}"
									class="text-2xl leading-none transition {n <= puntaje
										? 'text-warning-500'
										: 'hover:text-warning-400 text-gray-300 dark:text-gray-600'}"
									onclick={() => (puntaje = n)}>★</button
								>
							{/each}
						</div>
						<textarea
							bind:value={comentario}
							rows="2"
							maxlength="1000"
							placeholder="Contanos tu experiencia (opcional)"
							aria-label="Comentario"
							class="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-800 outline-none focus:ring-2 focus:ring-brand-300 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100"
						></textarea>
						<div>
							<Button size="sm" disabled={enviandoResena} onclick={enviarResena}>
								Enviar calificación
							</Button>
						</div>
					</div>
				{/if}
				{#if mensajeResena && auth.user && !esDueno}
					<p class="mt-2 text-sm {errorResena ? 'text-danger-600' : 'text-success-600'}">
						{mensajeResena}
					</p>
				{/if}

				<ul class="mt-4 flex flex-col gap-3">
					{#each resenas as r, i (i)}
						<li class="text-sm">
							<div class="flex items-center gap-2">
								<span class="font-semibold text-gray-700 dark:text-gray-200"
									>{r.usuario_nombre}</span
								>
								<RatingStars value={r.puntaje} />
							</div>
							{#if r.comentario}
								<p class="text-gray-500 dark:text-gray-400">{r.comentario}</p>
							{/if}
						</li>
					{/each}
					{#if resenas.length === 0}
						<li class="text-sm text-gray-400 dark:text-gray-500">Todavía no hay opiniones.</li>
					{/if}
				</ul>
			</div>

			<div
				class="mt-5 flex flex-wrap items-center gap-4 border-t border-gray-100 pt-4 dark:border-gray-800"
			>
				<!-- El superadmin es quien atiende los reportes: no se reporta a sí mismo. -->
				{#if auth.user && !esDueno && !auth.isSuperAdmin}
					<Button variant="danger" size="sm" onclick={() => abrirReporte(false)}>Reportar</Button>
				{/if}
				{#if puedeReclamar}
					<Button variant="outline" size="sm" onclick={() => abrirReporte(true)}>
						¿Es tu comercio? Reclamalo
					</Button>
				{/if}
				{#if auth.isSuperAdmin}
					{#if empresa.verificado}
						<button
							class="text-xs font-medium text-brand-600 hover:underline dark:text-brand-400"
							onclick={quitarVerificado}
						>
							Quitar sello de verificado
						</button>
					{:else}
						<a
							href="/admin"
							class="text-xs font-medium text-brand-600 hover:underline dark:text-brand-400"
						>
							Revisar verificación en Admin
						</a>
					{/if}
				{/if}
				{#if mensajeSello}
					<span class="text-xs text-danger-600">{mensajeSello}</span>
				{/if}
				{#if mensajeReporte}
					<span class="text-xs {errorReporte ? 'text-danger-600' : 'text-success-600'}"
						>{mensajeReporte}</span
					>
				{/if}
			</div>
			{#if reportando}
				<div class="mt-3 flex flex-col gap-2">
					<textarea
						bind:value={motivoReporte}
						rows="2"
						maxlength="500"
						required
						placeholder={reclamando
							? '¿Cómo comprobamos que sos el dueño? (teléfono del local, CUIT, redes…)'
							: '¿Qué problema tiene esta ficha? (datos falsos, cerrado, contenido ofensivo…)'}
						aria-label={reclamando ? 'Cómo comprobar que sos el dueño' : 'Motivo del reporte'}
						class="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-800 outline-none focus:ring-2 focus:ring-brand-300 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100"
					></textarea>
					<div>
						<Button size="sm" variant="outline" onclick={enviarReporte}
							>{reclamando ? 'Enviar pedido' : 'Enviar reporte'}</Button
						>
					</div>
				</div>
			{/if}
		</Card>
	</div>
{/if}
