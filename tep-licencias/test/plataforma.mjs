// Pruebas de la plataforma: registro y verificación, sesiones, permisos, membresías y vencimientos,
// generación y validación de licencias, suspensión y reactivación, roles de administración y planes.
// Uso: npm test   (Node 22.5 o posterior)

import assert from 'node:assert/strict';
import { createVerify } from 'node:crypto';
import worker from '../src/index.js';
import { sincronizarAlumno } from '../src/licencias.js';
import { crearEntorno } from './entorno.mjs';
import { cliente, contador, enlaceDe, reloj } from './ayuda.mjs';

const { env, rsa, jwt, correos } = crearEntorno();
const { prueba, fin } = contador();
const tiempo = reloj();
const DIA = 86400;

// El JWT de Access se firma en cada llamada porque las pruebas adelantan el reloj.
const admin = cliente(env);
const adm = (ruta, body) => admin.llamar(`/api/admin${ruta}`, body === undefined ? { admin: jwt('admin@tep.test') } : { metodo: 'POST', admin: jwt('admin@tep.test'), body });
const ea = cliente(env);
const llamarEA = (ruta, body) => ea.llamar(ruta, { metodo: 'POST', origen: null, sinCookie: true, body });
const verificarFirma = ({ permiso, firma }) => { const v = createVerify('RSA-SHA256'); v.update(permiso); return v.verify(rsa.publicKey, Buffer.from(firma, 'base64')); };
const ultimoCorreo = (para) => correos.filter((c) => c.para === para).at(-1);
const filas = (sql, ...a) => env.DB.raw.prepare(sql).all(...a);

const sofia = cliente(env);
const DATOS_SOFIA = { nombre: 'Sofía Martínez', correo: 'sofia@tep.test', contrasena: 'clave-de-sofia-1', confirmacion: 'clave-de-sofia-1' };
let sofiaId;

await prueba('registro: valida nombre, correo, contraseña y confirmación', async () => {
  const casos = [
    [{ ...DATOS_SOFIA, nombre: 'S' }, 'NOMBRE'],
    [{ ...DATOS_SOFIA, correo: 'sin-arroba' }, 'CORREO'],
    [{ ...DATOS_SOFIA, contrasena: 'corta', confirmacion: 'corta' }, 'CONTRASENA'],
    [{ ...DATOS_SOFIA, confirmacion: 'otra-contrasena' }, 'CONFIRMACION'],
  ];
  for (const [body, codigo] of casos) assert.equal((await sofia.llamar('/api/crear-cuenta', { metodo: 'POST', body })).data.codigo, codigo);
});

await prueba('registro: crea la cuenta PENDIENTE con identificador único y envía el correo de verificación', async () => {
  const r = await sofia.llamar('/api/crear-cuenta', { metodo: 'POST', body: DATOS_SOFIA });
  assert.equal(r.status, 200);
  assert.equal(r.data.correoEnviado, true);
  assert.equal(sofia.cookie, '', 'no abre sesión antes de verificar');
  const [fila] = filas('SELECT * FROM alumnos WHERE correo = ?', 'sofia@tep.test');
  assert.equal(fila.estado, 'PENDIENTE');
  assert.equal(fila.verificado, null);
  assert.match(fila.uid, /^TEP-[0-9A-F]{10}$/);
  assert.notEqual(fila.pass_hash, 'clave-de-sofia-1', 'la contraseña se guarda con hash');
  assert.ok(enlaceDe(ultimoCorreo('sofia@tep.test')));
  sofiaId = fila.id;
});

await prueba('registro: un correo repetido no crea otra cuenta y responde igual', async () => {
  const antes = correos.length;
  const r = await cliente(env).llamar('/api/crear-cuenta', { metodo: 'POST', body: { ...DATOS_SOFIA, correo: ' SOFIA@tep.test ', nombre: 'Otra Persona' } });
  assert.equal(r.status, 200);
  assert.equal(filas('SELECT COUNT(*) AS n FROM alumnos WHERE correo = ?', 'sofia@tep.test')[0].n, 1);
  assert.equal(filas('SELECT nombre FROM alumnos WHERE id = ?', sofiaId)[0].nombre, 'Sofía Martínez');
  assert.equal(correos.length, antes + 1, 'al dueño del correo le llega el enlace otra vez');
});

await prueba('registro con SIN_CONFIRMAR_CORREO: la cuenta queda activa, abre sesión y no deja repetir el correo', async () => {
  env.SIN_CONFIRMAR_CORREO = '1';
  try {
    const antes = correos.length;
    const lucia = cliente(env);
    const datos = { nombre: 'Lucía Ruiz', correo: 'lucia@tep.test', contrasena: 'clave-de-lucia-1', confirmacion: 'clave-de-lucia-1' };
    const r = await lucia.llamar('/api/crear-cuenta', { metodo: 'POST', body: datos });
    assert.equal(r.status, 200);
    assert.equal(r.data.sesion, true);
    assert.notEqual(lucia.cookie, '', 'abre la sesión al crear la cuenta');
    assert.equal(correos.length, antes, 'no envía correo');
    const [fila] = filas('SELECT * FROM alumnos WHERE correo = ?', 'lucia@tep.test');
    assert.equal(fila.estado, 'ACTIVA');
    assert.ok(fila.verificado);
    assert.equal((await lucia.llamar('/api/yo')).data.alumno.correo, 'lucia@tep.test');
    const otra = await cliente(env).llamar('/api/crear-cuenta', { metodo: 'POST', body: { ...datos, nombre: 'Otra Persona' } });
    assert.equal(otra.data.codigo, 'EXISTE');
    assert.equal(filas('SELECT nombre FROM alumnos WHERE correo = ?', 'lucia@tep.test')[0].nombre, 'Lucía Ruiz');
  } finally {
    delete env.SIN_CONFIRMAR_CORREO;
    // Se borra para no alterar los conteos de las pruebas siguientes.
    const id = filas('SELECT id FROM alumnos WHERE correo = ?', 'lucia@tep.test')[0]?.id;
    if (id) for (const t of ['sesiones_web', 'eventos', 'alumnos']) env.DB.raw.prepare(`DELETE FROM ${t} WHERE ${t === 'alumnos' ? 'id' : 'alumno_id'} = ?`).run(id);
  }
});

await prueba('entrar sin verificar el correo se rechaza (solo con la contraseña correcta lo dice)', async () => {
  let r = await sofia.llamar('/api/entrar', { metodo: 'POST', body: { correo: 'sofia@tep.test', contrasena: 'mala-contrasena' } });
  assert.equal(r.data.codigo, 'CREDENCIALES');
  r = await sofia.llamar('/api/entrar', { metodo: 'POST', body: { correo: 'sofia@tep.test', contrasena: 'clave-de-sofia-1' } });
  assert.equal(r.data.codigo, 'VERIFICAR');
  assert.equal(sofia.cookie, '');
});

await prueba('verificar el correo activa la cuenta; el enlace sirve una sola vez', async () => {
  const token = enlaceDe(ultimoCorreo('sofia@tep.test'));
  assert.equal((await sofia.llamar('/api/verificar', { metodo: 'POST', body: { token: 'f'.repeat(64) } })).data.codigo, 'ENLACE');
  const r = await sofia.llamar('/api/verificar', { metodo: 'POST', body: { token } });
  assert.equal(r.status, 200);
  assert.ok(sofia.cookie);
  assert.equal((await cliente(env).llamar('/api/verificar', { metodo: 'POST', body: { token } })).data.codigo, 'ENLACE');
  const yo = (await sofia.llamar('/api/yo')).data;
  assert.equal(yo.alumno.estado, 'ACTIVA');
  assert.equal(yo.membresia, null);
  assert.deepEqual(yo.licencias, []);
  assert.equal(yo.licencia, null);
});

await prueba('recordarme: con él la cookie dura 30 días; sin él, solo la sesión del navegador', async () => {
  const c = cliente(env);
  let r = await c.llamar('/api/entrar', { metodo: 'POST', body: { correo: 'sofia@tep.test', contrasena: 'clave-de-sofia-1', recordar: true } });
  assert.match(r.setCookie, /Max-Age=2592000/);
  r = await c.llamar('/api/entrar', { metodo: 'POST', body: { correo: 'sofia@tep.test', contrasena: 'clave-de-sofia-1', recordar: false } });
  assert.doesNotMatch(r.setCookie, /Max-Age/);
  assert.match(r.setCookie, /HttpOnly; Secure; SameSite=Lax/);
});

await prueba('recuperar contraseña: misma respuesta exista o no el correo; el enlace cambia la contraseña y cierra sesiones', async () => {
  const otro = cliente(env);
  const antes = correos.length;
  const a = await otro.llamar('/api/recuperar', { metodo: 'POST', body: { correo: 'nadie@tep.test' } });
  const b = await otro.llamar('/api/recuperar', { metodo: 'POST', body: { correo: 'sofia@tep.test' } });
  assert.equal(a.data.mensaje, b.data.mensaje);
  assert.equal(correos.length, antes + 1);
  const token = enlaceDe(ultimoCorreo('sofia@tep.test'));
  assert.equal((await otro.llamar('/api/restablecer', { metodo: 'POST', body: { token, contrasena: 'nueva-de-sofia-2', confirmacion: 'otra' } })).data.codigo, 'CONFIRMACION');
  const r = await otro.llamar('/api/restablecer', { metodo: 'POST', body: { token, contrasena: 'nueva-de-sofia-2', confirmacion: 'nueva-de-sofia-2' } });
  assert.equal(r.status, 200);
  assert.equal((await sofia.llamar('/api/yo')).status, 401, 'la sesión anterior se cerró');
  assert.equal((await otro.llamar('/api/restablecer', { metodo: 'POST', body: { token, contrasena: 'tercera-clave-3', confirmacion: 'tercera-clave-3' } })).data.codigo, 'ENLACE');
  assert.equal((await sofia.llamar('/api/entrar', { metodo: 'POST', body: { correo: 'sofia@tep.test', contrasena: 'nueva-de-sofia-2' } })).status, 200);
});

await prueba('el alumno no puede tocar su plan ni la administración', async () => {
  assert.equal((await sofia.llamar(`/api/admin/alumnos/${sofiaId}/membresia`, { metodo: 'POST', body: { plan: 'GOAT' } })).status, 403);
  assert.equal((await sofia.llamar('/api/membresia', { metodo: 'POST', body: { plan: 'GOAT', vence: 9e9 } })).status, 404);
  assert.equal((await sofia.llamar('/api/yo')).data.membresia, null);
});

let vence;
await prueba('asignar GOAT por 30 días genera la licencia de AlgoTEP activa con el mismo vencimiento', async () => {
  const r = await adm(`/alumnos/${sofiaId}/membresia`, { plan: 'GOAT', duracionDias: 30 });
  assert.equal(r.status, 200);
  assert.equal(r.data.membresia.estado, 'ACTIVA');
  vence = r.data.membresia.vence;
  const yo = (await sofia.llamar('/api/yo')).data;
  assert.equal(yo.membresia.plan, 'GOAT');
  assert.ok(Math.abs(yo.membresia.segundosRestantes - 30 * DIA) < 5);
  assert.equal(typeof yo.ahora, 'number');
  assert.equal(yo.licencias.length, 1);
  const [l] = yo.licencias;
  assert.equal(l.bot, 'ALGOTEP'); assert.equal(l.estado, 'ACTIVA'); assert.equal(l.vence, vence); assert.equal(l.plan, 'GOAT');
  assert.match(l.id, /^LIC-[0-9A-F]{10}$/);
  assert.match(l.clave, /^TEP-[A-Z2-9]{4}(-[A-Z2-9]{4}){3}$/);
  assert.ok(l.activada);
  const tipos = filas('SELECT tipo, actor FROM eventos WHERE alumno_id = ?', sofiaId);
  assert.ok(tipos.some((e) => e.tipo === 'membresia_asignada' && e.actor === 'admin@tep.test'));
  assert.ok(tipos.some((e) => e.tipo === 'licencia_generada'));
});

await prueba('la generación es idempotente: repetirla no crea licencias duplicadas', async () => {
  for (let i = 0; i < 3; i++) await adm(`/alumnos/${sofiaId}/licencias/generar`, {});
  await Promise.all([1, 2, 3, 4, 5].map(() => sincronizarAlumno(env, sofiaId)));
  assert.equal(filas("SELECT COUNT(*) AS n FROM licencias WHERE alumno_id = ? AND estado != 'REVOCADA'", sofiaId)[0].n, 1);
  assert.throws(() => env.DB.raw.prepare("INSERT INTO licencias (id, alumno_id, bot_id, plan, estado, creada, actualizada) VALUES ('LIC-X', ?, 1, 'GOAT', 'ACTIVA', 0, 0)").run(sofiaId), /UNIQUE/);
});

let clave;
const datosEA = { correo: 'sofia@tep.test', login: '7000001', servidor: 'FTMO-Demo', broker: 'FTMO', tipo: 'demo', huella: 'H1', version: '1.06' };
let sesionEA;
await prueba('validación de licencias: AlgoTEP se activa y /v1/validar firma el estado', async () => {
  clave = (await sofia.llamar('/api/yo')).data.licencia.clave;
  let r = await llamarEA('/v1/activar', { ...datosEA, clave });
  assert.equal(r.status, 200);
  assert.ok(verificarFirma(r.data));
  assert.equal(r.data.permiso.split('|')[5], 'GOAT');
  sesionEA = r.data;
  r = await llamarEA('/v1/validar', { bot: 'ALGOTEP', correo: 'sofia@tep.test', clave });
  assert.equal(r.status, 200);
  assert.ok(verificarFirma(r.data));
  const campos = r.data.permiso.split('|');
  assert.equal(campos[0], 'TEPL1'); assert.equal(campos[2], 'ALGOTEP'); assert.equal(Number(campos[5]), vence);
  assert.equal((await llamarEA('/v1/validar', { bot: 'ALGOTEP', correo: 'otra@tep.test', clave })).data.codigo, 'CLAVE', 'la clave va unida al correo');
});

let botNasdaq;
await prueba('un bot solo se licencia en los planes que lo incluyen', async () => {
  const r = await adm('/bots', { codigo: 'NASDAQ', nombre: 'TEP Nasdaq', plataforma: 'MT5', planes: ['GOAT'] });
  assert.equal(r.status, 200);
  botNasdaq = r.data.bots.find((b) => b.codigo === 'NASDAQ');
  const yo = (await sofia.llamar('/api/yo')).data;
  assert.deepEqual(yo.licencias.map((l) => [l.bot, l.estado]).sort(), [['ALGOTEP', 'ACTIVA'], ['NASDAQ', 'ACTIVA']]);
  const nasdaq = yo.licencias.find((l) => l.bot === 'NASDAQ');
  assert.notEqual(nasdaq.clave, clave, 'cada bot tiene su clave');
  assert.equal((await llamarEA('/v1/validar', { bot: 'NASDAQ', correo: 'sofia@tep.test', clave })).data.codigo, 'CLAVE', 'la clave de AlgoTEP no abre otro bot');
  assert.equal((await llamarEA('/v1/validar', { bot: 'NASDAQ', correo: 'sofia@tep.test', clave: nasdaq.clave })).status, 200);
});

await prueba('cambiar de plan recalcula los bots: ELITE suspende NASDAQ y volver a GOAT lo reactiva', async () => {
  await adm(`/alumnos/${sofiaId}/plan`, { plan: 'ELITE' });
  let yo = (await sofia.llamar('/api/yo')).data;
  const nasdaq = yo.licencias.find((l) => l.bot === 'NASDAQ');
  assert.equal(nasdaq.estado, 'SUSPENDIDA'); assert.equal(nasdaq.motivo, 'PLAN_SIN_BOT');
  assert.equal(yo.licencias.find((l) => l.bot === 'ALGOTEP').plan, 'ELITE');
  assert.equal(yo.membresia.vence, vence, 'cambiar el plan conserva las fechas');
  assert.equal((await llamarEA('/v1/validar', { bot: 'NASDAQ', correo: 'sofia@tep.test', clave: nasdaq.clave })).data.codigo, 'SIN_BOT');
  await adm(`/alumnos/${sofiaId}/plan`, { plan: 'GOAT' });
  yo = (await sofia.llamar('/api/yo')).data;
  const de_nuevo = yo.licencias.find((l) => l.bot === 'NASDAQ');
  assert.equal(de_nuevo.estado, 'ACTIVA'); assert.equal(de_nuevo.id, nasdaq.id);
});

await prueba('desactivar un bot suspende sus licencias', async () => {
  await adm(`/bots/${botNasdaq.id}`, { nombre: 'TEP Nasdaq', plataforma: 'MT5', activo: false, planes: ['GOAT'] });
  assert.equal((await sofia.llamar('/api/yo')).data.licencias.find((l) => l.bot === 'NASDAQ').motivo, 'BOT_INACTIVO');
  const publicos = (await cliente(env).llamar('/api/planes')).data.planes.find((p) => p.codigo === 'GOAT');
  assert.ok(!publicos.bots.some((b) => b.nombre === 'TEP Nasdaq'), 'un bot inactivo no se anuncia');
  await adm(`/bots/${botNasdaq.id}`, { nombre: 'TEP Nasdaq', plataforma: 'MT5', activo: true, planes: ['GOAT'] });
});

await prueba('vencimiento: pasada la fecha, la membresía y las licencias vencen y el EA se detiene', async () => {
  tiempo.avanzar(31 * DIA);
  let r = await llamarEA('/v1/renovar', { sesion: sesionEA.sesion, token: sesionEA.token });
  assert.equal(r.data.codigo, 'VENCIDA', 'la sesión del EA caducó por tiempo: AlgoTEP intentará activarse de nuevo');
  r = await llamarEA('/v1/activar', { ...datosEA, clave });
  assert.equal(r.data.codigo, 'MEMBRESIA_VENCIDA');
  assert.equal((await sofia.llamar('/api/yo')).status, 401, 'la sesión web de 30 días también terminó');
  await sofia.llamar('/api/entrar', { metodo: 'POST', body: { correo: 'sofia@tep.test', contrasena: 'nueva-de-sofia-2' } });
  const yo = (await sofia.llamar('/api/yo')).data;
  assert.equal(yo.membresia.estado, 'VENCIDA');
  assert.equal(yo.membresia.segundosRestantes, 0);
  assert.ok(yo.licencias.every((l) => l.estado === 'VENCIDA' && !l.valida));
  assert.equal((await sofia.llamar('/api/descargas')).data.pausada, true);
  assert.equal((await adm('/membresias?estado=VENCIDA')).data.membresias[0].correo, 'sofia@tep.test');
  assert.ok(filas('SELECT tipo FROM eventos WHERE alumno_id = ?', sofiaId).some((e) => e.tipo === 'membresia_vencida'));
});

await prueba('extender la membresía reactiva las licencias y mueve su vencimiento', async () => {
  const r = await adm(`/alumnos/${sofiaId}/membresia/extender`, { dias: 30 });
  assert.equal(r.data.membresia.estado, 'ACTIVA');
  assert.ok(r.data.membresia.vence > vence + 29 * DIA);
  const yo = (await sofia.llamar('/api/yo')).data;
  assert.ok(yo.licencias.every((l) => l.estado === 'ACTIVA' && l.vence === r.data.membresia.vence));
  const a = await llamarEA('/v1/activar', { ...datosEA, clave });
  assert.equal(a.status, 200);
  sesionEA = a.data;
});

await prueba('una sesión del EA abierta se corta al vencer la membresía (renovar valida de nuevo)', async () => {
  env.DB.raw.prepare('UPDATE membresias SET vence = ? WHERE alumno_id = ?').run(Math.floor(Date.now() / 1000) - 1, sofiaId);
  const r = await llamarEA('/v1/renovar', { sesion: sesionEA.sesion, token: sesionEA.token });
  assert.equal(r.data.codigo, 'MEMBRESIA_VENCIDA');
  await adm(`/alumnos/${sofiaId}/membresia/extender`, { dias: 10 });
});

await prueba('suspender la cuenta suspende las licencias; reactivarla las valida otra vez', async () => {
  await adm(`/alumnos/${sofiaId}/suspender`, {});
  let yo = (await sofia.llamar('/api/yo')).data;
  assert.equal(yo.alumno.estado, 'SUSPENDIDA', 'el alumno suspendido sigue viendo su panel');
  assert.ok(yo.licencias.every((l) => l.estado === 'SUSPENDIDA' && l.motivo === 'CUENTA_SUSPENDIDA'));
  assert.equal((await llamarEA('/v1/activar', { ...datosEA, clave })).data.codigo, 'PAUSADA');
  await adm(`/alumnos/${sofiaId}/reactivar`, {});
  yo = (await sofia.llamar('/api/yo')).data;
  assert.ok(yo.licencias.every((l) => l.estado === 'ACTIVA'));
});

await prueba('suspender y reactivar la membresía', async () => {
  await adm(`/alumnos/${sofiaId}/membresia/suspender`, {});
  let yo = (await sofia.llamar('/api/yo')).data;
  assert.equal(yo.membresia.estado, 'SUSPENDIDA');
  assert.ok(yo.licencias.every((l) => l.motivo === 'MEMBRESIA_SUSPENDIDA'));
  await adm(`/alumnos/${sofiaId}/membresia/reactivar`, {});
  yo = (await sofia.llamar('/api/yo')).data;
  assert.equal(yo.membresia.estado, 'ACTIVA');
  assert.ok(yo.licencias.every((l) => l.estado === 'ACTIVA'));
});

await prueba('una licencia suspendida a mano no se reactiva sola; revocar genera otra con clave nueva', async () => {
  const lic = (await sofia.llamar('/api/yo')).data.licencias.find((l) => l.bot === 'ALGOTEP');
  await adm(`/licencias/${lic.id}/suspender`, {});
  await adm(`/alumnos/${sofiaId}/licencias/generar`, {});
  assert.equal((await sofia.llamar('/api/yo')).data.licencias.find((l) => l.bot === 'ALGOTEP').motivo, 'ADMIN');
  assert.equal((await llamarEA('/v1/activar', { ...datosEA, clave })).data.codigo, 'PAUSADA');
  await adm(`/licencias/${lic.id}/reactivar`, {});
  assert.equal((await sofia.llamar('/api/yo')).data.licencias.find((l) => l.bot === 'ALGOTEP').estado, 'ACTIVA');

  const r = await adm(`/licencias/${lic.id}/revocar`, {});
  const algotep = r.data.licencias.filter((l) => l.bot === 'ALGOTEP');
  assert.deepEqual(algotep.map((l) => l.estado).sort(), ['ACTIVA', 'REVOCADA']);
  const nueva = algotep.find((l) => l.estado === 'ACTIVA');
  assert.notEqual(nueva.id, lic.id); assert.notEqual(nueva.clave, clave);
  assert.equal((await llamarEA('/v1/activar', { ...datosEA, clave })).data.codigo, 'REVOCADA');
  assert.equal((await llamarEA('/v1/activar', { ...datosEA, clave: nueva.clave })).status, 200);
  assert.equal((await adm(`/licencias/${lic.id}/reactivar`, {})).data.codigo, 'REVOCADA', 'una licencia revocada no vuelve');
  const historial = (await adm(`/licencias/${lic.id}/historial`)).data.eventos.map((e) => e.tipo);
  assert.ok(historial.includes('licencia_revocar') && historial.includes('licencia_suspender'));
  clave = nueva.clave;
});

await prueba('una membresía que empieza en el futuro queda PENDIENTE y se activa sola al llegar la fecha', async () => {
  const t = Math.floor(Date.now() / 1000);
  const r = await adm('/alumnos', { correo: 'pablo@tep.test', nombre: 'Pablo', plan: 'ELITE', inicio: t + 2 * DIA, vence: t + 40 * DIA });
  assert.equal(r.status, 200);
  await adm(`/alumnos/${r.data.id}/verificar`, {});
  let d = (await adm(`/alumnos/${r.data.id}`)).data;
  assert.equal(d.membresia.estado, 'PENDIENTE');
  assert.equal(d.licencias[0].motivo, 'MEMBRESIA_PENDIENTE');
  tiempo.avanzar(3 * DIA);
  await worker.scheduled({}, env, { waitUntil: (p) => p });
  await new Promise((ok) => setTimeout(ok, 50));
  assert.equal(filas('SELECT estado FROM membresias WHERE alumno_id = ?', r.data.id)[0].estado, 'ACTIVA');
  d = (await adm(`/alumnos/${r.data.id}`)).data;
  assert.equal(d.licencias[0].estado, 'ACTIVA');
});

await prueba('roles: LECTURA solo consulta, SOPORTE no toca bots ni planes, un correo sin rol no entra', async () => {
  assert.equal((await admin.llamar('/api/admin/alumnos', { admin: jwt('intruso@tep.test') })).status, 403);
  await adm('/roles', { correo: 'lectura@tep.test', rol: 'LECTURA' });
  await adm('/roles', { correo: 'soporte@tep.test', rol: 'SOPORTE' });
  const lectura = jwt('lectura@tep.test');
  const soporte = jwt('soporte@tep.test');
  assert.equal((await admin.llamar('/api/admin/yo', { admin: lectura })).data.rol, 'LECTURA');
  assert.equal((await admin.llamar('/api/admin/alumnos', { admin: lectura })).status, 200);
  assert.equal((await admin.llamar('/api/admin/alumnos', { metodo: 'POST', admin: lectura, body: { correo: 'x@tep.test' } })).data.codigo, 'PERMISO');
  assert.equal((await admin.llamar(`/api/admin/alumnos/${sofiaId}/membresia/extender`, { metodo: 'POST', admin: soporte, body: { dias: 1 } })).status, 200);
  assert.equal((await admin.llamar('/api/admin/bots', { metodo: 'POST', admin: soporte, body: { codigo: 'OTRO', nombre: 'Otro' } })).data.codigo, 'PERMISO');
  assert.equal((await admin.llamar('/api/admin/planes/ELITE', { metodo: 'POST', admin: soporte, body: { nombre: 'X' } })).data.codigo, 'PERMISO');
  assert.equal((await admin.llamar('/api/admin/roles', { metodo: 'POST', admin: soporte, body: { correo: 'yo@tep.test', rol: 'ADMIN' } })).data.codigo, 'PERMISO');
  assert.equal((await admin.llamar(`/api/admin/alumnos/${sofiaId}/eliminar`, { metodo: 'POST', admin: soporte, body: {} })).data.codigo, 'PERMISO');
  assert.equal((await admin.llamar('/api/admin/alumnos', { metodo: 'POST', admin: jwt('admin@tep.test'), origen: 'https://malo.example', body: { correo: 'x@tep.test' } })).data.codigo, 'ORIGEN');
});

await prueba('planes: la portada los lee de la base de datos y la administración los edita', async () => {
  let planes = (await cliente(env).llamar('/api/planes')).data.planes;
  assert.deepEqual(planes.map((p) => p.codigo), ['ELITE', 'GOAT'], 'el plan INTERNO no es público');
  assert.ok(planes[0].beneficios.length > 3);
  assert.equal(planes[0].precio, null, 'sin precio hasta que se configure');
  const elite = (await adm('/planes')).data.planes.find((p) => p.codigo === 'ELITE');
  assert.equal((await adm('/planes/ELITE', { ...elite, botonUrl: 'javascript:alert(1)' })).data.codigo, 'PLAN');
  const r = await adm('/planes/ELITE', { ...elite, precio: 497, duracionDias: 365, beneficios: [...elite.beneficios, 'Beneficio nuevo'], bots: elite.bots.map((b) => b.id) });
  assert.equal(r.status, 200);
  planes = (await cliente(env).llamar('/api/planes')).data.planes;
  const e = planes.find((p) => p.codigo === 'ELITE');
  assert.equal(e.precio, 497); assert.equal(e.duracionDias, 365); assert.equal(e.beneficios.at(-1), 'Beneficio nuevo');
  assert.deepEqual(e.bots.map((b) => b.nombre), ['AlgoTEP']);
  const nuevo = await adm('/planes', { codigo: 'PLATINO', nombre: 'Platino', duracionDias: 90, bots: [botNasdaq.id] });
  assert.equal(nuevo.status, 200);
  assert.ok((await cliente(env).llamar('/api/planes')).data.planes.some((p) => p.codigo === 'PLATINO'));
});

await prueba('estadísticas generales', async () => {
  const s = (await adm('/estadisticas')).data;
  assert.equal(s.totalAlumnos, 2);
  assert.equal(s.membresiasActivas.GOAT, 1);
  assert.equal(s.membresiasActivas.ELITE, 1);
  assert.equal(s.membresiasVencidas, 0);
  assert.equal(s.licenciasActivas, 3);
  assert.equal(s.recientes[0].correo, 'pablo@tep.test');
});

await prueba('auditoría: cada acción guarda quién la hizo', async () => {
  const eventos = (await adm(`/auditoria?alumno=${sofiaId}`)).data.eventos;
  assert.ok(eventos.length > 10);
  assert.ok(eventos.some((e) => e.tipo === 'cuenta_suspendida' && e.actor === 'admin@tep.test'));
  assert.ok(eventos.some((e) => e.tipo === 'membresia_extendida' && e.actor === 'soporte@tep.test'));
  assert.ok(eventos.some((e) => e.actor === 'alumno' && e.tipo === 'correo_verificado'));
});

await prueba('desactivar la cuenta cierra sus sesiones y no deja entrar', async () => {
  await adm(`/alumnos/${sofiaId}/desactivar`, {});
  assert.equal((await sofia.llamar('/api/yo')).status, 401);
  assert.equal((await sofia.llamar('/api/entrar', { metodo: 'POST', body: { correo: 'sofia@tep.test', contrasena: 'nueva-de-sofia-2' } })).data.codigo, 'DESACTIVADA');
  assert.equal((await llamarEA('/v1/activar', { ...datosEA, clave })).data.codigo, 'PAUSADA');
  await adm(`/alumnos/${sofiaId}/activar`, {});
});

await prueba('eliminar la cuenta borra los datos personales, revoca las licencias y conserva el historial', async () => {
  const { uid } = (await adm(`/alumnos/${sofiaId}`)).data.alumno;
  const r = await adm(`/alumnos/${sofiaId}/eliminar`, {});
  assert.equal(r.status, 200);
  const [fila] = filas('SELECT * FROM alumnos WHERE id = ?', sofiaId);
  assert.equal(fila.estado, 'ELIMINADA'); assert.equal(fila.nombre, ''); assert.equal(fila.pass_hash, null); assert.equal(fila.uid, uid);
  assert.ok(filas('SELECT estado FROM licencias WHERE alumno_id = ?', sofiaId).every((l) => l.estado === 'REVOCADA'));
  assert.equal((await llamarEA('/v1/activar', { ...datosEA, clave })).data.codigo, 'CLAVE');
  assert.ok(filas('SELECT COUNT(*) AS n FROM eventos WHERE alumno_id = ?', sofiaId)[0].n > 10, 'el historial se conserva');
  assert.equal((await adm(`/alumnos/${sofiaId}`)).status, 404);
  assert.equal((await adm('/alumnos?q=sofia')).data.alumnos.length, 0);
  const otra = cliente(env);
  await otra.llamar('/api/crear-cuenta', { metodo: 'POST', body: DATOS_SOFIA });
  assert.equal(filas("SELECT COUNT(*) AS n FROM alumnos WHERE correo = 'sofia@tep.test' AND estado = 'PENDIENTE'")[0].n, 1, 'el correo queda libre');
});

await prueba('lista del dueño: correo, tiempo restante y licencia; el cambio ELITE/GOAT queda en la auditoría', async () => {
  const lista = (await adm('/alumnos')).data;
  const pablo = lista.alumnos.find((a) => a.correo === 'pablo@tep.test');
  assert.ok(lista.ahora > 0, 'trae la hora del servidor para el tiempo restante');
  assert.match(pablo.licencia_id, /^LIC-/);
  assert.equal(pablo.licencia_bot, 'AlgoTEP');
  assert.equal(pablo.licencia_estado, 'ACTIVA');
  const otro = pablo.plan === 'GOAT' ? 'ELITE' : 'GOAT';
  const r = await adm(`/alumnos/${pablo.id}/plan`, { plan: otro });
  assert.equal(r.status, 200);
  assert.equal(r.data.membresia.plan, otro);
  assert.equal(r.data.membresia.vence, pablo.vence, 'las fechas se conservan');
  const eventos = (await adm(`/auditoria?alumno=${pablo.id}`)).data.eventos;
  assert.ok(eventos.some((e) => e.tipo === 'membresia_cambio_plan' && e.actor === 'admin@tep.test'));
});

await prueba('SOLO_ADMIN_EMAILS: solo entran los correos de ADMIN_EMAILS, aunque haya roles guardados', async () => {
  env.SOLO_ADMIN_EMAILS = '1';
  try {
    assert.equal((await admin.llamar('/api/admin/alumnos', { admin: jwt('soporte@tep.test') })).status, 403);
    assert.equal((await adm('/alumnos')).status, 200);
    assert.equal((await adm('/roles')).data.soloPrincipales, true);
    assert.equal((await adm('/roles', { correo: 'otro@tep.test', rol: 'LECTURA' })).data.codigo, 'ROL');
  } finally {
    delete env.SOLO_ADMIN_EMAILS;
  }
});

tiempo.reiniciar();
fin();
