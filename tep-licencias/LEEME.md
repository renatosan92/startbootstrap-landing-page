# Trading en Paz: membresías, licencias y AlgoTEP

Un solo Worker de Cloudflare (`tep-web`) sirve el sitio (inicio con login y planes, registro, recuperación de contraseña, panel del alumno, administración) y la API que usan los bots en `clave.tradingenpaz.com`. Los datos viven en D1 (`tep-db`).

## Probar en tu PC

Necesitas Node 22.

```
npm test                                         # 58 pruebas: servidor, plataforma, migraciones y pie global
npm run test:ea                                  # firma RSA de AlgoTEP_Licencia.mqh (necesita g++, por ejemplo en WSL)
node --experimental-sqlite test/local.mjs        # abre http://localhost:8787
```

Alumnos de prueba (contraseña `contrasena-de-prueba`):

- `luis@ejemplo.com`: GOAT, le quedan 15 días, una cuenta MT5 conectada.
- `marta@ejemplo.com`: ELITE vencida.
- Para crear cuenta con código: `ana@ejemplo.com` y el código `K7PM2QXA`.

Los correos no salen: la consola muestra el enlace de confirmación o de recuperación.
Para ver la administración, en PowerShell: `$env:ADMIN=1; node --experimental-sqlite test/local.mjs` y abre `/admin`.

## Publicar

1. `npm install`
2. `npm run claves` crea la carpeta `claves/`. La clave privada no sale de tu PC. También crea `claves/AlgoTEP_ClavePublica.mqh` (si ya tenías las claves, créalo con `npm run clave-ea`).
3. `npx wrangler d1 create tep-db` y pega el `database_id` en `wrangler.toml`.
4. `npm run db:migrar` aplica las migraciones de `migrations/` en orden. Wrangler recuerda cuáles ya aplicó, así que se puede correr cada vez que llegue una nueva. Las migraciones conservan todos los datos: alumnos, cuentas MT5, sesiones e historial.
5. Secretos: `npx wrangler secret put RSA_PRIVATE_KEY`, `CLAVES_SECRET` y `RESEND_API_KEY` (correos de confirmación y recuperación, desde [Resend](https://resend.com) con el dominio verificado).
6. En `wrangler.toml`, completa `ACCESS_TEAM`, `ACCESS_AUD`, `ADMIN_EMAILS` y `CORREO_REMITENTE`.
7. Compila AlgoTEP con la licencia (ver abajo) y copia las descargas: `npm run descargas -- "C:\Users\renat\Desktop\Metatrader"`.
8. `npm run deploy`

Mientras no haya Resend, `wrangler.toml` trae `SIN_CONFIRMAR_CORREO = "1"`: la cuenta queda activa al crearla y entra directo al panel, sin correo de confirmación. Al activar Resend, quita esa línea para volver a pedir la confirmación. El alta con código sigue igual.

## Planes, bots y licencias

- Los planes (nombre, precio, duración, beneficios, botón) y los bots viven en la base de datos y se editan en `/admin`. La web los lee de `GET /api/planes`; ningún precio está escrito en las páginas.
- Cada alumno tiene una membresía con inicio y vencimiento. Su estado (ACTIVA, VENCIDA, PENDIENTE, SUSPENDIDA) se calcula con la hora del servidor cada vez que se consulta.
- Al asignar un plan, el servidor crea una licencia por cada bot del plan, una sola vez, con el mismo vencimiento que la membresía. Si la membresía vence o se suspende, las licencias se detienen solas; al renovarla vuelven a funcionar con la misma clave.
- Vencimientos sin visitas: cada consulta ya los aplica. Para que también se registren en la auditoría a su hora, se puede activar un cron en `wrangler.toml` (`[triggers] crons = ["*/15 * * * *"]`). Está apagado: necesita el visto bueno del dueño por costo.

## Administración y roles

`/admin` pasa por Cloudflare Access y el servidor vuelve a comprobar el correo. Con `SOLO_ADMIN_EMAILS = "1"` (lo que trae `wrangler.toml`) solo entran los correos de `ADMIN_EMAILS`, aunque haya roles guardados.

Acceso elegido por RenatoSan (30 nov 2026): solo desde su PC (regla de dispositivo en Access) más el candado del servidor (`SOLO_ADMIN_EMAILS`). En Cloudflare Zero Trust:

1. Settings › WARP Client: instala Cloudflare WARP en tu PC e inicia sesión con tu equipo de Zero Trust.
2. Settings › WARP Client › Device posture: añade una regla *Serial number* con el número de serie de tu PC.
3. Access › Applications › la app de `tradingenpaz.com/admin` (cubre también `/api/admin`): política Allow que exija esa regla de dispositivo. Access te seguirá pidiendo entrar con tu correo una vez, porque el servidor lo usa para comprobar `ADMIN_EMAILS`.

En la lista de Estudiantes ves el correo, la cuenta, el tiempo que le queda de membresía y la licencia de cada persona, y cambias ELITE/GOAT desde la misma fila. Las fechas se conservan, las licencias se ajustan al plan y el cambio queda en Auditoría con quién lo hizo.

Si algún día quieres dar acceso a otras personas, quita `SOLO_ADMIN_EMAILS`, permite sus correos en Access y dales un rol desde Roles:

- ADMIN: todo, incluidos bots, planes y roles.
- SOPORTE: alumnos, membresías y licencias.
- LECTURA: solo ver.

Eliminar un alumno no borra filas: la cuenta pasa a ELIMINADA, se anonimizan correo y nombre, se revocan sus licencias y se conserva el historial.

## API de los bots

- `/v1/activar`, `/v1/renovar`, `/v1/liberar`: AlgoTEP, con el permiso TEP1 de siempre.
- `POST /v1/validar` con `{ "bot": "CODIGO", "clave": "TEP-…", "correo": "…" }`: para bots o plataformas nuevas. Responde `{ ok, licencia: { id, bot, plan, estado, vence }, validez, permiso, firma }`. `permiso` es la línea `TEPL1|licencia|bot|cuenta del alumno|plan|vence|emitido|validez` y `firma` es su firma RSA-SHA256 en base64, que el bot comprueba con la clave pública. Si no vale, responde `ok: false` con un `codigo` (por ejemplo CLAVE, REVOCADA, MEMBRESIA_VENCIDA, SIN_BOT, PAUSADA).

## AlgoTEP con la licencia

`ea/AlgoTEP_Licencia.mqh` es la parte del EA que habla con `clave.tradingenpaz.com`: activa la cuenta, renueva cada 12 minutos y solo deja abrir operaciones con un permiso TEP1 firmado de esa cuenta y esa terminal, que no haya vencido. Sin permiso, AlgoTEP sigue gestionando lo que ya está abierto.

1. `python ea/aplicar-licencia.py C:\Users\renat\Desktop\Metatrader\build\AlgoTEP.mq5` cambia el bloque de licencia antiguo por `#include "AlgoTEP_Licencia.mqh"` (guarda una copia `.antes-licencia`).
2. Copia `ea/AlgoTEP_Licencia.mqh` y `claves/AlgoTEP_ClavePublica.mqh` a la misma carpeta que `AlgoTEP.mq5`.
3. Compila en MetaEditor. Ese `AlgoTEP.ex5` es el que bajan los alumnos desde «Descargas».

## Descargas

`npm run descargas -- <carpeta Metatrader>` copia `build/AlgoTEP.ex5` y `setfiles/AlgoTEP_*.set` a `public/descargas/` (no va a Git) y escribe `lista.json`. Los SET salen sin `LicenseKey` ni `EmailRegistrado`, así sirven con cualquier bot y cargarlos no borra la clave. El servidor entrega los SET a cualquier alumno con sesión, aunque su licencia esté pausada o vencida, y AlgoTEP solo con la licencia de AlgoTEP activa.

## Carpetas

- `src/`: servidor. `pie.js` es el pie global: el servidor lo agrega a todas las páginas, así que ninguna página lo trae escrito.
- `migrations/`: cambios de la base de datos, en orden.
- `public/`: páginas. `presentacion.html` es la landing de siempre: sale de `src/` en la raíz del repo (`npm run build` allí y luego `npm run portada` aquí).
- `ea/`: módulo de licencia para AlgoTEP y el script que lo aplica.
- `test/`: pruebas y servidor local.
