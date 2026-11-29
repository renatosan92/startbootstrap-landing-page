# Trading en Paz: página y licencias de AlgoTEP

Un solo Worker de Cloudflare (`tep-web`) sirve la portada, el login con correo y contraseña, el panel del alumno, la administración y la API que usa AlgoTEP en `clave.tradingenpaz.com`. Los datos viven en D1 (`tep-db`).

## Probar en tu PC

Necesitas Node 22.

```
npm test                                         # 19 pruebas del servidor
npm run test:ea                                  # firma RSA de AlgoTEP_Licencia.mqh (necesita g++, por ejemplo en WSL)
node --experimental-sqlite test/local.mjs        # abre http://localhost:8787
```

Datos de prueba: `luis@ejemplo.com` / `contrasena-de-prueba` (GOAT, una cuenta conectada). Para crear cuenta: `ana@ejemplo.com` con el código `K7PM2QXA`.
Para ver la administración, en PowerShell: `$env:ADMIN=1; node --experimental-sqlite test/local.mjs` y abre `/admin`.

## Publicar

Sigue la guía paso a paso. Resumen:

1. `npm install`
2. `npm run claves` crea la carpeta `claves/`. La clave privada no sale de tu PC. También crea `claves/AlgoTEP_ClavePublica.mqh` para AlgoTEP (si ya tenías las claves, créalo con `npm run clave-ea`).
3. `npx wrangler d1 create tep-db`, pega el `database_id` en `wrangler.toml` y crea las tablas con `npm run db:crear`.
4. `npx wrangler secret put RSA_PRIVATE_KEY` y `npx wrangler secret put CLAVES_SECRET`.
5. Compila AlgoTEP con la licencia (ver abajo) y copia las descargas: `npm run descargas -- "C:\Users\renat\Desktop\Metatrader"`.
6. `npm run deploy`

## AlgoTEP con la licencia

`ea/AlgoTEP_Licencia.mqh` es la parte del EA que habla con `clave.tradingenpaz.com`: activa la cuenta, renueva cada 12 minutos y solo deja abrir operaciones con un permiso TEP1 firmado (RSA-SHA256) de esa cuenta y esa terminal, que no haya vencido. Sin permiso, AlgoTEP sigue gestionando lo que ya está abierto.

1. `python ea/aplicar-licencia.py C:\Users\renat\Desktop\Metatrader\build\AlgoTEP.mq5` cambia el bloque de licencia antiguo por `#include "AlgoTEP_Licencia.mqh"` (guarda una copia `.antes-licencia`).
2. Copia `ea/AlgoTEP_Licencia.mqh` y `claves/AlgoTEP_ClavePublica.mqh` a la misma carpeta que `AlgoTEP.mq5`.
3. Compila en MetaEditor. Ese `AlgoTEP.ex5` es el que bajan los alumnos desde «Descargas».

## Descargas

`npm run descargas -- <carpeta Metatrader>` copia `build/AlgoTEP.ex5` y `setfiles/AlgoTEP_*.set` a `public/descargas/` (no va a Git) y escribe `lista.json`. Los SET salen sin `LicenseKey` ni `EmailRegistrado`, así sirven con cualquier bot y cargarlos no borra la clave. El servidor entrega los SET a cualquier alumno con sesión y AlgoTEP solo con la licencia activa.

## Carpetas

- `src/`: servidor (login, licencias, API del EA, descargas, administración).
- `ea/`: módulo de licencia para AlgoTEP y el script que lo aplica.
- `public/`: páginas. La portada (`index.html` y `css/styles.css`) sale de la landing: cambia `src/` en la raíz del repo, corre `npm run build` allí y luego `npm run portada` aquí.
- `schema.sql`: tablas de D1.
- `test/`: pruebas y servidor local.
