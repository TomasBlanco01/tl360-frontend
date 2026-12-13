<script lang="ts">
	import { page } from '$app/state';
	import EmptyState from '$lib/components/ui/EmptyState.svelte';
	import Button from '$lib/components/ui/Button.svelte';

	const noExiste = $derived(page.status === 404);
</script>

<svelte:head>
	<title>{noExiste ? 'Página no encontrada' : 'Algo salió mal'} — TL360</title>
</svelte:head>

<div class="mx-auto max-w-xl px-4 py-16">
	<EmptyState
		title={noExiste ? 'Esta página no existe' : 'Algo salió mal'}
		description={noExiste
			? 'Puede que la dirección esté mal escrita o que la página haya cambiado de lugar.'
			: 'Volvé a cargar la página en unos segundos.'}
	>
		<div class="flex gap-3">
			<Button href="/">Ir al inicio</Button>
			<Button href="/comercios" variant="outline">Ver comercios</Button>
		</div>
	</EmptyState>
</div>
