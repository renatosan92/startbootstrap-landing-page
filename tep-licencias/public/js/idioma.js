// Idiomas del panel: español (el texto de la página), inglés y portugués.
// La página siempre se escribe en español; iniciarIdioma() traduce lo visible y lo que se escriba después.

const CLAVE = 'tep-app-lang';

const EN = {
  'Mi espacio · Trading en Paz': 'My space · Trading en Paz', 'Mi espacio': 'My space', 'Mi espacio /': 'My space /',
  'Panel principal': 'Main panel', Inicio: 'Home', 'Mis productos': 'My products', Membresía: 'Membership',
  'Mi licencia': 'My license', 'Cómo activarlo': 'How to activate it', Descargas: 'Downloads',
  Cuentas: 'Accounts', Portafolio: 'Portfolio', Copiador: 'Copier', Futuros: 'Futures', Recursos: 'Resources',
  Tutoriales: 'Tutorials', 'Calendario económico': 'Economic calendar', Pronto: 'Soon',
  'Mi cuenta y seguridad': 'My account and security', 'Mi cuenta': 'My account', 'Cerrar sesión': 'Log out',
  'Tema claro': 'Light theme', 'Tema oscuro': 'Dark theme', Salir: 'Log out', Idioma: 'Language', Secciones: 'Sections',
  'Cargando tu panel…': 'Loading your panel…',
  'Tu licencia de AlgoTEP y las cuentas MT5 donde está activa.': 'Your AlgoTEP license and the MT5 accounts where it is active.',
  'Tu licencia está pausada.': 'Your license is paused.',
  'AlgoTEP no abre operaciones nuevas, pero sigue gestionando las que ya tengas abiertas. Si crees que es un error,': 'AlgoTEP does not open new trades, but it keeps managing the ones you already have open. If you think this is a mistake,',
  'escríbenos por WhatsApp': 'message us on WhatsApp', 'Escríbenos por WhatsApp': 'Message us on WhatsApp',
  'Tu clave de licencia': 'Your license key', 'Pégala en AlgoTEP junto con tu correo.': 'Paste it into AlgoTEP along with your email.',
  Mostrar: 'Show', Ocultar: 'Hide', 'Copiar clave': 'Copy key', Copiar: 'Copy', 'Correo de la licencia': 'License email', Plan: 'Plan',
  'No compartas tu clave. Si alguien más la usa, ocupará tus cuentas y tendrás que pedirnos una nueva.': 'Do not share your key. If someone else uses it, they will take your accounts and you will need to ask us for a new one.',
  'Cuentas en uso': 'Accounts in use', 'Cómo activar AlgoTEP': 'How to activate AlgoTEP', 'Tus cuentas MT5': 'Your MT5 accounts',
  'Una cuenta ocupa una plaza desde que AlgoTEP se activa en ella. Libera una para usar AlgoTEP en otra.': 'An account takes a slot as soon as AlgoTEP activates on it. Free one to use AlgoTEP on another.',
  'Plaza libre: se ocupa sola cuando actives AlgoTEP en una cuenta MT5.': 'Free slot: it fills itself when you activate AlgoTEP on an MT5 account.',
  Liberar: 'Free up', Conectada: 'Connected', Demo: 'Demo', Real: 'Real', 'Licencia activa': 'License active', 'Licencia pausada': 'License paused',
  'Hazlo una vez por cada terminal de MetaTrader 5.': 'Do it once for each MetaTrader 5 terminal.',
  'Permite la conexión con el servidor de licencias': 'Allow the connection to the license server',
  'En MT5: Herramientas → Opciones → Asesores Expertos. Activa «Permitir WebRequest para las URL de la lista» y añade esta dirección:': 'In MT5: Tools → Options → Expert Advisors. Turn on “Allow WebRequest for listed URL” and add this address:',
  'Arrastra AlgoTEP al gráfico de XAUUSD': 'Drag AlgoTEP onto the XAUUSD chart',
  'En la pestaña «Parámetros de entrada», pega tu clave en «LicenseKey» y tu correo en «EmailRegistrado». Si cargas un SET de «Descargas», ya los trae puestos.': 'In the “Inputs” tab, paste your key into “LicenseKey” and your email into “EmailRegistrado”. A SET from “Downloads” already has them filled in.',
  'Activa el trading algorítmico': 'Turn on algorithmic trading',
  'Pulsa «Algo Trading» en la barra de MT5. En el panel del EA verás «Licencia activa» en menos de un minuto, y la cuenta aparecerá aquí en «Tus cuentas MT5».': 'Press “Algo Trading” on the MT5 toolbar. The EA panel will show “License active” within a minute, and the account will appear here under “Your MT5 accounts”.',
  'Si algo no funciona': 'If something does not work',
  '«La clave o el correo no son correctos»': '“The key or the email is not correct”',
  'Cópialos de nuevo desde «Mi licencia», sin espacios.': 'Copy them again from “My license”, without spaces.',
  '«Tu plan permite N cuenta(s)»': '“Your plan allows N account(s)”',
  'Ya usas todas tus plazas. Libera una en «Tus cuentas MT5».': 'You are using all your slots. Free one under “Your MT5 accounts”.',
  '«PERMITE WEBREQUEST» o «SIN CONEXION»': '“PERMITE WEBREQUEST” or “SIN CONEXION”',
  'Revisa el paso 1: la dirección tiene que estar escrita exactamente igual.': 'Check step 1: the address must be written exactly the same.',
  '«Esta cuenta se abrió en otra terminal»': '“This account was opened in another terminal”',
  'AlgoTEP solo opera en una terminal por cuenta. Para usarla en esta, quita AlgoTEP del gráfico y vuelve a ponerlo.': 'AlgoTEP trades in one terminal per account. To use it in this one, remove AlgoTEP from the chart and add it again.',
  '«PERMISO VENCIDO (REVISA LA HORA DEL PC)»': '“PERMISO VENCIDO (REVISA LA HORA DEL PC)”',
  'Pon la fecha y la hora de Windows en automático y espera un minuto.': 'Set the Windows date and time to automatic and wait a minute.',
  'Otra cosa': 'Something else', 'con una captura del panel del EA.': 'with a screenshot of the EA panel.',
  'AlgoTEP y los SET files para XAUUSD. Descarga siempre la última versión desde aquí.': 'AlgoTEP and the SET files for XAUUSD. Always download the latest version from here.',
  'Las descargas vuelven cuando se reactive.': 'Downloads come back once it is reactivated.',
  'AlgoTEP para MetaTrader 5': 'AlgoTEP for MetaTrader 5',
  'Copia el archivo en MT5: Archivo → Abrir carpeta de datos → MQL5 → Experts. Luego reinicia MT5.': 'Copy the file into MT5: File → Open Data Folder → MQL5 → Experts. Then restart MT5.',
  'Descargar AlgoTEP': 'Download AlgoTEP', Descargar: 'Download', 'SET files': 'SET files',
  'Cada SET ya lleva tu clave y tu correo. En AlgoTEP, pestaña «Parámetros de entrada», pulsa «Cargar» y elige el archivo.': 'Each SET already has your key and email. In AlgoTEP, “Inputs” tab, press “Load” and pick the file.',
  'Todavía no hay archivos para descargar.': 'There are no files to download yet.',
  Conservador: 'Conservative', Agresivo: 'Aggressive', Fondeo: 'Funding', Otros: 'Others',
  'Cambiar contraseña': 'Change password', 'Se cerrará la sesión en tus otros equipos.': 'You will be logged out on your other devices.',
  'Contraseña actual': 'Current password', 'Contraseña nueva': 'New password', 'Al menos 10 caracteres.': 'At least 10 characters.',
  'Guardar contraseña': 'Save password', Sesiones: 'Sessions',
  'Si entraste desde un equipo que no es tuyo, cierra la sesión allí desde aquí.': 'If you logged in on a device that is not yours, log out there from here.',
  'Cerrar sesión en otros equipos': 'Log out on other devices', 'Salir de este equipo': 'Log out on this device',
  '¿Liberar esta cuenta?': 'Free up this account?', Cancelar: 'Cancel', 'Sí, liberar': 'Yes, free it',
  'Liberando…': 'Freeing…', 'Cerrando…': 'Logging out…', 'Guardando…': 'Saving…',
  'Clave copiada': 'Key copied', 'Correo copiado': 'Email copied', 'Dirección copiada': 'Address copied',
  'Se cerró la sesión en tus otros equipos': 'You were logged out on your other devices', 'Contraseña guardada': 'Password saved',
  'No se pudo copiar. Selecciónalo y cópialo a mano.': 'Could not copy. Select it and copy it by hand.',
  'La contraseña nueva necesita al menos 10 caracteres.': 'The new password needs at least 10 characters.',
};

const PT = {
  'Mi espacio · Trading en Paz': 'Meu espaço · Trading en Paz', 'Mi espacio': 'Meu espaço', 'Mi espacio /': 'Meu espaço /',
  'Panel principal': 'Painel principal', Inicio: 'Início', 'Mis productos': 'Meus produtos', Membresía: 'Assinatura',
  'Mi licencia': 'Minha licença', 'Cómo activarlo': 'Como ativar', Descargas: 'Downloads',
  Cuentas: 'Contas', Portafolio: 'Portfólio', Copiador: 'Copiador', Futuros: 'Futuros', Recursos: 'Recursos',
  Tutoriales: 'Tutoriais', 'Calendario económico': 'Calendário econômico', Pronto: 'Em breve',
  'Mi cuenta y seguridad': 'Minha conta e segurança', 'Mi cuenta': 'Minha conta', 'Cerrar sesión': 'Sair',
  'Tema claro': 'Tema claro', 'Tema oscuro': 'Tema escuro', Salir: 'Sair', Idioma: 'Idioma', Secciones: 'Seções',
  'Cargando tu panel…': 'Carregando seu painel…',
  'Tu licencia de AlgoTEP y las cuentas MT5 donde está activa.': 'Sua licença do AlgoTEP e as contas MT5 onde ela está ativa.',
  'Tu licencia está pausada.': 'Sua licença está pausada.',
  'AlgoTEP no abre operaciones nuevas, pero sigue gestionando las que ya tengas abiertas. Si crees que es un error,': 'O AlgoTEP não abre operações novas, mas continua gerenciando as que você já tem abertas. Se você acha que é um erro,',
  'escríbenos por WhatsApp': 'fale com a gente pelo WhatsApp', 'Escríbenos por WhatsApp': 'Fale com a gente pelo WhatsApp',
  'Tu clave de licencia': 'Sua chave de licença', 'Pégala en AlgoTEP junto con tu correo.': 'Cole no AlgoTEP junto com seu e-mail.',
  Mostrar: 'Mostrar', Ocultar: 'Ocultar', 'Copiar clave': 'Copiar chave', Copiar: 'Copiar', 'Correo de la licencia': 'E-mail da licença', Plan: 'Plano',
  'No compartas tu clave. Si alguien más la usa, ocupará tus cuentas y tendrás que pedirnos una nueva.': 'Não compartilhe sua chave. Se outra pessoa usar, ela vai ocupar suas contas e você vai precisar pedir uma nova.',
  'Cuentas en uso': 'Contas em uso', 'Cómo activar AlgoTEP': 'Como ativar o AlgoTEP', 'Tus cuentas MT5': 'Suas contas MT5',
  'Una cuenta ocupa una plaza desde que AlgoTEP se activa en ella. Libera una para usar AlgoTEP en otra.': 'Uma conta ocupa uma vaga assim que o AlgoTEP é ativado nela. Libere uma para usar o AlgoTEP em outra.',
  'Plaza libre: se ocupa sola cuando actives AlgoTEP en una cuenta MT5.': 'Vaga livre: é ocupada sozinha quando você ativar o AlgoTEP em uma conta MT5.',
  Liberar: 'Liberar', Conectada: 'Conectada', Demo: 'Demo', Real: 'Real', 'Licencia activa': 'Licença ativa', 'Licencia pausada': 'Licença pausada',
  'Hazlo una vez por cada terminal de MetaTrader 5.': 'Faça isso uma vez em cada terminal do MetaTrader 5.',
  'Permite la conexión con el servidor de licencias': 'Permita a conexão com o servidor de licenças',
  'En MT5: Herramientas → Opciones → Asesores Expertos. Activa «Permitir WebRequest para las URL de la lista» y añade esta dirección:': 'No MT5: Ferramentas → Opções → Expert Advisors. Ative “Permitir WebRequest para as URLs listadas” e adicione este endereço:',
  'Arrastra AlgoTEP al gráfico de XAUUSD': 'Arraste o AlgoTEP para o gráfico do XAUUSD',
  'En la pestaña «Parámetros de entrada», pega tu clave en «LicenseKey» y tu correo en «EmailRegistrado». Si cargas un SET de «Descargas», ya los trae puestos.': 'Na aba “Parâmetros de entrada”, cole sua chave em “LicenseKey” e seu e-mail em “EmailRegistrado”. Um SET de “Downloads” já vem com eles preenchidos.',
  'Activa el trading algorítmico': 'Ative o trading algorítmico',
  'Pulsa «Algo Trading» en la barra de MT5. En el panel del EA verás «Licencia activa» en menos de un minuto, y la cuenta aparecerá aquí en «Tus cuentas MT5».': 'Clique em “Algo Trading” na barra do MT5. No painel do EA você verá “Licença ativa” em menos de um minuto, e a conta vai aparecer aqui em “Suas contas MT5”.',
  'Si algo no funciona': 'Se algo não funcionar',
  '«La clave o el correo no son correctos»': '“A chave ou o e-mail não estão corretos”',
  'Cópialos de nuevo desde «Mi licencia», sin espacios.': 'Copie de novo em “Minha licença”, sem espaços.',
  '«Tu plan permite N cuenta(s)»': '“Seu plano permite N conta(s)”',
  'Ya usas todas tus plazas. Libera una en «Tus cuentas MT5».': 'Você já usa todas as vagas. Libere uma em “Suas contas MT5”.',
  '«PERMITE WEBREQUEST» o «SIN CONEXION»': '“PERMITE WEBREQUEST” ou “SIN CONEXION”',
  'Revisa el paso 1: la dirección tiene que estar escrita exactamente igual.': 'Revise o passo 1: o endereço tem que estar escrito exatamente igual.',
  '«Esta cuenta se abrió en otra terminal»': '“Esta conta foi aberta em outro terminal”',
  'AlgoTEP solo opera en una terminal por cuenta. Para usarla en esta, quita AlgoTEP del gráfico y vuelve a ponerlo.': 'O AlgoTEP opera em um terminal por conta. Para usar neste, tire o AlgoTEP do gráfico e coloque de novo.',
  '«PERMISO VENCIDO (REVISA LA HORA DEL PC)»': '“PERMISO VENCIDO (REVISA LA HORA DEL PC)”',
  'Pon la fecha y la hora de Windows en automático y espera un minuto.': 'Deixe a data e a hora do Windows no automático e espere um minuto.',
  'Otra cosa': 'Outra coisa', 'con una captura del panel del EA.': 'com uma captura do painel do EA.',
  'AlgoTEP y los SET files para XAUUSD. Descarga siempre la última versión desde aquí.': 'O AlgoTEP e os SET files para XAUUSD. Baixe sempre a última versão por aqui.',
  'Las descargas vuelven cuando se reactive.': 'Os downloads voltam quando ela for reativada.',
  'AlgoTEP para MetaTrader 5': 'AlgoTEP para MetaTrader 5',
  'Copia el archivo en MT5: Archivo → Abrir carpeta de datos → MQL5 → Experts. Luego reinicia MT5.': 'Copie o arquivo no MT5: Arquivo → Abrir pasta de dados → MQL5 → Experts. Depois reinicie o MT5.',
  'Descargar AlgoTEP': 'Baixar AlgoTEP', Descargar: 'Baixar', 'SET files': 'SET files',
  'Cada SET ya lleva tu clave y tu correo. En AlgoTEP, pestaña «Parámetros de entrada», pulsa «Cargar» y elige el archivo.': 'Cada SET já vem com sua chave e seu e-mail. No AlgoTEP, aba “Parâmetros de entrada”, clique em “Carregar” e escolha o arquivo.',
  'Todavía no hay archivos para descargar.': 'Ainda não há arquivos para baixar.',
  Conservador: 'Conservador', Agresivo: 'Agressivo', Fondeo: 'Mesa proprietária', Otros: 'Outros',
  'Cambiar contraseña': 'Trocar senha', 'Se cerrará la sesión en tus otros equipos.': 'A sessão será encerrada nos seus outros dispositivos.',
  'Contraseña actual': 'Senha atual', 'Contraseña nueva': 'Senha nova', 'Al menos 10 caracteres.': 'Pelo menos 10 caracteres.',
  'Guardar contraseña': 'Salvar senha', Sesiones: 'Sessões',
  'Si entraste desde un equipo que no es tuyo, cierra la sesión allí desde aquí.': 'Se você entrou em um dispositivo que não é seu, encerre a sessão lá por aqui.',
  'Cerrar sesión en otros equipos': 'Sair nos outros dispositivos', 'Salir de este equipo': 'Sair deste dispositivo',
  '¿Liberar esta cuenta?': 'Liberar esta conta?', Cancelar: 'Cancelar', 'Sí, liberar': 'Sim, liberar',
  'Liberando…': 'Liberando…', 'Cerrando…': 'Encerrando…', 'Guardando…': 'Salvando…',
  'Clave copiada': 'Chave copiada', 'Correo copiado': 'E-mail copiado', 'Dirección copiada': 'Endereço copiado',
  'Se cerró la sesión en tus otros equipos': 'A sessão foi encerrada nos seus outros dispositivos', 'Contraseña guardada': 'Senha salva',
  'No se pudo copiar. Selecciónalo y cópialo a mano.': 'Não foi possível copiar. Selecione e copie à mão.',
  'La contraseña nueva necesita al menos 10 caracteres.': 'A senha nova precisa de pelo menos 10 caracteres.',
};

// Textos con datos: [patrón en español, inglés, portugués].
const REGLAS = [
  [/^Hola, (.+)$/, 'Hi, $1', 'Olá, $1'],
  [/^(\d+) de (\d+) en uso$/, '$1 of $2 in use', '$1 de $2 em uso'],
  [/^Te quedan (\d+) de (\d+) cambios de cuenta este mes\.$/, 'You have $1 of $2 account changes left this month.', 'Restam $1 de $2 trocas de conta este mês.'],
  [/^(.+): hasta 1 cuenta MT5 a la vez$/, '$1: up to 1 MT5 account at a time', '$1: até 1 conta MT5 por vez'],
  [/^(.+): hasta (\d+) cuentas MT5 a la vez$/, '$1: up to $2 MT5 accounts at a time', '$1: até $2 contas MT5 por vez'],
  [/^Última conexión hace un momento$/, 'Last connection a moment ago', 'Última conexão agora há pouco'],
  [/^Última conexión hace (\d+) min$/, 'Last connection $1 min ago', 'Última conexão há $1 min'],
  [/^Última conexión hace (\d+) h$/, 'Last connection $1 h ago', 'Última conexão há $1 h'],
  [/^Última conexión ayer$/, 'Last connection yesterday', 'Última conexão ontem'],
  [/^Última conexión hace (\d+) días$/, 'Last connection $1 days ago', 'Última conexão há $1 dias'],
  [/^Última conexión nunca$/, 'Never connected', 'Nunca conectada'],
  [/^Cuenta (\d+) liberada$/, 'Account $1 freed', 'Conta $1 liberada'],
  [/^Entras con (.+)\.$/, 'You log in with $1.', 'Você entra com $1.'],
  [/^Descargar (.+)$/, 'Download $1', 'Baixar $1'],
  [/^Versión (.+)$/, 'Version $1', 'Versão $1'],
  [/^AlgoTEP dejará de abrir operaciones en la cuenta (\d+) en la próxima comprobación \(máximo 1 hora\)\. Te quedarán (\d+) de (\d+) cambios este mes\.$/,
    'AlgoTEP will stop opening trades on account $1 at the next check (within 1 hour). You will have $2 of $3 changes left this month.',
    'O AlgoTEP vai parar de abrir operações na conta $1 na próxima verificação (no máximo 1 hora). Vão restar $2 de $3 trocas este mês.'],
  [/^Ya usaste los (\d+) cambios de este mes\. Escríbenos por WhatsApp si necesitas liberar la cuenta (\d+)\.$/,
    'You already used the $1 changes for this month. Message us on WhatsApp if you need to free account $2.',
    'Você já usou as $1 trocas deste mês. Fale com a gente pelo WhatsApp se precisar liberar a conta $2.'],
];

let idioma = 'es';
try {
  const guardado = localStorage.getItem(CLAVE);
  if (guardado === 'en' || guardado === 'pt') idioma = guardado;
} catch { /* sin almacenamiento: queda en español */ }

// Traduce un texto en español; lo que no está en el diccionario queda igual.
export function traducir(texto) {
  if (idioma === 'es') return texto;
  const k = texto.trim();
  if (!k) return texto;
  if (k.endsWith(' ✓')) return texto.replace(k, `${traducir(k.slice(0, -2))} ✓`);
  const dic = idioma === 'en' ? EN : PT;
  if (Object.hasOwn(dic, k)) return texto.replace(k, dic[k]);
  for (const [re, en, pt] of REGLAS) if (re.test(k)) return texto.replace(k, k.replace(re, idioma === 'en' ? en : pt));
  return texto;
}

// Texto en español de cada nodo y último texto que puso esta función, para no confundir una traducción con un texto nuevo.
const original = new WeakMap();
const puesto = new WeakMap();

// El pie global (aviso de riesgo, copyright y redes) es obligatorio en español y nunca se traduce.
const enPie = (n) => Boolean((n.nodeType === Node.ELEMENT_NODE ? n : n.parentElement)?.closest('[data-global-footer]'));

function traducirNodo(n) {
  if (enPie(n)) return;
  if (!original.has(n) || n.nodeValue !== puesto.get(n)) original.set(n, n.nodeValue);
  const valor = traducir(original.get(n));
  puesto.set(n, valor);
  if (n.nodeValue !== valor) n.nodeValue = valor;
}

function recorrer(raiz) {
  if (raiz.nodeType === Node.TEXT_NODE) return traducirNodo(raiz);
  const w = document.createTreeWalker(raiz, NodeFilter.SHOW_TEXT);
  for (let n = w.nextNode(); n; n = w.nextNode()) traducirNodo(n);
  for (const e of raiz.querySelectorAll?.('[aria-label]') ?? []) {
    if (!e.dataset.labelEs) e.dataset.labelEs = e.getAttribute('aria-label');
    e.setAttribute('aria-label', traducir(e.dataset.labelEs));
  }
}

function aplicarIdioma() {
  document.documentElement.lang = idioma;
  if (!document.documentElement.dataset.tituloEs) document.documentElement.dataset.tituloEs = document.title;
  document.title = traducir(document.documentElement.dataset.tituloEs);
  recorrer(document.body);
  for (const b of document.querySelectorAll('[data-idioma]')) b.setAttribute('aria-pressed', String(b.dataset.idioma === idioma));
}

// Traduce la página y todo texto que el panel escriba después (siempre en español).
export function iniciarIdioma() {
  for (const b of document.querySelectorAll('[data-idioma]')) {
    b.addEventListener('click', () => {
      idioma = b.dataset.idioma;
      try { localStorage.setItem(CLAVE, idioma); } catch { /* no pasa nada */ }
      aplicarIdioma();
    });
  }
  new MutationObserver((cambios) => {
    for (const c of cambios) {
      if (c.type === 'characterData') traducirNodo(c.target);
      else for (const n of c.addedNodes) recorrer(n);
    }
  }).observe(document.body, { subtree: true, childList: true, characterData: true });
  aplicarIdioma();
}
