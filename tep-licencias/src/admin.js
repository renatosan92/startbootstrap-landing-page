// Panel de administración. Solo responde si Cloudflare Access confirma que quien entra es un administrador.

import { ahora, correoValido, desdeBase64url, error, json, leerJson, normalizarCorreo, registrarEvento } from './util.js';
import { PLANES, liberarCuenta, resumenLicencia } from './licencias.js';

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
export async function adminDe(request, env) {
  const jwt = request.headers.get('cf-access-jwt-assertion');
  if (!jwt || !env.ACCESS_TEAM || !env.ACCESS_AUD || !env.ADMIN_EMAILS) return null;
  const partes = jwt.split('.');
  if (partes.length !== 3) return null;
  try {
    const cab = JSON.parse(new TextDecoder().decode(desdeBase64url(partes[0])));
    const datos = JSON.parse(new TextDecoder().decode(desdeBase64url(partes[1])));
    const jwk = (await clavesAccess(env)).find((k) => k.kid === cab.kid);
    if (!jwk || cab.alg !== 'RS256') return null;
    const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
    const valido = await crypto.subtle.verify(
      'RSASSA-PKCS1-v1_5',
      key,
      desdeBase64url(partes[2]),
      new TextEncoder().encode(`${partes[0]}.${partes[1]}`),
    );
    const aud = Array.isArray(datos.aud) ? datos.aud : [datos.aud];
    const admins = env.ADMIN_EMAILS.split(',').map(normalizarCorreo);
    const correo = normalizarCorreo(datos.email);
    if (!valido || !aud.includes(env.ACCESS_AUD) || datos.exp < ahora() || !admins.includes(correo)) return null;
    return correo;
  } catch {
    return null;
  }
}

async function crearAlumno(env, { correo, nombre, plan }) {
  correo = normalizarCorreo(correo);
  plan = String(plan ?? '').trim().toUpperCase();
  nombre = String(nombre ?? '').trim().slice(0, 80);
  if (!correoValido(correo)) return { ok: false, correo, mensaje: 'Correo no válido' };
  if (!PLANES[plan]) return { ok: false, correo, mensaje: 'Plan no válido (ELITE, GOAT o INTERNO)' };
  const codigo = codigoAlta();
  const fila = await env.DB.prepare(
    'INSERT INTO alumnos (correo, nombre, plan, codigo_alta, creado) VALUES (?, ?, ?, ?, ?) ON CONFLICT(correo) DO NOTHING RETURNING id',
  )
    .bind(correo, nombre, plan, codigo, ahora())
    .first();
  if (!fila) return { ok: false, correo, mensaje: 'Ese correo ya existe' };
  await registrarEvento(env, fila.id, 'alta', plan);
  return { ok: true, id: fila.id, correo, nombre, plan, codigo };
}

async function listar(env, url) {
  const q = `%${(url.searchParams.get('q') ?? '').trim().toLowerCase()}%`;
  const { results } = await env.DB.prepare(
    `SELECT a.id, a.correo, a.nombre, a.plan, a.estado, a.pass_hash IS NOT NULL AS registrado, a.codigo_alta,
            (SELECT COUNT(*) FROM cuentas c WHERE c.alumno_id = a.id AND c.liberada IS NULL) AS cuentas
       FROM alumnos a WHERE lower(a.correo) LIKE ? OR lower(a.nombre) LIKE ? ORDER BY a.creado DESC LIMIT 300`,
  )
    .bind(q, q)
    .all();
  return json({ ok: true, alumnos: results.map((a) => ({ ...a, registrado: Boolean(a.registrado), max: PLANES[a.plan].cuentas })) });
}

async function detalle(env, alumno) {
  const { results: eventos } = await env.DB.prepare('SELECT tipo, detalle, fecha FROM eventos WHERE alumno_id = ? ORDER BY fecha DESC LIMIT 30')
    .bind(alumno.id)
    .all();
  return json({
    ok: true,
    alumno: { id: alumno.id, registrado: Boolean(alumno.pass_hash), codigoAlta: alumno.codigo_alta, ...(await resumenLicencia(env, alumno)) },
    eventos,
  });
}

export async function rutaAdmin(request, env, url) {
  const admin = await adminDe(request, env);
  if (!admin) return error(403, 'ADMIN', 'Solo para administradores.');
  const ruta = url.pathname.replace(/^\/api\/admin/, '');

  if (ruta === '/alumnos' && request.method === 'GET') return listar(env, url);

  if (ruta === '/alumnos' && request.method === 'POST') {
    const b = await leerJson(request);
    if (!b) return error(400, 'DATOS', 'Faltan datos.');
    const r = await crearAlumno(env, b);
    return json(r, r.ok ? 200 : 400);
  }

  // Alta por lista: una línea por alumno, "correo, nombre, plan".
  if (ruta === '/alumnos/lote' && request.method === 'POST') {
    const b = await leerJson(request);
    const lineas = String(b?.texto ?? '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean).slice(0, 500);
    const resultados = [];
    for (const l of lineas) {
      const [correo, nombre, plan] = l.split(/[,;\t]/).map((s) => s.trim());
      resultados.push(await crearAlumno(env, { correo, nombre, plan }));
    }
    return json({ ok: true, resultados });
  }

  const m = ruta.match(/^\/alumnos\/(\d+)(?:\/([a-z-]+))?$/);
  if (!m) return error(404, 'RUTA', 'No existe.');
  const alumno = await env.DB.prepare('SELECT * FROM alumnos WHERE id = ?').bind(Number(m[1])).first();
  if (!alumno) return error(404, 'ALUMNO', 'Alumno no encontrado.');
  const accion = m[2];

  if (!accion && request.method === 'GET') return detalle(env, alumno);
  if (request.method !== 'POST') return error(405, 'METODO', 'Método no permitido.');
  const b = (await leerJson(request)) ?? {};

  switch (accion) {
    case 'pausar':
    case 'reactivar': {
      const estado = accion === 'pausar' ? 'pausada' : 'activa';
      const pasos = [env.DB.prepare('UPDATE alumnos SET estado = ? WHERE id = ?').bind(estado, alumno.id)];
      if (estado === 'pausada') {
        pasos.push(env.DB.prepare('DELETE FROM sesiones_ea WHERE cuenta_id IN (SELECT id FROM cuentas WHERE alumno_id = ?)').bind(alumno.id));
      }
      await env.DB.batch(pasos);
      await registrarEvento(env, alumno.id, accion, admin);
      break;
    }
    case 'plan': {
      const plan = String(b.plan ?? '').toUpperCase();
      if (!PLANES[plan]) return error(400, 'PLAN', 'Plan no válido.');
      await env.DB.prepare('UPDATE alumnos SET plan = ? WHERE id = ?').bind(plan, alumno.id).run();
      await registrarEvento(env, alumno.id, 'plan', `${alumno.plan} → ${plan}`);
      break;
    }
    case 'nuevo-codigo': {
      // Para un alumno que olvidó su contraseña: borra la contraseña y le da un código nuevo para crearla otra vez.
      const codigo = codigoAlta();
      await env.DB.batch([
        env.DB.prepare('UPDATE alumnos SET pass_hash = NULL, pass_sal = NULL, codigo_alta = ? WHERE id = ?').bind(codigo, alumno.id),
        env.DB.prepare('DELETE FROM sesiones_web WHERE alumno_id = ?').bind(alumno.id),
      ]);
      await registrarEvento(env, alumno.id, 'nuevo_codigo', admin);
      return json({ ok: true, codigo });
    }
    case 'nueva-clave': {
      // Cambia la clave de licencia (por ejemplo, si el alumno la compartió) y cierra sus sesiones del EA.
      await env.DB.batch([
        env.DB.prepare('UPDATE alumnos SET clave_version = clave_version + 1 WHERE id = ?').bind(alumno.id),
        env.DB.prepare('DELETE FROM sesiones_ea WHERE cuenta_id IN (SELECT id FROM cuentas WHERE alumno_id = ?)').bind(alumno.id),
      ]);
      await registrarEvento(env, alumno.id, 'nueva_clave', admin);
      break;
    }
    case 'liberar-cuenta': {
      const r = await liberarCuenta(env, alumno, Number(b.cuenta), { contarCambio: false });
      if (!r.ok) return json(r, 400);
      await registrarEvento(env, alumno.id, 'cuenta_liberada_admin', r.login);
      break;
    }
    default:
      return error(404, 'RUTA', 'No existe.');
  }
  const actualizado = await env.DB.prepare('SELECT * FROM alumnos WHERE id = ?').bind(alumno.id).first();
  return detalle(env, actualizado);
}
