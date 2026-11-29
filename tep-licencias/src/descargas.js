// Descargas del alumno: AlgoTEP (.ex5) y los SET files. Viven en public/descargas/ y solo se sirven con sesión
// y si están en lista.json.

import { error, json } from './util.js';

const LISTA = '/descargas/lista.json';
const NOMBRE_VALIDO = /^[A-Za-z0-9._-]{1,80}\.(ex5|set)$/;

async function leerLista(request, env) {
  const r = await env.ASSETS.fetch(new Request(new URL(LISTA, request.url)));
  if (!r.ok) return [];
  try {
    const lista = await r.json();
    return Array.isArray(lista) ? lista.filter((d) => NOMBRE_VALIDO.test(d?.archivo ?? '')) : [];
  } catch {
    return [];
  }
}

// Los SET no llevan licencia y sirven con cualquier bot: se descargan con sesión aunque la licencia esté pausada.
// AlgoTEP (.ex5) solo con la licencia activa.
const permitido = (alumno, archivo) => alumno.estado === 'activa' || archivo.endsWith('.set');

export async function listaDescargas(request, env, alumno) {
  const lista = (await leerLista(request, env)).filter((d) => permitido(alumno, d.archivo));
  return json({ ok: true, descargas: lista, pausada: alumno.estado !== 'activa' });
}

export async function descargar(request, env, alumno, archivo) {
  if (!permitido(alumno, archivo)) return error(403, 'PAUSADA', 'Tu licencia está pausada. Escríbenos por WhatsApp.');
  const entrada = (await leerLista(request, env)).find((d) => d.archivo === archivo);
  if (!entrada) return error(404, 'DESCARGA', 'Ese archivo ya no está disponible. Recarga el panel.');
  const r = await env.ASSETS.fetch(new Request(new URL(`/descargas/${archivo}`, request.url)));
  if (!r.ok) return error(404, 'DESCARGA', 'Ese archivo ya no está disponible. Recarga el panel.');
  return new Response(r.body, {
    headers: {
      'content-type': archivo.endsWith('.set') ? 'text/plain; charset=utf-8' : 'application/octet-stream',
      'content-disposition': `attachment; filename="${archivo}"`,
      'cache-control': 'private, no-store',
      'x-content-type-options': 'nosniff',
    },
  });
}
