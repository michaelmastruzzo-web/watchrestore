// Message d'un acheteur à l'auteur d'une annonce publiée : l'adresse du vendeur n'est jamais affichée,
// le message lui est transmis par e-mail et il répond directement à l'acheteur.
import { originAllowed, clientIp, rateLimiter } from './_guard.js';
import { esc, mailConfigured, sendEmail } from './_mail.js';
import { redis, storeConfigured, loadListing, validId } from './_store.js';

const rateLimited = rateLimiter(3);
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAX_PER_LISTING_PER_HOUR = 5;

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  if (!originAllowed(req)) return res.status(403).json({ error: 'Origin not allowed' });
  if (rateLimited(clientIp(req))) return res.status(429).json({ error: 'Trop de requêtes, réessayez dans une minute.' });
  if (!mailConfigured() || !storeConfigured()) return res.status(500).json({ error: 'Envoi non configuré' });

  const { id, name, email, message } = req.body || {};
  const buyer = {
    name: String(name ?? '').trim().slice(0, 120),
    email: String(email ?? '').trim().slice(0, 200),
    message: String(message ?? '').trim().slice(0, 2000)
  };
  if (!validId(id) || !buyer.name || !buyer.message) return res.status(400).json({ error: 'Requête invalide' });
  if (!EMAIL_RE.test(buyer.email)) return res.status(400).json({ error: 'Adresse email invalide' });

  try {
    const listing = await loadListing(id);
    if (!listing || listing.status !== 'approved') return res.status(404).json({ error: 'Annonce introuvable' });

    const counter = `msgcount:${id}`;
    const count = await redis('INCR', counter);
    if (count === 1) await redis('EXPIRE', counter, 3600);
    if (count > MAX_PER_LISTING_PER_HOUR) return res.status(429).json({ error: 'Cette annonce a reçu trop de messages, réessayez plus tard.' });

    await sendEmail({
      to: listing.priv.email,
      replyTo: buyer.email,
      subject: `[WatchRestore] Message pour votre annonce ${id}`,
      text: `${buyer.name} (${buyer.email}) vous écrit à propos de votre annonce « ${listing.pub.model} » (${id}) :\n\n${buyer.message}\n\nRépondez directement à cet e-mail pour écrire à l'acheteur.`,
      html: `<p><b>${esc(buyer.name)}</b> (${esc(buyer.email)}) vous écrit à propos de votre annonce « ${esc(listing.pub.model)} » (${esc(id)}) :</p>
<blockquote style="border-left:3px solid #ccc;margin:0;padding-left:12px">${esc(buyer.message).replace(/\n/g, '<br>')}</blockquote>
<p>Répondez directement à cet e-mail pour écrire à l'acheteur.</p>`
    });
    return res.status(200).json({ ok: true });
  } catch (error) {
    console.error('Erreur message acheteur', error);
    return res.status(502).json({ error: 'L\'envoi a échoué, réessayez dans un instant.' });
  }
}
