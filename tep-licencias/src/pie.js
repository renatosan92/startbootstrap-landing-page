// GlobalFooter: el pie obligatorio de Trading en Paz (aviso de riesgo, copyright y redes) y el aviso de cookies.
// Es la única copia del pie. El Worker lo añade al final de cada página HTML que sirve (conPie), así las páginas
// actuales y las futuras lo llevan sin escribirlo. Los textos son contenido obligatorio: no se resumen ni se cambian.

export const AVISO_RIESGO =
  'Aviso de riesgo: el trading conlleva un alto riesgo y puede provocar la pérdida de todo el capital invertido. Los resultados pasados no garantizan resultados futuros. El contenido de Trading en Paz es educativo y no constituye asesoramiento financiero.';

export const REDES = [
  { nombre: 'YouTube', url: 'https://www.youtube.com/@Lacabrafabian' },
  { nombre: 'Instagram', url: 'https://www.instagram.com/lacabrafabian' },
  { nombre: 'Facebook', url: 'https://www.facebook.com/tradingenpazoficial' },
];

const enlace = ({ nombre, url }) => `<a href="${url}" target="_blank" rel="noopener noreferrer">${nombre}</a>`;

export const PIE_HTML = `<footer class="tep-pie" data-global-footer>
  <div class="tep-pie-in">
    <p class="tep-pie-aviso"><strong>Aviso de riesgo:</strong>${AVISO_RIESGO.slice('Aviso de riesgo:'.length)}</p>
    <p class="tep-pie-copy">© 2026 Trading en Paz · Fabián Cabrera · ${REDES.map(enlace).join(' · ')}</p>
    <p class="tep-pie-cookies"><button type="button" data-cookies>Preferencias de cookies</button></p>
  </div>
</footer>`;

const HOJA = '<link rel="stylesheet" href="/css/pie.css" data-global-footer-css>\n<script src="/js/cookies.js" defer></script>';

// Añade la hoja del pie y el aviso de cookies antes de </head> y el pie justo antes de </body>. Si la página ya lo trae, no lo repite.
export function conPie(html) {
  if (html.includes('data-global-footer>')) return html;
  const conHoja = html.includes('</head>') ? html.replace('</head>', `${HOJA}\n</head>`) : `${HOJA}\n${html}`;
  const cierre = conHoja.lastIndexOf('</body>');
  return cierre === -1 ? `${conHoja}\n${PIE_HTML}` : `${conHoja.slice(0, cierre)}${PIE_HTML}\n${conHoja.slice(cierre)}`;
}
