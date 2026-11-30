// Aviso de cookies. La cookie de sesión es necesaria y no se puede rechazar. Las preferencias (tema e idioma)
// solo se guardan en el dispositivo si la persona acepta; si rechaza, se borran. No hay cookies de publicidad ni de seguimiento.
// La elección se guarda en la cookie tep_cookies (un año); si el navegador no deja escribir cookies, en el almacenamiento local.
(() => {
  const NOMBRE = 'tep_cookies';
  const PREFERENCIAS = ['tep-tema', 'tep-app-lang'];
  const UN_ANO = 365 * 86400;

  function leer() {
    const enCookie = document.cookie.match(/(?:^|; )tep_cookies=(aceptadas|rechazadas)/)?.[1];
    if (enCookie) return enCookie;
    try { const v = localStorage.getItem(NOMBRE); return v === 'aceptadas' || v === 'rechazadas' ? v : null; } catch { return null; }
  }
  function guardar(valor) {
    document.cookie = `${NOMBRE}=${valor}; Max-Age=${UN_ANO}; Path=/; SameSite=Lax${location.protocol === 'https:' ? '; Secure' : ''}`;
    if (leer() !== valor) try { localStorage.setItem(NOMBRE, valor); } catch { /* sin almacenamiento: se volverá a preguntar */ }
  }

  // Las páginas consultan esto antes de guardar el tema o el idioma.
  window.tepPreferencias = () => leer() === 'aceptadas';

  let aviso = null;
  function cerrar() { aviso?.remove(); aviso = null; }
  function elegir(valor) {
    guardar(valor);
    if (valor === 'rechazadas') try { PREFERENCIAS.forEach((k) => localStorage.removeItem(k)); } catch { /* nada guardado */ }
    cerrar();
  }
  function boton(texto, clase, valor) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = clase;
    b.textContent = texto;
    b.addEventListener('click', () => elegir(valor));
    return b;
  }
  function mostrar() {
    if (aviso) return aviso.querySelector('button').focus();
    aviso = document.createElement('section');
    aviso.className = 'tep-cookies';
    aviso.setAttribute('role', 'dialog');
    aviso.setAttribute('aria-labelledby', 'tep-cookies-titulo');
    const titulo = document.createElement('p');
    titulo.id = 'tep-cookies-titulo';
    titulo.className = 'tep-cookies-titulo';
    titulo.textContent = 'Cookies';
    const texto = document.createElement('p');
    texto.textContent = 'Usamos una cookie necesaria para mantener tu sesión iniciada. Si aceptas, también recordamos tu tema y tu idioma en este dispositivo. No usamos cookies de publicidad ni de seguimiento.';
    const botones = document.createElement('div');
    botones.className = 'tep-cookies-botones';
    botones.append(boton('Rechazar', 'tep-cookies-no', 'rechazadas'), boton('Aceptar', 'tep-cookies-si', 'aceptadas'));
    aviso.append(titulo, texto, botones);
    document.body.append(aviso);
  }

  document.addEventListener('click', (e) => { if (e.target.closest('[data-cookies]')) mostrar(); });
  const iniciar = () => { if (!leer()) mostrar(); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar);
  else iniciar();
})();
