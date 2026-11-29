// Envoie par e-mail (Resend) les formulaires du site : dépôt d'annonce et Espace Pro.
import { originAllowed, clientIp, rateLimiter } from './_guard.js';
import { esc, mailConfigured, sendEmail } from './_mail.js';
import { redis, moderationConfigured, pick, PUBLIC_FIELDS, PRIVATE_FIELDS, newListingId, listingKey, signToken, siteUrl } from './_store.js';

const rateLimited = rateLimiter(5);
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Champs acceptés par formulaire : [clé, libellé, obligatoire, longueur max].
const FORMS = {
  deposit: {
    title: 'Nouvelle annonce',
    subject: f => `Annonce ${f.ref || ''} — ${f.model}`,
    fields: [
      ['ref', 'Référence', false, 20],
      ['type', 'Type', true, 20],
      ['model', 'Modèle / référence', true, 200],
      ['movement', 'Mouvement', false, 200],
      ['condition', 'État', false, 40],
      ['qty', 'Quantité', false, 10],
      ['price', 'Prix demandé (€)', false, 20],
      ['negotiable', 'Prix négociable', false, 10],
      ['description', 'Description', true, 3000],
      ['name', 'Nom', true, 120],
      ['email', 'Email', true, 200],
      ['phone', 'Téléphone', false, 40],
      ['location', 'Ville / région', true, 120],
      ['contact_pref', 'Contact préféré', false, 20]
    ]
  },
  consign: {
    title: 'Nouvelle demande Espace Pro',
    subject: f => `Stock pro — ${f.name} (${f.stock_qty} montres)`,
    fields: [
      ['name', 'Nom', true, 120],
      ['company', 'Société', false, 200],
      ['email', 'Email', true, 200],
      ['phone', 'Téléphone', true, 40],
      ['siret', 'SIRET', false, 40],
      ['activity', 'Activité', false, 40],
      ['stock_qty', 'Nombre de montres', true, 10],
      ['models', 'Modèles', true, 3000],
      ['avg_condition', 'État moyen', false, 40],
      ['storage_location', 'Lieu de stockage', false, 200],
      ['has_photos', 'Photos disponibles', false, 10],
      ['message', 'Message', false, 3000]
    ]
  }
};

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  if (!originAllowed(req)) return res.status(403).json({ error: 'Origin not allowed' });
  if (rateLimited(clientIp(req))) return res.status(429).json({ error: 'Trop de requêtes, réessayez dans une minute.' });

  if (!mailConfigured()) {
    console.error('RESEND_API_KEY ou CONTACT_EMAIL absente de l\'environnement');
    return res.status(500).json({ error: 'Envoi non configuré' });
  }

  const { kind, form } = req.body || {};
  const spec = Object.hasOwn(FORMS, kind) ? FORMS[kind] : null;
  if (!spec || !form || typeof form !== 'object') return res.status(400).json({ error: 'Requête invalide' });

  const clean = {};
  for (const [key, label, required, max] of spec.fields) {
    const value = String(form[key] ?? '').trim().slice(0, max);
    if (required && !value) return res.status(400).json({ error: `Champ manquant : ${label}` });
    clean[key] = value;
  }
  if (!EMAIL_RE.test(clean.email)) return res.status(400).json({ error: 'Adresse email invalide' });

  // Annonce : on la met en attente de modération et on envoie des liens signés pour la publier ou la refuser.
  let ref = clean.ref;
  let moderation = null;
  if (kind === 'deposit' && moderationConfigured()) {
    try {
      const id = newListingId();
      await redis('SET', listingKey(id), JSON.stringify({
        status: 'pending',
        createdAt: Date.now(),
        pub: pick(clean, PUBLIC_FIELDS),
        priv: pick(clean, PRIVATE_FIELDS)
      }));
      ref = clean.ref = id;
      const link = action => `${siteUrl(req)}/api/moderate?id=${id}&action=${action}&token=${signToken(id, action)}`;
      moderation = { approve: link('approve'), reject: link('reject') };
    } catch (error) {
      console.error('Erreur stockage annonce', error);
    }
  }

  const rows = spec.fields.filter(([key]) => clean[key]);
  let text = rows.map(([key, label]) => `${label} : ${clean[key]}`).join('\n');
  let html = `<h2>${spec.title}</h2><table cellpadding="6" style="border-collapse:collapse">` +
    rows.map(([key, label]) =>
      `<tr><td style="vertical-align:top;color:#666"><b>${label}</b></td><td>${esc(clean[key]).replace(/\n/g, '<br>')}</td></tr>`
    ).join('') + '</table>';
  if (moderation) {
    text += `\n\nPublier sur le site : ${moderation.approve}\nRefuser : ${moderation.reject}`;
    html += `<p><a href="${esc(moderation.approve)}"><b>Publier sur le site</b></a> &nbsp;·&nbsp; <a href="${esc(moderation.reject)}">Refuser</a></p>`;
  }

  try {
    await sendEmail({
      to: process.env.CONTACT_EMAIL,
      replyTo: clean.email,
      subject: `[WatchRestore] ${spec.subject(clean)}`,
      text: `${spec.title}\n\n${text}`,
      html
    });
    return res.status(200).json({ ok: true, ref });
  } catch (error) {
    console.error('Erreur contact', error);
    return res.status(502).json({ error: 'L\'envoi a échoué, réessayez dans un instant.' });
  }
}
