import type { Ocupado } from './types';
import { fechaLocal, hoyISO, sumarDias } from './utils/fechas';

const FERIADOS_FIJOS = [
	'01-01',
	'03-24',
	'04-02',
	'05-01',
	'05-25',
	'06-20',
	'07-09',
	'12-08',
	'12-25'
];
const FERIADOS_TRASLADABLES = ['06-17', '08-17', '10-12', '11-20'];
/** Días que se corre un trasladable según el día de la semana en que cae (domingo a sábado). */
const CORRIMIENTO = [0, 0, -1, -2, 4, 3, 0];

/** Domingo de Pascua (algoritmo gregoriano anónimo): Carnaval y Viernes Santo dependen de él. */
function pascua(anio: number): string {
	const a = anio % 19;
	const b = Math.floor(anio / 100);
	const c = anio % 100;
	const h = (19 * a + b - Math.floor(b / 4) - Math.floor((8 * b + 13) / 25) + 15) % 30;
	const i = Math.floor((a + 11 * h) / 319);
	const j = (2 * (b % 4) + 2 * Math.floor(c / 4) - (c % 4) - h + i + 32) % 7;
	const mes = Math.floor((h - i + j + 90) / 25);
	return hoyISO(new Date(anio, mes - 1, (h - i + j + mes + 19) % 32));
}

/**
 * Feriado nacional (Ley 27.399): los fijos, Carnaval, Viernes Santo y los trasladables, que si caen
 * martes o miércoles pasan al lunes anterior y si caen jueves o viernes, al siguiente. El backend
 * valida la misma regla.
 * shortcut: no incluye puentes turísticos ni feriados por decreto; si hacen falta, tabla de feriados.
 */
export function esFeriado(fechaISO: string): boolean {
	const anio = fechaISO.slice(0, 4);
	if (FERIADOS_FIJOS.includes(fechaISO.slice(5))) return true;
	const domingo = pascua(Number(anio));
	if ([-48, -47, -2].some((n) => sumarDias(domingo, n) === fechaISO)) return true;
	return FERIADOS_TRASLADABLES.some((diaMes) => {
		const original = `${anio}-${diaMes}`;
		return sumarDias(original, CORRIMIENTO[fechaLocal(original).getDay()]) === fechaISO;
	});
}

/** Hasta cuántos días antes se puede reservar (el backend valida el mismo). */
const MAX_DIAS_ANTICIPACION = 365;
export const fechaMaxima = () => sumarDias(hoyISO(), MAX_DIAS_ANTICIPACION);

/** Por qué no se toman turnos en esa fecha, sea cual sea el horario del comercio; null = se puede. */
export function motivoSinTurnos(fechaISO: string): string | null {
	if (fechaISO < hoyISO()) return 'Esa fecha ya pasó.';
	if (fechaISO > fechaMaxima()) return 'Solo se puede reservar hasta un año antes.';
	if (esFeriado(fechaISO)) return 'Ese día es feriado: no se toman turnos.';
	return null;
}

const DIAS = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];

/** Días de la semana en el orden en que se muestran (Lunes a Domingo). */
export const DIAS_ORDEN = [
	'Lunes',
	'Martes',
	'Miércoles',
	'Jueves',
	'Viernes',
	'Sábado',
	'Domingo'
];

export function nombreDia(fechaISO: string): string {
	const [a, m, d] = fechaISO.split('-').map(Number);
	return DIAS[new Date(a, m - 1, d).getDay()];
}

export interface GrupoHorario {
	/** Ej. "Lunes a Viernes", o "Sábado" si es un solo día. */
	etiqueta: string;
	/** Vacío = cerrado ese/esos días. */
	rangos: string[];
}

/** Agrupa días consecutivos con exactamente los mismos horarios en un solo renglón. */
export function agruparHorarios(horarios: Record<string, string[]>): GrupoHorario[] {
	const grupos: { dias: string[]; rangos: string[] }[] = [];
	for (const dia of DIAS_ORDEN) {
		const rangos = horarios[dia] ?? [];
		const anterior = grupos.at(-1);
		if (anterior && anterior.rangos.join(',') === rangos.join(',')) anterior.dias.push(dia);
		else grupos.push({ dias: [dia], rangos });
	}
	return grupos.map(({ dias, rangos }) => ({
		etiqueta: dias.length === 1 ? dias[0] : `${dias[0]} a ${dias.at(-1)}`,
		rangos
	}));
}

const aMin = (hora: string) => {
	const [h, m] = hora.split(':').map(Number);
	return h * 60 + m;
};

/**
 * Horarios de una franja "HH:MM-HH:MM": arrancan al inicio y avanzan de a `duracionMin` (la del
 * servicio elegido: un color de 90 min se ofrece 09:00, 10:30, 12:00); el turno debe terminar antes
 * del cierre. Sin servicio, la duración es el paso del comercio. El backend valida la misma grilla.
 */
export function generarSlots(rango: string, duracionMin = 30): string[] {
	const [inicio, fin] = rango.split('-');
	const slots: string[] = [];
	for (let m = aMin(inicio); m + duracionMin <= aMin(fin); m += duracionMin) {
		slots.push(`${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`);
	}
	return slots;
}

/**
 * Slots disponibles para una fecha, según los horarios (por día) y la duración del turno del comercio.
 * La grilla es la misma que valida el backend al reservar (POST /turnos/reservar).
 */
export function slotsDelDia(
	fechaISO: string,
	horarios: Record<string, string[]>,
	pasoMin = 30,
	duracionMin = pasoMin
): string[] {
	if (!fechaISO || motivoSinTurnos(fechaISO)) return [];

	const dia = nombreDia(fechaISO);

	const rangos = horarios[dia] || [];
	let todos: string[] = [];
	rangos.forEach((r) => (todos = [...todos, ...generarSlots(r, duracionMin)]));

	if (fechaISO === hoyISO()) {
		const horaActual = new Date().toTimeString().slice(0, 5);
		todos = todos.filter((hora) => hora > horaActual);
	}

	return todos;
}

/**
 * Si un turno de `duracionMin` que empieza a `hora` entra en la agenda de alguno de los
 * `profesionales` (null = el comercio no tiene profesionales). Un turno ocupado pisa la agenda de
 * su profesional; si no tiene, la de todos. Es la misma cuenta que hace el backend al reservar.
 */
export function horaLibre(
	hora: string,
	duracionMin: number,
	ocupados: Ocupado[],
	profesionales: (number | null)[]
): boolean {
	const ini = aMin(hora);
	const fin = ini + duracionMin;
	return profesionales.some(
		(p) =>
			!ocupados.some(
				(o) =>
					(p === null || o.profesional_id === null || o.profesional_id === p) &&
					aMin(o.hora) < fin &&
					ini < aMin(o.hora) + o.duracion_min
			)
	);
}

/** Determina si un comercio está abierto ahora mismo, según sus horarios semanales. Usa la hora
 *  argentina: la ficha también se arma en el servidor, que trabaja en UTC. */
export function estaAbiertoAhora(horarios: Record<string, string[]>): boolean {
	// El formato sueco es "2026-10-13 21:05:00".
	const [fecha, hora] = new Date()
		.toLocaleString('sv-SE', { timeZone: 'America/Argentina/Buenos_Aires' })
		.split(' ');
	const dia = nombreDia(fecha);
	const horaActual = hora.slice(0, 5);

	const rangos = horarios[dia] || [];
	return rangos.some((r) => {
		const [inicio, fin] = r.split('-');
		return horaActual >= inicio && horaActual < fin;
	});
}
