<script lang="ts">
	import { subirImagen } from '$lib/imagenes';
	import { toast } from '$lib/components/toast.svelte';

	let {
		onsubida,
		etiqueta = 'Subir foto',
		vista = ''
	}: {
		onsubida: (url: string) => void;
		etiqueta?: string;
		/** URL de la imagen ya subida: se muestra en miniatura. */
		vista?: string;
	} = $props();

	let subiendo = $state(false);

	async function elegir(e: Event & { currentTarget: HTMLInputElement }) {
		const archivo = e.currentTarget.files?.[0];
		e.currentTarget.value = '';
		if (!archivo) return;
		subiendo = true;
		try {
			onsubida(await subirImagen(archivo));
		} catch (err) {
			toast.error(err instanceof Error ? err.message : 'No se pudo subir la imagen.');
		} finally {
			subiendo = false;
		}
	}
</script>

{#if vista}
	<img
		src={vista}
		alt="Imagen subida"
		class="h-24 w-auto max-w-full rounded-lg border border-gray-200 object-cover dark:border-gray-700"
	/>
{/if}
<label
	class="inline-flex cursor-pointer items-center text-xs font-medium text-brand-600 focus-within:underline hover:underline dark:text-brand-400 {subiendo
		? 'pointer-events-none opacity-60'
		: ''}"
>
	{subiendo ? 'Subiendo…' : vista ? 'Cambiar imagen' : etiqueta}
	<input type="file" accept="image/*" class="sr-only" disabled={subiendo} onchange={elegir} />
</label>
