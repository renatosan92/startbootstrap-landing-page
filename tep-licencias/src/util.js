// Utilidades compartidas: respuestas JSON, aleatorios, hashes, contraseñas y el historial de auditoría.

const enc = new TextEncoder();

export const ahora = () => Math.floor(Date.now() / 1000);

export function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers },
  });
}

export const error = (status, codigo, mensaje) => json({ ok: false, codigo, mensaje }, status);

export function hex(bytes) {
  return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function aleatorioHex(n = 32) {
  return hex(crypto.getRandomValues(new Uint8Array(n)));
}

export async function sha256(texto) {
  return hex(await crypto.subtle.digest('SHA-256', enc.encode(texto)));
}

export function base64(bytes) {
  let s = '';
  for (const b of new Uint8Array(bytes)) s += String.fromCharCode(b);
  return btoa(s);
}

export function base64url(bytes) {
  return base64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function desdeBase64url(texto) {
  const b = atob(texto.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(b, (c) => c.charCodeAt(0));
}

// Comparación en tiempo constante para hashes y claves de igual formato.
export function igualSeguro(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

export async function hmacHex(secreto, texto) {
  const key = await crypto.subtle.importKey('raw', enc.encode(secreto), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', key, enc.encode(texto)));
}

// Cloudflare Workers admite como máximo 100.000 iteraciones de PBKDF2.
const ITERACIONES = 100000;

export async function hashContrasena(contrasena, salHex) {
  const sal = salHex ?? aleatorioHex(16);
  const key = await crypto.subtle.importKey('raw', enc.encode(contrasena), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode(sal), iterations: ITERACIONES },
    key,
    256,
  );
  return { hash: hex(bits), sal };
}

export const correoValido = (c) => typeof c === 'string' && c.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c);

export const normalizarCorreo = (c) => String(c ?? '').trim().toLowerCase();

export async function leerJson(request) {
  if (!(request.headers.get('content-type') ?? '').includes('application/json')) return null;
  try {
    const cuerpo = await request.json();
    return cuerpo && typeof cuerpo === 'object' && !Array.isArray(cuerpo) ? cuerpo : null;
  } catch {
    return null;
  }
}

// Identificador público aleatorio, por ejemplo TEP-3F9A1C0B7D (cuentas) o LIC-… (licencias).
export const idPublico = (prefijo) => `${prefijo}-${aleatorioHex(5).toUpperCase()}`;

export const textoCorto = (v, max = 120) => String(v ?? '').trim().slice(0, max);

const DIA = 86400;
export const dias = (n) => n * DIA;

// Historial de auditoría. actor: correo del administrador, «alumno» o «sistema». objeto: lo que cambió (p. ej. licencia:LIC-…).
export function eventoSql(env, { alumno = null, tipo, detalle = '', actor = 'sistema', objeto = '' }) {
  return env.DB.prepare('INSERT INTO eventos (alumno_id, tipo, detalle, fecha, actor, objeto) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(alumno, tipo, String(detalle).slice(0, 300), ahora(), String(actor).slice(0, 120), String(objeto).slice(0, 80));
}

export async function registrarEvento(env, evento) {
  await eventoSql(env, evento).run();
}
