// Envoi d'e-mails via Resend (fichier préfixé par "_" : non exposé comme route).

export const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// Une seule ligne, sans caractères de contrôle (objet et en-têtes de l'e-mail).
export const oneLine = s => String(s).replace(/[\r\n\t]+/g, ' ').trim();

export const mailConfigured = () => Boolean(process.env.RESEND_API_KEY && process.env.CONTACT_EMAIL);

// Lève une erreur si Resend refuse l'envoi.
export async function sendEmail({ to, replyTo, subject, text, html }) {
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env.RESEND_API_KEY}` },
    body: JSON.stringify({
      from: process.env.CONTACT_FROM || 'WatchRestore <onboarding@resend.dev>',
      to: [to],
      reply_to: replyTo ? oneLine(replyTo) : undefined,
      subject: oneLine(subject).slice(0, 200),
      text,
      html
    })
  });
  if (!response.ok) {
    console.error('Erreur Resend', response.status, await response.text());
    throw new Error('Envoi refusé');
  }
}
