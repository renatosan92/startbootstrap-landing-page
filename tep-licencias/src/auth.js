// Entrada de alumnos con correo y contraseña.
// Crear cuenta exige el código de alta que da Trading en Paz, así nadie puede apropiarse del correo de otro alumno.

import {
  ahora, aleatorioHex, correoValido, error, hashContrasena, igualSeguro, json, leerJson,
  normalizarCorreo, registrarEvento, sha256,
} from './util.js';

const COOKIE = 'tep_sesion';
const DURACION_SESION = 30 * 24 * 3600;
const MIN_CONTRASENA = 10;
const MAX_INTENTOS = 5;
const VENTANA_INTENTOS = 15 * 60;

function cookieSesion(valor, maxAge) {
  return `${COOKIE}=${valor}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;
}

function leerCookie(request) {
  const c = request.headers.get('cookie') ?? '';
  const m = c.match(new RegExp(`(?:^|;\\s*)${COOKIE}=([a-f0-9]{64})`));
  return m ? m[1] : null;
}

export async function alumnoDeSesion(request, env) {
  const id = leerCookie(request);
  if (!id) return null;
  const fila = await env.DB.prepare(
    'SELECT a.* FROM sesiones_web s JOIN alumnos a ON a.id = s.alumno_id WHERE s.id_hash = ? AND s.vence > ?',
  )
    .bind(await sha256(id), ahora())
    .first();
  return fila ?? null;
}

async function abrirSesion(env, alumnoId) {
  const id = aleatorioHex(32);
  await env.DB.prepare('INSERT INTO sesiones_web (id_hash, alumno_id, vence) VALUES (?, ?, ?)')
    .bind(await sha256(id), alumnoId, ahora() + DURACION_SESION)
    .run();
  return cookieSesion(id, DURACION_SESION);
}

// Devuelve true si la clave (correo o IP) ya superó el límite de intentos fallidos.
async function bloqueado(env, clave) {
  const f = await env.DB.prepare('SELECT n, ventana FROM intentos WHERE clave = ?').bind(clave).first();
  return Boolean(f && f.ventana > ahora() && f.n >= MAX_INTENTOS);
}

async function sumarIntento(env, clave) {
  const t = ahora();
  await env.DB.prepare(
    `INSERT INTO intentos (clave, n, ventana) VALUES (?, 1, ?)
     ON CONFLICT(clave) DO UPDATE SET
       n = CASE WHEN ventana > ? THEN n + 1 ELSE 1 END,
       ventana = CASE WHEN ventana > ? THEN ventana ELSE ? END`,
  )
    .bind(clave, t + VENTANA_INTENTOS, t, t, t + VENTANA_INTENTOS)
    .run();
}

const ipDe = (request) => request.headers.get('cf-connecting-ip') ?? 'sin-ip';

function contrasenaValida(c) {
  return typeof c === 'string' && c.length >= MIN_CONTRASENA && c.length <= 200;
}

export async function registro(request, env) {
  const body = await leerJson(request);
  if (!body) return error(400, 'DATOS', 'Faltan datos.');
  const correo = normalizarCorreo(body.correo);
  const codigo = String(body.codigo ?? '').trim().toUpperCase();
  const ip = `ip:${ipDe(request)}`;
  if (!correoValido(correo) || !codigo) return error(400, 'DATOS', 'Escribe tu correo y tu código de alta.');
  if (!contrasenaValida(body.contrasena)) return error(400, 'CONTRASENA', `La contraseña necesita al menos ${MIN_CONTRASENA} caracteres.`);
  if (await bloqueado(env, ip)) return error(429, 'ESPERA', 'Demasiados intentos. Espera 15 minutos.');

  const alumno = await env.DB.prepare('SELECT * FROM alumnos WHERE correo = ?').bind(correo).first();
  if (!alumno || !alumno.codigo_alta || !igualSeguro(alumno.codigo_alta, codigo)) {
    await sumarIntento(env, ip);
    return error(400, 'CODIGO', 'El correo o el código de alta no coinciden. Revisa el código que te enviamos.');
  }
  const { hash, sal } = await hashContrasena(body.contrasena);
  await env.DB.batch([
    env.DB.prepare('UPDATE alumnos SET pass_hash = ?, pass_sal = ?, codigo_alta = NULL WHERE id = ?').bind(hash, sal, alumno.id),
    env.DB.prepare('DELETE FROM sesiones_web WHERE alumno_id = ?').bind(alumno.id),
  ]);
  await registrarEvento(env, alumno.id, 'cuenta_creada');
  return json({ ok: true }, 200, { 'set-cookie': await abrirSesion(env, alumno.id) });
}

export async function entrar(request, env) {
  const body = await leerJson(request);
  if (!body) return error(400, 'DATOS', 'Faltan datos.');
  const correo = normalizarCorreo(body.correo);
  const ip = `ip:${ipDe(request)}`;
  const porCorreo = `correo:${correo}`;
  if (!correoValido(correo) || typeof body.contrasena !== 'string') return error(400, 'DATOS', 'Escribe tu correo y tu contraseña.');
  if ((await bloqueado(env, ip)) || (await bloqueado(env, porCorreo))) {
    return error(429, 'ESPERA', 'Demasiados intentos. Espera 15 minutos o escríbenos por WhatsApp.');
  }
  const alumno = await env.DB.prepare('SELECT * FROM alumnos WHERE correo = ?').bind(correo).first();
  let ok = false;
  if (alumno?.pass_hash) {
    const { hash } = await hashContrasena(body.contrasena, alumno.pass_sal);
    ok = igualSeguro(hash, alumno.pass_hash);
  } else {
    await hashContrasena(body.contrasena); // mismo tiempo de respuesta exista o no el correo
  }
  if (!ok) {
    await sumarIntento(env, ip);
    await sumarIntento(env, porCorreo);
    return error(401, 'CREDENCIALES', 'Correo o contraseña incorrectos.');
  }
  await env.DB.prepare('DELETE FROM intentos WHERE clave = ?').bind(porCorreo).run();
  return json({ ok: true }, 200, { 'set-cookie': await abrirSesion(env, alumno.id) });
}

export async function salir(request, env) {
  const id = leerCookie(request);
  if (id) await env.DB.prepare('DELETE FROM sesiones_web WHERE id_hash = ?').bind(await sha256(id)).run();
  return json({ ok: true }, 200, { 'set-cookie': cookieSesion('', 0) });
}

export async function cambiarContrasena(request, env, alumno) {
  const body = await leerJson(request);
  if (!body || typeof body.actual !== 'string') return error(400, 'DATOS', 'Escribe tu contraseña actual.');
  if (!contrasenaValida(body.nueva)) return error(400, 'CONTRASENA', `La nueva contraseña necesita al menos ${MIN_CONTRASENA} caracteres.`);
  const { hash } = await hashContrasena(body.actual, alumno.pass_sal);
  if (!igualSeguro(hash, alumno.pass_hash)) return error(400, 'ACTUAL', 'La contraseña actual no es correcta.');
  const nueva = await hashContrasena(body.nueva);
  await env.DB.batch([
    env.DB.prepare('UPDATE alumnos SET pass_hash = ?, pass_sal = ? WHERE id = ?').bind(nueva.hash, nueva.sal, alumno.id),
    env.DB.prepare('DELETE FROM sesiones_web WHERE alumno_id = ?').bind(alumno.id),
  ]);
  await registrarEvento(env, alumno.id, 'contrasena_cambiada');
  return json({ ok: true }, 200, { 'set-cookie': await abrirSesion(env, alumno.id) });
}

export async function cerrarOtrasSesiones(request, env, alumno) {
  const actual = leerCookie(request);
  await env.DB.prepare('DELETE FROM sesiones_web WHERE alumno_id = ? AND id_hash != ?')
    .bind(alumno.id, actual ? await sha256(actual) : '')
    .run();
  return json({ ok: true });
}
