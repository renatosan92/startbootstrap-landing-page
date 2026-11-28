// Páginas de entrar y de crear cuenta.

import { api, iniciarContrasenas, iniciarTema, mostrarError, ocupado } from './comun.js';

iniciarTema();
iniciarContrasenas();

const error = document.getElementById('error');

const entrar = document.getElementById('form-entrar');
if (entrar) {
  entrar.addEventListener('submit', async (e) => {
    e.preventDefault();
    const correo = entrar.correo.value.trim();
    const contrasena = entrar.contrasena.value;
    if (!correo || !contrasena) return mostrarError(error, 'Escribe tu correo y tu contraseña.');
    const boton = entrar.querySelector('[type=submit]');
    ocupado(boton, true, 'Entrando…');
    mostrarError(error, '');
    const r = await api('/api/entrar', { metodo: 'POST', body: { correo, contrasena } });
    if (r.ok) return location.assign('/panel');
    ocupado(boton, false);
    mostrarError(error, r.mensaje);
    entrar.contrasena.select();
  });
}

const crear = document.getElementById('form-crear');
if (crear) {
  crear.codigo.addEventListener('input', () => { crear.codigo.value = crear.codigo.value.toUpperCase().replace(/\s/g, ''); });
  crear.addEventListener('submit', async (e) => {
    e.preventDefault();
    const correo = crear.correo.value.trim();
    const codigo = crear.codigo.value.trim();
    const contrasena = crear.contrasena.value;
    if (!correo || !codigo) return mostrarError(error, 'Escribe tu correo y tu código de alta.');
    if (contrasena.length < 10) return mostrarError(error, 'La contraseña necesita al menos 10 caracteres.');
    if (contrasena !== crear.repetir.value) return mostrarError(error, 'Las dos contraseñas no coinciden.');
    const boton = crear.querySelector('[type=submit]');
    ocupado(boton, true, 'Creando…');
    mostrarError(error, '');
    const r = await api('/api/crear-cuenta', { metodo: 'POST', body: { correo, codigo, contrasena } });
    if (r.ok) return location.assign('/panel');
    ocupado(boton, false);
    mostrarError(error, r.mensaje);
  });
}
