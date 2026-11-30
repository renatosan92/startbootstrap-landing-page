// Administración: resumen, estudiantes, membresías, licencias, bots, planes, auditoría y roles.
// El servidor decide qué puede hacer cada rol; aquí solo se ocultan los controles que el rol no puede usar.

import { api, aviso, copiar, el, fecha, iniciarTema, mostrarError, ocupado } from './comun.js';

iniciarTema();

const $ = (id) => document.getElementById(id);
const VISTAS = {
  resumen: 'Resumen', alumnos: 'Estudiantes', membresias: 'Membresías', licencias: 'Licencias',
  bots: 'Bots', planes: 'Planes', auditoria: 'Auditoría', roles: 'Roles',
};
const ESTADOS = {
  ACTIVA: 'ok', VENCIDA: 'bad', PENDIENTE: 'warn', SUSPENDIDA: 'warn', DESACTIVADA: 'off', REVOCADA: 'off', ELIMINADA: 'off',
};
const etiqueta = (estado) => el('span', { class: `tag ${ESTADOS[estado] ?? 'off'}` }, estado ? estado.toLowerCase() : 'sin membresía');
const placa = (plan) => (plan ? el('span', { class: `plate ${plan.toLowerCase()}` }, plan) : el('span', { class: 'faint' }, '—'));

let yo = { permisos: [] };
let planes = [];
let bots = [];
const puede = (p) => yo.permisos.includes(p);

// ——— Navegación ———

const CARGAS = {};
function irA(vista) {
  if (!Object.hasOwn(VISTAS, vista) || (vista === 'roles' && !puede('roles'))) vista = 'resumen';
  $('crumb').textContent = VISTAS[vista];
  for (const s of document.querySelectorAll('[data-vista]')) s.hidden = s.dataset.vista !== vista;
  for (const a of document.querySelectorAll('[data-ir]')) {
    const on = a.dataset.ir === vista;
    a.classList.toggle('on', on);
    if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  }
  CARGAS[vista]?.();
}
window.addEventListener('hashchange', () => irA(location.hash.slice(1)));

async function pedir(ruta, body) {
  const r = await api(`/api/admin${ruta}`, body === undefined ? {} : { metodo: 'POST', body });
  if (r.status === 403 && r.codigo === 'ADMIN') $('sin-acceso').hidden = false;
  return r;
}

const aSegundos = (valor) => (valor ? Math.floor(new Date(valor).getTime() / 1000) : null);
const aLocal = (s) => {
  if (!s) return '';
  const d = new Date(s * 1000);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};

const confirmar = (titulo, texto) => new Promise((ok) => {
  const d = $('confirmar');
  $('confirmar-t').textContent = titulo;
  $('confirmar-p').textContent = texto;
  const fin = (si) => { d.close(); ok(si); };
  $('confirmar-si').onclick = () => fin(true);
  $('confirmar-no').onclick = () => fin(false);
  d.showModal();
});

function selectPlanes() {
  for (const s of document.querySelectorAll('[data-planes]')) {
    const primera = { 'sin-plan': ['', 'Sin plan por ahora'], todos: ['', 'Cualquier plan'], elegir: null }[s.dataset.planes];
    const valor = s.value;
    s.replaceChildren(...(primera ? [el('option', { value: primera[0] }, primera[1])] : []), ...planes.map((p) => el('option', { value: p.codigo }, `${p.nombre}${p.publico ? '' : ' (oculto)'}`)));
    if (valor) s.value = valor;
  }
  for (const s of document.querySelectorAll('[data-bots]')) {
    const valor = s.value;
    s.replaceChildren(el('option', { value: '' }, 'Cualquier bot'), ...bots.map((b) => el('option', { value: b.codigo }, b.nombre)));
    if (valor) s.value = valor;
  }
}

async function cargarCatalogo() {
  const [p, b] = await Promise.all([pedir('/planes'), pedir('/bots')]);
  if (p.ok) planes = p.planes;
  if (b.ok) bots = b.bots;
  selectPlanes();
}

// ——— Resumen ———

CARGAS.resumen = async () => {
  const r = await pedir('/estadisticas');
  if (!r.ok) return;
  $('resumen-hora').textContent = `Datos del ${fecha(r.ahora)}.`;
  const stat = (n, texto) => el('div', { class: 'stat' }, el('b', {}, String(n)), el('span', {}, texto));
  $('estadisticas').replaceChildren(
    stat(r.totalAlumnos, 'Estudiantes registrados'),
    ...r.planes.filter((p) => p.codigo !== 'INTERNO').map((p) => stat(r.membresiasActivas[p.codigo] ?? 0, `Membresías ${p.nombre} activas`)),
    stat(r.membresiasVencidas, 'Membresías vencidas'),
    stat(r.licenciasActivas, 'Licencias de bots activas'),
    stat(r.licenciasSuspendidas, 'Licencias suspendidas'),
  );
  $('recientes').replaceChildren(...r.recientes.map((a) => el('tr', { onclick: () => abrirAlumno(a.id) },
    el('td', {}, el('b', {}, a.nombre || a.correo), el('div', { class: 'faint' }, a.correo)),
    el('td', { class: 'mono' }, a.uid), el('td', {}, placa(a.plan)), el('td', {}, etiqueta(a.estado)), el('td', {}, fecha(a.creado)))));
};
$('sincronizar').addEventListener('click', async (e) => {
  const b = e.currentTarget;
  ocupado(b, true, 'Revisando…');
  const r = await pedir('/sincronizar', {});
  ocupado(b, false);
  aviso(r.ok ? `Revisadas ${r.revisadas} membresías` : r.mensaje);
  CARGAS.resumen();
});

// ——— Estudiantes ———

let temporizador;
CARGAS.alumnos = async () => {
  const f = new FormData($('filtro-alumnos'));
  const r = await pedir(`/alumnos?${new URLSearchParams(f)}`);
  if (!r.ok) return;
  $('total').textContent = `${r.alumnos.length} ${r.alumnos.length === 1 ? 'estudiante' : 'estudiantes'}${r.alumnos.length === 300 ? ' (primeros 300)' : ''}`;
  $('filas').replaceChildren(...r.alumnos.map((a) => el('tr', { onclick: () => abrirAlumno(a.id) },
    el('td', {}, el('b', {}, a.nombre || '—'), el('div', { class: 'faint' }, a.correo)),
    el('td', { class: 'mono' }, a.uid),
    el('td', {}, puede('membresias') ? selectorPlan(a) : placa(a.plan)),
    el('td', {}, a.plan ? etiqueta(a.membresia) : etiqueta(null)),
    el('td', {}, tiempoRestante(a.vence, a.plan, r.ahora)),
    el('td', {}, a.licencia_id ? [el('div', { class: 'mono' }, a.licencia_id), el('div', { class: 'faint' }, `${a.licencia_bot} · ${a.licencia_estado.toLowerCase()}`)] : el('span', { class: 'faint' }, 'Sin licencia')),
    el('td', {}, etiqueta(a.estado), a.verificado ? null : el('span', { class: 'tag plain warn' }, a.codigo_alta ? `código ${a.codigo_alta}` : 'sin verificar')))));
};

function tiempoRestante(vence, plan, t) {
  if (!plan) return '—';
  if (!vence) return 'No vence';
  const s = vence - t;
  if (s <= 0) return el('span', { class: 'bad-text' }, `Venció el ${fecha(vence)}`);
  const d = Math.floor(s / 86400);
  return [el('b', {}, d >= 1 ? `${d} ${d === 1 ? 'día' : 'días'}` : `${Math.max(1, Math.floor(s / 3600))} h`), el('div', { class: 'faint' }, `hasta el ${fecha(vence)}`)];
}

// Cambia ELITE ↔ GOAT desde la lista; las fechas se conservan y el cambio queda en la auditoría.
function selectorPlan(a) {
  const s = el('select', { class: 'input input-sm', 'aria-label': `Plan de ${a.nombre || a.correo}`, onclick: (e) => e.stopPropagation() },
    ...(a.plan ? [] : [el('option', { value: '' }, 'Sin plan')]),
    ...planes.filter((p) => p.publico || p.codigo === a.plan).map((p) => el('option', { value: p.codigo }, p.nombre)));
  s.value = a.plan ?? '';
  s.addEventListener('change', async () => {
    const nuevo = s.value;
    if (!nuevo || nuevo === a.plan) return;
    if (!(await confirmar(`¿Pasar a ${nuevo}?`, `${a.nombre || a.correo} pasa de ${a.plan || 'sin plan'} a ${nuevo}. Sus licencias se ajustan al plan nuevo y el cambio queda en la auditoría.`))) { s.value = a.plan ?? ''; return; }
    s.disabled = true;
    const r = await pedir(`/alumnos/${a.id}/plan`, { plan: nuevo });
    s.disabled = false;
    if (!r.ok) { s.value = a.plan ?? ''; return aviso(r.mensaje); }
    aviso(`${a.nombre || a.correo} ahora es ${nuevo}`);
    CARGAS.alumnos();
  });
  return s;
}
$('filtro-alumnos').addEventListener('input', () => { clearTimeout(temporizador); temporizador = setTimeout(CARGAS.alumnos, 250); });
$('filtro-alumnos').addEventListener('submit', (e) => e.preventDefault());

function mostrarCodigos(resultados) {
  const ok = resultados.filter((r) => r.ok);
  const lineas = resultados.map((r) => (r.ok ? `${r.correo}  ${r.codigo}` : `${r.correo || '(vacío)'}  ✗ ${r.mensaje}`));
  $('codigos').replaceChildren(...lineas.map((l) => el('div', {}, l)));
  $('resultado-lote').hidden = false;
  $('copiar-codigos').onclick = () => copiar(ok.map((r) => `${r.correo}\t${r.codigo}`).join('\n'), 'Códigos copiados');
}

$('form-alta').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.currentTarget;
  const boton = f.querySelector('[type=submit]');
  ocupado(boton, true, 'Creando…');
  const r = await pedir('/alumnos', { correo: f.correo.value, nombre: f.nombre.value, plan: f.plan.value, duracionDias: f.dias.value ? Number(f.dias.value) : undefined });
  ocupado(boton, false);
  if (!r.ok) return mostrarError($('error-alta'), r.mensaje);
  mostrarError($('error-alta'), '');
  f.reset();
  mostrarCodigos([r]);
  CARGAS.alumnos();
});

$('form-lote').addEventListener('submit', async (e) => {
  e.preventDefault();
  const boton = e.currentTarget.querySelector('[type=submit]');
  ocupado(boton, true, 'Dando de alta…');
  const r = await pedir('/alumnos/lote', { texto: $('lote').value });
  ocupado(boton, false);
  if (!r.ok) return aviso(r.mensaje);
  mostrarCodigos(r.resultados);
  CARGAS.alumnos();
});

// ——— Ficha del estudiante ———

let actual = null;

function accion(texto, ruta, { permiso = 'alumnos', peligro = false, pregunta } = {}) {
  if (!puede(permiso)) return null;
  return el('button', { class: `btn btn-sm${peligro ? ' btn-bad' : ''}`, type: 'button', onclick: async (e) => {
    if (pregunta && !(await confirmar(texto, pregunta))) return;
    const b = e.currentTarget;
    ocupado(b, true, '…');
    const r = await pedir(`/alumnos/${actual.alumno.id}${ruta}`, {});
    ocupado(b, false);
    if (!r.ok) return mostrarError($('d-error'), r.mensaje);
    if (ruta === '/eliminar') { $('detalle').close(); aviso('Cuenta eliminada'); return CARGAS.alumnos(); }
    if (r.codigo && ruta === '/nuevo-codigo') return mostrarCodigoNuevo(r.codigo);
    pintarAlumno(r);
  } }, texto);
}

function mostrarCodigoNuevo(codigo) {
  const p = $('d-codigo');
  p.textContent = `Código de alta nuevo: ${codigo}. Envíalo al estudiante con el enlace tradingenpaz.com/crear-cuenta.`;
  p.hidden = false;
}

function tarjetaLicenciaAdmin(l) {
  const acciones = [];
  if (puede('licencias') && l.estado !== 'REVOCADA') {
    if (l.motivo === 'ADMIN') acciones.push(['Reactivar', 'reactivar']);
    else acciones.push(['Suspender', 'suspender']);
    acciones.push(['Revocar', 'revocar']);
  }
  return el('article', { class: 'slot' },
    el('div', {},
      el('b', {}, `${l.botNombre} · ${l.id}`),
      el('div', { class: 'sub' }, `${l.plan} · activada ${fecha(l.activada)} · vence ${l.vence ? fecha(l.vence) : 'nunca'}`),
      l.clave ? el('div', { class: 'sub mono' }, l.clave) : null,
      el('div', { class: 'tags' }, etiqueta(l.estado), l.motivo ? el('span', { class: 'tag plain off' }, l.motivo) : null)),
    el('div', { class: 'row-actions' },
      el('button', { class: 'btn btn-sm', type: 'button', onclick: () => verHistorial(l.id) }, 'Historial'),
      ...acciones.map(([texto, que]) => el('button', { class: `btn btn-sm${que === 'revocar' ? ' btn-bad' : ''}`, type: 'button', onclick: async () => {
        if (que === 'revocar' && !(await confirmar('¿Revocar esta licencia?', 'La clave deja de funcionar para siempre. Si el plan incluye el bot, se genera otra licencia con una clave nueva.'))) return;
        const r = await pedir(`/licencias/${l.id}/${que}`, {});
        if (!r.ok) return mostrarError($('d-error'), r.mensaje);
        pintarAlumno(r);
      } }, texto))));
}

function pintarAlumno(r) {
  actual = r;
  const { alumno: a, membresia: m } = r;
  mostrarError($('d-error'), '');
  $('d-titulo').textContent = a.nombre || a.correo;
  $('d-sub').textContent = `${a.correo} · ${a.uid}`;
  $('d-datos').replaceChildren(
    el('dt', {}, 'Estado de la cuenta'), el('dd', {}, etiqueta(a.estado)),
    el('dt', {}, 'Correo verificado'), el('dd', {}, a.verificado ? fecha(a.verificado) : 'No'),
    el('dt', {}, 'Contraseña'), el('dd', {}, a.registrado ? 'Creada' : a.codigoAlta ? `Pendiente · código ${a.codigoAlta}` : 'Pendiente'),
    el('dt', {}, 'Alta'), el('dd', {}, fecha(a.creado)),
  );
  $('d-acciones').replaceChildren(...[
    a.verificado ? null : accion('Marcar correo verificado', '/verificar'),
    a.estado === 'ACTIVA' ? accion('Suspender cuenta', '/suspender', { pregunta: 'Sus licencias se suspenden y los bots dejan de abrir operaciones.' }) : accion('Activar cuenta', '/activar'),
    a.estado === 'DESACTIVADA' ? null : accion('Desactivar cuenta', '/desactivar', { pregunta: 'No podrá entrar al panel y sus licencias se suspenden.' }),
    accion('Código de alta nuevo', '/nuevo-codigo', { pregunta: 'Se borra su contraseña y recibe un código para crearla otra vez.' }),
    accion('Eliminar cuenta', '/eliminar', { permiso: 'eliminar', peligro: true, pregunta: 'Se borran su nombre, correo y contraseña, y se revocan sus licencias. Se conserva el historial. No se puede deshacer.' }),
  ].filter(Boolean));
  $('d-nombre').value = a.nombre;
  $('d-correo').value = a.correo;

  $('d-membresia').replaceChildren(...(m ? [
    el('dt', {}, 'Plan'), el('dd', {}, placa(m.plan)),
    el('dt', {}, 'Estado'), el('dd', {}, etiqueta(m.estado)),
    el('dt', {}, 'Activación'), el('dd', {}, fecha(m.inicio)),
    el('dt', {}, 'Vencimiento'), el('dd', {}, m.vence ? fecha(m.vence) : 'Sin vencimiento'),
  ] : [el('dt', {}, 'Plan'), el('dd', {}, 'Sin membresía')]));
  $('d-plan').value = m?.plan ?? planes.find((p) => p.publico)?.codigo ?? '';
  $('d-inicio').value = aLocal(m?.inicio ?? Math.floor(Date.now() / 1000));
  $('d-vence').value = aLocal(m?.vence);
  $('d-dias').value = '';

  $('d-licencias').replaceChildren(...(r.licencias.length ? r.licencias.map(tarjetaLicenciaAdmin) : [el('div', { class: 'slot empty' }, 'Sin licencias. Se generan al asignar un plan.')]));
  $('d-cuentas').replaceChildren(...(r.cuentas.length ? r.cuentas.map((c) => el('article', { class: 'slot' },
    el('div', {}, el('b', {}, c.login), el('div', { class: 'sub' }, [c.broker, c.servidor, c.tipo].filter(Boolean).join(' · ')),
      el('div', { class: 'tags' }, el('span', { class: `tag ${c.conectada ? 'ok' : 'off'}` }, c.conectada ? 'Conectada' : `Última ${fecha(c.ultima)}`))),
    puede('licencias') ? el('button', { class: 'btn btn-sm', type: 'button', onclick: async () => {
      const x = await pedir(`/alumnos/${a.id}/liberar-cuenta`, { cuenta: c.id });
      if (!x.ok) return mostrarError($('d-error'), x.mensaje);
      pintarAlumno(x);
    } }, 'Liberar') : null)) : [el('div', { class: 'slot empty' }, 'Sin cuentas MT5 en uso.')]));
  $('d-eventos').replaceChildren(...r.eventos.map((e) => el('div', {}, `${fecha(e.fecha)}  ${e.tipo}${e.detalle ? `  ${e.detalle}` : ''}${e.actor ? `  · ${e.actor}` : ''}`)));
  aplicarPermisos($('detalle'));
  if (!m) $('d-extender').hidden = true;
}

async function abrirAlumno(id) {
  const r = await pedir(`/alumnos/${id}`);
  if (!r.ok) return aviso(r.mensaje);
  $('d-codigo').hidden = true;
  pintarAlumno(r);
  if (!$('detalle').open) $('detalle').showModal();
}

$('d-cerrar').addEventListener('click', () => { $('detalle').close(); CARGAS.alumnos(); });

$('d-editar').addEventListener('submit', async (e) => {
  e.preventDefault();
  const r = await pedir(`/alumnos/${actual.alumno.id}/editar`, { nombre: $('d-nombre').value, correo: $('d-correo').value });
  if (!r.ok) return mostrarError($('d-error'), r.mensaje);
  pintarAlumno(r);
  aviso('Datos guardados');
});

$('d-asignar').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.currentTarget;
  const body = { plan: f.plan.value, inicio: aSegundos(f.inicio.value) ?? undefined };
  if (f.vence.value) body.vence = aSegundos(f.vence.value);
  if (f.dias.value) body.duracionDias = Number(f.dias.value);
  const r = await pedir(`/alumnos/${actual.alumno.id}/membresia`, body);
  if (!r.ok) return mostrarError($('d-error'), r.mensaje);
  pintarAlumno(r);
  aviso('Membresía asignada y licencias sincronizadas');
});

$('d-extender').addEventListener('submit', async (e) => {
  e.preventDefault();
  const r = await pedir(`/alumnos/${actual.alumno.id}/membresia/extender`, { dias: Number($('d-extra').value) });
  if (!r.ok) return mostrarError($('d-error'), r.mensaje);
  pintarAlumno(r);
  aviso('Membresía extendida');
});

for (const b of document.querySelectorAll('[data-membresia]')) {
  b.addEventListener('click', async () => {
    const r = await pedir(`/alumnos/${actual.alumno.id}/membresia/${b.dataset.membresia}`, {});
    if (!r.ok) return mostrarError($('d-error'), r.mensaje);
    pintarAlumno(r);
  });
}

$('d-generar').addEventListener('click', async () => {
  const r = await pedir(`/alumnos/${actual.alumno.id}/licencias/generar`, {});
  if (!r.ok) return mostrarError($('d-error'), r.mensaje);
  pintarAlumno(r);
  aviso('Licencias al día');
});

async function verHistorial(id) {
  const r = await pedir(`/licencias/${id}/historial`);
  if (!r.ok) return aviso(r.mensaje);
  $('h-titulo').textContent = `Historial de ${id}`;
  $('h-eventos').replaceChildren(...(r.eventos.length ? r.eventos.map((e) => el('div', {}, `${fecha(e.fecha)}  ${e.tipo}${e.detalle ? `  ${e.detalle}` : ''}  · ${e.actor}`)) : [el('div', {}, 'Sin eventos.')]));
  $('historial').showModal();
}
$('h-cerrar').addEventListener('click', () => $('historial').close());

// ——— Membresías y licencias ———

CARGAS.membresias = async () => {
  const r = await pedir(`/membresias?estado=${$('m-estado').value}`);
  if (!r.ok) return;
  $('filas-membresias').replaceChildren(...(r.membresias.length ? r.membresias.map((m) => el('tr', { onclick: () => abrirAlumno(m.alumno_id) },
    el('td', {}, el('b', {}, m.nombre || m.correo), el('div', { class: 'faint' }, m.correo)),
    el('td', { class: 'mono' }, m.uid), el('td', {}, placa(m.plan)), el('td', {}, fecha(m.inicio)), el('td', {}, m.vence ? fecha(m.vence) : 'No vence'))) : [el('tr', {}, el('td', { colspan: '5', class: 'faint' }, 'Ninguna.'))]));
};
$('m-estado').addEventListener('change', CARGAS.membresias);

CARGAS.licencias = async () => {
  const r = await pedir(`/licencias?${new URLSearchParams(new FormData($('filtro-licencias')))}`);
  if (!r.ok) return;
  $('filas-licencias').replaceChildren(...(r.licencias.length ? r.licencias.map((l) => el('tr', { onclick: () => abrirAlumno(l.alumno_id) },
    el('td', { class: 'mono' }, l.id), el('td', {}, l.bot_nombre),
    el('td', {}, el('b', {}, l.nombre || l.correo), el('div', { class: 'faint' }, l.correo)),
    el('td', {}, placa(l.plan)), el('td', {}, etiqueta(l.estado), l.motivo ? el('div', { class: 'faint' }, l.motivo) : null),
    el('td', {}, l.vence ? fecha(l.vence) : 'No vence'))) : [el('tr', {}, el('td', { colspan: '6', class: 'faint' }, 'Ninguna.'))]));
};
$('filtro-licencias').addEventListener('input', () => { clearTimeout(temporizador); temporizador = setTimeout(CARGAS.licencias, 250); });
$('filtro-licencias').addEventListener('submit', (e) => e.preventDefault());

// ——— Bots ———

function chipsPlanes(contenedor, elegidos) {
  contenedor.replaceChildren(...planes.map((p) => el('label', {}, el('input', { type: 'checkbox', value: p.codigo, ...(elegidos.includes(p.codigo) ? { checked: true } : {}) }), p.nombre)));
}

function editarBot(b) {
  const f = $('form-bot');
  f.id.value = b?.id ?? '';
  f.codigo.value = b?.codigo ?? '';
  f.codigo.disabled = Boolean(b);
  f.nombre.value = b?.nombre ?? '';
  f.plataforma.value = b?.plataforma ?? 'MT5';
  f.descripcion.value = b?.descripcion ?? '';
  f.activo.checked = b ? b.activo : true;
  chipsPlanes($('b-planes'), b?.planes ?? []);
  $('bot-modo').textContent = b ? `Editando ${b.nombre}.` : 'Uno nuevo. Para editar, elige uno de la lista.';
}

CARGAS.bots = async () => {
  await cargarCatalogo();
  $('lista-bots').replaceChildren(...bots.map((b) => el('article', { class: 'slot' },
    el('div', {}, el('b', {}, `${b.nombre} · ${b.codigo}`), el('div', { class: 'sub' }, `${b.plataforma} · ${b.descripcion || 'sin descripción'}`),
      el('div', { class: 'tags' }, el('span', { class: `tag ${b.activo ? 'ok' : 'off'}` }, b.activo ? 'Disponible' : 'No disponible'),
        el('span', { class: 'tag plain off' }, `Planes: ${b.planes.join(', ') || 'ninguno'}`), el('span', { class: 'tag plain off' }, `${b.activas} licencias activas`))),
    puede('bots') ? el('button', { class: 'btn btn-sm', type: 'button', onclick: () => editarBot(b) }, 'Editar') : null)));
  if (!$('form-bot').id.value) editarBot(null);
};

$('form-bot').addEventListener('reset', (e) => { e.preventDefault(); editarBot(null); });
$('form-bot').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.currentTarget;
  const body = {
    codigo: f.codigo.value, nombre: f.nombre.value, plataforma: f.plataforma.value, descripcion: f.descripcion.value,
    activo: f.activo.checked, planes: [...$('b-planes').querySelectorAll('input:checked')].map((i) => i.value),
  };
  const r = await pedir(f.id.value ? `/bots/${f.id.value}` : '/bots', body);
  if (!r.ok) return mostrarError($('error-bot'), r.mensaje);
  mostrarError($('error-bot'), '');
  aviso('Bot guardado y licencias sincronizadas');
  f.id.value = '';
  CARGAS.bots();
});

// ——— Planes ———

const lineas = (texto) => texto.split('\n').map((l) => l.trim()).filter(Boolean);

function formularioPlan(p) {
  const nuevo = !p;
  p ??= { codigo: '', nombre: '', descripcion: '', precio: null, moneda: 'USD', modalidad: '', duracionDias: null, beneficios: [], caracteristicas: [], limitaciones: [], maxCuentas: 1, botonTexto: 'Quiero este plan', botonUrl: '', destacado: false, publico: true, orden: planes.length + 1, bots: [] };
  const campo = (etiquetaTexto, nombre, valor, props = {}) => el('div', { class: 'field' }, el('label', {}, etiquetaTexto, el('input', { class: 'input', name: nombre, value: valor ?? '', ...props })));
  const area = (etiquetaTexto, nombre, valores) => {
    const t = el('textarea', { class: 'input', name: nombre });
    t.value = valores.join('\n');
    return el('div', { class: 'field list-lines' }, el('label', {}, etiquetaTexto, ' (una por línea)'), t);
  };
  const chips = el('div', { class: 'chips' }, ...bots.map((b) => el('label', {}, el('input', { type: 'checkbox', value: b.id, ...(p.bots.some((x) => x.id === b.id) ? { checked: true } : {}) }), b.nombre)));
  const error = el('p', { class: 'alert bad', role: 'alert', hidden: true });
  const editable = puede('planes');
  const form = el('form', { class: 'box c6 form-grid', novalidate: true },
    el('header', {}, el('div', {}, el('h2', {}, nuevo ? 'Plan nuevo' : p.nombre), el('p', {}, nuevo ? 'Rellena y guarda.' : `${p.codigo}${p.publico ? '' : ' · oculto en la web'}`)), nuevo ? null : el('span', { class: `plate ${p.codigo.toLowerCase()}` }, p.codigo)),
    nuevo ? campo('Código (mayúsculas)', 'codigo', '', { maxlength: '20' }) : null,
    campo('Nombre', 'nombre', p.nombre, { maxlength: '40' }),
    campo('Descripción', 'descripcion', p.descripcion, { maxlength: '400' }),
    el('div', { class: 'grid' },
      el('div', { class: 'c6' }, campo('Precio (vacío = sin precio)', 'precio', p.precio, { type: 'number', min: '0', step: '0.01' })),
      el('div', { class: 'c6' }, campo('Moneda', 'moneda', p.moneda, { maxlength: '3' })),
      el('div', { class: 'c6' }, campo('Modalidad', 'modalidad', p.modalidad, { maxlength: '40', placeholder: 'Pago único, mensual…' })),
      el('div', { class: 'c6' }, campo('Duración en días (vacío = no vence)', 'duracionDias', p.duracionDias, { type: 'number', min: '1' })),
      el('div', { class: 'c6' }, campo('Cuentas MT5 a la vez', 'maxCuentas', p.maxCuentas, { type: 'number', min: '1', max: '100' })),
      el('div', { class: 'c6' }, campo('Orden', 'orden', p.orden, { type: 'number' }))),
    area('Beneficios', 'beneficios', p.beneficios),
    area('Características', 'caracteristicas', p.caracteristicas),
    area('Limitaciones', 'limitaciones', p.limitaciones),
    campo('Texto del botón', 'botonTexto', p.botonTexto, { maxlength: '40' }),
    campo('Enlace del botón (https://… o /ruta)', 'botonUrl', p.botonUrl),
    el('div', { class: 'field' }, el('span', { class: 'label' }, 'Bots incluidos'), chips),
    el('div', { class: 'row-actions' },
      el('label', { class: 'check' }, el('input', { type: 'checkbox', name: 'destacado', ...(p.destacado ? { checked: true } : {}) }), 'Destacado'),
      el('label', { class: 'check' }, el('input', { type: 'checkbox', name: 'publico', ...(p.publico ? { checked: true } : {}) }), 'Visible en la web')),
    error,
    editable ? el('button', { class: 'btn btn-gold', type: 'submit' }, nuevo ? 'Crear plan' : 'Guardar plan') : null,
  );
  if (!editable) for (const i of form.querySelectorAll('input, textarea')) i.disabled = true;
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const v = (n) => form.elements[n].value;
    const body = {
      codigo: nuevo ? v('codigo') : p.codigo, nombre: v('nombre'), descripcion: v('descripcion'),
      precio: v('precio') === '' ? null : Number(v('precio')), moneda: v('moneda'), modalidad: v('modalidad'),
      duracionDias: v('duracionDias') === '' ? null : Number(v('duracionDias')), maxCuentas: Number(v('maxCuentas')), orden: Number(v('orden')),
      beneficios: lineas(v('beneficios')), caracteristicas: lineas(v('caracteristicas')), limitaciones: lineas(v('limitaciones')),
      botonTexto: v('botonTexto'), botonUrl: v('botonUrl'), destacado: form.elements.destacado.checked, publico: form.elements.publico.checked,
      bots: [...chips.querySelectorAll('input:checked')].map((i) => Number(i.value)),
    };
    const r = await pedir(nuevo ? '/planes' : `/planes/${p.codigo}`, body);
    if (!r.ok) return mostrarError(error, r.mensaje);
    planes = r.planes;
    selectPlanes();
    aviso('Plan guardado');
    pintarPlanes();
  });
  return form;
}

function pintarPlanes(conNuevo = false) {
  $('lista-planes').replaceChildren(...(conNuevo ? [formularioPlan(null)] : []), ...planes.map((p) => formularioPlan(p)));
}
CARGAS.planes = async () => { await cargarCatalogo(); pintarPlanes(); };
$('plan-nuevo').addEventListener('click', () => pintarPlanes(true));

// ——— Auditoría y roles ———

CARGAS.auditoria = async () => {
  const r = await pedir(`/auditoria?${new URLSearchParams(new FormData($('filtro-auditoria')))}`);
  if (!r.ok) return;
  $('filas-auditoria').replaceChildren(...r.eventos.map((e) => el('tr', e.alumno_id ? { onclick: () => abrirAlumno(e.alumno_id) } : {},
    el('td', {}, fecha(e.fecha)), el('td', { class: 'mono' }, e.tipo), el('td', { class: 'wrap' }, e.detalle),
    el('td', {}, e.correo ?? '—'), el('td', {}, e.actor), el('td', { class: 'mono' }, e.objeto))));
};
$('filtro-auditoria').addEventListener('input', () => { clearTimeout(temporizador); temporizador = setTimeout(CARGAS.auditoria, 250); });
$('filtro-auditoria').addEventListener('submit', (e) => e.preventDefault());

function pintarRoles(r) {
  $('solo-principales').hidden = !r.soloPrincipales;
  $('form-rol').querySelector('[type=submit]').disabled = Boolean(r.soloPrincipales);
  $('lista-roles').replaceChildren(
    ...r.principales.map((c) => el('article', { class: 'slot' }, el('div', {}, el('b', {}, c), el('div', { class: 'tags' }, el('span', { class: 'tag ok' }, 'ADMIN'), el('span', { class: 'tag plain off' }, 'ADMIN_EMAILS'))))),
    ...r.roles.map((x) => el('article', { class: 'slot' },
      el('div', {}, el('b', {}, x.correo), el('div', { class: 'sub' }, `Dado por ${x.por || '—'} el ${fecha(x.creado)}`), el('div', { class: 'tags' }, el('span', { class: 'tag ok' }, x.rol))),
      el('button', { class: 'btn btn-sm btn-bad', type: 'button', onclick: async () => {
        if (!(await confirmar('¿Quitar el acceso?', `${x.correo} dejará de poder entrar a la administración.`))) return;
        const y = await pedir('/roles/eliminar', { correo: x.correo });
        if (y.ok) pintarRoles(y);
      } }, 'Quitar'))),
  );
}
CARGAS.roles = async () => { const r = await pedir('/roles'); if (r.ok) pintarRoles(r); };
$('form-rol').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.currentTarget;
  const r = await pedir('/roles', { correo: f.correo.value, rol: f.rol.value });
  if (!r.ok) return mostrarError($('error-rol'), r.mensaje);
  mostrarError($('error-rol'), '');
  f.reset();
  pintarRoles(r);
});

// ——— Inicio ———

function aplicarPermisos(raiz = document) {
  for (const e of raiz.querySelectorAll('[data-permiso]')) e.hidden = !puede(e.dataset.permiso);
}

(async () => {
  const r = await pedir('/yo');
  if (!r.ok) { $('sin-acceso').hidden = false; return; }
  yo = r;
  $('yo-correo').textContent = r.correo;
  $('yo-rol').textContent = `Rol: ${r.rol}`;
  aplicarPermisos();
  await cargarCatalogo();
  irA(location.hash.slice(1));
})();
