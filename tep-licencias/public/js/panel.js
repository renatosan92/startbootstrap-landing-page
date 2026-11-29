// Mi espacio del alumno: licencia, cuentas MT5, guía de activación, descargas y seguridad de la cuenta.

import { api, aviso, copiar, el, haceCuanto, iniciarContrasenas, iniciarTema, mostrarError, ocupado } from './comun.js';
import { iniciarIdioma } from './idioma.js';

iniciarTema();
iniciarContrasenas();
iniciarIdioma();

const $ = (id) => document.getElementById(id);
const VISTAS = { licencia: 'Mi licencia', instalar: 'Cómo activarlo', descargas: 'Descargas', cuenta: 'Mi cuenta y seguridad' };
let licencia = null;
let claveVisible = false;

function irA(vista) {
  if (!Object.hasOwn(VISTAS, vista)) vista = 'licencia';
  $('crumb').textContent = VISTAS[vista];
  if (vista === 'descargas') cargarDescargas();
  for (const s of document.querySelectorAll('[data-vista]')) s.hidden = s.dataset.vista !== vista;
  for (const a of document.querySelectorAll('[data-ir]')) {
    const on = a.dataset.ir === vista;
    a.classList.toggle('on', on);
    if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  }
  window.scrollTo({ top: 0 });
}

window.addEventListener('hashchange', () => irA(location.hash.slice(1)));

// Muestra solo el primer bloque: TEP-K7PM-••••-••••-••••
const ocultar = (clave) => clave.split('-').map((b, i) => (i < 2 ? b : '••••')).join('-');

function pintarClave() {
  const texto = claveVisible ? licencia.clave : ocultar(licencia.clave);
  $('clave').textContent = texto;
  $('paso-clave').textContent = texto;
  $('ver-clave').textContent = claveVisible ? 'Ocultar' : 'Mostrar';
  $('ver-clave').setAttribute('aria-pressed', String(claveVisible));
}

function tarjetaCuenta(c) {
  const conexion = c.conectada
    ? el('span', { class: 'tag ok' }, 'Conectada')
    : el('span', { class: 'tag off' }, `Última conexión ${haceCuanto(c.ultima)}`);
  return el('article', { class: 'slot' },
    el('div', {},
      el('b', {}, c.login),
      el('div', { class: 'sub' }, [c.broker, c.servidor].filter(Boolean).join(' · ')),
      el('div', { class: 'tags' }, conexion, el('span', { class: `tag plain ${c.tipo === 'demo' ? 'warn' : 'off'}` }, c.tipo === 'demo' ? 'Demo' : 'Real')),
    ),
    el('button', { class: 'btn btn-sm', type: 'button', onclick: () => confirmarLiberar(c) }, 'Liberar'),
  );
}

function pintar() {
  const l = licencia;
  const nombre = l.nombre || l.correo.split('@')[0];
  $('hola').textContent = `Hola, ${nombre.split(' ')[0]}`;
  $('side-nombre').textContent = nombre;
  $('side-correo').textContent = l.correo;
  $('cuenta-correo').textContent = `Entras con ${l.correo}.`;
  $('correo-licencia').textContent = l.correo;

  const placa = $('placa');
  placa.className = `plate ${l.plan.toLowerCase()}`;
  placa.textContent = l.planNombre.toUpperCase();
  $('plan-texto').textContent = `${l.planNombre}: hasta ${l.maxCuentas} cuenta${l.maxCuentas === 1 ? '' : 's'} MT5 a la vez`;

  const activa = l.estado === 'activa';
  const estado = $('estado');
  estado.className = `tag ${activa ? 'ok' : 'warn'}`;
  estado.textContent = activa ? 'Licencia activa' : 'Licencia pausada';
  $('aviso-pausa').hidden = activa;

  const usadas = l.cuentas.length;
  $('uso-texto').textContent = `${usadas} de ${l.maxCuentas} en uso`;
  $('uso-barra').style.width = `${Math.min(100, (usadas / l.maxCuentas) * 100)}%`;
  $('cambios-texto').textContent = `Te quedan ${l.cambiosRestantes} de ${l.cambiosPorMes} cambios de cuenta este mes.`;

  const lista = $('cuentas');
  lista.replaceChildren(...l.cuentas.map(tarjetaCuenta));
  for (let i = usadas; i < l.maxCuentas; i++) {
    lista.append(el('div', { class: 'slot empty' }, 'Plaza libre: se ocupa sola cuando actives AlgoTEP en una cuenta MT5.'));
  }
  pintarClave();
}

const dialogo = $('confirmar');
let pendiente = null;

function confirmarLiberar(c) {
  pendiente = c;
  const quedan = licencia.cambiosRestantes;
  $('confirmar-p').textContent = quedan > 0
    ? `AlgoTEP dejará de abrir operaciones en la cuenta ${c.login} en la próxima comprobación (máximo 1 hora). Te quedarán ${quedan - 1} de ${licencia.cambiosPorMes} cambios este mes.`
    : `Ya usaste los ${licencia.cambiosPorMes} cambios de este mes. Escríbenos por WhatsApp si necesitas liberar la cuenta ${c.login}.`;
  $('confirmar-si').hidden = quedan <= 0;
  dialogo.showModal();
}

$('confirmar-no').addEventListener('click', () => dialogo.close());
$('confirmar-si').addEventListener('click', async () => {
  const boton = $('confirmar-si');
  ocupado(boton, true, 'Liberando…');
  const r = await api('/api/licencia/liberar', { metodo: 'POST', body: { cuenta: pendiente.id } });
  ocupado(boton, false);
  dialogo.close();
  if (r.status === 401) return location.assign('/entrar');
  if (!r.ok) return aviso(r.mensaje);
  licencia = r.licencia;
  pintar();
  aviso(`Cuenta ${pendiente.login} liberada`);
});

$('ver-clave').addEventListener('click', () => { claveVisible = !claveVisible; pintarClave(); });
$('copiar-clave').addEventListener('click', () => copiar(licencia.clave, 'Clave copiada'));
$('copiar-clave-2').addEventListener('click', () => copiar(licencia.clave, 'Clave copiada'));
$('copiar-correo').addEventListener('click', () => copiar(licencia.correo, 'Correo copiado'));
for (const b of document.querySelectorAll('[data-copiar]')) b.addEventListener('click', () => copiar(b.dataset.copiar, 'Dirección copiada'));

async function salir() {
  await api('/api/salir', { metodo: 'POST', body: {} });
  location.assign('/entrar');
}
for (const id of ['salir', 'salir-2', 'salir-3']) $(id).addEventListener('click', salir);

$('cerrar-otras').addEventListener('click', async (e) => {
  const boton = e.currentTarget;   // después del await, e.currentTarget ya es null
  ocupado(boton, true, 'Cerrando…');
  const r = await api('/api/cerrar-otras', { metodo: 'POST', body: {} });
  ocupado(boton, false);
  aviso(r.ok ? 'Se cerró la sesión en tus otros equipos' : r.mensaje);
});

const formPass = $('form-pass');
formPass.addEventListener('submit', async (e) => {
  e.preventDefault();
  const error = $('error-pass');
  if (formPass.nueva.value.length < 10) return mostrarError(error, 'La contraseña nueva necesita al menos 10 caracteres.');
  const boton = formPass.querySelector('[type=submit]');
  ocupado(boton, true, 'Guardando…');
  const r = await api('/api/contrasena', { metodo: 'POST', body: { actual: formPass.actual.value, nueva: formPass.nueva.value } });
  ocupado(boton, false);
  if (!r.ok) return mostrarError(error, r.mensaje);
  mostrarError(error, '');
  formPass.reset();
  aviso('Contraseña guardada');
});

// Descargas: AlgoTEP y los SET files. Se piden al abrir la sección.
let descargasCargadas = false;

function tarjetaSet(d) {
  return el('article', { class: 'set' },
    el('b', {}, d.nombre),
    d.detalle ? el('p', {}, d.detalle) : null,
    el('a', { class: 'btn btn-sm', href: `/descargas/${encodeURIComponent(d.archivo)}`, download: d.archivo }, 'Descargar'),
  );
}

async function cargarDescargas() {
  if (descargasCargadas) return;
  const r = await api('/api/descargas');
  if (r.status === 401) return location.assign('/entrar');
  if (!r.ok) return aviso(r.mensaje);
  descargasCargadas = true;
  $('descargas-pausa').hidden = !r.pausada;
  const ea = r.descargas.find((d) => d.tipo === 'ea');
  const sets = r.descargas.filter((d) => d.tipo === 'set').map((d) => ({ ...d, grupo: d.grupo ?? 'Otros' }));
  $('caja-ea').hidden = !ea;
  if (ea) $('bajar-ea').setAttribute('href', `/descargas/${encodeURIComponent(ea.archivo)}`);
  $('caja-sets').hidden = sets.length === 0;
  const grupos = [...new Set(sets.map((d) => d.grupo))];
  $('sets').replaceChildren(...grupos.flatMap((g) => [el('h3', {}, g), ...sets.filter((d) => d.grupo === g).map(tarjetaSet)]));
  $('sin-descargas').hidden = Boolean(r.pausada || ea || sets.length);
}

async function cargar() {
  const r = await api('/api/yo');
  if (r.status === 401) return location.assign('/entrar');
  if (!r.ok) { $('cargando').textContent = r.mensaje; return; }
  $('cargando').hidden = true;
  licencia = r.licencia;
  pintar();
  irA(location.hash.slice(1));
}

// Al volver a la pestaña, refresca el estado de las cuentas (conectada o no).
document.addEventListener('visibilitychange', async () => {
  if (document.visibilityState !== 'visible' || !licencia) return;
  const r = await api('/api/yo');
  if (r.ok) { licencia = r.licencia; pintar(); }
});

cargar();
