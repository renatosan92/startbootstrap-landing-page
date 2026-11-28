# Trading en Paz: página y licencias de AlgoTEP

Un solo Worker de Cloudflare (`tep-web`) sirve la portada, el login con correo y contraseña, el panel del alumno, la administración y la API que usa AlgoTEP en `clave.tradingenpaz.com`. Los datos viven en D1 (`tep-db`).

## Probar en tu PC

Necesitas Node 22.

```
npm test                                         # 16 pruebas
node --experimental-sqlite test/local.mjs        # abre http://localhost:8787
```

Datos de prueba: `luis@ejemplo.com` / `contrasena-de-prueba` (GOAT, una cuenta conectada). Para crear cuenta: `ana@ejemplo.com` con el código `K7PM2QXA`.
Para ver la administración, en PowerShell: `$env:ADMIN=1; node --experimental-sqlite test/local.mjs` y abre `/admin`.

## Publicar

Sigue la guía paso a paso. Resumen:

1. `npm install`
2. `npm run claves` crea la carpeta `claves/`. La clave privada no sale de tu PC.
3. `npx wrangler d1 create tep-db`, pega el `database_id` en `wrangler.toml` y crea las tablas con `npm run db:crear`.
4. `npx wrangler secret put RSA_PRIVATE_KEY` y `npx wrangler secret put CLAVES_SECRET`.
5. `npm run deploy`

## Carpetas

- `src/`: servidor (login, licencias, API del EA, administración).
- `public/`: páginas. La portada (`index.html` y `css/styles.css`) sale de la landing: cambia `src/` en la raíz del repo, corre `npm run build` allí y luego `npm run portada` aquí.
- `schema.sql`: tablas de D1.
- `test/`: pruebas y servidor local.
