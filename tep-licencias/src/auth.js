// Cuentas de alumnos: registro con verificación de correo, entrada con correo y contraseña, «recordarme»,
// recuperación de contraseña y sesiones. El alta con código de Trading en Paz sigue funcionando como antes.

import {
  ahora, aleatorioHex, correoValido, error, eventoSql, hashContrasena, idPublico, igualSeguro, json, leerJson,
  normalizarCorreo, registrarEvento, sha256,
} from './util.js';
import { enviarCorreo, plantillas } from './correo.js';
import { sincronizarAlumno } from './licencias.js';

const COOKIE = 'tep_sesion';
const SESION_RECORDADA = 30 * 24 * 3600;
const SESION_CORTA = 12 * 3600;
const MIN_CONTRASENA = 10;
const MAX_INTENTOS = 5;
const VENTANA_INTENTOS = 15 * 60;
const VALIDEZ_VERIFICAR = 24 * 3600;
const VALIDEZ_RESTABLECER = 3600;

// Sin Max-Age la cookie dura lo que el navegador abierto; en el servidor la sesión corta vence a las 12 horas.
function cookieSesion(valor, maxAge) {
  return `${COOKIE}=${valor}; Path=/; HttpOnly; Secure; SameSite=Lax${maxAge === null ? '' : `; Max-Age=${maxAge}`}`;
}

function leerCookie(request) {
  const c = request.headers.get('cookie') ?? '';
  const m = c.match(new RegExp(`(?:^|;\\s*)${COOKIE}=([a-f0-9]{64})`));
  return m ? m[1] : null;
}

// Alumno de la sesión. Las cuentas desactivadas o eliminadas no entran; las suspendidas sí, para ver su aviso.
export async function alumnoDeSesion(request, env) {
  const id = leerCookie(request);
  if (!id) return null;
  const fila = await env.DB.prepare(
    `SELECT a.* FROM sesiones_web s JOIN alumnos a ON a.id = s.alumno_id
      WHERE s.id_hash = ? AND s.vence > ? AND a.estado IN ('ACTIVA', 'SUSPENDIDA') AND a.verificado IS NOT NULL`,
  )
    .bind(await sha256(id), ahora())
    .first();
  return fila ?? null;
}

async function abrirSesion(env, alumnoId, recordar = true) {
  const id = aleatorioHex(32);
  await env.DB.prepare('INSERT INTO sesiones_web (id_hash, alumno_id, vence) VALUES (?, ?, ?)')
    .bind(await sha256(id), alumnoId, ahora() + (recordar ? SESION_RECORDADA : SESION_CORTA))
    .run();
  return cookieSesion(id, recordar ? SESION_RECORDADA : null);
}

// Devuelve true si la clave (correo o IP) ya superó el límite de intentos.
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

// Límite de envíos de correo y registros: cuenta cada intento, no solo los fallidos.
async function limitado(env, clave) {
  if (await bloqueado(env, clave)) return true;
  await sumarIntento(env, clave);
  return false;
}

const ipDe = (request) => request.headers.get('cf-connecting-ip') ?? 'sin-ip';

const contrasenaValida = (c) => typeof c === 'string' && c.length >= MIN_CONTRASENA && c.length <= 200;

const ESPERA = () => error(429, 'ESPERA', 'Demasiados intentos. Espera 15 minutos o escríbenos por WhatsApp.');

const sitio = (env, request) => env.SITIO_URL || new URL(request.url).origin;

// Crea un enlace de un solo uso y devuelve la URL completa. Un enlace nuevo anula los anteriores del mismo tipo.
async function crearEnlace(env, request, alumnoId, tipo) {
  const token = aleatorioHex(32);
  const t = ahora();
  await env.DB.batch([
    env.DB.prepare('DELETE FROM tokens WHERE alumno_id = ? AND tipo = ?').bind(alumnoId, tipo),
    env.DB.prepare('INSERT INTO tokens (hash, alumno_id, tipo, vence, creado) VALUES (?, ?, ?, ?, ?)')
      .bind(await sha256(token), alumnoId, tipo, t + (tipo === 'VERIFICAR' ? VALIDEZ_VERIFICAR : VALIDEZ_RESTABLECER), t),
  ]);
  return `${sitio(env, request)}/${tipo === 'VERIFICAR' ? 'verificar' : 'restablecer'}?token=${token}`;
}

// Consume un enlace: lo borra y devuelve el alumno, o null si no existe o venció.
async function usarEnlace(env, token, tipo) {
  if (typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token)) return null;
  const hash = await sha256(token);
  const fila = await env.DB.prepare('DELETE FROM tokens WHERE hash = ? AND tipo = ? RETURNING alumno_id, vence').bind(hash, tipo).first();
  if (!fila || fila.vence <= ahora()) return null;
  return env.DB.prepare("SELECT * FROM alumnos WHERE id = ? AND estado != 'ELIMINADA'").bind(fila.alumno_id).first();
}

const MENSAJE_REGISTRO = 'Te enviamos un correo para confirmar tu cuenta. Ábrelo y pulsa el enlace (revisa también la carpeta de spam).';

// SIN_CONFIRMAR_CORREO = "1" (para pruebas, sin Resend): la cuenta queda activa al crearla y abre la sesión.
// Avisa si el correo ya tiene cuenta, porque no hay correo al que mandar el aviso.
const sinConfirmarCorreo = (env) => String(env.SIN_CONFIRMAR_CORREO ?? '') === '1';

async function registroSinConfirmar(env, { correo, nombre, hash, sal, t }) {
  const nuevo = await env.DB.prepare(
    `INSERT INTO alumnos (uid, correo, nombre, estado, verificado, pass_hash, pass_sal, creado, actualizado)
     VALUES (?, ?, ?, 'ACTIVA', ?, ?, ?, ?, ?) ON CONFLICT(correo) DO NOTHING RETURNING id`,
  ).bind(idPublico('TEP'), correo, nombre, t, hash, sal, t, t).first();
  if (!nuevo) return error(409, 'EXISTE', 'Ya hay una cuenta con ese correo. Inicia sesión o recupera tu contraseña.');
  await registrarEvento(env, { alumno: nuevo.id, tipo: 'registro', detalle: 'sin confirmar el correo', actor: 'alumno', objeto: `alumno:${nuevo.id}` });
  await sincronizarAlumno(env, nuevo.id, 'alumno');
  return json({ ok: true, sesion: true }, 200, { 'set-cookie': await abrirSesion(env, nuevo.id) });
}

// Crear cuenta. Con «codigo» es el alta de siempre (alumno dado de alta por Trading en Paz); sin él, el registro abierto.
export async function registro(request, env) {
  const body = await leerJson(request);
  if (!body) return error(400, 'DATOS', 'Faltan datos.');
  if (body.codigo) return registroConCodigo(request, env, body);

  const correo = normalizarCorreo(body.correo);
  const nombre = String(body.nombre ?? '').trim().replace(/\s+/g, ' ');
  if (nombre.length < 3 || nombre.length > 80) return error(400, 'NOMBRE', 'Escribe tu nombre completo.');
  if (!correoValido(correo)) return error(400, 'CORREO', 'Escribe un correo válido.');
  if (!contrasenaValida(body.contrasena)) return error(400, 'CONTRASENA', `La contraseña necesita al menos ${MIN_CONTRASENA} caracteres.`);
  if (body.contrasena !== body.confirmacion) return error(400, 'CONFIRMACION', 'Las dos contraseñas no coinciden.');
  if (await limitado(env, `registro:${ipDe(request)}`)) return ESPERA();

  const { hash, sal } = await hashContrasena(body.contrasena);
  const t = ahora();
  if (sinConfirmarCorreo(env)) return registroSinConfirmar(env, { correo, nombre, hash, sal, t });
  const nuevo = await env.DB.prepare(
    `INSERT INTO alumnos (uid, correo, nombre, estado, pass_hash, pass_sal, creado, actualizado)
     VALUES (?, ?, ?, 'PENDIENTE', ?, ?, ?, ?) ON CONFLICT(correo) DO NOTHING RETURNING id`,
  ).bind(idPublico('TEP'), correo, nombre, hash, sal, t, t).first();

  // Mismo mensaje exista o no el correo: así nadie averigua quién es alumno. Al dueño del correo le llega un aviso.
  let enviado;
  if (nuevo) {
    await registrarEvento(env, { alumno: nuevo.id, tipo: 'registro', actor: 'alumno', objeto: `alumno:${nuevo.id}` });
    enviado = await enviarCorreo(env, { para: correo, ...plantillas.verificar(nombre, await crearEnlace(env, request, nuevo.id, 'VERIFICAR')) });
  } else {
    const existente = await env.DB.prepare('SELECT * FROM alumnos WHERE correo = ?').bind(correo).first();
    enviado = existente.estado === 'ELIMINADA' || await enviarSegunEstado(env, request, existente);
  }
  return json({ ok: true, correoEnviado: Boolean(enviado), mensaje: enviado ? MENSAJE_REGISTRO : 'Tu cuenta quedó creada, pero no pudimos enviarte el correo de confirmación. Escríbenos por WhatsApp y la activamos.' });
}

// Para un correo que ya tiene cuenta: si nunca la confirmó, se reenvía la confirmación; si no, un aviso con enlace para restablecer.
async function enviarSegunEstado(env, request, alumno) {
  if (!alumno.verificado) {
    if (!alumno.pass_hash) return enviarCorreo(env, { para: alumno.correo, ...plantillas.restablecer(alumno.nombre, await crearEnlace(env, request, alumno.id, 'RESTABLECER')) });
    return enviarCorreo(env, { para: alumno.correo, ...plantillas.verificar(alumno.nombre, await crearEnlace(env, request, alumno.id, 'VERIFICAR')) });
  }
  return enviarCorreo(env, { para: alumno.correo, ...plantillas.yaTienesCuenta(alumno.nombre, await crearEnlace(env, request, alumno.id, 'RESTABLECER')) });
}

async function registroConCodigo(request, env, body) {
  const correo = normalizarCorreo(body.correo);
  const codigo = String(body.codigo ?? '').trim().toUpperCase();
  const ip = `ip:${ipDe(request)}`;
  if (!correoValido(correo) || !codigo) return error(400, 'DATOS', 'Escribe tu correo y tu código de alta.');
  if (!contrasenaValida(body.contrasena)) return error(400, 'CONTRASENA', `La contraseña necesita al menos ${MIN_CONTRASENA} caracteres.`);
  if (await bloqueado(env, ip)) return ESPERA();

  const alumno = await env.DB.prepare("SELECT * FROM alumnos WHERE correo = ? AND estado != 'ELIMINADA'").bind(correo).first();
  if (!alumno || !alumno.codigo_alta || !igualSeguro(alumno.codigo_alta, codigo)) {
    await sumarIntento(env, ip);
    return error(400, 'CODIGO', 'El correo o el código de alta no coinciden. Revisa el código que te enviamos.');
  }
  if (alumno.estado === 'DESACTIVADA') return error(403, 'DESACTIVADA', 'Tu cuenta está desactivada. Escríbenos por WhatsApp.');
  // El código llegó a su correo: crear la contraseña con él también verifica la cuenta.
  const { hash, sal } = await hashContrasena(body.contrasena);
  const t = ahora();
  await env.DB.batch([
    env.DB.prepare(
      `UPDATE alumnos SET pass_hash = ?, pass_sal = ?, codigo_alta = NULL, verificado = COALESCE(verificado, ?),
              estado = CASE estado WHEN 'PENDIENTE' THEN 'ACTIVA' ELSE estado END, actualizado = ? WHERE id = ?`,
    ).bind(hash, sal, t, t, alumno.id),
    env.DB.prepare('DELETE FROM sesiones_web WHERE alumno_id = ?').bind(alumno.id),
    eventoSql(env, { alumno: alumno.id, tipo: 'cuenta_creada', detalle: 'con código de alta', actor: 'alumno', objeto: `alumno:${alumno.id}` }),
  ]);
  await sincronizarAlumno(env, alumno.id, 'alumno');
  return json({ ok: true }, 200, { 'set-cookie': await abrirSesion(env, alumno.id) });
}

// Confirma el correo con el enlace recibido y abre la sesión.
export async function verificar(request, env) {
  const body = await leerJson(request);
  const alumno = await usarEnlace(env, body?.token, 'VERIFICAR');
  if (!alumno) return error(400, 'ENLACE', 'El enlace no es válido o venció. Pide uno nuevo.');
  const t = ahora();
  await env.DB.batch([
    env.DB.prepare(
      `UPDATE alumnos SET verificado = COALESCE(verificado, ?), estado = CASE estado WHEN 'PENDIENTE' THEN 'ACTIVA' ELSE estado END,
              actualizado = ? WHERE id = ?`,
    ).bind(t, t, alumno.id),
    eventoSql(env, { alumno: alumno.id, tipo: 'correo_verificado', actor: 'alumno', objeto: `alumno:${alumno.id}` }),
  ]);
  await sincronizarAlumno(env, alumno.id, 'alumno');
  if (alumno.estado === 'DESACTIVADA') return error(403, 'DESACTIVADA', 'Tu cuenta está desactivada. Escríbenos por WhatsApp.');
  return json({ ok: true }, 200, { 'set-cookie': await abrirSesion(env, alumno.id, false) });
}

// Reenviar la confirmación o pedir un enlace para restablecer la contraseña. Siempre responde lo mismo.
export async function pedirEnlace(request, env, tipo) {
  const body = await leerJson(request);
  const correo = normalizarCorreo(body?.correo);
  if (!correoValido(correo)) return error(400, 'CORREO', 'Escribe un correo válido.');
  if ((await limitado(env, `enlace-ip:${ipDe(request)}`)) || (await limitado(env, `enlace:${correo}`))) return ESPERA();
  const alumno = await env.DB.prepare("SELECT * FROM alumnos WHERE correo = ? AND estado NOT IN ('ELIMINADA', 'DESACTIVADA')").bind(correo).first();
  if (alumno) {
    if (tipo === 'VERIFICAR' && !alumno.verificado && alumno.pass_hash) {
      await enviarCorreo(env, { para: correo, ...plantillas.verificar(alumno.nombre, await crearEnlace(env, request, alumno.id, 'VERIFICAR')) });
    } else if (tipo === 'RESTABLECER') {
      await enviarCorreo(env, { para: correo, ...plantillas.restablecer(alumno.nombre, await crearEnlace(env, request, alumno.id, 'RESTABLECER')) });
      await registrarEvento(env, { alumno: alumno.id, tipo: 'restablecer_pedido', actor: 'alumno', objeto: `alumno:${alumno.id}` });
    }
  }
  return json({ ok: true, mensaje: 'Si ese correo tiene una cuenta, te llegará un enlace en unos minutos. Revisa también la carpeta de spam.' });
}

// Elegir contraseña nueva con el enlace. Cierra todas las sesiones y, como el enlace llegó al correo, lo da por verificado.
export async function restablecer(request, env) {
  const body = await leerJson(request);
  if (!contrasenaValida(body?.contrasena)) return error(400, 'CONTRASENA', `La contraseña necesita al menos ${MIN_CONTRASENA} caracteres.`);
  if (body.contrasena !== body.confirmacion) return error(400, 'CONFIRMACION', 'Las dos contraseñas no coinciden.');
  const alumno = await usarEnlace(env, body.token, 'RESTABLECER');
  if (!alumno) return error(400, 'ENLACE', 'El enlace no es válido o venció. Pide uno nuevo.');
  const { hash, sal } = await hashContrasena(body.contrasena);
  const t = ahora();
  await env.DB.batch([
    env.DB.prepare(
      `UPDATE alumnos SET pass_hash = ?, pass_sal = ?, codigo_alta = NULL, verificado = COALESCE(verificado, ?),
              estado = CASE estado WHEN 'PENDIENTE' THEN 'ACTIVA' ELSE estado END, actualizado = ? WHERE id = ?`,
    ).bind(hash, sal, t, t, alumno.id),
    env.DB.prepare('DELETE FROM sesiones_web WHERE alumno_id = ?').bind(alumno.id),
    env.DB.prepare('DELETE FROM intentos WHERE clave = ?').bind(`correo:${alumno.correo}`),
    eventoSql(env, { alumno: alumno.id, tipo: 'contrasena_restablecida', actor: 'alumno', objeto: `alumno:${alumno.id}` }),
  ]);
  await sincronizarAlumno(env, alumno.id, 'alumno');
  if (alumno.estado === 'DESACTIVADA') return error(403, 'DESACTIVADA', 'Tu cuenta está desactivada. Escríbenos por WhatsApp.');
  return json({ ok: true }, 200, { 'set-cookie': await abrirSesion(env, alumno.id, false) });
}

export async function entrar(request, env) {
  const body = await leerJson(request);
  if (!body) return error(400, 'DATOS', 'Faltan datos.');
  const correo = normalizarCorreo(body.correo);
  const ip = `ip:${ipDe(request)}`;
  const porCorreo = `correo:${correo}`;
  if (!correoValido(correo) || typeof body.contrasena !== 'string') return error(400, 'DATOS', 'Escribe tu correo y tu contraseña.');
  if ((await bloqueado(env, ip)) || (await bloqueado(env, porCorreo))) return ESPERA();
  const alumno = await env.DB.prepare("SELECT * FROM alumnos WHERE correo = ? AND estado != 'ELIMINADA'").bind(correo).first();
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
  // Estos avisos solo se dan con la contraseña correcta, así no revelan qué correos existen.
  if (!alumno.verificado || alumno.estado === 'PENDIENTE') return error(403, 'VERIFICAR', 'Confirma tu correo antes de entrar. Te podemos reenviar el enlace.');
  if (alumno.estado === 'DESACTIVADA') return error(403, 'DESACTIVADA', 'Tu cuenta está desactivada. Escríbenos por WhatsApp.');
  return json({ ok: true }, 200, { 'set-cookie': await abrirSesion(env, alumno.id, body.recordar !== false) });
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
    env.DB.prepare('UPDATE alumnos SET pass_hash = ?, pass_sal = ?, actualizado = ? WHERE id = ?').bind(nueva.hash, nueva.sal, ahora(), alumno.id),
    env.DB.prepare('DELETE FROM sesiones_web WHERE alumno_id = ?').bind(alumno.id),
    eventoSql(env, { alumno: alumno.id, tipo: 'contrasena_cambiada', actor: 'alumno', objeto: `alumno:${alumno.id}` }),
  ]);
  return json({ ok: true }, 200, { 'set-cookie': await abrirSesion(env, alumno.id) });
}

export async function cerrarOtrasSesiones(request, env, alumno) {
  const actual = leerCookie(request);
  await env.DB.prepare('DELETE FROM sesiones_web WHERE alumno_id = ? AND id_hash != ?')
    .bind(alumno.id, actual ? await sha256(actual) : '')
    .run();
  return json({ ok: true });
}
