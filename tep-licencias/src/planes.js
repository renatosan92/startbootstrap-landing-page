// Planes de membresía (ELITE, GOAT y los que se creen): todo su contenido vive en la tabla planes y se edita
// desde la administración. La web los lee de /api/planes; nada de esto se escribe en el frontend.

import { ahora, json } from './util.js';

const lista = (texto) => {
  try {
    const v = JSON.parse(texto ?? '[]');
    return Array.isArray(v) ? v.map(String) : [];
  } catch {
    return [];
  }
};

async function botsPorPlan(env) {
  const { results } = await env.DB.prepare(
    `SELECT pb.plan, b.id, b.codigo, b.nombre, b.plataforma, b.activo
       FROM plan_bots pb JOIN bots b ON b.id = pb.bot_id ORDER BY b.nombre`,
  ).all();
  const mapa = {};
  for (const b of results) (mapa[b.plan] ??= []).push({ id: b.id, codigo: b.codigo, nombre: b.nombre, plataforma: b.plataforma, activo: Boolean(b.activo) });
  return mapa;
}

function formatear(p, bots) {
  return {
    codigo: p.codigo,
    nombre: p.nombre,
    descripcion: p.descripcion,
    precio: p.precio,
    moneda: p.moneda,
    modalidad: p.modalidad,
    duracionDias: p.duracion_dias,
    beneficios: lista(p.beneficios),
    caracteristicas: lista(p.caracteristicas),
    limitaciones: lista(p.limitaciones),
    maxCuentas: p.max_cuentas,
    botonTexto: p.boton_texto,
    botonUrl: p.boton_url,
    destacado: Boolean(p.destacado),
    publico: Boolean(p.publico),
    orden: p.orden,
    bots: bots[p.codigo] ?? [],
  };
}

export async function leerPlanes(env, { soloPublicos = false } = {}) {
  const { results } = await env.DB.prepare(
    `SELECT * FROM planes ${soloPublicos ? 'WHERE publico = 1' : ''} ORDER BY orden, codigo`,
  ).all();
  const bots = await botsPorPlan(env);
  return results.map((p) => formatear(p, bots));
}

export async function planDe(env, codigo) {
  return env.DB.prepare('SELECT * FROM planes WHERE codigo = ?').bind(String(codigo ?? '')).first();
}

// Lo que ve cualquiera en la portada y en /planes: solo planes públicos y solo bots disponibles.
export async function planesPublicos(env) {
  const planes = (await leerPlanes(env, { soloPublicos: true })).map(({ publico, orden, ...p }) => ({
    ...p,
    bots: p.bots.filter((b) => b.activo).map(({ nombre, plataforma }) => ({ nombre, plataforma })),
  }));
  return json({ ok: true, planes }, 200, { 'cache-control': 'public, max-age=60' });
}

const URL_SEGURA = /^(https:\/\/|\/)[^\s"'<>]*$/;

const listaValida = (v) => Array.isArray(v) && v.length <= 30 && v.every((x) => typeof x === 'string' && x.trim() && x.length <= 200);

// Valida y normaliza lo que envía la administración. Devuelve { ok, datos } o { ok: false, mensaje }.
export function validarPlan(b, { nuevo }) {
  const codigo = String(b.codigo ?? '').trim().toUpperCase();
  if (nuevo && !/^[A-Z][A-Z0-9_]{1,19}$/.test(codigo)) return { ok: false, mensaje: 'El código del plan va en mayúsculas, sin espacios (2 a 20 caracteres).' };
  const nombre = String(b.nombre ?? '').trim();
  if (!nombre || nombre.length > 40) return { ok: false, mensaje: 'Escribe el nombre del plan (máximo 40 caracteres).' };
  const precio = b.precio === null || b.precio === '' || b.precio === undefined ? null : Number(b.precio);
  if (precio !== null && !(Number.isFinite(precio) && precio >= 0 && precio < 1e7)) return { ok: false, mensaje: 'El precio no es válido.' };
  const duracion = b.duracionDias === null || b.duracionDias === '' || b.duracionDias === undefined ? null : Number(b.duracionDias);
  if (duracion !== null && !(Number.isInteger(duracion) && duracion > 0 && duracion <= 36500)) return { ok: false, mensaje: 'La duración va en días enteros (vacía = sin vencimiento).' };
  const maxCuentas = Number(b.maxCuentas ?? 1);
  if (!Number.isInteger(maxCuentas) || maxCuentas < 1 || maxCuentas > 100) return { ok: false, mensaje: 'Las cuentas MT5 van de 1 a 100.' };
  for (const campo of ['beneficios', 'caracteristicas', 'limitaciones']) {
    if (b[campo] !== undefined && !listaValida(b[campo])) return { ok: false, mensaje: `Revisa la lista de ${campo}: hasta 30 líneas de 200 caracteres.` };
  }
  const botonUrl = String(b.botonUrl ?? '').trim();
  if (botonUrl && !URL_SEGURA.test(botonUrl)) return { ok: false, mensaje: 'El enlace del botón debe empezar por https:// o /.' };
  const bots = Array.isArray(b.bots) ? [...new Set(b.bots.map(Number).filter(Number.isInteger))] : null;
  return {
    ok: true,
    datos: {
      codigo,
      nombre,
      descripcion: String(b.descripcion ?? '').trim().slice(0, 400),
      precio,
      moneda: String(b.moneda ?? 'USD').trim().toUpperCase().slice(0, 3) || 'USD',
      modalidad: String(b.modalidad ?? '').trim().slice(0, 40),
      duracionDias: duracion,
      beneficios: (b.beneficios ?? []).map((x) => x.trim()),
      caracteristicas: (b.caracteristicas ?? []).map((x) => x.trim()),
      limitaciones: (b.limitaciones ?? []).map((x) => x.trim()),
      maxCuentas,
      botonTexto: String(b.botonTexto ?? '').trim().slice(0, 40) || 'Quiero este plan',
      botonUrl,
      destacado: b.destacado ? 1 : 0,
      publico: b.publico === false ? 0 : 1,
      orden: Number.isInteger(Number(b.orden)) ? Number(b.orden) : 0,
      bots,
    },
  };
}

export function guardarPlanSql(env, d, { nuevo }) {
  const valores = [
    d.nombre, d.descripcion, d.precio, d.moneda, d.modalidad, d.duracionDias, JSON.stringify(d.beneficios),
    JSON.stringify(d.caracteristicas), JSON.stringify(d.limitaciones), d.maxCuentas, d.botonTexto, d.botonUrl,
    d.destacado, d.publico, d.orden, ahora(),
  ];
  const pasos = [
    nuevo
      ? env.DB.prepare(
        `INSERT INTO planes (nombre, descripcion, precio, moneda, modalidad, duracion_dias, beneficios, caracteristicas, limitaciones,
                             max_cuentas, boton_texto, boton_url, destacado, publico, orden, actualizado, codigo)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).bind(...valores, d.codigo)
      : env.DB.prepare(
        `UPDATE planes SET nombre = ?, descripcion = ?, precio = ?, moneda = ?, modalidad = ?, duracion_dias = ?, beneficios = ?,
                           caracteristicas = ?, limitaciones = ?, max_cuentas = ?, boton_texto = ?, boton_url = ?, destacado = ?,
                           publico = ?, orden = ?, actualizado = ?
          WHERE codigo = ?`,
      ).bind(...valores, d.codigo),
  ];
  if (d.bots) {
    pasos.push(env.DB.prepare('DELETE FROM plan_bots WHERE plan = ?').bind(d.codigo));
    for (const id of d.bots) {
      pasos.push(env.DB.prepare('INSERT INTO plan_bots (plan, bot_id) SELECT ?, id FROM bots WHERE id = ?').bind(d.codigo, id));
    }
  }
  return pasos;
}
