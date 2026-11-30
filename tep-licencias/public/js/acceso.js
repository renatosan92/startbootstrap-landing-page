// Páginas de cuenta: crear cuenta (abierta o con código de alta), confirmar el correo,
// pedir un enlace para restablecer la contraseña y elegir la contraseña nueva.

import { api, iniciarContrasenas, iniciarTema, mostrarError, ocupado } from './comun.js';

iniciarTema();
iniciarContrasenas();

const $ = (id) => document.getElementById(id);
const error = $('error');
const token = new URLSearchParams(location.search).get('token') ?? '';

function avisar(texto) {
  mostrarError(error, '');
  const listo = $('listo');
  listo.textContent = texto;
  listo.hidden = !texto;
}

async function enviar(form, ruta, body, espera) {
  const boton = form.querySelector('[type=submit]');
  ocupado(boton, true, espera);
  mostrarError(error, '');
  const r = await api(ruta, { metodo: 'POST', body });
  ocupado(boton, false);
  if (!r.ok) mostrarError(error, r.mensaje);
  return r;
}

const crear = $('form-crear');
if (crear) {
  const conCodigo = () => !crear.querySelector('[data-con-codigo]').hidden;
  $('usar-codigo').addEventListener('click', (e) => {
    const si = !conCodigo();
    crear.querySelector('[data-con-codigo]').hidden = !si;
    crear.querySelector('[data-sin-codigo]').hidden = si;
    e.currentTarget.textContent = si ? 'No tengo código de alta' : 'Tengo un código de alta';
    e.currentTarget.setAttribute('aria-pressed', String(si));
  });
  crear.codigo.addEventListener('input', () => { crear.codigo.value = crear.codigo.value.toUpperCase().replace(/\s/g, ''); });
  crear.addEventListener('submit', async (e) => {
    e.preventDefault();
    const datos = { correo: crear.correo.value.trim(), contrasena: crear.contrasena.value, confirmacion: crear.repetir.value };
    if (conCodigo()) datos.codigo = crear.codigo.value.trim();
    else datos.nombre = crear.nombre.value.trim();
    if (!datos.correo || (conCodigo() ? !datos.codigo : !datos.nombre)) return mostrarError(error, conCodigo() ? 'Escribe tu correo y tu código de alta.' : 'Escribe tu nombre completo y tu correo.');
    if (datos.contrasena.length < 10) return mostrarError(error, 'La contraseña necesita al menos 10 caracteres.');
    if (datos.contrasena !== datos.confirmacion) return mostrarError(error, 'Las dos contraseñas no coinciden.');
    const r = await enviar(crear, '/api/crear-cuenta', datos, 'Creando…');
    if (!r.ok) return;
    if (datos.codigo || r.sesion) return location.assign('/panel');
    avisar(r.mensaje);
    crear.querySelector('[type=submit]').hidden = true;
    $('usar-codigo').hidden = true;
  });
}

const recuperar = $('form-recuperar');
if (recuperar) {
  recuperar.addEventListener('submit', async (e) => {
    e.preventDefault();
    const correo = recuperar.correo.value.trim();
    if (!correo) return mostrarError(error, 'Escribe tu correo.');
    const r = await enviar(recuperar, '/api/recuperar', { correo }, 'Enviando…');
    if (r.ok) avisar(r.mensaje);
  });
}

const restablecer = $('form-restablecer');
if (restablecer) {
  restablecer.addEventListener('submit', async (e) => {
    e.preventDefault();
    const contrasena = restablecer.contrasena.value;
    if (contrasena.length < 10) return mostrarError(error, 'La contraseña necesita al menos 10 caracteres.');
    if (contrasena !== restablecer.repetir.value) return mostrarError(error, 'Las dos contraseñas no coinciden.');
    const r = await enviar(restablecer, '/api/restablecer', { token, contrasena, confirmacion: restablecer.repetir.value }, 'Guardando…');
    if (r.ok) location.assign('/panel');
  });
}

const reenviar = $('form-reenviar');
if (reenviar) {
  // El enlace del correo trae el token: se confirma al abrir la página y, si falla, se ofrece pedir otro.
  (async () => {
    const r = token ? await api('/api/verificar', { metodo: 'POST', body: { token } }) : { ok: false, mensaje: 'Al enlace le falta una parte. Ábrelo de nuevo desde el correo o pide otro.' };
    if (r.ok) return location.assign('/panel');
    $('verificando').textContent = 'No pudimos confirmar tu correo.';
    reenviar.hidden = false;
    mostrarError(error, r.mensaje);
  })();
  reenviar.addEventListener('submit', async (e) => {
    e.preventDefault();
    const correo = reenviar.correo.value.trim();
    if (!correo) return mostrarError(error, 'Escribe tu correo.');
    const r = await enviar(reenviar, '/api/verificar/reenviar', { correo }, 'Enviando…');
    if (r.ok) avisar(r.mensaje);
  });
}
