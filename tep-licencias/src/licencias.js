// Licencias de bots: generación automática según el plan, sincronización con la membresía, claves,
// validación en el servidor y permisos firmados para el EA. También las plazas de cuentas MT5 de AlgoTEP.

import { ahora, base64, eventoSql, hmacHex, idPublico, igualSeguro, normalizarCorreo } from './util.js';
import { estadoMembresia, membresiaDe } from './membresias.js';
import { planDe } from './planes.js';

export const BOT_ALGOTEP = 'ALGOTEP';
export const CAMBIOS_POR_MES = 2;
export const VALIDEZ_PERMISO = 3600;
export const VERSION_MINIMA_EA = '1.06';
export const ESTADOS_LICENCIA = ['ACTIVA', 'VENCIDA', 'REVOCADA', 'SUSPENDIDA'];

// Sin 0/O ni 1/I/L para que la clave se pueda dictar sin errores.
const ALFABETO = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

// La clave no se guarda: se deriva del alumno, el bot y la versión de la licencia con un secreto del servidor.
// Para AlgoTEP da la misma clave que antes de la migración (algotep:<id>:<clave_version>).
export async function claveLicencia(env, { alumnoId, botCodigo, version }) {
  const h = await hmacHex(env.CLAVES_SECRET, `${botCodigo.toLowerCase()}:${alumnoId}:${version}`);
  let out = '';
  for (let i = 0; i < 16; i++) out += ALFABETO[parseInt(h.slice(i * 2, i * 2 + 2), 16) % ALFABETO.length];
  return `TEP-${out.slice(0, 4)}-${out.slice(4, 8)}-${out.slice(8, 12)}-${out.slice(12, 16)}`;
}

export const normalizarClave = (c) => String(c ?? '').trim().toUpperCase();

// Por qué una licencia no puede estar activa ahora ('' si puede). MOTIVO_ADMIN = suspendida a mano: la sincronización la respeta.
export const MOTIVO_ADMIN = 'ADMIN';

function bloqueo({ alumno, estadoMem, bot, enPlan }) {
  if (alumno.estado === 'SUSPENDIDA') return 'CUENTA_SUSPENDIDA';
  if (alumno.estado === 'DESACTIVADA') return 'CUENTA_DESACTIVADA';
  if (alumno.estado === 'PENDIENTE' || !alumno.verificado) return 'CUENTA_SIN_VERIFICAR';
  if (!estadoMem) return 'SIN_MEMBRESIA';
  if (estadoMem !== 'ACTIVA') return `MEMBRESIA_${estadoMem}`;
  if (!enPlan) return 'PLAN_SIN_BOT';
  if (!bot.activo) return 'BOT_INACTIVO';
  return '';
}

const estadoPorMotivo = (motivo) => (motivo === '' ? 'ACTIVA' : motivo === 'MEMBRESIA_VENCIDA' ? 'VENCIDA' : 'SUSPENDIDA');

export const MOTIVOS = {
  CUENTA_SUSPENDIDA: 'Tu cuenta está suspendida.',
  CUENTA_DESACTIVADA: 'Tu cuenta está desactivada.',
  CUENTA_SIN_VERIFICAR: 'Falta verificar tu correo.',
  SIN_MEMBRESIA: 'No tienes una membresía asignada.',
  MEMBRESIA_VENCIDA: 'Tu membresía venció.',
  MEMBRESIA_PENDIENTE: 'Tu membresía todavía no empieza.',
  MEMBRESIA_SUSPENDIDA: 'Tu membresía está suspendida.',
  PLAN_SIN_BOT: 'Tu plan actual no incluye este bot.',
  BOT_INACTIVO: 'Este bot no está disponible por ahora.',
  ADMIN: 'Un administrador suspendió esta licencia.',
};

// Pone las licencias del alumno de acuerdo con su cuenta, su membresía y su plan. Es idempotente:
// crea la licencia que falte para cada bot del plan (el índice licencias_una_vigente impide duplicados),
// y actualiza estado, plan y vencimiento de las demás. Cada cambio queda en el historial.
export async function sincronizarAlumno(env, alumnoId, actor = 'sistema') {
  const t = ahora();
  const alumno = await env.DB.prepare('SELECT * FROM alumnos WHERE id = ?').bind(alumnoId).first();
  if (!alumno || alumno.estado === 'ELIMINADA') return;
  const m = await membresiaDe(env, alumnoId);
  const estadoMem = m ? estadoMembresia(m, t) : null;
  const pasos = [];

  if (m && m.estado !== estadoMem) {
    pasos.push(env.DB.prepare('UPDATE membresias SET estado = ?, actualizado = ? WHERE id = ?').bind(estadoMem, t, m.id));
    pasos.push(eventoSql(env, { alumno: alumnoId, tipo: `membresia_${estadoMem.toLowerCase()}`, detalle: `${m.estado} → ${estadoMem}`, actor, objeto: `membresia:${alumnoId}` }));
  }

  const { results: bots } = await env.DB.prepare(
    'SELECT b.*, EXISTS (SELECT 1 FROM plan_bots pb WHERE pb.bot_id = b.id AND pb.plan = ?) AS en_plan FROM bots b',
  ).bind(m?.plan ?? '').all();
  const { results: vigentes } = await env.DB.prepare("SELECT * FROM licencias WHERE alumno_id = ? AND estado != 'REVOCADA'").bind(alumnoId).all();
  const porBot = new Map(vigentes.map((l) => [l.bot_id, l]));
  let cortarEA = false;

  for (const bot of bots) {
    const motivo = bloqueo({ alumno, estadoMem, bot, enPlan: Boolean(bot.en_plan) });
    const lic = porBot.get(bot.id);
    if (!lic) {
      if (!m || !bot.en_plan) continue;
      const estado = estadoPorMotivo(motivo);
      const nueva = await env.DB.prepare(
        `INSERT INTO licencias (id, alumno_id, bot_id, plan, version, estado, motivo, activada, vence, creada, actualizada)
         SELECT ?, ?, ?, ?, COALESCE(MAX(version), 0) + 1, ?, ?, ?, ?, ?, ? FROM licencias WHERE alumno_id = ? AND bot_id = ?
         ON CONFLICT DO NOTHING RETURNING id`,
      ).bind(idPublico('LIC'), alumnoId, bot.id, m.plan, estado, motivo, estado === 'ACTIVA' ? t : null, m.vence, t, t, alumnoId, bot.id).first();
      if (nueva) pasos.push(eventoSql(env, { alumno: alumnoId, tipo: 'licencia_generada', detalle: `${bot.codigo} ${estado}${motivo ? ` (${motivo})` : ''}`, actor, objeto: `licencia:${nueva.id}` }));
      continue;
    }
    const vence = m?.vence ?? null;
    const plan = m?.plan ?? lic.plan;
    const manual = lic.motivo === MOTIVO_ADMIN;
    const estado = manual ? lic.estado : estadoPorMotivo(motivo);
    const nuevoMotivo = manual ? lic.motivo : motivo;
    if (lic.estado === estado && lic.motivo === nuevoMotivo && lic.vence === vence && lic.plan === plan) continue;
    pasos.push(env.DB.prepare(
      `UPDATE licencias SET estado = ?, motivo = ?, vence = ?, plan = ?, activada = COALESCE(activada, ?), actualizada = ? WHERE id = ?`,
    ).bind(estado, nuevoMotivo, vence, plan, estado === 'ACTIVA' ? t : null, t, lic.id));
    if (lic.estado !== estado) {
      pasos.push(eventoSql(env, { alumno: alumnoId, tipo: `licencia_${estado.toLowerCase()}`, detalle: `${bot.codigo}${nuevoMotivo ? ` (${nuevoMotivo})` : ''}`, actor, objeto: `licencia:${lic.id}` }));
      if (bot.codigo === BOT_ALGOTEP && estado !== 'ACTIVA') cortarEA = true;
    }
  }
  if (cortarEA) pasos.push(cerrarSesionesEA(env, alumnoId));
  if (pasos.length) await env.DB.batch(pasos);
}

export const cerrarSesionesEA = (env, alumnoId) =>
  env.DB.prepare('DELETE FROM sesiones_ea WHERE cuenta_id IN (SELECT id FROM cuentas WHERE alumno_id = ?)').bind(alumnoId);

// Membresías cuyo estado guardado ya no coincide con las fechas: las que vencieron y las que empezaron.
// La llaman el trigger programado (scheduled) y la administración; la validación nunca depende de que haya corrido.
export async function sincronizarVencidas(env, actor = 'sistema') {
  const t = ahora();
  const { results } = await env.DB.prepare(
    `SELECT alumno_id FROM membresias
      WHERE (estado = 'ACTIVA' AND vence IS NOT NULL AND vence <= ?)
         OR (estado IN ('PENDIENTE', 'VENCIDA') AND inicio IS NOT NULL AND inicio <= ? AND (vence IS NULL OR vence > ?))
         OR (estado = 'PENDIENTE' AND vence IS NOT NULL AND vence <= ?)
      LIMIT 500`,
  ).bind(t, t, t, t).all();
  for (const { alumno_id } of results) await sincronizarAlumno(env, alumno_id, actor);
  return results.length;
}

// Licencias del alumno con su bot. conClave añade la clave (solo para el propio alumno o la administración).
export async function licenciasDe(env, alumnoId, { conClave = false, incluirRevocadas = false } = {}) {
  const { results } = await env.DB.prepare(
    `SELECT l.*, b.codigo AS bot_codigo, b.nombre AS bot_nombre, b.plataforma AS bot_plataforma
       FROM licencias l JOIN bots b ON b.id = l.bot_id
      WHERE l.alumno_id = ? ${incluirRevocadas ? '' : "AND l.estado != 'REVOCADA'"} ORDER BY b.nombre, l.creada DESC`,
  ).bind(alumnoId).all();
  return Promise.all(results.map(async (l) => ({
    id: l.id,
    bot: l.bot_codigo,
    botNombre: l.bot_nombre,
    plataforma: l.bot_plataforma,
    plan: l.plan,
    estado: l.estado,
    motivo: l.motivo,
    motivoTexto: MOTIVOS[l.motivo] ?? '',
    activada: l.activada,
    vence: l.vence,
    creada: l.creada,
    valida: l.estado === 'ACTIVA',
    ...(conClave && l.estado !== 'REVOCADA' ? { clave: await claveLicencia(env, { alumnoId: l.alumno_id, botCodigo: l.bot_codigo, version: l.version }) } : {}),
  })));
}

const rechazo = (codigo, mensaje) => ({ ok: false, codigo, mensaje });

const CLAVE_INCORRECTA = rechazo('CLAVE', 'La clave o el correo no son correctos. Cópialos de tu panel.');

// Comprueba que la licencia se pueda usar ahora y devuelve lo que necesita quien la valida.
async function usoDeLicencia(env, alumno, bot, lic) {
  if (!lic) return CLAVE_INCORRECTA;
  if (lic.estado === 'REVOCADA') return rechazo('REVOCADA', 'Esta licencia fue revocada. Copia la clave nueva de tu panel.');
  if (lic.estado === 'VENCIDA') return rechazo('MEMBRESIA_VENCIDA', 'Tu membresía venció. Renuévala para volver a usar el bot.');
  if (lic.estado !== 'ACTIVA') {
    // PAUSADA es el código que AlgoTEP ya conoce para una licencia detenida.
    return rechazo(lic.motivo === 'PLAN_SIN_BOT' ? 'SIN_BOT' : 'PAUSADA', `${MOTIVOS[lic.motivo] ?? 'Tu licencia está suspendida.'} Escríbenos por WhatsApp.`);
  }
  return { ok: true, alumno, bot, licencia: lic, plan: await planDe(env, lic.plan) };
}

async function botPorCodigo(env, codigo) {
  return env.DB.prepare('SELECT * FROM bots WHERE codigo = ?').bind(String(codigo ?? '').toUpperCase()).first();
}

// Valida en el servidor la clave de un bot. Sincroniza antes, así una membresía vencida se nota al momento.
export async function validarLicencia(env, { bot: botCodigo, correo, clave }) {
  const k = normalizarClave(clave);
  const bot = await botPorCodigo(env, botCodigo);
  if (!bot) return rechazo('BOT', 'Bot desconocido.');
  const alumno = await env.DB.prepare("SELECT * FROM alumnos WHERE correo = ? AND estado != 'ELIMINADA'").bind(normalizarCorreo(correo)).first();
  if (!alumno || !k) return CLAVE_INCORRECTA;
  await sincronizarAlumno(env, alumno.id);

  const { results } = await env.DB.prepare('SELECT * FROM licencias WHERE alumno_id = ? AND bot_id = ? ORDER BY creada DESC').bind(alumno.id, bot.id).all();
  for (const l of results) {
    if (igualSeguro(await claveLicencia(env, { alumnoId: alumno.id, botCodigo: bot.codigo, version: l.version }), k)) return usoDeLicencia(env, alumno, bot, l);
  }
  return CLAVE_INCORRECTA;
}

// Para una sesión ya abierta (renovar): la licencia vigente del alumno para ese bot, validada como en la activación.
export async function licenciaVigente(env, alumnoId, botCodigo) {
  const bot = await botPorCodigo(env, botCodigo);
  const alumno = await env.DB.prepare("SELECT * FROM alumnos WHERE id = ? AND estado != 'ELIMINADA'").bind(alumnoId).first();
  if (!bot || !alumno) return CLAVE_INCORRECTA;
  await sincronizarAlumno(env, alumno.id);
  const lic = await env.DB.prepare("SELECT * FROM licencias WHERE alumno_id = ? AND bot_id = ? AND estado != 'REVOCADA'").bind(alumno.id, bot.id).first();
  return lic ? usoDeLicencia(env, alumno, bot, lic) : rechazo('PAUSADA', `${MOTIVOS.PLAN_SIN_BOT} Escríbenos por WhatsApp.`);
}

let llavePrivada = null;

async function llave(env) {
  if (llavePrivada) return llavePrivada;
  const pem = String(env.RSA_PRIVATE_KEY ?? '').replace(/-----[^-]+-----/g, '').replace(/\s+/g, '');
  if (!pem) throw new Error('Falta el secreto RSA_PRIVATE_KEY');
  const der = Uint8Array.from(atob(pem), (c) => c.charCodeAt(0));
  llavePrivada = await crypto.subtle.importKey('pkcs8', der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  return llavePrivada;
}

const limpiar = (t) => String(t ?? '').replace(/[|\r\n]/g, ' ').slice(0, 120);

async function firmar(env, campos) {
  const linea = campos.map(limpiar).join('|');
  const firma = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', await llave(env), new TextEncoder().encode(linea));
  return { permiso: linea, firma: base64(firma) };
}

// Permiso de AlgoTEP (formato TEP1, el que verifica AlgoTEP_Licencia.mqh): login, servidor y huella deben ser los suyos.
export function firmarPermiso(env, { alumno, plan, cuenta, mensaje }) {
  return firmar(env, ['TEP1', alumno.id, cuenta.login, cuenta.servidor, cuenta.huella, plan, ahora(), VALIDEZ_PERMISO, VERSION_MINIMA_EA, mensaje]);
}

// Permiso genérico para otros bots y plataformas (formato TEPL1): licencia, bot, alumno, plan, vencimiento, emitido y validez.
export function firmarValidacion(env, { alumno, bot, licencia }) {
  return firmar(env, ['TEPL1', licencia.id, bot.codigo, alumno.uid, licencia.plan, licencia.vence ?? 0, ahora(), VALIDEZ_PERMISO]);
}

export async function cuentasActivas(env, alumnoId) {
  const { results } = await env.DB.prepare(
    `SELECT c.id, c.login, c.servidor, c.broker, c.tipo, c.primera, c.ultima,
            (SELECT s.vence FROM sesiones_ea s WHERE s.cuenta_id = c.id) AS vence
       FROM cuentas c WHERE c.alumno_id = ? AND c.liberada IS NULL ORDER BY c.primera`,
  )
    .bind(alumnoId)
    .all();
  return results.map((c) => ({
    id: c.id,
    login: c.login,
    servidor: c.servidor,
    broker: c.broker,
    tipo: c.tipo,
    primera: c.primera,
    ultima: c.ultima,
    conectada: c.vence != null && c.vence > ahora(),
  }));
}

export function mesActual() {
  return new Date().toISOString().slice(0, 7);
}

export function cambiosRestantes(alumno) {
  const usados = alumno.cambios_mes === mesActual() ? alumno.cambios_n : 0;
  return Math.max(0, CAMBIOS_POR_MES - usados);
}

// La licencia de AlgoTEP tal como la ve el alumno en «Mi licencia» (null si su plan no la incluye).
export async function resumenAlgoTEP(env, alumno, licencias) {
  const lic = licencias.find((l) => l.bot === BOT_ALGOTEP);
  if (!lic) return null;
  const plan = await planDe(env, lic.plan);
  return {
    id: lic.id,
    correo: alumno.correo,
    nombre: alumno.nombre,
    plan: lic.plan,
    planNombre: plan?.nombre ?? lic.plan,
    maxCuentas: plan?.max_cuentas ?? 1,
    estado: lic.estado,
    motivoTexto: lic.motivoTexto,
    clave: lic.clave,
    cambiosRestantes: cambiosRestantes(alumno),
    cambiosPorMes: CAMBIOS_POR_MES,
    cuentas: await cuentasActivas(env, alumno.id),
  };
}

// Libera una plaza: la cuenta deja de contar y su sesión del EA se cierra.
export async function liberarCuenta(env, alumno, cuentaId, { contarCambio = true } = {}) {
  const cuenta = await env.DB.prepare('SELECT id, login FROM cuentas WHERE id = ? AND alumno_id = ? AND liberada IS NULL')
    .bind(cuentaId, alumno.id)
    .first();
  if (!cuenta) return { ok: false, codigo: 'CUENTA_NO_ENCONTRADA', mensaje: 'Esa cuenta ya no ocupa una plaza.' };
  if (contarCambio && cambiosRestantes(alumno) <= 0) {
    return { ok: false, codigo: 'SIN_CAMBIOS', mensaje: `Ya usaste los ${CAMBIOS_POR_MES} cambios de este mes. Escríbenos por WhatsApp si lo necesitas.` };
  }
  const mes = mesActual();
  const n = alumno.cambios_mes === mes ? alumno.cambios_n + 1 : 1;
  const pasos = [
    env.DB.prepare('UPDATE cuentas SET liberada = ? WHERE id = ?').bind(ahora(), cuenta.id),
    env.DB.prepare('DELETE FROM sesiones_ea WHERE cuenta_id = ?').bind(cuenta.id),
  ];
  if (contarCambio) pasos.push(env.DB.prepare('UPDATE alumnos SET cambios_mes = ?, cambios_n = ? WHERE id = ?').bind(mes, n, alumno.id));
  await env.DB.batch(pasos);
  return { ok: true, login: cuenta.login };
}
