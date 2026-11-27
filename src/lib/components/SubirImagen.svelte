<script lang="ts">
	import { subirImagen } from '$lib/imagenes';
	import { toast } from '$lib/components/toast.svelte';

	let {
		onsubida,
		etiqueta = 'Subir foto'
	}: { onsubida: (url: string) => void; etiqueta?: string } = $props();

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

<label
	class="inline-flex cursor-pointer items-center text-xs font-medium text-brand-600 focus-within:underline hover:underline dark:text-brand-400 {subiendo
		? 'pointer-events-none opacity-60'
		: ''}"
>
	{subiendo ? 'Subiendo…' : etiqueta}
	<input type="file" accept="image/*" class="sr-only" disabled={subiendo} onchange={elegir} />
</label>
