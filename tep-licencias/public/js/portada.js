// Portada y página de planes: inicio de sesión (con «recordar mi sesión») en la portada y tarjetas en /planes.

import { api, iniciarContrasenas, iniciarTema, mostrarError, ocupado } from './comun.js';
import { pintarPlanes } from './planes.js';

iniciarTema();
iniciarContrasenas();

const planes = document.getElementById('planes');
if (planes) pintarPlanes(planes);

const form = document.getElementById('form-entrar');
if (form) {
  const error = document.getElementById('error');
  const reenviar = document.getElementById('reenviar');

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const correo = form.correo.value.trim();
    const contrasena = form.contrasena.value;
    reenviar.hidden = true;
    error.className = 'alert bad';
    if (!correo || !contrasena) return mostrarError(error, 'Escribe tu correo y tu contraseña.');
    const boton = form.querySelector('[type=submit]');
    ocupado(boton, true, 'Entrando…');
    mostrarError(error, '');
    const r = await api('/api/entrar', { metodo: 'POST', body: { correo, contrasena, recordar: form.recordar.checked } });
    if (r.ok) return location.assign('/panel');
    ocupado(boton, false);
    mostrarError(error, r.mensaje);
    reenviar.hidden = r.codigo !== 'VERIFICAR';
    form.contrasena.select();
  });

  reenviar.addEventListener('click', async () => {
    ocupado(reenviar, true, 'Enviando…');
    const r = await api('/api/verificar/reenviar', { metodo: 'POST', body: { correo: form.correo.value.trim() } });
    ocupado(reenviar, false);
    reenviar.hidden = true;
    error.className = r.ok ? 'alert ok' : 'alert bad';
    mostrarError(error, r.mensaje);
  });
}
