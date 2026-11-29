// Copia la presentación construida por la landing (../dist, con "npm run build" en la raíz) a public/presentacion.html.
// La portada (public/index.html) es la página de inicio de sesión y planes de la plataforma.
// Las rutas pasan a absolutas porque el Worker también sirve /panel, /entrar y otras páginas.
import { copyFileSync, readFileSync, writeFileSync } from 'node:fs';

const dist = new URL('../../dist/', import.meta.url);
const publico = new URL('../public/', import.meta.url);

const html = readFileSync(new URL('index.html', dist), 'utf8').replace(/"(assets|css|js)\//g, '"/$1/');
writeFileSync(new URL('presentacion.html', publico), html);
copyFileSync(new URL('css/styles.css', dist), new URL('css/styles.css', publico));
console.log('Portada copiada desde dist/.');
