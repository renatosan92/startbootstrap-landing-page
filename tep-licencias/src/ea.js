// Llamadas de los bots. AlgoTEP: activar, renovar y liberar la sesión de una cuenta MT5.
// Otros bots o plataformas: /v1/validar devuelve un permiso firmado con el estado de su licencia.

import { ahora, aleatorioHex, correoValido, igualSeguro, json, leerJson, normalizarCorreo, registrarEvento, sha256 } from './util.js';
import { BOT_ALGOTEP, VALIDEZ_PERMISO, VERSION_MINIMA_EA, firmarPermiso, firmarValidacion, licenciaVigente, normalizarClave, validarLicencia } from './licencias.js';

const rechazo = (codigo, mensaje, status = 403) => json({ ok: false, codigo, mensaje }, status);

const texto = (v, max = 80) => String(v ?? '').trim().slice(0, max);

function versionMenor(a, b) {
  const pa = String(a).split('.').map(Number);
  const pb = String(b).split('.').map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const x = pa[i] || 0;
    const y = pb[i] || 0;
    if (x !== y) return x < y;
  }
  return false;
}

const mensajePlan = (plan, usadas) => `Licencia ${plan.nombre} activa. Cuentas ${usadas} de ${plan.max_cuentas}.`;

async function contarActivas(env, alumnoId) {
  const f = await env.DB.prepare('SELECT COUNT(*) AS n FROM cuentas WHERE alumno_id = ? AND liberada IS NULL').bind(alumnoId).first();
  return f.n;
}

export async function activar(request, env) {
  const b = await leerJson(request);
  if (!b) return rechazo('DATOS', 'Petición no válida.', 400);
  const correo = normalizarCorreo(b.correo);
  const clave = normalizarClave(b.clave);
  const cuenta = {
    login: texto(b.login, 20),
    servidor: texto(b.servidor),
    broker: texto(b.broker),
    tipo: b.tipo === 'demo' ? 'demo' : 'real',
    huella: texto(b.huella, 100),
  };
  if (!correoValido(correo) || !clave || !/^\d{1,20}$/.test(cuenta.login) || !cuenta.servidor || !cuenta.huella) {
    return rechazo('DATOS', 'Faltan la clave, el correo o los datos de la cuenta.', 400);
  }
  if (versionMenor(texto(b.version, 10), VERSION_MINIMA_EA)) {
    return rechazo('ACTUALIZAR', `Descarga AlgoTEP ${VERSION_MINIMA_EA} o posterior desde tu panel.`);
  }

  const v = await validarLicencia(env, { bot: BOT_ALGOTEP, correo, clave });
  if (!v.ok) return rechazo(v.codigo, v.mensaje);
  const { alumno, plan } = v;

  const t = ahora();
  let fila = await env.DB.prepare('SELECT id FROM cuentas WHERE alumno_id = ? AND login = ? AND servidor = ? AND liberada IS NULL')
    .bind(alumno.id, cuenta.login, cuenta.servidor)
    .first();
  if (!fila) {
    const usadas = await contarActivas(env, alumno.id);
    if (usadas >= plan.max_cuentas) {
      return rechazo('MAX_CUENTAS', `Tu plan ${plan.nombre} permite ${plan.max_cuentas} cuenta(s). Libera una desde tu panel.`);
    }
    fila = await env.DB.prepare(
      'INSERT INTO cuentas (alumno_id, login, servidor, broker, tipo, huella, primera, ultima) VALUES (?, ?, ?, ?, ?, ?, ?, ?) RETURNING id',
    )
      .bind(alumno.id, cuenta.login, cuenta.servidor, cuenta.broker, cuenta.tipo, cuenta.huella, t, t)
      .first();
    await registrarEvento(env, { alumno: alumno.id, tipo: 'cuenta_nueva', detalle: `${cuenta.login} ${cuenta.servidor}`, actor: 'ea', objeto: `licencia:${v.licencia.id}` });
  } else {
    await env.DB.prepare('UPDATE cuentas SET huella = ?, broker = ?, tipo = ?, ultima = ? WHERE id = ?')
      .bind(cuenta.huella, cuenta.broker, cuenta.tipo, t, fila.id)
      .run();
  }

  // Una sesión por cuenta: si la cuenta ya estaba abierta en otra terminal, esa sesión deja de renovarse.
  const sesion = aleatorioHex(16);
  const token = aleatorioHex(32);
  await env.DB.prepare(
    `INSERT INTO sesiones_ea (id, cuenta_id, token_hash, vence) VALUES (?, ?, ?, ?)
     ON CONFLICT(cuenta_id) DO UPDATE SET id = excluded.id, token_hash = excluded.token_hash, vence = excluded.vence`,
  )
    .bind(sesion, fila.id, await sha256(token), t + VALIDEZ_PERMISO)
    .run();

  const usadas = await contarActivas(env, alumno.id);
  const firmado = await firmarPermiso(env, { alumno, plan: plan.codigo, cuenta, mensaje: mensajePlan(plan, usadas) });
  return json({ ok: true, sesion, token, validez: VALIDEZ_PERMISO, ...firmado });
}

async function sesionValida(env, b) {
  const sesion = texto(b?.sesion, 64);
  const token = texto(b?.token, 128);
  if (!sesion || !token) return null;
  const fila = await env.DB.prepare(
    `SELECT s.id, s.token_hash, s.vence, c.id AS cuenta_id, c.login, c.servidor, c.huella, c.liberada, c.alumno_id
       FROM sesiones_ea s JOIN cuentas c ON c.id = s.cuenta_id WHERE s.id = ?`,
  )
    .bind(sesion)
    .first();
  if (!fila || !igualSeguro(fila.token_hash, await sha256(token))) return null;
  return fila;
}

export async function renovar(request, env) {
  const b = await leerJson(request);
  const s = await sesionValida(env, b);
  if (!s) return rechazo('SESION', 'Esta cuenta se abrió en otra terminal o se liberó desde tu panel. Para usarla aquí, quita AlgoTEP del gráfico y vuelve a ponerlo.');
  const t = ahora();
  if (s.vence <= t) return rechazo('VENCIDA', 'La sesión venció. AlgoTEP se activa de nuevo solo.');
  if (s.liberada) return rechazo('LIBERADA', 'Liberaste esta cuenta desde tu panel.');
  // Se vuelve a validar la licencia como en la activación: cuenta, membresía, plan y bot.
  const v = await licenciaVigente(env, s.alumno_id, BOT_ALGOTEP);
  if (!v.ok) return rechazo(v.codigo, v.mensaje);

  await env.DB.batch([
    env.DB.prepare('UPDATE sesiones_ea SET vence = ? WHERE id = ?').bind(t + VALIDEZ_PERMISO, s.id),
    env.DB.prepare('UPDATE cuentas SET ultima = ? WHERE id = ?').bind(t, s.cuenta_id),
  ]);
  const usadas = await contarActivas(env, s.alumno_id);
  const firmado = await firmarPermiso(env, { alumno: v.alumno, plan: v.plan.codigo, cuenta: s, mensaje: mensajePlan(v.plan, usadas) });
  return json({ ok: true, validez: VALIDEZ_PERMISO, ...firmado });
}

export async function liberar(request, env) {
  const b = await leerJson(request);
  const s = await sesionValida(env, b);
  if (s) await env.DB.prepare('DELETE FROM sesiones_ea WHERE id = ?').bind(s.id).run();
  return json({ ok: true });
}

// Validación genérica para futuros bots: { bot, correo, clave } → estado de la licencia y un permiso firmado TEPL1.
export async function validar(request, env) {
  const b = await leerJson(request);
  if (!b || !correoValido(normalizarCorreo(b.correo)) || !b.clave || !b.bot) return rechazo('DATOS', 'Faltan el bot, la clave o el correo.', 400);
  const v = await validarLicencia(env, b);
  if (!v.ok) return rechazo(v.codigo, v.mensaje);
  const firmado = await firmarValidacion(env, v);
  return json({
    ok: true,
    licencia: { id: v.licencia.id, bot: v.bot.codigo, plan: v.licencia.plan, estado: v.licencia.estado, vence: v.licencia.vence },
    validez: VALIDEZ_PERMISO,
    ...firmado,
  });
}
