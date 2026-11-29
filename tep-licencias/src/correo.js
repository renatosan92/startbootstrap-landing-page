// Correos transaccionales (verificar la cuenta y restablecer la contraseña) a través de la API de Resend.
// Secretos: RESEND_API_KEY. Variable: CORREO_REMITENTE, p. ej. "Trading en Paz <hola@tradingenpaz.com>".
// Sin configurar, no se envía nada y la llamada devuelve false para que la página lo diga.

export async function enviarCorreo(env, { para, asunto, texto }) {
  if (!env.RESEND_API_KEY || !env.CORREO_REMITENTE) {
    console.warn('Correo sin configurar: falta RESEND_API_KEY o CORREO_REMITENTE');
    return false;
  }
  try {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, 'content-type': 'application/json' },
      body: JSON.stringify({ from: env.CORREO_REMITENTE, to: [para], subject: asunto, text: texto }),
    });
    if (!r.ok) console.error(`Resend respondió ${r.status}`);
    return r.ok;
  } catch (e) {
    console.error('No se pudo enviar el correo', e);
    return false;
  }
}

const firma = '\n\nTrading en Paz\nSi no fuiste tú, ignora este correo.';

export const plantillas = {
  verificar: (nombre, enlace) => ({
    asunto: 'Confirma tu correo · Trading en Paz',
    texto: `Hola${nombre ? `, ${nombre}` : ''}.\n\nConfirma tu correo para activar tu cuenta de Trading en Paz:\n${enlace}\n\nEl enlace vale 24 horas.${firma}`,
  }),
  restablecer: (nombre, enlace) => ({
    asunto: 'Restablece tu contraseña · Trading en Paz',
    texto: `Hola${nombre ? `, ${nombre}` : ''}.\n\nPara elegir una contraseña nueva, abre este enlace:\n${enlace}\n\nEl enlace vale 1 hora y sirve una sola vez.${firma}`,
  }),
  yaTienesCuenta: (nombre, enlace) => ({
    asunto: 'Ya tienes una cuenta · Trading en Paz',
    texto: `Hola${nombre ? `, ${nombre}` : ''}.\n\nAlguien intentó crear una cuenta con este correo, pero ya tienes una. Si olvidaste tu contraseña, restablécela aquí:\n${enlace}${firma}`,
  }),
};
