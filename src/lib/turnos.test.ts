import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
	esFeriado,
	estaAbiertoAhora,
	generarSlots,
	horaLibre,
	motivoSinTurnos,
	nombreDia,
	slotsDelDia
} from './turnos';

// "Hoy" fijo (lunes 5/10/2026): no se ofrecen turnos de fechas pasadas.
beforeEach(() => void vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 9, 5, 8) }));
afterEach(() => void vi.useRealTimers());

describe('nombreDia', () => {
	it('devuelve el día de la semana en español', () => {
		expect(nombreDia('2026-10-05')).toBe('Lunes');
		expect(nombreDia('2026-10-07')).toBe('Miércoles');
		expect(nombreDia('2026-10-10')).toBe('Sábado');
		expect(nombreDia('2026-10-11')).toBe('Domingo');
	});
});

describe('generarSlots', () => {
	it('arranca al inicio de la franja y avanza de a 30 minutos por defecto', () => {
		expect(generarSlots('09:00-11:00')).toEqual(['09:00', '09:30', '10:00', '10:30']);
	});
	it('el cierre no es un horario reservable', () => {
		expect(generarSlots('09:00-10:00')).not.toContain('10:00');
	});
	it('respeta la duración del turno del comercio', () => {
		expect(generarSlots('09:00-10:00', 15)).toEqual(['09:00', '09:15', '09:30', '09:45']);
		expect(generarSlots('09:00-12:00', 45)).toEqual(['09:00', '09:45', '10:30', '11:15']);
	});
	it('el último turno debe entrar completo antes del cierre', () => {
		// con 45 min desde las 09:00, 11:15 termina justo a las 12:00 y 12:00 ya no entra
		expect(generarSlots('09:00-12:00', 45).at(-1)).toBe('11:15');
		expect(generarSlots('09:00-11:50', 45).at(-1)).toBe('10:30');
	});
	it('la grilla arranca en el inicio de cada franja, no a las 00:00', () => {
		expect(generarSlots('16:20-17:20', 30)).toEqual(['16:20', '16:50']);
	});
	it('franjas vacías o invertidas no generan horarios', () => {
		expect(generarSlots('10:00-10:00')).toEqual([]);
		expect(generarSlots('12:00-09:00')).toEqual([]);
		expect(generarSlots('09:00-09:20')).toEqual([]);
	});
	it('formatea con dos dígitos', () => {
		expect(generarSlots('08:00-08:30')).toEqual(['08:00']);
	});
});

describe('slotsDelDia', () => {
	const horarios = {
		Lunes: ['09:00-10:00', '16:00-17:00'],
		Sábado: ['09:00-10:00', '15:00-16:00'],
		Domingo: ['11:00-12:00']
	};

	it('junta todas las franjas del día', () => {
		expect(slotsDelDia('2026-10-19', horarios)).toEqual(['09:00', '09:30', '16:00', '16:30']);
	});
	it('usa TODAS las franjas también los sábados', () => {
		expect(slotsDelDia('2026-10-10', horarios)).toEqual(['09:00', '09:30', '15:00', '15:30']);
	});
	it('los domingos se ofrecen si el comercio carga horario', () => {
		expect(slotsDelDia('2026-10-11', horarios)).toEqual(['11:00', '11:30']);
	});
	it('un día sin horario no ofrece turnos', () => {
		expect(slotsDelDia('2026-10-13', horarios)).toEqual([]);
	});
	it('sin fecha no ofrece nada', () => {
		expect(slotsDelDia('', horarios)).toEqual([]);
	});
	it('ni fechas pasadas ni a más de un año, aunque se escriban a mano', () => {
		expect(slotsDelDia('2026-09-28', horarios)).toEqual([]);
		expect(motivoSinTurnos('2026-10-04')).toBe('Esa fecha ya pasó.');
		expect(motivoSinTurnos('2026-10-05')).toBeNull();
		expect(motivoSinTurnos('2027-10-05')).toBeNull();
		expect(motivoSinTurnos('2027-10-06')).toBe('Solo se puede reservar hasta un año antes.');
	});
	it('los feriados no ofrecen turnos', () => {
		expect(slotsDelDia('2026-12-25', { Viernes: ['09:00-12:00'] })).toEqual([]);
	});
	it('reconoce los feriados fijos, los de Pascua y los trasladados, de cualquier año', () => {
		// Carnaval 16 y 17/2, Viernes Santo 3/4; Güemes 2026 cae miércoles y Soberanía, viernes.
		for (const f of ['2027-01-01', '2026-02-16', '2026-02-17', '2026-04-03', '2026-06-15'])
			expect(esFeriado(f), f).toBe(true);
		for (const f of ['2026-10-12', '2026-11-23', '2025-11-24', '2025-06-16'])
			expect(esFeriado(f), f).toBe(true);
		// El día original de un feriado trasladado es hábil.
		for (const f of ['2026-06-17', '2026-11-20', '2026-12-24', '2026-10-19'])
			expect(esFeriado(f), f).toBe(false);
	});
	it('usa la duración del turno como paso', () => {
		expect(slotsDelDia('2026-10-19', { Lunes: ['09:00-10:00'] }, 15)).toHaveLength(4);
	});

	describe('el día de hoy', () => {
		beforeEach(() => {
			vi.useFakeTimers();
		});
		afterEach(() => {
			vi.useRealTimers();
		});

		it('solo ofrece los horarios que todavía no pasaron', () => {
			// lunes 2026-10-19, 09:45 hora local
			vi.setSystemTime(new Date(2026, 9, 19, 9, 45));
			expect(slotsDelDia('2026-10-19', { Lunes: ['09:00-11:00'] })).toEqual(['10:00', '10:30']);
		});
	});
});

describe('estaAbiertoAhora', () => {
	afterEach(() => vi.useRealTimers());

	const abrir = (h: number, m: number) => {
		vi.useFakeTimers();
		// lunes, en hora argentina
		vi.setSystemTime(
			new Date(`2026-10-19T${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00-03:00`)
		);
	};
	const dia = () => 'Lunes';

	it('después de las 21 sigue usando el horario de hoy (en UTC ya es mañana)', () => {
		abrir(22, 0);
		expect(estaAbiertoAhora({ Lunes: ['20:00-23:30'] })).toBe(true);
		expect(estaAbiertoAhora({ Martes: ['20:00-23:30'] })).toBe(false);
	});

	it('está abierto dentro de una franja y cerrado fuera de ella', () => {
		abrir(10, 0);
		const horarios = { [dia()]: ['09:00-12:00', '16:00-20:00'] };
		expect(estaAbiertoAhora(horarios)).toBe(true);
		abrir(14, 0);
		expect(estaAbiertoAhora({ [dia()]: ['09:00-12:00', '16:00-20:00'] })).toBe(false);
		abrir(17, 30);
		expect(estaAbiertoAhora({ [dia()]: ['09:00-12:00', '16:00-20:00'] })).toBe(true);
	});
	it('abre a la hora de inicio y cierra a la hora de cierre', () => {
		abrir(9, 0);
		expect(estaAbiertoAhora({ [dia()]: ['09:00-12:00'] })).toBe(true);
		abrir(12, 0);
		expect(estaAbiertoAhora({ [dia()]: ['09:00-12:00'] })).toBe(false);
	});
	it('sin horarios para hoy está cerrado', () => {
		abrir(10, 0);
		expect(estaAbiertoAhora({})).toBe(false);
	});
});

describe('servicios y profesionales', () => {
	it('la grilla avanza según la duración del servicio y termina antes del cierre', () => {
		// Color de 90 min: 09:00 y 10:30 (termina 12:00); un corte de 30 sigue de a media hora.
		expect(generarSlots('09:00-12:00', 90)).toEqual(['09:00', '10:30']);
		expect(slotsDelDia('2026-10-19', { Lunes: ['09:00-12:00'] }, 30, 90)).toEqual([
			'09:00',
			'10:30'
		]);
		expect(slotsDelDia('2026-10-19', { Lunes: ['09:00-10:00'] }, 30, 30)).toEqual([
			'09:00',
			'09:30'
		]);
	});
	const ocupados = [
		{ hora: '09:00', duracion_min: 90, profesional_id: 1 },
		{ hora: '10:00', duracion_min: 30, profesional_id: 2 }
	];
	it('cada profesional tiene su agenda y un turno ocupa toda su duración', () => {
		expect(horaLibre('10:00', 30, ocupados, [1])).toBe(false);
		expect(horaLibre('10:30', 30, ocupados, [1])).toBe(true);
		expect(horaLibre('09:30', 30, ocupados, [2])).toBe(true);
		expect(horaLibre('09:30', 60, ocupados, [2])).toBe(false);
	});
	it('sin preferencia alcanza con que alguno esté libre', () => {
		expect(horaLibre('10:00', 30, ocupados, [1, 2])).toBe(false);
		expect(horaLibre('09:00', 30, ocupados, [1, 2])).toBe(true);
	});
	it('sin profesionales, o con un turno sin profesional, se ocupa el comercio entero', () => {
		expect(horaLibre('10:00', 30, ocupados, [null])).toBe(false);
		expect(horaLibre('11:00', 30, ocupados, [null])).toBe(true);
		expect(
			horaLibre('11:00', 30, [{ hora: '11:00', duracion_min: 30, profesional_id: null }], [1, 2])
		).toBe(false);
	});
});
