# Análisis de tradingenpaz.com

Fecha: 5 nov 2026. Revisión de solo lectura hecha desde tu servidor vmi3679877. Las capturas y los datos crudos están en `C:\Users\Administrator\Desktop\Trading en Paz\Black Friday Trading en Paz\analisis-web`.

## Resumen en 30 segundos
La web es **una sola landing page**, rápida y sin errores de carga, que vende dos planes ELITE con pago directo. Pero hoy **no capta leads** (el formulario está deshabilitado), **no mide nada** (no hay píxel ni analítica) y **no tiene páginas legales**. Además, en móvil el precio queda muy abajo. Antes de lanzar Black Friday el 6 de noviembre, hay que arreglar el tracking, el formulario y la vista previa de WhatsApp.

## Estructura y plataforma
- Es una única página `/`; el sitemap solo tiene esa URL. /cursos, /precios, /blog, /contacto, /privacidad, /terminos, /checkout y /black-friday dan 404.
- Es HTML hecho a mano, sin CMS (ni WordPress ni Wix), detrás de Cloudflare y con backend propio. Mucho contenido se genera con JavaScript.
- `www` redirige (308) a la versión sin www. **http:// no redirige a https://** y no hay HSTS.
- Pagos: FastPayDirect (GoHighLevel) con PayPal. No vi campo de cupón.

## Ofertas y precios
| Plan | Precio en la web | Total en el checkout (+7 % impuesto) | Incluye |
|---|---|---|---|
| ELITE + BOT Oro 2 meses | $547 USD, pago único | $585,29 | Recursos vitalicios, 6 meses de acompañamiento, BOT Oro 2 meses |
| ELITE + BOT Oro 12 meses | $797 USD | $852,79 | Igual, con BOT Oro 12 meses |
| GOAT | Sin precio, con entrevista | — | Mentoría 1:1 mensual con Fabián, grupal mensual, Live Trading NASDAQ VIP 4 veces por semana, auditoría, ruta de fondeo, BOT Oro + BOT NASDAQ 12 meses |

- Enlaces de pago: ELITE 2m `link.fastpaydirect.com/payment-link/6ab8508cbaea3cadef54f85b`, ELITE 12m `link.fastpaydirect.com/payment-link/6ab850a0c0e70c7fefb70c7b`.
- Los códigos internos (S3-PV2-…-NUE-REG) indican que son para estudiantes nuevos de la temporada 3.
- El 7 % de impuesto no se ve en la página y aparece por sorpresa en el checkout.
- No hay garantía ni política de reembolso. Tampoco hay ninguna promo, cupón ni cuenta atrás.

## Contacto y redes
- WhatsApp: wa.me/573159160952 (+57 315 916 0952, cuenta Business "Contacto Trading en Paz").
- Facebook tradingenpazoficial (14 seguidores), YouTube @Lacabrafabian e Instagram lacabrafabian. Todos los enlaces funcionan.

## Velocidad
- Carga en 0,23 s; pesa 49 KB (17 KB comprimido).
- Medición propia con Edge (no es nota de Lighthouse): en móvil FCP 0,80 s, LCP 0,86 s, CLS 0 y TBT 0; en escritorio LCP 0,31 s y TBT unos 96 ms. **Es muy rápida.**
- Problema: los 6 testimonios son PNG de 1,2 a 1,5 MB cada uno (unos 8 MB) y se muestran a unos 390×330 px. Pasarlos a WebP de unos 60 KB ahorra casi todo ese peso.
- PageSpeed Insights no respondió (cuota agotada). Puedes verlo tú en pagespeed.web.dev.

## Móvil
- No hay scroll horizontal (bien).
- El detalle de ELITE se abre solo y **el primer precio queda a unos 1.900 px** del inicio.
- Hay mucho texto de 8 a 10 px (difícil de leer) y algunos botones miden menos de 24 px (difíciles de tocar).

## SEO
- robots.txt permite Google y Bing, pero bloquea los bots de IA (ChatGPT, Claude, Perplexity, Google-Extended), Baidu y Petal. Si quieres que las IAs recomienden tu academia, conviene permitirlos.
- No hay Open Graph: al compartir el enlace por WhatsApp o Facebook no sale imagen ni título. **Es clave para una campaña por WhatsApp.**
- No hay datos estructurados (JSON-LD de Course u Organization).
- Al buscar "Trading en Paz", la web no aparece en los primeros resultados: tiene poca autoridad y una sola URL.

## Fallos visibles en producción
1. El formulario de leads está deshabilitado y muestra textos internos: "Política de privacidad pendiente de enlazar antes de publicar" y "El registro en línea todavía no está habilitado".
2. No hay tracking (Meta Pixel, GA4, GTM ni TikTok). La CSP del sitio bloquearía un píxel si se añade sin ajustarla.
3. No hay privacidad, términos ni reembolsos.
4. Detalles: "FABIAN" sin tilde en el logo, el H3 "ELITE" duplicado y bloques de "qué incluye" repetidos.

## Puntos fuertes
- Es muy rápida y estable, sin enlaces rotos.
- La oferta es clara, con dos precios y un checkout directo.
- Tiene WhatsApp Business y testimonios reales.
- El plan GOAT premium, con entrevista, posiciona bien la marca.

## Oportunidades para Black Friday (6–30 nov)
1. **Antes del 6 nov:** quitar los textos internos, activar el formulario (o cambiarlo por un botón de WhatsApp), añadir Open Graph con una imagen de Black Friday y redirigir http→https.
2. **Medir:** instalar Meta Pixel y GA4, ajustando la CSP. Sin esto no sabrás qué funciona.
3. **Precio con descuento visible:** crear en FastPayDirect dos enlaces de pago nuevos con el precio Black Friday (no hay campo de cupón) y mostrar el precio tachado ($547 → X, $797 → Y), con el impuesto incluido o avisado.
4. **Banner y cuenta atrás** arriba de la landing, enlazando a la página de la promo, con el precio visible en la primera pantalla del móvil.
5. **Confianza:** añadir una garantía (por ejemplo, de 7 días) y las páginas legales. Ayuda mucho en compras de $500 o más.
6. **WhatsApp:** botón flotante con un mensaje predefinido ("Quiero el descuento Black Friday").
7. **GOAT:** ofrecer un bonus Black Friday a quien agende su entrevista antes del 30 nov.
8. **Rendimiento:** comprimir los testimonios.

## Preguntas para ti
- ¿Qué descuento o precio Black Friday quieres para cada plan?
- ¿La promo es solo para estudiantes nuevos o también para antiguos?
- ¿Quién edita el HTML y el backend de la web? Me sirve para saber cómo publicar los cambios.
