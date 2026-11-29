// Membresías: el plan de cada alumno y entre qué fechas vale. Solo la administración las cambia.
// El estado se calcula siempre con la hora del servidor; la columna estado guarda el último cálculo
// (y SUSPENDIDA, que es una decisión de un administrador, no una fecha).

import { ahora, dias, eventoSql } from './util.js';
import { planDe } from './planes.js';
import { sincronizarAlumno } from './licencias.js';

export const ESTADOS_MEMBRESIA = ['ACTIVA', 'VENCIDA', 'PENDIENTE', 'SUSPENDIDA'];

export function estadoMembresia(m, t = ahora()) {
  if (m.estado === 'SUSPENDIDA') return 'SUSPENDIDA';
  if (m.inicio == null || m.inicio > t) return 'PENDIENTE';
  if (m.vence != null && m.vence <= t) return 'VENCIDA';
  return 'ACTIVA';
}

export async function membresiaDe(env, alumnoId) {
  return env.DB.prepare('SELECT * FROM membresias WHERE alumno_id = ?').bind(alumnoId).first();
}

// Lo que ve el alumno (y la administración) de su membresía.
export function resumenMembresia(m, plan, t = ahora()) {
  if (!m) return null;
  const estado = estadoMembresia(m, t);
  return {
    plan: m.plan,
    planNombre: plan?.nombre ?? m.plan,
    estado,
    inicio: m.inicio,
    vence: m.vence,
    duracionDias: m.duracion_dias,
    segundosRestantes: m.vence == null ? null : Math.max(0, m.vence - t),
  };
}

const fallo = (mensaje) => ({ ok: false, codigo: 'MEMBRESIA', mensaje });

const epoch = (v) => (v === null || v === undefined || v === '' ? null : Number(v));

// Asigna o cambia la membresía. inicio y vence en segundos Unix; sin vence, se usa duracionDias o la duración del plan.
export async function asignarMembresia(env, alumno, { plan, inicio, vence, duracionDias }, actor) {
  const p = await planDe(env, String(plan ?? '').trim().toUpperCase());
  if (!p) return fallo('Plan no válido.');
  const t = ahora();
  const desde = epoch(inicio) ?? t;
  let hasta = epoch(vence);
  const duracion = epoch(duracionDias) ?? (hasta == null ? p.duracion_dias : null);
  if (!Number.isInteger(desde) || desde < 0) return fallo('La fecha de activación no es válida.');
  if (duracion != null && !(Number.isInteger(duracion) && duracion > 0 && duracion <= 36500)) return fallo('La duración va en días enteros.');
  if (hasta == null && duracion != null) hasta = desde + dias(duracion);
  if (hasta != null && !(Number.isInteger(hasta) && hasta > desde)) return fallo('La fecha de vencimiento debe ser posterior a la de activación.');

  const anterior = await membresiaDe(env, alumno.id);
  const estado = estadoMembresia({ estado: 'ACTIVA', inicio: desde, vence: hasta }, t);
  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO membresias (alumno_id, plan, estado, inicio, vence, duracion_dias, creado, actualizado) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(alumno_id) DO UPDATE SET plan = excluded.plan, estado = excluded.estado, inicio = excluded.inicio,
         vence = excluded.vence, duracion_dias = excluded.duracion_dias, actualizado = excluded.actualizado`,
    ).bind(alumno.id, p.codigo, estado, desde, hasta, duracion, t, t),
    eventoSql(env, {
      alumno: alumno.id,
      tipo: anterior && anterior.plan !== p.codigo ? 'membresia_cambio_plan' : 'membresia_asignada',
      detalle: `${anterior ? `${anterior.plan} → ` : ''}${p.codigo}; vence ${hasta ? new Date(hasta * 1000).toISOString() : 'nunca'}`,
      actor,
      objeto: `membresia:${alumno.id}`,
    }),
  ]);
  await sincronizarAlumno(env, alumno.id, actor);
  return { ok: true };
}

export async function extenderMembresia(env, alumno, diasExtra, actor) {
  const m = await membresiaDe(env, alumno.id);
  if (!m) return fallo('El alumno no tiene membresía. Asígnale un plan primero.');
  const n = Number(diasExtra);
  if (!Number.isInteger(n) || n < 1 || n > 3650) return fallo('Extiende entre 1 y 3650 días.');
  if (m.vence == null) return fallo('Esta membresía no tiene fecha de vencimiento.');
  const t = ahora();
  const vence = Math.max(m.vence, t) + dias(n);
  await env.DB.batch([
    env.DB.prepare('UPDATE membresias SET vence = ?, estado = ?, actualizado = ? WHERE id = ?')
      .bind(vence, estadoMembresia({ ...m, vence }, t), t, m.id),
    eventoSql(env, { alumno: alumno.id, tipo: 'membresia_extendida', detalle: `+${n} días; vence ${new Date(vence * 1000).toISOString()}`, actor, objeto: `membresia:${alumno.id}` }),
  ]);
  await sincronizarAlumno(env, alumno.id, actor);
  return { ok: true };
}

export async function suspenderMembresia(env, alumno, actor) {
  const m = await membresiaDe(env, alumno.id);
  if (!m) return fallo('El alumno no tiene membresía.');
  await env.DB.batch([
    env.DB.prepare("UPDATE membresias SET estado = 'SUSPENDIDA', actualizado = ? WHERE id = ?").bind(ahora(), m.id),
    eventoSql(env, { alumno: alumno.id, tipo: 'membresia_suspendida', actor, objeto: `membresia:${alumno.id}` }),
  ]);
  await sincronizarAlumno(env, alumno.id, actor);
  return { ok: true };
}

// Quita la suspensión: el estado vuelve a depender solo de las fechas y las licencias se validan de nuevo.
export async function reactivarMembresia(env, alumno, actor) {
  const m = await membresiaDe(env, alumno.id);
  if (!m) return fallo('El alumno no tiene membresía.');
  const t = ahora();
  await env.DB.batch([
    env.DB.prepare('UPDATE membresias SET estado = ?, actualizado = ? WHERE id = ?').bind(estadoMembresia({ ...m, estado: 'ACTIVA' }, t), t, m.id),
    eventoSql(env, { alumno: alumno.id, tipo: 'membresia_reactivada', actor, objeto: `membresia:${alumno.id}` }),
  ]);
  await sincronizarAlumno(env, alumno.id, actor);
  return { ok: true };
}
