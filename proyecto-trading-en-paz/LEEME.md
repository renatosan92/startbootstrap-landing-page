# Trading en Paz: archivos del proyecto Black Paz

Esta carpeta guarda todo lo que se hizo para la promo Black Paz (20 al 30 de noviembre de 2026). La landing y el panel que se construyen con Bootstrap están fuera de esta carpeta, en `src/` (código) y `dist/` (páginas listas).

## Qué abrir primero

- `publicar/black-friday/index.html`: la página de la promo que se sube a Cloudflare Pages (blackpaz.tradingenpaz.com).
- `publicar/recuadro-portada/recuadro-black-paz.html`: el recuadro para la portada de tradingenpaz.com.
- `landing-black-paz/`: la landing con el diseño Black Paz y el panel (`panel.html`). Es la misma que sale de `dist/`.
- `panel-estudiantes/mi-espacio.html`: el panel del estudiante rehecho desde app.tradingenpaz.com.

## El resto

- `variantes/`: los 5 diseños que se compararon. Se eligió el 4 (precio primero).
- `final/`, `black-friday/`, `black-friday-bootstrap/`, `home-banner/`: versiones anteriores. Pueden mostrar precios u ofertas que ya no van (por ejemplo, el Upgrade a GOAT). Manda `publicar/`.
- `imagen-black-paz/`, `upgrade-elite/`, `contacto-whatsapp/`: imágenes para redes y WhatsApp, con su HTML de origen.
- `analisis-web/informe-tradingenpaz.md`: la revisión de la web actual.

## Cómo bajarlo a tu PC

```
git clone -b claude/project-thread-xig104 https://github.com/renatosan92/startbootstrap-landing-page.git
```

Si no usas git, en GitHub entra a la rama, pulsa **Code** y luego **Download ZIP**.

Para volver a construir la landing: `npm install` y después `npm run build`. Las páginas quedan en `dist/`.
