// Servidor local para ver las páginas con datos de ejemplo: node --experimental-sqlite test/local.mjs
// Abre http://localhost:8787. Alumnos de ejemplo (contraseña: contrasena-de-prueba):
//   luis@ejemplo.com  GOAT, vence en 15 días, una cuenta MT5 conectada
//   marta@ejemplo.com ELITE, membresía vencida
// Para crear cuenta con código: ana@ejemplo.com y el código K7PM2QXA.
// Con ADMIN=1 cada petición entra como admin@tep.test (abre /admin).

import { createServer } from 'node:http';
import worker from '../src/index.js';
import { sincronizarAlumno } from '../src/licencias.js';
import { crearEntorno } from './entorno.mjs';
import { hashContrasena } from '../src/util.js';

const { env, jwt, correos } = crearEntorno();
const PUERTO = Number(process.env.PUERTO ?? 8787);
const t = Math.floor(Date.now() / 1000);
const DIA = 86400;

const { hash, sal } = await hashContrasena('contrasena-de-prueba');
env.DB.raw.exec(`
  INSERT INTO alumnos (id, uid, correo, nombre, estado, verificado, pass_hash, pass_sal, creado, actualizado, cambios_mes, cambios_n) VALUES
    (1, 'TEP-4F2A9C01B7', 'luis@ejemplo.com', 'Luis Gómez', 'ACTIVA', ${t - 20 * DIA}, '${hash}', '${sal}', ${t - 20 * DIA}, ${t}, '${new Date().toISOString().slice(0, 7)}', 1),
    (2, 'TEP-9B11D0E5A3', 'ana@ejemplo.com', 'Ana Pérez', 'ACTIVA', NULL, NULL, NULL, ${t - DIA}, ${t}, '', 0),
    (3, 'TEP-1C7E66F0D2', 'marta@ejemplo.com', 'Marta Ruiz', 'ACTIVA', ${t - 60 * DIA}, '${hash}', '${sal}', ${t - 60 * DIA}, ${t}, '', 0);
  UPDATE alumnos SET codigo_alta = 'K7PM2QXA' WHERE id = 2;
  INSERT INTO membresias (alumno_id, plan, estado, inicio, vence, duracion_dias, creado, actualizado) VALUES
    (1, 'GOAT', 'ACTIVA', ${t - 15 * DIA}, ${t + 15 * DIA}, 30, ${t}, ${t}),
    (2, 'ELITE', 'ACTIVA', ${t - DIA}, ${t + 364 * DIA}, 365, ${t}, ${t}),
    (3, 'ELITE', 'ACTIVA', ${t - 40 * DIA}, ${t - 10 * DIA}, 30, ${t}, ${t});
  INSERT INTO cuentas (alumno_id, login, servidor, broker, tipo, huella, primera, ultima) VALUES (1, '1520001', 'FTMO-Server3', 'FTMO', 'real', 'h', ${t - 9 * DIA}, ${t - 300});
  INSERT INTO sesiones_ea (id, cuenta_id, token_hash, vence) VALUES ('s1', 1, 'x', ${t + 3000});
`);
for (const id of [1, 2, 3]) await sincronizarAlumno(env, id);

createServer(async (req, res) => {
  const cuerpo = req.method === 'GET' ? undefined : await new Promise((ok) => { let d = ''; req.on('data', (c) => { d += c; }); req.on('end', () => ok(d)); });
  const headers = new Headers();
  for (const [k, v] of Object.entries(req.headers)) headers.set(k, Array.isArray(v) ? v.join(', ') : v);
  if (process.env.ADMIN === '1') headers.set('cf-access-jwt-assertion', jwt('admin@tep.test'));
  const origen = `http://localhost:${PUERTO}`;
  const r = await worker.fetch(new Request(`${origen}${req.url}`, { method: req.method, headers, body: cuerpo, redirect: 'manual' }), env);
  const salida = {};
  r.headers.forEach((v, k) => { salida[k] = k === 'set-cookie' ? v.replace('; Secure', '') : v; });
  res.writeHead(r.status, salida);
  res.end(Buffer.from(await r.arrayBuffer()));
  // Los correos no salen: el enlace se muestra aquí para poder seguir el registro.
  while (correos.length) { const c = correos.shift(); console.log(`\nCorreo para ${c.para}: ${c.asunto}\n${c.texto}\n`); }
}).listen(PUERTO, () => console.log(`http://localhost:${PUERTO}`));
