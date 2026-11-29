// Worker de Trading en Paz: sirve la web (portada, planes, cuentas, panel del alumno y administración),
// su API y las llamadas de los bots. Una sola base D1 (binding DB) y los archivos de public/ (binding ASSETS).
// Toda página HTML sale con el pie global (src/pie.js).

import {
  alumnoDeSesion, cambiarContrasena, cerrarOtrasSesiones, entrar, pedirEnlace, registro, restablecer, salir, verificar,
} from './auth.js';
import { activar, liberar, renovar, validar } from './ea.js';
import { rutaAdmin } from './admin.js';
import { yo, panelDe } from './alumno.js';
import { descargar, listaDescargas } from './descargas.js';
import { liberarCuenta, sincronizarVencidas } from './licencias.js';
import { planesPublicos } from './planes.js';
import { conPie } from './pie.js';
import { error, json, leerJson, registrarEvento } from './util.js';

const CABECERAS_SEGURIDAD = {
  'content-security-policy':
    "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self' https://cdn.jsdelivr.net; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'same-origin',
  'x-frame-options': 'DENY',
};

async function pagina(respuesta, status = respuesta.status) {
  const tipo = respuesta.headers.get('content-type') ?? '';
  const cuerpo = tipo.includes('text/html') ? conPie(await respuesta.text()) : respuesta.body;
  const r = new Response(cuerpo, { status, headers: respuesta.headers });
  for (const [k, v] of Object.entries(CABECERAS_SEGURIDAD)) r.headers.set(k, v);
  if (tipo.includes('text/html')) r.headers.delete('content-length');
  return r;
}

const redirigir = (url, destino) => Response.redirect(new URL(destino, url).toString(), 302);

// Las llamadas de la web que cambian algo deben venir de la propia web (protección CSRF).
const mismoOrigen = (request, url) => request.headers.get('origin') === url.origin;

const PUBLICAS = {
  '/api/entrar': entrar,
  '/api/crear-cuenta': registro,
  '/api/salir': salir,
  '/api/verificar': verificar,
  '/api/verificar/reenviar': (request, env) => pedirEnlace(request, env, 'VERIFICAR'),
  '/api/recuperar': (request, env) => pedirEnlace(request, env, 'RESTABLECER'),
  '/api/restablecer': restablecer,
};

async function api(request, env, url) {
  const { pathname: ruta } = url;
  const metodo = request.method;

  if (ruta.startsWith('/api/admin/')) return rutaAdmin(request, env, url);
  if (ruta === '/api/planes' && metodo === 'GET') return planesPublicos(env);
  if (metodo === 'POST' && !mismoOrigen(request, url)) return error(403, 'ORIGEN', 'Petición no permitida.');
  if (metodo === 'POST' && Object.hasOwn(PUBLICAS, ruta)) return PUBLICAS[ruta](request, env);

  const alumno = await alumnoDeSesion(request, env);
  if (!alumno) return error(401, 'SESION', 'Tu sesión terminó. Vuelve a entrar.');

  if (ruta === '/api/yo' && metodo === 'GET') return yo(env, alumno);
  if (ruta === '/api/descargas' && metodo === 'GET') return listaDescargas(request, env, alumno);
  if (ruta === '/api/contrasena' && metodo === 'POST') return cambiarContrasena(request, env, alumno);
  if (ruta === '/api/cerrar-otras' && metodo === 'POST') return cerrarOtrasSesiones(request, env, alumno);
  if (ruta === '/api/licencia/liberar' && metodo === 'POST') {
    const b = await leerJson(request);
    const r = await liberarCuenta(env, alumno, Number(b?.cuenta));
    if (!r.ok) return json(r, 400);
    await registrarEvento(env, { alumno: alumno.id, tipo: 'cuenta_liberada', detalle: r.login, actor: 'alumno' });
    return json({ ok: true, ...(await panelDe(env, alumno.id)) });
  }
  return error(404, 'RUTA', 'No existe.');
}

const EA = { '/v1/activar': activar, '/v1/renovar': renovar, '/v1/liberar': liberar, '/v1/validar': validar };

async function ea(request, env, url) {
  if (request.method !== 'POST') return error(405, 'METODO', 'Método no permitido.');
  return Object.hasOwn(EA, url.pathname) ? EA[url.pathname](request, env) : error(404, 'RUTA', 'No existe.');
}

// Páginas que solo tienen sentido sin sesión: con sesión llevan al panel.
const SOLO_SIN_SESION = new Set(['', '/entrar', '/crear-cuenta', '/recuperar']);

async function web(request, env, url) {
  if (url.pathname.startsWith('/descargas/')) {
    const alumno = await alumnoDeSesion(request, env);
    if (!alumno) return error(401, 'SESION', 'Tu sesión terminó. Vuelve a entrar.');
    return descargar(request, env, alumno, url.pathname.slice('/descargas/'.length));
  }
  const ruta = url.pathname.replace(/\.html$/, '').replace(/\/$/, '').replace(/^\/index$/, '');
  if (ruta === '/panel' && !(await alumnoDeSesion(request, env))) return redirigir(url, '/');
  if (SOLO_SIN_SESION.has(ruta) && (await alumnoDeSesion(request, env))) return redirigir(url, '/panel');
  // El inicio de sesión vive en la portada; /entrar queda para los enlaces que ya se enviaron.
  if (ruta === '/entrar') return redirigir(url, '/');

  const r = await env.ASSETS.fetch(request);
  if (r.status === 404 && !/\.[a-z0-9]+$/i.test(url.pathname)) {
    return pagina(await env.ASSETS.fetch(new Request(new URL('/404.html', url))), 404);
  }
  return pagina(r);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    try {
      if (url.pathname.startsWith('/v1/')) return await ea(request, env, url);
      if (url.pathname.startsWith('/api/')) return await api(request, env, url);
      return await web(request, env, url);
    } catch (e) {
      console.error(e);
      return error(500, 'SERVIDOR', 'Algo falló en el servidor. Inténtalo de nuevo en un minuto.');
    }
  },

  // Trigger programado (opcional, se activa con [triggers] en wrangler.toml): vence membresías y ajusta licencias.
  // Sin él todo sigue siendo correcto, porque cada validación recalcula el estado con la hora del servidor.
  async scheduled(_evento, env, ctx) {
    ctx.waitUntil(sincronizarVencidas(env));
  },
};
