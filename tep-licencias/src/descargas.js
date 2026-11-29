// Descargas del alumno: AlgoTEP (.ex5) y los SET files. Viven en public/descargas/ y solo se sirven con sesión
// y licencia de AlgoTEP activa. Cada SET sale con la clave y el correo del alumno ya puestos, así no se borran al cargarlo.

import { error, json } from './util.js';
import { BOT_ALGOTEP, licenciasDe, sincronizarAlumno } from './licencias.js';

async function licenciaAlgoTEP(env, alumno) {
  await sincronizarAlumno(env, alumno.id);
  return (await licenciasDe(env, alumno.id, { conClave: true })).find((l) => l.bot === BOT_ALGOTEP && l.valida) ?? null;
}

const SIN_LICENCIA = () => error(403, 'PAUSADA', 'Tu licencia de AlgoTEP no está activa. Revisa tu membresía en el panel.');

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

export async function listaDescargas(request, env, alumno) {
  if (!(await licenciaAlgoTEP(env, alumno))) return json({ ok: true, descargas: [], pausada: true });
  return json({ ok: true, descargas: await leerLista(request, env) });
}

// Pone la clave y el correo del alumno en las líneas LicenseKey= y EmailRegistrado= del SET.
export function personalizarSet(texto, { clave, correo }) {
  return texto
    .replace(/^LicenseKey=.*$/m, `LicenseKey=${clave}`)
    .replace(/^EmailRegistrado=.*$/m, `EmailRegistrado=${correo}`);
}

export async function descargar(request, env, alumno, archivo) {
  const licencia = await licenciaAlgoTEP(env, alumno);
  if (!licencia) return SIN_LICENCIA();
  const entrada = (await leerLista(request, env)).find((d) => d.archivo === archivo);
  if (!entrada) return error(404, 'DESCARGA', 'Ese archivo ya no está disponible. Recarga el panel.');
  const r = await env.ASSETS.fetch(new Request(new URL(`/descargas/${archivo}`, request.url)));
  if (!r.ok) return error(404, 'DESCARGA', 'Ese archivo ya no está disponible. Recarga el panel.');

  const cabeceras = {
    'content-disposition': `attachment; filename="${archivo}"`,
    'cache-control': 'private, no-store',
    'x-content-type-options': 'nosniff',
  };
  if (archivo.endsWith('.set')) {
    const texto = personalizarSet(await r.text(), { clave: licencia.clave, correo: alumno.correo });
    return new Response(texto, { headers: { ...cabeceras, 'content-type': 'text/plain; charset=utf-8' } });
  }
  return new Response(r.body, { headers: { ...cabeceras, 'content-type': 'application/octet-stream' } });
}
