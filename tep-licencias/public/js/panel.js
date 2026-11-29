// Mi espacio del alumno: inicio con su membresía y el tiempo que le queda, sus licencias de bots,
// la licencia de AlgoTEP con sus cuentas MT5, la guía de activación, las descargas y la seguridad de la cuenta.
// Todo llega de /api/yo; el tiempo restante se calcula con la hora del servidor.

import { api, aviso, copiar, el, haceCuanto, iniciarContrasenas, iniciarTema, mostrarError, ocupado } from './comun.js';
import { iniciarIdioma } from './idioma.js';
import { duracionTexto, tarjetaPlan } from './planes.js';

iniciarTema();
iniciarContrasenas();
iniciarIdioma();

const $ = (id) => document.getElementById(id);
const VISTAS = {
  inicio: 'Inicio', membresia: 'Membresía', licencias: 'Mis licencias', licencia: 'Mi licencia',
  instalar: 'Cómo activarlo', descargas: 'Descargas', cuenta: 'Mi cuenta y seguridad',
};
let datos = null;
let licencia = null;
let claveVisible = false;
let desfase = 0; // milisegundos entre el reloj del servidor y el del navegador
const ahoraServidor = () => Date.now() + desfase;

function irA(vista) {
  if (!Object.hasOwn(VISTAS, vista)) vista = 'inicio';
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
  if (!licencia) return;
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

function pintarAlgoTEP() {
  const l = licencia;
  for (const s of document.querySelectorAll('[data-con-algotep]')) s.hidden = !l;
  $('sin-algotep').hidden = Boolean(l);
  if (!l) { $('placa').hidden = true; $('estado').hidden = true; $('aviso-pausa').hidden = true; return; }
  $('placa').hidden = false; $('estado').hidden = false;
  $('hola').textContent = 'Tu licencia de AlgoTEP';
  $('correo-licencia').textContent = l.correo;

  const placa = $('placa');
  placa.className = `plate ${l.plan.toLowerCase()}`;
  placa.textContent = l.planNombre.toUpperCase();
  $('plan-texto').textContent = `${l.planNombre}: hasta ${l.maxCuentas} cuenta${l.maxCuentas === 1 ? '' : 's'} MT5 a la vez`;

  const activa = l.estado === 'ACTIVA';
  const estado = $('estado');
  estado.className = `tag ${activa ? 'ok' : 'warn'}`;
  estado.textContent = activa ? 'Licencia activa' : `Licencia ${ESTADO_LICENCIA[l.estado][1].toLowerCase()}`;
  $('aviso-pausa').hidden = activa;
  $('aviso-pausa-motivo').textContent = l.motivoTexto;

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
  if (r.status === 401) return location.assign('/');
  if (!r.ok) return aviso(r.mensaje);
  aplicar(r);
  aviso(`Cuenta ${pendiente.login} liberada`);
});

$('ver-clave').addEventListener('click', () => { claveVisible = !claveVisible; pintarClave(); });
$('copiar-clave').addEventListener('click', () => licencia && copiar(licencia.clave, 'Clave copiada'));
$('copiar-clave-2').addEventListener('click', () => licencia && copiar(licencia.clave, 'Clave copiada'));
$('copiar-correo').addEventListener('click', () => licencia && copiar(licencia.correo, 'Correo copiado'));
for (const b of document.querySelectorAll('[data-copiar]')) b.addEventListener('click', () => copiar(b.dataset.copiar, 'Dirección copiada'));

async function salir() {
  await api('/api/salir', { metodo: 'POST', body: {} });
  location.assign('/');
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
  if (r.status === 401) return location.assign('/');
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

// ——— Inicio, membresía y licencias ———

const ESTADO_CUENTA = { ACTIVA: ['ok', 'Cuenta activa'], SUSPENDIDA: ['warn', 'Cuenta suspendida'] };
const ESTADO_MEMBRESIA = { ACTIVA: ['ok', 'Activa'], VENCIDA: ['bad', 'Vencida'], PENDIENTE: ['warn', 'Pendiente'], SUSPENDIDA: ['warn', 'Suspendida'] };
const ESTADO_LICENCIA = { ACTIVA: ['ok', 'Activa'], VENCIDA: ['bad', 'Vencida'], SUSPENDIDA: ['warn', 'Suspendida'], REVOCADA: ['off', 'Revocada'] };
const etiqueta = ([clase, texto]) => el('span', { class: `tag ${clase}` }, texto);
const fechaLarga = (s) => (s ? new Date(s * 1000).toLocaleString('es', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—');

function restanteTexto(segundos) {
  if (segundos === null) return 'Sin vencimiento';
  if (segundos <= 0) return 'Terminó';
  const d = Math.floor(segundos / 86400);
  const h = Math.floor((segundos % 86400) / 3600);
  if (d >= 1) return `${d} ${d === 1 ? 'día' : 'días'}${h ? ` y ${h} ${h === 1 ? 'hora' : 'horas'}` : ''}`;
  const m = Math.floor((segundos % 3600) / 60);
  return `${h} h ${m} min`;
}

const segundosRestantes = (m) => (m?.vence ? Math.max(0, Math.floor(m.vence - ahoraServidor() / 1000)) : null);

function avisoCaja(clase, titulo, texto, enlace) {
  return el('div', { class: `notice ${clase}`, role: 'status' },
    el('div', {}, el('b', {}, titulo), ' ', texto, enlace ? [' ', el('a', { href: enlace[1] }, enlace[0])] : null));
}

function pintarAvisos() {
  const { alumno, membresia: m } = datos;
  const lista = [];
  if (alumno.estado === 'SUSPENDIDA') lista.push(avisoCaja('warn', 'Tu cuenta está suspendida.', 'Tus licencias están detenidas hasta que el equipo la reactive.'));
  if (!m) lista.push(avisoCaja('info', 'Todavía no tienes una membresía.', 'Cuando el equipo active tu plan, tus licencias aparecerán aquí solas.', ['Ver planes', '/planes']));
  else if (m.estado === 'VENCIDA') lista.push(avisoCaja('bad', 'Tu membresía venció.', 'Tus licencias se detuvieron y los bots no abren operaciones nuevas. Renueva para recuperarlas.', ['Ver planes', '/planes']));
  else if (m.estado === 'SUSPENDIDA') lista.push(avisoCaja('warn', 'Tu membresía está suspendida.', 'Escríbenos por WhatsApp si crees que es un error.'));
  else if (m.estado === 'PENDIENTE') lista.push(avisoCaja('info', 'Tu membresía todavía no empieza.', `Se activa el ${fechaLarga(m.inicio)}.`));
  else if (m.vence && segundosRestantes(m) < 7 * 86400) lista.push(avisoCaja('warn', 'Tu membresía vence pronto.', `Te quedan ${restanteTexto(segundosRestantes(m))}.`, ['Ver planes', '/planes']));
  $('avisos').replaceChildren(...lista);
  $('avisos').hidden = lista.length === 0;
}

function pintarCuentaAtras() {
  const m = datos?.membresia;
  const seg = segundosRestantes(m);
  const caja = $('cuenta-atras');
  caja.hidden = seg === null;
  $('m-restante').textContent = m ? restanteTexto(seg) : '—';
  if (seg === null) return;
  const partes = { d: Math.floor(seg / 86400), h: Math.floor((seg % 86400) / 3600), m: Math.floor((seg % 3600) / 60), s: seg % 60 };
  for (const [k, v] of Object.entries(partes)) caja.querySelector(`[data-unidad="${k}"]`).textContent = k === 'd' ? String(v) : String(v).padStart(2, '0');
  // Al llegar a cero se piden los datos otra vez: el servidor cambia el estado y detiene las licencias.
  if (seg === 0 && m.estado === 'ACTIVA') cargar();
}

function tarjetaLicencia(l, { completa }) {
  let visible = false;
  const clave = el('span', { class: 'key' }, l.clave ? ocultar(l.clave) : '—');
  const ver = el('button', { class: 'btn btn-sm', type: 'button', 'aria-pressed': 'false', onclick: () => {
    visible = !visible;
    clave.textContent = visible ? l.clave : ocultar(l.clave);
    ver.textContent = visible ? 'Ocultar' : 'Mostrar';
    ver.setAttribute('aria-pressed', String(visible));
  } }, 'Mostrar');
  return el('article', { class: 'lic' },
    el('div', { class: 'lic-top' },
      el('div', {}, el('b', {}, l.botNombre), el('div', { class: 'sub muted' }, `${l.plataforma} · ${l.id}`)),
      etiqueta(ESTADO_LICENCIA[l.estado])),
    completa ? el('dl', { class: 'kv' },
      el('dt', {}, 'Identificador de licencia'), el('dd', { class: 'mono' }, l.id),
      el('dt', {}, 'Membresía asociada'), el('dd', {}, l.plan),
      el('dt', {}, 'Fecha de activación'), el('dd', {}, fechaLarga(l.activada)),
      el('dt', {}, 'Fecha de vencimiento'), el('dd', {}, l.vence ? fechaLarga(l.vence) : 'Sin vencimiento'),
      el('dt', {}, 'Validez'), el('dd', {}, l.valida ? 'Válida' : `No válida. ${l.motivoTexto}`)) : (l.valida ? null : el('p', { class: 'muted' }, l.motivoTexto)),
    completa && l.clave ? el('div', { class: 'keyrow' }, clave, ver, el('button', { class: 'btn btn-gold btn-sm', type: 'button', onclick: () => copiar(l.clave, 'Clave copiada') }, 'Copiar clave')) : null,
  );
}

let planesPublicos = null;
async function pintarPlanActual() {
  const m = datos.membresia;
  if (!m) return $('plan-actual').replaceChildren();
  if (!planesPublicos) {
    try { planesPublicos = (await (await fetch('/api/planes')).json()).planes ?? []; } catch { planesPublicos = []; }
  }
  const plan = planesPublicos.find((p) => p.codigo === m.plan);
  $('plan-actual').replaceChildren(...(plan ? [tarjetaPlan({ ...plan, botonUrl: '/planes', botonTexto: 'Ver todos los planes' })] : []));
}

function pintarInicio() {
  const { alumno: a, membresia: m, licencias } = datos;
  const nombre = a.nombre || a.correo.split('@')[0];
  $('bienvenida').textContent = `Bienvenido, ${nombre.split(' ')[0]}`;
  $('side-nombre').textContent = nombre;
  $('side-correo').textContent = a.correo;
  $('cuenta-correo').textContent = `Entras con ${a.correo}.`;
  $('c-nombre').textContent = nombre;
  $('c-uid').textContent = a.uid;
  $('c-correo').textContent = a.correo;
  $('c-plan').textContent = m ? m.planNombre : 'Sin membresía';
  $('c-estado').replaceChildren(etiqueta(ESTADO_CUENTA[a.estado]));
  $('estado-cuenta').replaceWith(Object.assign(etiqueta(ESTADO_CUENTA[a.estado]), { id: 'estado-cuenta' }));
  const placa = $('placa-inicio');
  placa.hidden = !m;
  if (m) { placa.className = `plate ${m.plan.toLowerCase()}`; placa.textContent = m.planNombre.toUpperCase(); }

  $('m-plan').replaceChildren(...(m ? [m.planNombre, ' ', etiqueta(ESTADO_MEMBRESIA[m.estado])] : ['Sin membresía']));
  $('m-inicio').textContent = m ? fechaLarga(m.inicio) : '—';
  $('m-vence').textContent = m ? (m.vence ? fechaLarga(m.vence) : 'Sin vencimiento') : '—';
  $('tiempo-texto').textContent = !m ? 'Aún no tienes una membresía activa.' : m.vence ? 'Se calcula con la hora oficial del servidor.' : 'Tu membresía no tiene fecha de vencimiento.';
  pintarCuentaAtras();
  pintarAvisos();

  $('resumen-licencias').replaceChildren(...(licencias.length
    ? licencias.map((l) => tarjetaLicencia(l, { completa: false }))
    : [el('div', { class: 'slot empty' }, m ? 'Tu plan todavía no incluye bots.' : 'Las licencias aparecen cuando tengas una membresía.')]));
  $('lista-licencias').replaceChildren(...(licencias.length
    ? licencias.map((l) => tarjetaLicencia(l, { completa: true }))
    : [el('div', { class: 'slot empty' }, 'Todavía no tienes licencias.')]));

  $('detalle-membresia').replaceChildren(...(m ? [
    el('dt', {}, 'Membresía'), el('dd', {}, m.planNombre),
    el('dt', {}, 'Estado'), el('dd', {}, etiqueta(ESTADO_MEMBRESIA[m.estado])),
    el('dt', {}, 'Fecha de activación'), el('dd', {}, fechaLarga(m.inicio)),
    el('dt', {}, 'Fecha de vencimiento'), el('dd', {}, m.vence ? fechaLarga(m.vence) : 'Sin vencimiento'),
    el('dt', {}, 'Duración'), el('dd', {}, m.duracionDias ? duracionTexto(m.duracionDias) : (m.vence ? '—' : 'Sin vencimiento')),
    el('dt', {}, 'Tiempo restante'), el('dd', {}, restanteTexto(segundosRestantes(m))),
  ] : [el('dt', {}, 'Membresía'), el('dd', {}, 'Todavía no tienes una membresía.')]));
  pintarPlanActual();
}

function aplicar(r) {
  datos = r;
  licencia = r.licencia;
  desfase = r.ahora * 1000 - Date.now();
  pintarInicio();
  pintarAlgoTEP();
}

setInterval(() => { if (datos) pintarCuentaAtras(); }, 1000);

let primeraCarga = true;
async function cargar() {
  const r = await api('/api/yo');
  if (r.status === 401) return location.assign('/');
  if (!r.ok) { $('cargando').textContent = r.mensaje; return; }
  $('cargando').hidden = true;
  aplicar(r);
  if (primeraCarga) { primeraCarga = false; irA(location.hash.slice(1)); }
}

// Al volver a la pestaña, refresca la membresía, las licencias y el estado de las cuentas.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && datos) cargar();
});

cargar();
