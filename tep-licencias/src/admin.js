// Administración. Cloudflare Access confirma quién entra (JWT firmado) y el rol decide qué puede hacer:
//   ADMIN   todo (los correos de ADMIN_EMAILS siempre son ADMIN);
//   SOPORTE alumnos, membresías y licencias;
//   LECTURA solo consulta.
// Cada cambio queda en el historial de auditoría con el correo de quien lo hizo.

import {
  ahora, correoValido, desdeBase64url, error, eventoSql, idPublico, json, leerJson, normalizarCorreo, registrarEvento, textoCorto,
} from './util.js';
import {
  BOT_ALGOTEP, ESTADOS_LICENCIA, MOTIVO_ADMIN, cerrarSesionesEA, cuentasActivas, licenciasDe, liberarCuenta,
  sincronizarAlumno, sincronizarVencidas,
} from './licencias.js';
import {
  ESTADOS_MEMBRESIA, asignarMembresia, extenderMembresia, membresiaDe, reactivarMembresia, resumenMembresia, suspenderMembresia,
} from './membresias.js';
import { guardarPlanSql, leerPlanes, planDe, validarPlan } from './planes.js';

export const PERMISOS = {
  ADMIN: ['ver', 'alumnos', 'membresias', 'licencias', 'bots', 'planes', 'roles', 'eliminar'],
  SOPORTE: ['ver', 'alumnos', 'membresias', 'licencias'],
  LECTURA: ['ver'],
};

const ALFABETO = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

function codigoAlta() {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  return [...bytes].map((b) => ALFABETO[b % ALFABETO.length]).join('');
}

let certs = { claves: null, hasta: 0 };

async function clavesAccess(env) {
  if (certs.claves && certs.hasta > Date.now()) return certs.claves;
  const r = await fetch(`https://${env.ACCESS_TEAM}.cloudflareaccess.com/cdn-cgi/access/certs`);
  if (!r.ok) throw new Error('No se pudieron leer las claves de Cloudflare Access');
  const { keys } = await r.json();
  certs = { claves: keys, hasta: Date.now() + 3600 * 1000 };
  return keys;
}

// Verifica el JWT que Cloudflare Access añade a cada petición y devuelve el correo, o null.
async function correoDeAccess(request, env) {
  const jwt = request.headers.get('cf-access-jwt-assertion');
  if (!jwt || !env.ACCESS_TEAM || !env.ACCESS_AUD) return null;
  const partes = jwt.split('.');
  if (partes.length !== 3) return null;
  try {
    const cab = JSON.parse(new TextDecoder().decode(desdeBase64url(partes[0])));
    const datos = JSON.parse(new TextDecoder().decode(desdeBase64url(partes[1])));
    const jwk = (await clavesAccess(env)).find((k) => k.kid === cab.kid);
    if (!jwk || cab.alg !== 'RS256') return null;
    const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
    const valido = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, desdeBase64url(partes[2]), new TextEncoder().encode(`${partes[0]}.${partes[1]}`));
    const aud = Array.isArray(datos.aud) ? datos.aud : [datos.aud];
    if (!valido || !aud.includes(env.ACCESS_AUD) || datos.exp < ahora()) return null;
    return normalizarCorreo(datos.email);
  } catch {
    return null;
  }
}

// Con SOLO_ADMIN_EMAILS = "1" solo entran los correos de ADMIN_EMAILS: la tabla de roles no da acceso a nadie más.
const soloPrincipales = (env) => String(env.SOLO_ADMIN_EMAILS ?? '') === '1';

export async function adminDe(request, env) {
  const correo = await correoDeAccess(request, env);
  if (!correo) return null;
  const principales = String(env.ADMIN_EMAILS ?? '').split(',').map(normalizarCorreo).filter(Boolean);
  if (principales.includes(correo)) return { correo, rol: 'ADMIN' };
  if (soloPrincipales(env)) return null;
  const fila = await env.DB.prepare('SELECT rol FROM admins WHERE correo = ?').bind(correo).first();
  return fila ? { correo, rol: fila.rol } : null;
}

// ——— Alumnos ———

async function crearAlumno(env, actor, { correo, nombre, plan, inicio, vence, duracionDias }) {
  correo = normalizarCorreo(correo);
  nombre = textoCorto(nombre, 80);
  plan = String(plan ?? '').trim().toUpperCase();
  if (!correoValido(correo)) return { ok: false, correo, mensaje: 'Correo no válido' };
  if (plan && !(await planDe(env, plan))) return { ok: false, correo, mensaje: `Plan no válido (${plan})` };
  const codigo = codigoAlta();
  const t = ahora();
  const fila = await env.DB.prepare(
    `INSERT INTO alumnos (uid, correo, nombre, estado, codigo_alta, creado, actualizado) VALUES (?, ?, ?, 'ACTIVA', ?, ?, ?)
     ON CONFLICT(correo) DO NOTHING RETURNING *`,
  ).bind(idPublico('TEP'), correo, nombre, codigo, t, t).first();
  if (!fila) return { ok: false, correo, mensaje: 'Ese correo ya existe' };
  await registrarEvento(env, { alumno: fila.id, tipo: 'alta', detalle: plan || 'sin plan', actor, objeto: `alumno:${fila.id}` });
  if (plan) {
    const r = await asignarMembresia(env, fila, { plan, inicio, vence, duracionDias }, actor);
    if (!r.ok) return { ok: false, correo, mensaje: r.mensaje };
  }
  return { ok: true, id: fila.id, uid: fila.uid, correo, nombre, plan, codigo };
}

async function listarAlumnos(env, url) {
  const q = `%${(url.searchParams.get('q') ?? '').trim().toLowerCase()}%`;
  const estado = (url.searchParams.get('estado') ?? '').toUpperCase();
  const plan = (url.searchParams.get('plan') ?? '').toUpperCase();
  const membresia = (url.searchParams.get('membresia') ?? '').toUpperCase();
  const { results } = await env.DB.prepare(
    `SELECT a.id, a.uid, a.correo, a.nombre, a.estado, a.verificado, a.creado, a.pass_hash IS NOT NULL AS registrado, a.codigo_alta,
            m.plan, m.estado AS membresia, m.vence,
            (SELECT COUNT(*) FROM cuentas c WHERE c.alumno_id = a.id AND c.liberada IS NULL) AS cuentas,
            (SELECT COUNT(*) FROM licencias l WHERE l.alumno_id = a.id AND l.estado = 'ACTIVA') AS licencias_activas,
            li.id AS licencia_id, li.estado AS licencia_estado, b.nombre AS licencia_bot
       FROM alumnos a LEFT JOIN membresias m ON m.alumno_id = a.id
       LEFT JOIN licencias li ON li.id = (SELECT l2.id FROM licencias l2 WHERE l2.alumno_id = a.id AND l2.estado != 'REVOCADA' ORDER BY l2.creada LIMIT 1)
       LEFT JOIN bots b ON b.id = li.bot_id
      WHERE a.estado != 'ELIMINADA' AND (lower(a.correo) LIKE ?1 OR lower(a.nombre) LIKE ?1 OR lower(a.uid) LIKE ?1)
        AND (?2 = '' OR a.estado = ?2) AND (?3 = '' OR m.plan = ?3) AND (?4 = '' OR m.estado = ?4)
      ORDER BY a.creado DESC LIMIT 300`,
  ).bind(q, estado, plan, membresia).all();
  return json({ ok: true, ahora: ahora(), alumnos: results.map((a) => ({ ...a, registrado: Boolean(a.registrado), verificado: Boolean(a.verificado) })) });
}

async function detalleAlumno(env, id) {
  const a = await env.DB.prepare('SELECT * FROM alumnos WHERE id = ?').bind(id).first();
  const m = await membresiaDe(env, id);
  const { results: eventos } = await env.DB.prepare(
    'SELECT tipo, detalle, fecha, actor, objeto FROM eventos WHERE alumno_id = ? ORDER BY fecha DESC, id DESC LIMIT 50',
  ).bind(id).all();
  return json({
    ok: true,
    alumno: {
      id: a.id, uid: a.uid, correo: a.correo, nombre: a.nombre, estado: a.estado, verificado: a.verificado,
      registrado: Boolean(a.pass_hash), codigoAlta: a.codigo_alta, creado: a.creado,
    },
    membresia: resumenMembresia(m, m ? await planDe(env, m.plan) : null),
    licencias: await licenciasDe(env, id, { conClave: true, incluirRevocadas: true }),
    cuentas: await cuentasActivas(env, id),
    eventos,
  });
}

const ESTADO_POR_ACCION = { activar: 'ACTIVA', reactivar: 'ACTIVA', desactivar: 'DESACTIVADA', suspender: 'SUSPENDIDA', pausar: 'SUSPENDIDA' };

async function cambiarEstadoCuenta(env, alumno, estado, actor) {
  const pasos = [
    env.DB.prepare('UPDATE alumnos SET estado = ?, actualizado = ? WHERE id = ?').bind(estado, ahora(), alumno.id),
    eventoSql(env, { alumno: alumno.id, tipo: `cuenta_${estado.toLowerCase()}`, detalle: `${alumno.estado} → ${estado}`, actor, objeto: `alumno:${alumno.id}` }),
  ];
  if (estado === 'DESACTIVADA') pasos.push(env.DB.prepare('DELETE FROM sesiones_web WHERE alumno_id = ?').bind(alumno.id));
  if (estado !== 'ACTIVA') pasos.push(cerrarSesionesEA(env, alumno.id));
  await env.DB.batch(pasos);
  await sincronizarAlumno(env, alumno.id, actor);
}

// Eliminar respeta la retención: se conservan el id, el uid, el historial y las licencias revocadas;
// se borran los datos personales y el acceso. El correo queda libre para una cuenta nueva.
async function eliminarAlumno(env, alumno, actor) {
  const t = ahora();
  await env.DB.batch([
    env.DB.prepare(
      `UPDATE alumnos SET estado = 'ELIMINADA', correo = ?, nombre = '', pass_hash = NULL, pass_sal = NULL, codigo_alta = NULL,
              actualizado = ? WHERE id = ?`,
    ).bind(`eliminado-${alumno.id}@eliminado.invalid`, t, alumno.id),
    env.DB.prepare("UPDATE licencias SET estado = 'REVOCADA', motivo = 'CUENTA_ELIMINADA', actualizada = ? WHERE alumno_id = ? AND estado != 'REVOCADA'").bind(t, alumno.id),
    env.DB.prepare("UPDATE membresias SET estado = 'SUSPENDIDA', actualizado = ? WHERE alumno_id = ?").bind(t, alumno.id),
    cerrarSesionesEA(env, alumno.id),
    env.DB.prepare('UPDATE cuentas SET liberada = ? WHERE alumno_id = ? AND liberada IS NULL').bind(t, alumno.id),
    env.DB.prepare('DELETE FROM sesiones_web WHERE alumno_id = ?').bind(alumno.id),
    env.DB.prepare('DELETE FROM tokens WHERE alumno_id = ?').bind(alumno.id),
    eventoSql(env, { alumno: alumno.id, tipo: 'cuenta_eliminada', detalle: alumno.uid, actor, objeto: `alumno:${alumno.id}` }),
  ]);
}

async function editarAlumno(env, alumno, b, actor) {
  const nombre = b.nombre === undefined ? alumno.nombre : textoCorto(b.nombre, 80);
  const correo = b.correo === undefined ? alumno.correo : normalizarCorreo(b.correo);
  if (!correoValido(correo)) return error(400, 'CORREO', 'Correo no válido.');
  if (correo !== alumno.correo && (await env.DB.prepare('SELECT 1 FROM alumnos WHERE correo = ?').bind(correo).first())) {
    return error(400, 'CORREO', 'Ese correo ya lo usa otra cuenta.');
  }
  await env.DB.batch([
    env.DB.prepare('UPDATE alumnos SET nombre = ?, correo = ?, actualizado = ? WHERE id = ?').bind(nombre, correo, ahora(), alumno.id),
    eventoSql(env, {
      alumno: alumno.id, tipo: 'alumno_editado', actor, objeto: `alumno:${alumno.id}`,
      detalle: [nombre !== alumno.nombre && 'nombre', correo !== alumno.correo && `correo ${alumno.correo} → ${correo}`].filter(Boolean).join(', ') || 'sin cambios',
    }),
  ]);
  return null;
}

// ——— Licencias ———

async function accionLicencia(env, lic, accion, actor) {
  const t = ahora();
  if (lic.estado === 'REVOCADA') return error(400, 'REVOCADA', 'Una licencia revocada no se puede cambiar.');
  const bot = await env.DB.prepare('SELECT codigo FROM bots WHERE id = ?').bind(lic.bot_id).first();
  const pasos = [];
  if (accion === 'revocar' || accion === 'nueva-clave') {
    pasos.push(env.DB.prepare("UPDATE licencias SET estado = 'REVOCADA', motivo = ?, actualizada = ? WHERE id = ?").bind(MOTIVO_ADMIN, t, lic.id));
  } else if (accion === 'suspender') {
    pasos.push(env.DB.prepare("UPDATE licencias SET estado = 'SUSPENDIDA', motivo = ?, actualizada = ? WHERE id = ?").bind(MOTIVO_ADMIN, t, lic.id));
  } else if (accion === 'reactivar') {
    // Quita la suspensión manual; la sincronización decide si puede quedar ACTIVA.
    pasos.push(env.DB.prepare("UPDATE licencias SET motivo = '', actualizada = ? WHERE id = ?").bind(t, lic.id));
  } else {
    return error(404, 'RUTA', 'No existe.');
  }
  if (accion !== 'reactivar' && bot.codigo === BOT_ALGOTEP) pasos.push(cerrarSesionesEA(env, lic.alumno_id));
  pasos.push(eventoSql(env, { alumno: lic.alumno_id, tipo: `licencia_${accion.replace('-', '_')}`, detalle: bot.codigo, actor, objeto: `licencia:${lic.id}` }));
  await env.DB.batch(pasos);
  // Revocar invalida la clave para siempre; si el plan incluye el bot, se genera otra licencia con clave nueva.
  await sincronizarAlumno(env, lic.alumno_id, actor);
  return null;
}

async function listarLicencias(env, url) {
  const estado = (url.searchParams.get('estado') ?? '').toUpperCase();
  const bot = (url.searchParams.get('bot') ?? '').toUpperCase();
  const q = `%${(url.searchParams.get('q') ?? '').trim().toLowerCase()}%`;
  const { results } = await env.DB.prepare(
    `SELECT l.id, l.estado, l.motivo, l.plan, l.activada, l.vence, l.creada, l.actualizada, b.codigo AS bot, b.nombre AS bot_nombre,
            a.id AS alumno_id, a.uid, a.correo, a.nombre
       FROM licencias l JOIN bots b ON b.id = l.bot_id JOIN alumnos a ON a.id = l.alumno_id
      WHERE (?1 = '' OR l.estado = ?1) AND (?2 = '' OR b.codigo = ?2)
        AND (lower(a.correo) LIKE ?3 OR lower(a.nombre) LIKE ?3 OR lower(l.id) LIKE ?3)
      ORDER BY l.actualizada DESC LIMIT 300`,
  ).bind(estado, bot, q).all();
  return json({ ok: true, licencias: results });
}

// ——— Bots ———

function validarBot(b, { nuevo }) {
  const codigo = String(b.codigo ?? '').trim().toUpperCase();
  if (nuevo && !/^[A-Z][A-Z0-9_]{1,19}$/.test(codigo)) return { ok: false, mensaje: 'El código del bot va en mayúsculas, sin espacios (2 a 20 caracteres).' };
  const nombre = textoCorto(b.nombre, 60);
  if (!nombre) return { ok: false, mensaje: 'Escribe el nombre del bot.' };
  const planes = Array.isArray(b.planes) ? [...new Set(b.planes.map((p) => String(p).toUpperCase()))] : null;
  return {
    ok: true,
    datos: { codigo, nombre, descripcion: textoCorto(b.descripcion, 300), plataforma: textoCorto(b.plataforma, 30) || 'MT5', activo: b.activo === false ? 0 : 1, planes },
  };
}

async function listarBots(env) {
  const { results } = await env.DB.prepare(
    `SELECT b.*, (SELECT group_concat(plan) FROM plan_bots pb WHERE pb.bot_id = b.id) AS planes,
            (SELECT COUNT(*) FROM licencias l WHERE l.bot_id = b.id AND l.estado = 'ACTIVA') AS activas
       FROM bots b ORDER BY b.nombre`,
  ).all();
  return json({ ok: true, bots: results.map((b) => ({ ...b, activo: Boolean(b.activo), planes: b.planes ? b.planes.split(',') : [] })) });
}

// Tras cambiar qué incluye un plan o un bot, se recalculan las licencias de los alumnos afectados.
async function sincronizarPlanes(env, planes, actor) {
  if (!planes.length) return;
  const { results } = await env.DB.prepare(
    `SELECT alumno_id FROM membresias WHERE plan IN (${planes.map(() => '?').join(',')})`,
  ).bind(...planes).all();
  for (const { alumno_id } of results) await sincronizarAlumno(env, alumno_id, actor);
}

async function guardarBot(env, b, botId, actor) {
  const v = validarBot(b, { nuevo: botId === null });
  if (!v.ok) return error(400, 'BOT', v.mensaje);
  const d = v.datos;
  const t = ahora();
  let id = botId;
  const antes = id ? await env.DB.prepare('SELECT plan FROM plan_bots WHERE bot_id = ?').bind(id).all() : { results: [] };
  if (id === null) {
    const fila = await env.DB.prepare(
      'INSERT INTO bots (codigo, nombre, descripcion, plataforma, activo, creado, actualizado) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(codigo) DO NOTHING RETURNING id',
    ).bind(d.codigo, d.nombre, d.descripcion, d.plataforma, d.activo, t, t).first();
    if (!fila) return error(400, 'BOT', 'Ya existe un bot con ese código.');
    id = fila.id;
  } else {
    const r = await env.DB.prepare('UPDATE bots SET nombre = ?, descripcion = ?, plataforma = ?, activo = ?, actualizado = ? WHERE id = ? RETURNING id')
      .bind(d.nombre, d.descripcion, d.plataforma, d.activo, t, id).first();
    if (!r) return error(404, 'BOT', 'Bot no encontrado.');
  }
  const pasos = [eventoSql(env, { tipo: botId === null ? 'bot_creado' : 'bot_editado', detalle: `${d.nombre}${d.activo ? '' : ' (inactivo)'}`, actor, objeto: `bot:${id}` })];
  if (d.planes) {
    pasos.push(env.DB.prepare('DELETE FROM plan_bots WHERE bot_id = ?').bind(id));
    for (const p of d.planes) pasos.push(env.DB.prepare('INSERT INTO plan_bots (plan, bot_id) SELECT codigo, ? FROM planes WHERE codigo = ?').bind(id, p));
  }
  await env.DB.batch(pasos);
  await sincronizarPlanes(env, [...new Set([...antes.results.map((r) => r.plan), ...(d.planes ?? [])])], actor);
  return listarBots(env);
}

// ——— Planes ———

async function guardarPlan(env, b, codigo, actor) {
  const nuevo = codigo === null;
  const v = validarPlan({ ...b, codigo: codigo ?? b.codigo }, { nuevo });
  if (!v.ok) return error(400, 'PLAN', v.mensaje);
  if (!nuevo && !(await planDe(env, v.datos.codigo))) return error(404, 'PLAN', 'Plan no encontrado.');
  if (nuevo && (await planDe(env, v.datos.codigo))) return error(400, 'PLAN', 'Ya existe un plan con ese código.');
  await env.DB.batch([
    ...guardarPlanSql(env, v.datos, { nuevo }),
    eventoSql(env, { tipo: nuevo ? 'plan_creado' : 'plan_editado', detalle: v.datos.nombre, actor, objeto: `plan:${v.datos.codigo}` }),
  ]);
  if (v.datos.bots) await sincronizarPlanes(env, [v.datos.codigo], actor);
  return json({ ok: true, planes: await leerPlanes(env) });
}

// ——— Estadísticas, auditoría y roles ———

async function estadisticas(env) {
  await sincronizarVencidas(env);
  const uno = (sql, ...a) => env.DB.prepare(sql).bind(...a).first();
  const [alumnos, vencidas, activas, suspendidas] = await Promise.all([
    uno("SELECT COUNT(*) AS n FROM alumnos WHERE estado != 'ELIMINADA'"),
    uno("SELECT COUNT(*) AS n FROM membresias m JOIN alumnos a ON a.id = m.alumno_id WHERE m.estado = 'VENCIDA' AND a.estado != 'ELIMINADA'"),
    uno("SELECT COUNT(*) AS n FROM licencias WHERE estado = 'ACTIVA'"),
    uno("SELECT COUNT(*) AS n FROM licencias WHERE estado = 'SUSPENDIDA'"),
  ]);
  const { results: porPlan } = await env.DB.prepare(
    `SELECT p.codigo, p.nombre, COUNT(m.id) AS activas FROM planes p
       LEFT JOIN membresias m ON m.plan = p.codigo AND m.estado = 'ACTIVA'
       LEFT JOIN alumnos a ON a.id = m.alumno_id
      WHERE m.id IS NULL OR a.estado != 'ELIMINADA' GROUP BY p.codigo ORDER BY p.orden`,
  ).all();
  const { results: recientes } = await env.DB.prepare(
    `SELECT a.id, a.uid, a.nombre, a.correo, a.estado, a.creado, m.plan FROM alumnos a LEFT JOIN membresias m ON m.alumno_id = a.id
      WHERE a.estado != 'ELIMINADA' ORDER BY a.creado DESC LIMIT 8`,
  ).all();
  return json({
    ok: true,
    ahora: ahora(),
    totalAlumnos: alumnos.n,
    membresiasActivas: Object.fromEntries(porPlan.map((p) => [p.codigo, p.activas])),
    planes: porPlan.map(({ codigo, nombre }) => ({ codigo, nombre })),
    membresiasVencidas: vencidas.n,
    licenciasActivas: activas.n,
    licenciasSuspendidas: suspendidas.n,
    recientes,
  });
}

async function auditoria(env, url) {
  const alumno = Number(url.searchParams.get('alumno') ?? 0);
  const tipo = `%${(url.searchParams.get('tipo') ?? '').trim().toLowerCase()}%`;
  const objeto = (url.searchParams.get('objeto') ?? '').trim();
  const { results } = await env.DB.prepare(
    `SELECT e.id, e.alumno_id, e.tipo, e.detalle, e.fecha, e.actor, e.objeto, a.uid, a.correo
       FROM eventos e LEFT JOIN alumnos a ON a.id = e.alumno_id
      WHERE (?1 = 0 OR e.alumno_id = ?1) AND e.tipo LIKE ?2 AND (?3 = '' OR e.objeto = ?3)
      ORDER BY e.fecha DESC, e.id DESC LIMIT 300`,
  ).bind(alumno, tipo, objeto).all();
  return json({ ok: true, eventos: results });
}

async function listarRoles(env) {
  const { results } = await env.DB.prepare('SELECT correo, rol, creado, por FROM admins ORDER BY correo').all();
  const principales = String(env.ADMIN_EMAILS ?? '').split(',').map(normalizarCorreo).filter(Boolean);
  return json({ ok: true, principales, soloPrincipales: soloPrincipales(env), roles: results });
}

// ——— Rutas ———

async function conAlumno(env, id, fn) {
  const alumno = await env.DB.prepare("SELECT * FROM alumnos WHERE id = ? AND estado != 'ELIMINADA'").bind(id).first();
  if (!alumno) return error(404, 'ALUMNO', 'Alumno no encontrado.');
  const r = await fn(alumno);
  return r ?? detalleAlumno(env, alumno.id);
}

const resultado = (r) => (r.ok ? null : json(r, 400));

const RUTAS = [
  ['GET', /^\/yo$/, 'ver', (c) => json({ ok: true, correo: c.admin.correo, rol: c.admin.rol, permisos: PERMISOS[c.admin.rol] })],
  ['GET', /^\/estadisticas$/, 'ver', (c) => estadisticas(c.env)],
  ['POST', /^\/sincronizar$/, 'licencias', async (c) => json({ ok: true, revisadas: await sincronizarVencidas(c.env, c.admin.correo) })],

  ['GET', /^\/alumnos$/, 'ver', (c) => listarAlumnos(c.env, c.url)],
  ['POST', /^\/alumnos$/, 'alumnos', async (c) => {
    const r = await crearAlumno(c.env, c.admin.correo, c.body);
    return json(r, r.ok ? 200 : 400);
  }],
  // Alta por lista: una línea por alumno, "correo, nombre, plan".
  ['POST', /^\/alumnos\/lote$/, 'alumnos', async (c) => {
    const lineas = String(c.body.texto ?? '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean).slice(0, 500);
    const resultados = [];
    for (const l of lineas) {
      const [correo, nombre, plan] = l.split(/[,;\t]/).map((s) => s.trim());
      resultados.push(await crearAlumno(c.env, c.admin.correo, { correo, nombre, plan }));
    }
    return json({ ok: true, resultados });
  }],
  ['GET', /^\/alumnos\/(\d+)$/, 'ver', (c) => conAlumno(c.env, c.id, () => null)],
  ['POST', /^\/alumnos\/(\d+)\/editar$/, 'alumnos', (c) => conAlumno(c.env, c.id, (a) => editarAlumno(c.env, a, c.body, c.admin.correo))],
  ['POST', /^\/alumnos\/(\d+)\/verificar$/, 'alumnos', (c) => conAlumno(c.env, c.id, async (a) => {
    const t = ahora();
    await c.env.DB.batch([
      c.env.DB.prepare("UPDATE alumnos SET verificado = COALESCE(verificado, ?), estado = CASE estado WHEN 'PENDIENTE' THEN 'ACTIVA' ELSE estado END, actualizado = ? WHERE id = ?").bind(t, t, a.id),
      eventoSql(c.env, { alumno: a.id, tipo: 'correo_verificado', detalle: 'por administración', actor: c.admin.correo, objeto: `alumno:${a.id}` }),
    ]);
    await sincronizarAlumno(c.env, a.id, c.admin.correo);
  })],
  ['POST', /^\/alumnos\/(\d+)\/(activar|reactivar|desactivar|suspender|pausar)$/, 'alumnos', (c) => conAlumno(c.env, c.id, (a) => cambiarEstadoCuenta(c.env, a, ESTADO_POR_ACCION[c.m[2]], c.admin.correo))],
  ['POST', /^\/alumnos\/(\d+)\/eliminar$/, 'eliminar', (c) => conAlumno(c.env, c.id, (a) => eliminarAlumno(c.env, a, c.admin.correo).then(() => json({ ok: true })))],
  ['POST', /^\/alumnos\/(\d+)\/nuevo-codigo$/, 'alumnos', (c) => conAlumno(c.env, c.id, async (a) => {
    // Para un alumno que olvidó su contraseña: borra la contraseña y le da un código nuevo para crearla otra vez.
    const codigo = codigoAlta();
    await c.env.DB.batch([
      c.env.DB.prepare('UPDATE alumnos SET pass_hash = NULL, pass_sal = NULL, codigo_alta = ? WHERE id = ?').bind(codigo, a.id),
      c.env.DB.prepare('DELETE FROM sesiones_web WHERE alumno_id = ?').bind(a.id),
      eventoSql(c.env, { alumno: a.id, tipo: 'nuevo_codigo', actor: c.admin.correo, objeto: `alumno:${a.id}` }),
    ]);
    return json({ ok: true, codigo });
  })],
  // Clave nueva de AlgoTEP (por ejemplo, si el alumno la compartió): revoca la licencia y se genera otra.
  ['POST', /^\/alumnos\/(\d+)\/nueva-clave$/, 'licencias', (c) => conAlumno(c.env, c.id, async (a) => {
    const lic = await c.env.DB.prepare(
      "SELECT l.* FROM licencias l JOIN bots b ON b.id = l.bot_id WHERE l.alumno_id = ? AND b.codigo = ? AND l.estado != 'REVOCADA'",
    ).bind(a.id, BOT_ALGOTEP).first();
    if (!lic) return error(400, 'LICENCIA', 'Este alumno no tiene licencia de AlgoTEP.');
    return accionLicencia(c.env, lic, 'nueva-clave', c.admin.correo);
  })],
  ['POST', /^\/alumnos\/(\d+)\/liberar-cuenta$/, 'licencias', (c) => conAlumno(c.env, c.id, async (a) => {
    const r = await liberarCuenta(c.env, a, Number(c.body.cuenta), { contarCambio: false });
    if (!r.ok) return json(r, 400);
    await registrarEvento(c.env, { alumno: a.id, tipo: 'cuenta_liberada_admin', detalle: r.login, actor: c.admin.correo });
    return null;
  })],
  ['POST', /^\/alumnos\/(\d+)\/licencias\/generar$/, 'licencias', (c) => conAlumno(c.env, c.id, (a) => sincronizarAlumno(c.env, a.id, c.admin.correo).then(() => null))],

  ['POST', /^\/alumnos\/(\d+)\/membresia$/, 'membresias', (c) => conAlumno(c.env, c.id, async (a) => resultado(await asignarMembresia(c.env, a, c.body, c.admin.correo)))],
  // Cambia solo el plan y conserva las fechas (la llamada que ya usaba el panel anterior).
  ['POST', /^\/alumnos\/(\d+)\/plan$/, 'membresias', (c) => conAlumno(c.env, c.id, async (a) => {
    const m = await membresiaDe(c.env, a.id);
    return resultado(await asignarMembresia(c.env, a, { plan: c.body.plan, inicio: m?.inicio, vence: m?.vence ?? null, duracionDias: m ? m.duracion_dias : undefined }, c.admin.correo));
  })],
  ['POST', /^\/alumnos\/(\d+)\/membresia\/extender$/, 'membresias', (c) => conAlumno(c.env, c.id, async (a) => resultado(await extenderMembresia(c.env, a, c.body.dias, c.admin.correo)))],
  ['POST', /^\/alumnos\/(\d+)\/membresia\/suspender$/, 'membresias', (c) => conAlumno(c.env, c.id, async (a) => resultado(await suspenderMembresia(c.env, a, c.admin.correo)))],
  ['POST', /^\/alumnos\/(\d+)\/membresia\/reactivar$/, 'membresias', (c) => conAlumno(c.env, c.id, async (a) => resultado(await reactivarMembresia(c.env, a, c.admin.correo)))],

  ['GET', /^\/membresias$/, 'ver', async (c) => {
    await sincronizarVencidas(c.env);
    const estado = (c.url.searchParams.get('estado') ?? 'VENCIDA').toUpperCase();
    if (!ESTADOS_MEMBRESIA.includes(estado)) return error(400, 'ESTADO', 'Estado no válido.');
    const { results } = await c.env.DB.prepare(
      `SELECT m.plan, m.estado, m.inicio, m.vence, a.id AS alumno_id, a.uid, a.nombre, a.correo
         FROM membresias m JOIN alumnos a ON a.id = m.alumno_id
        WHERE m.estado = ? AND a.estado != 'ELIMINADA' ORDER BY m.vence DESC LIMIT 300`,
    ).bind(estado).all();
    return json({ ok: true, membresias: results });
  }],

  ['GET', /^\/licencias$/, 'ver', (c) => {
    const estado = (c.url.searchParams.get('estado') ?? '').toUpperCase();
    if (estado && !ESTADOS_LICENCIA.includes(estado)) return error(400, 'ESTADO', 'Estado no válido.');
    return listarLicencias(c.env, c.url);
  }],
  ['POST', /^\/licencias\/(LIC-[0-9A-F]{10})\/(revocar|suspender|reactivar|nueva-clave)$/, 'licencias', async (c) => {
    const lic = await c.env.DB.prepare('SELECT * FROM licencias WHERE id = ?').bind(c.m[1]).first();
    if (!lic) return error(404, 'LICENCIA', 'Licencia no encontrada.');
    const r = await accionLicencia(c.env, lic, c.m[2], c.admin.correo);
    return r ?? detalleAlumno(c.env, lic.alumno_id);
  }],
  ['GET', /^\/licencias\/(LIC-[0-9A-F]{10})\/historial$/, 'ver', async (c) => {
    const { results } = await c.env.DB.prepare('SELECT tipo, detalle, fecha, actor FROM eventos WHERE objeto = ? ORDER BY fecha DESC, id DESC').bind(`licencia:${c.m[1]}`).all();
    return json({ ok: true, eventos: results });
  }],

  ['GET', /^\/bots$/, 'ver', (c) => listarBots(c.env)],
  ['POST', /^\/bots$/, 'bots', (c) => guardarBot(c.env, c.body, null, c.admin.correo)],
  ['POST', /^\/bots\/(\d+)$/, 'bots', (c) => guardarBot(c.env, c.body, c.id, c.admin.correo)],

  ['GET', /^\/planes$/, 'ver', async (c) => json({ ok: true, planes: await leerPlanes(c.env) })],
  ['POST', /^\/planes$/, 'planes', (c) => guardarPlan(c.env, c.body, null, c.admin.correo)],
  ['POST', /^\/planes\/([A-Z][A-Z0-9_]{1,19})$/, 'planes', (c) => guardarPlan(c.env, c.body, c.m[1], c.admin.correo)],

  ['GET', /^\/auditoria$/, 'ver', (c) => auditoria(c.env, c.url)],

  ['GET', /^\/roles$/, 'roles', (c) => listarRoles(c.env)],
  ['POST', /^\/roles$/, 'roles', async (c) => {
    const correo = normalizarCorreo(c.body.correo);
    const rol = String(c.body.rol ?? '').toUpperCase();
    if (soloPrincipales(c.env)) return error(400, 'ROL', 'El acceso está cerrado a los correos de ADMIN_EMAILS. Quita SOLO_ADMIN_EMAILS para dar roles a otras personas.');
    if (!correoValido(correo) || !PERMISOS[rol]) return error(400, 'ROL', 'Escribe un correo y un rol válido (ADMIN, SOPORTE o LECTURA).');
    await c.env.DB.batch([
      c.env.DB.prepare('INSERT INTO admins (correo, rol, creado, por) VALUES (?, ?, ?, ?) ON CONFLICT(correo) DO UPDATE SET rol = excluded.rol, por = excluded.por')
        .bind(correo, rol, ahora(), c.admin.correo),
      eventoSql(c.env, { tipo: 'rol_asignado', detalle: `${correo} ${rol}`, actor: c.admin.correo, objeto: `admin:${correo}` }),
    ]);
    return listarRoles(c.env);
  }],
  ['POST', /^\/roles\/eliminar$/, 'roles', async (c) => {
    const correo = normalizarCorreo(c.body.correo);
    await c.env.DB.batch([
      c.env.DB.prepare('DELETE FROM admins WHERE correo = ?').bind(correo),
      eventoSql(c.env, { tipo: 'rol_quitado', detalle: correo, actor: c.admin.correo, objeto: `admin:${correo}` }),
    ]);
    return listarRoles(c.env);
  }],
];

export async function rutaAdmin(request, env, url) {
  const admin = await adminDe(request, env);
  if (!admin) return error(403, 'ADMIN', 'Solo para administradores.');
  const ruta = url.pathname.replace(/^\/api\/admin/, '');
  const metodo = request.method;
  if (metodo === 'POST' && request.headers.get('origin') !== url.origin) return error(403, 'ORIGEN', 'Petición no permitida.');
  for (const [m, patron, permiso, fn] of RUTAS) {
    const coincide = m === metodo && ruta.match(patron);
    if (!coincide) continue;
    if (!PERMISOS[admin.rol].includes(permiso)) return error(403, 'PERMISO', `Tu rol (${admin.rol}) no permite esta acción.`);
    const body = metodo === 'POST' ? (await leerJson(request)) ?? {} : {};
    return fn({ env, url, admin, body, m: coincide, id: Number(coincide[1]) });
  }
  return error(404, 'RUTA', 'No existe.');
}
