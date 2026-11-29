// Worker de Trading en Paz: sirve la web, el panel del alumno con su licencia, el panel de administración
// y las llamadas del EA AlgoTEP. Una sola base D1 (binding DB) y los archivos de public/ (binding ASSETS).

import { cambiarContrasena, cerrarOtrasSesiones, alumnoDeSesion, entrar, registro, salir } from './auth.js';
import { activar, liberar, renovar } from './ea.js';
import { rutaAdmin } from './admin.js';
import { descargar, listaDescargas } from './descargas.js';
import { liberarCuenta, resumenLicencia } from './licencias.js';
import { error, json, leerJson, registrarEvento } from './util.js';

const CABECERAS_SEGURIDAD = {
  'content-security-policy':
    "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self' https://cdn.jsdelivr.net; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'same-origin',
  'x-frame-options': 'DENY',
};

function conSeguridad(respuesta) {
  const r = new Response(respuesta.body, respuesta);
  for (const [k, v] of Object.entries(CABECERAS_SEGURIDAD)) r.headers.set(k, v);
  return r;
}

const redirigir = (url, destino) => Response.redirect(new URL(destino, url).toString(), 302);

// Las llamadas de la web que cambian algo deben venir de la propia web (protección CSRF).
function mismoOrigen(request, url) {
  return request.headers.get('origin') === url.origin;
}

async function api(request, env, url) {
  const { pathname: ruta } = url;
  const metodo = request.method;

  if (ruta.startsWith('/api/admin/')) return rutaAdmin(request, env, url);
  if (metodo === 'POST' && !mismoOrigen(request, url)) return error(403, 'ORIGEN', 'Petición no permitida.');

  if (ruta === '/api/entrar' && metodo === 'POST') return entrar(request, env);
  if (ruta === '/api/crear-cuenta' && metodo === 'POST') return registro(request, env);
  if (ruta === '/api/salir' && metodo === 'POST') return salir(request, env);

  const alumno = await alumnoDeSesion(request, env);
  if (!alumno) return error(401, 'SESION', 'Tu sesión terminó. Vuelve a entrar.');

  if (ruta === '/api/yo' && metodo === 'GET') return json({ ok: true, licencia: await resumenLicencia(env, alumno) });
  if (ruta === '/api/descargas' && metodo === 'GET') return listaDescargas(request, env, alumno);
  if (ruta === '/api/contrasena' && metodo === 'POST') return cambiarContrasena(request, env, alumno);
  if (ruta === '/api/cerrar-otras' && metodo === 'POST') return cerrarOtrasSesiones(request, env, alumno);
  if (ruta === '/api/licencia/liberar' && metodo === 'POST') {
    const b = await leerJson(request);
    const r = await liberarCuenta(env, alumno, Number(b?.cuenta));
    if (!r.ok) return json(r, 400);
    await registrarEvento(env, alumno.id, 'cuenta_liberada', r.login);
    const actualizado = await env.DB.prepare('SELECT * FROM alumnos WHERE id = ?').bind(alumno.id).first();
    return json({ ok: true, licencia: await resumenLicencia(env, actualizado) });
  }
  return error(404, 'RUTA', 'No existe.');
}

async function ea(request, env, url) {
  if (request.method !== 'POST') return error(405, 'METODO', 'Método no permitido.');
  if (url.pathname === '/v1/activar') return activar(request, env);
  if (url.pathname === '/v1/renovar') return renovar(request, env);
  if (url.pathname === '/v1/liberar') return liberar(request, env);
  return error(404, 'RUTA', 'No existe.');
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    try {
      if (url.pathname.startsWith('/v1/')) return await ea(request, env, url);
      if (url.pathname.startsWith('/api/')) return await api(request, env, url);
      if (url.pathname.startsWith('/descargas/')) {
        const alumno = await alumnoDeSesion(request, env);
        if (!alumno) return error(401, 'SESION', 'Tu sesión terminó. Vuelve a entrar.');
        return await descargar(request, env, alumno, url.pathname.slice('/descargas/'.length));
      }

      // El panel solo se sirve con sesión; entrar y crear cuenta llevan al panel si ya la hay.
      const pagina = url.pathname.replace(/\.html$/, '').replace(/\/$/, '');
      if (pagina === '/panel' && !(await alumnoDeSesion(request, env))) return redirigir(url, '/entrar');
      if ((pagina === '/entrar' || pagina === '/crear-cuenta') && (await alumnoDeSesion(request, env))) return redirigir(url, '/panel');

      return conSeguridad(await env.ASSETS.fetch(request));
    } catch (e) {
      console.error(e);
      return error(500, 'SERVIDOR', 'Algo falló en el servidor. Inténtalo de nuevo en un minuto.');
    }
  },
};
