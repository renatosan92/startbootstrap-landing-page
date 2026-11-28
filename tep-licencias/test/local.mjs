// Servidor local para ver las páginas con datos de ejemplo: node --experimental-sqlite test/local.mjs
// Abre http://localhost:8787. Alumno de ejemplo: luis@ejemplo.com / contrasena-de-prueba (plan GOAT).

import { createServer } from 'node:http';
import worker from '../src/index.js';
import { crearEntorno } from './entorno.mjs';
import { hashContrasena } from '../src/util.js';

const { env, jwt } = crearEntorno();
const PUERTO = Number(process.env.PUERTO ?? 8787);
const t = Math.floor(Date.now() / 1000);

const { hash, sal } = await hashContrasena('contrasena-de-prueba');
env.DB.raw.exec(`
  INSERT INTO alumnos (id, correo, nombre, plan, pass_hash, pass_sal, creado, cambios_mes, cambios_n)
    VALUES (1, 'luis@ejemplo.com', 'Luis Gómez', 'GOAT', '${hash}', '${sal}', ${t}, '${new Date().toISOString().slice(0, 7)}', 1);
  INSERT INTO alumnos (id, correo, nombre, plan, codigo_alta, creado) VALUES (2, 'ana@ejemplo.com', 'Ana Pérez', 'ELITE', 'K7PM2QXA', ${t});
  INSERT INTO alumnos (id, correo, nombre, plan, estado, pass_hash, pass_sal, creado) VALUES (3, 'marta@ejemplo.com', 'Marta Ruiz', 'ELITE', 'pausada', '${hash}', '${sal}', ${t});
  INSERT INTO cuentas (alumno_id, login, servidor, broker, tipo, huella, primera, ultima) VALUES (1, '1520001', 'FTMO-Server3', 'FTMO', 'real', 'h', ${t - 86400 * 9}, ${t - 300});
  INSERT INTO sesiones_ea (id, cuenta_id, token_hash, vence) VALUES ('s1', 1, 'x', ${t + 3000});
  INSERT INTO eventos (alumno_id, tipo, detalle, fecha) VALUES (1, 'alta', 'GOAT', ${t - 86400 * 10}), (1, 'cuenta_nueva', '1520001 FTMO-Server3', ${t - 86400 * 9});
`);

createServer(async (req, res) => {
  const cuerpo = req.method === 'GET' ? undefined : await new Promise((ok) => { let d = ''; req.on('data', (c) => { d += c; }); req.on('end', () => ok(d)); });
  const headers = new Headers();
  for (const [k, v] of Object.entries(req.headers)) headers.set(k, Array.isArray(v) ? v.join(', ') : v);
  if (process.env.ADMIN === '1') headers.set('cf-access-jwt-assertion', jwt('admin@tep.test'));
  const origen = `http://localhost:${PUERTO}`;
  const r = await worker.fetch(new Request(`${origen}${req.url}`, { method: req.method, headers, body: cuerpo, redirect: 'manual' }), env);
  const salida = {};
  r.headers.forEach((v, k) => { salida[k] = v; });
  res.writeHead(r.status, salida);
  res.end(Buffer.from(await r.arrayBuffer()));
}).listen(PUERTO, () => console.log(`http://localhost:${PUERTO}`));
