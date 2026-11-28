// Licencias de AlgoTEP: planes, claves de licencia y permisos firmados para el EA.

import { ahora, base64, hmacHex } from './util.js';

export const PLANES = {
  ELITE: { nombre: 'ELITE', cuentas: 1 },
  GOAT: { nombre: 'GOAT', cuentas: 1 },
  INTERNO: { nombre: 'Interno', cuentas: 50 },
};

export const CAMBIOS_POR_MES = 3;
export const VALIDEZ_PERMISO = 3600;
export const VERSION_MINIMA_EA = '1.06';

// Sin 0/O ni 1/I/L para que la clave se pueda dictar sin errores.
const ALFABETO = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

// La clave no se guarda: se deriva del id del alumno y su versión con un secreto del servidor.
// Cambiar la versión invalida la clave anterior.
export async function claveDe(env, alumno) {
  const h = await hmacHex(env.CLAVES_SECRET, `algotep:${alumno.id}:${alumno.clave_version}`);
  let out = '';
  for (let i = 0; i < 16; i++) out += ALFABETO[parseInt(h.slice(i * 2, i * 2 + 2), 16) % ALFABETO.length];
  return `TEP-${out.slice(0, 4)}-${out.slice(4, 8)}-${out.slice(8, 12)}-${out.slice(12, 16)}`;
}

export const normalizarClave = (c) => String(c ?? '').trim().toUpperCase();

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

// Permiso de una línea: el EA verifica la firma RSA-SHA256 y que login, servidor y huella sean los suyos.
export async function firmarPermiso(env, { alumno, cuenta, mensaje }) {
  const linea = [
    'TEP1',
    alumno.id,
    limpiar(cuenta.login),
    limpiar(cuenta.servidor),
    limpiar(cuenta.huella),
    alumno.plan,
    ahora(),
    VALIDEZ_PERMISO,
    VERSION_MINIMA_EA,
    limpiar(mensaje),
  ].join('|');
  const firma = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', await llave(env), new TextEncoder().encode(linea));
  return { permiso: linea, firma: base64(firma) };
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

// Datos de la licencia tal como los ve el alumno en su panel.
export async function resumenLicencia(env, alumno) {
  const plan = PLANES[alumno.plan];
  return {
    correo: alumno.correo,
    nombre: alumno.nombre,
    plan: alumno.plan,
    planNombre: plan.nombre,
    maxCuentas: plan.cuentas,
    estado: alumno.estado,
    clave: await claveDe(env, alumno),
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
