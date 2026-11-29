// Administración: altas, búsqueda y acciones sobre cada licencia.

import { api, aviso, copiar, el, fecha, haceCuanto, iniciarTema, mostrarError, ocupado } from './comun.js';

iniciarTema();

const $ = (id) => document.getElementById(id);
const ESTADO = { activa: ['ok', 'Activa'], pausada: ['warn', 'Pausada'] };
let codigosTexto = '';

function sinAcceso(r) {
  if (r.status === 403) { $('sin-acceso').hidden = false; return true; }
  return false;
}

async function cargarLista() {
  const q = $('buscar').value.trim();
  const r = await api(`/api/admin/alumnos?q=${encodeURIComponent(q)}`);
  if (sinAcceso(r)) return;
  if (!r.ok) return aviso(r.mensaje);
  $('total').textContent = `${r.alumnos.length} alumno${r.alumnos.length === 1 ? '' : 's'}${q ? ' encontrados' : ''}`;
  $('filas').replaceChildren(...r.alumnos.map((a) => {
    const [clase, texto] = ESTADO[a.estado];
    return el('tr', { tabindex: '0', onclick: () => abrir(a.id), onkeydown: (e) => { if (e.key === 'Enter') abrir(a.id); } },
      el('td', {}, el('b', {}, a.nombre || '—'), el('div', { class: 'faint' }, a.correo)),
      el('td', {}, el('span', { class: `plate ${a.plan.toLowerCase()}` }, a.plan)),
      el('td', {}, el('span', { class: `tag ${clase}` }, texto)),
      el('td', { class: 'mono' }, `${a.cuentas} / ${a.max}`),
      el('td', {}, a.registrado ? 'Creada' : el('span', { class: 'mono' }, `Código ${a.codigo_alta}`)),
    );
  }));
}

let espera;
$('buscar').addEventListener('input', () => { clearTimeout(espera); espera = setTimeout(cargarLista, 250); });

$('form-alta').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.currentTarget;
  const boton = f.querySelector('[type=submit]');
  ocupado(boton, true, 'Guardando…');
  const r = await api('/api/admin/alumnos', { metodo: 'POST', body: { correo: f.correo.value, nombre: f.nombre.value, plan: f.plan.value } });
  ocupado(boton, false);
  if (sinAcceso(r)) return;
  if (!r.ok) return mostrarError($('error-alta'), r.mensaje);
  mostrarError($('error-alta'), '');
  f.reset();
  mostrarCodigos([r]);
  cargarLista();
});

$('form-lote').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.currentTarget;
  const boton = f.querySelector('[type=submit]');
  ocupado(boton, true, 'Dando de alta…');
  const r = await api('/api/admin/alumnos/lote', { metodo: 'POST', body: { texto: f.texto.value } });
  ocupado(boton, false);
  if (sinAcceso(r)) return;
  if (!r.ok) return aviso(r.mensaje);
  mostrarCodigos(r.resultados);
  if (r.resultados.every((x) => x.ok)) f.reset();
  cargarLista();
});

function mostrarCodigos(lista) {
  const ok = lista.filter((x) => x.ok);
  codigosTexto = ok.map((x) => `${x.correo}\t${x.codigo}`).join('\n');
  $('codigos').replaceChildren(...lista.map((x) => el('div', { class: x.ok ? '' : 'faint' },
    x.ok ? `${x.correo} · ${x.plan} · código ${x.codigo}` : `${x.correo || '(vacío)'}: ${x.mensaje}`)));
  $('resultado-lote').hidden = false;
}
$('copiar-codigos').addEventListener('click', () => copiar(codigosTexto, 'Códigos copiados'));

// Detalle de un alumno
const dialogo = $('detalle');
$('d-cerrar').addEventListener('click', () => dialogo.close());
let actual = null;

async function abrir(id) {
  const r = await api(`/api/admin/alumnos/${id}`);
  if (sinAcceso(r) || !r.ok) return aviso(r.mensaje);
  pintarDetalle(r);
  $('d-codigo').hidden = true;
  if (!dialogo.open) dialogo.showModal();
}

function pintarDetalle({ alumno: a, eventos }) {
  actual = a;
  $('d-titulo').textContent = a.nombre || a.correo;
  $('d-sub').textContent = a.correo;
  const [clase, texto] = ESTADO[a.estado];
  $('d-datos').replaceChildren(
    el('dt', {}, 'Plan'), el('dd', {}, el('span', { class: `plate ${a.plan.toLowerCase()}` }, a.plan), ` hasta ${a.maxCuentas} cuenta${a.maxCuentas === 1 ? '' : 's'}`),
    el('dt', {}, 'Estado'), el('dd', {}, el('span', { class: `tag ${clase}` }, texto)),
    el('dt', {}, 'Clave'), el('dd', { class: 'mono' }, a.clave),
    el('dt', {}, 'Contraseña'), el('dd', {}, a.registrado ? 'Creada' : `Pendiente (código ${a.codigoAlta})`),
    el('dt', {}, 'Cambios de cuenta'), el('dd', {}, `${a.cambiosRestantes} de ${a.cambiosPorMes} disponibles este mes`),
  );

  const accion = (texto, ruta, confirmar, extra = {}) => el('button', {
    class: `btn btn-sm${extra.peligro ? ' btn-bad' : ''}`, type: 'button',
    onclick: async (e) => {
      if (confirmar && !window.confirm(confirmar)) return;
      const boton = e.currentTarget;   // después del await, e.currentTarget ya es null
      ocupado(boton, true, '…');
      const r = await api(`/api/admin/alumnos/${a.id}/${ruta}`, { metodo: 'POST', body: extra.body ?? {} });
      ocupado(boton, false);
      if (!r.ok) return aviso(r.mensaje);
      if (r.codigo) {
        const res = await api(`/api/admin/alumnos/${a.id}`);
        if (res.ok) pintarDetalle(res);
        $('d-codigo').textContent = `Nuevo código de alta: ${r.codigo}. Envíaselo al alumno para que cree su contraseña en tradingenpaz.com/crear-cuenta.`;
        $('d-codigo').hidden = false;
      } else {
        pintarDetalle(r);
        aviso('Hecho');
      }
      cargarLista();
    },
  }, texto);

  const otroPlan = a.plan === 'GOAT' ? 'ELITE' : 'GOAT';
  $('d-acciones').replaceChildren(
    a.estado === 'activa'
      ? accion('Pausar licencia', 'pausar', `¿Pausar la licencia de ${a.correo}? AlgoTEP dejará de abrir operaciones en sus cuentas.`, { peligro: true })
      : accion('Reactivar licencia', 'reactivar'),
    accion(`Cambiar a ${otroPlan}`, 'plan', `¿Cambiar el plan de ${a.correo} a ${otroPlan}?`, { body: { plan: otroPlan } }),
    accion('Contraseña olvidada: nuevo código', 'nuevo-codigo', `Se borrará la contraseña de ${a.correo} y recibirá un código nuevo. ¿Seguir?`),
    accion('Cambiar clave de licencia', 'nueva-clave', `La clave actual dejará de funcionar en todas sus cuentas. ¿Seguir?`, { peligro: true }),
  );

  $('d-cuentas').replaceChildren(...(a.cuentas.length ? a.cuentas.map((c) => el('article', { class: 'slot' },
    el('div', {}, el('b', {}, c.login), el('div', { class: 'sub' }, `${c.broker} · ${c.servidor} · ${c.tipo}`),
      el('div', { class: 'tags' }, c.conectada ? el('span', { class: 'tag ok' }, 'Conectada') : el('span', { class: 'tag off' }, `Última ${haceCuanto(c.ultima)}`))),
    accion('Liberar (sin contar cambio)', 'liberar-cuenta', `¿Liberar la cuenta ${c.login}?`, { body: { cuenta: c.id } }),
  )) : [el('div', { class: 'slot empty' }, 'Sin cuentas activas')]));

  $('d-eventos').replaceChildren(...(eventos.length
    ? eventos.map((e) => el('div', {}, `${fecha(e.fecha)} · ${e.tipo.replace(/_/g, ' ')}${e.detalle ? ` · ${e.detalle}` : ''}`))
    : [el('div', { class: 'faint' }, 'Sin eventos')]));
}

cargarLista();
