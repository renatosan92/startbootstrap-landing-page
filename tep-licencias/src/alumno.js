// Lo que ve el alumno en su panel: su cuenta, su membresía con el tiempo restante, sus licencias y la de AlgoTEP.
// Todo sale de la base de datos y de la hora del servidor; el alumno no puede cambiar su plan ni sus fechas.

import { ahora, json } from './util.js';
import { licenciasDe, resumenAlgoTEP, sincronizarAlumno } from './licencias.js';
import { membresiaDe, resumenMembresia } from './membresias.js';
import { planDe } from './planes.js';

export async function panelDe(env, alumnoId) {
  await sincronizarAlumno(env, alumnoId);
  const alumno = await env.DB.prepare('SELECT * FROM alumnos WHERE id = ?').bind(alumnoId).first();
  const m = await membresiaDe(env, alumnoId);
  const licencias = await licenciasDe(env, alumnoId, { conClave: true });
  return {
    ahora: ahora(),
    alumno: { uid: alumno.uid, nombre: alumno.nombre, correo: alumno.correo, estado: alumno.estado, creado: alumno.creado },
    membresia: resumenMembresia(m, m ? await planDe(env, m.plan) : null),
    licencias,
    licencia: await resumenAlgoTEP(env, alumno, licencias),
  };
}

export async function yo(env, alumno) {
  return json({ ok: true, ...(await panelDe(env, alumno.id)) });
}
