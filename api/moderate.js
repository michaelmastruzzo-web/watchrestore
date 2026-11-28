// Publication ou refus d'une annonce, depuis les liens signés de l'e-mail de modération.
// Le lien (GET) n'affiche qu'une page de confirmation : seule la validation du formulaire (POST)
// agit, pour qu'un outil qui ouvre les liens d'un e-mail ne publie pas l'annonce tout seul.
import { originAllowed, clientIp, rateLimiter } from './_guard.js';
import { esc } from './_mail.js';
import { redis, moderationConfigured, loadListing, listingKey, verifyToken, APPROVED_SET } from './_store.js';

const rateLimited = rateLimiter(20);
const ACTIONS = { approve: 'Publier', reject: 'Refuser' };

const page = (res, status, title, body) => {
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Referrer-Policy', 'no-referrer');
  return res.status(status).send(`<!doctype html><html lang="fr"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<title>${esc(title)}</title></head>
<body style="font-family:system-ui,sans-serif;max-width:560px;margin:40px auto;padding:0 20px;line-height:1.6;color:#222">
<h2>${esc(title)}</h2>${body}</body></html>`);
};

export default async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  if (rateLimited(clientIp(req))) return page(res, 429, 'Trop de requêtes', '<p>Réessayez dans une minute.</p>');
  if (!moderationConfigured()) return page(res, 503, 'Modération non configurée', '<p>Le stockage des annonces n\'est pas configuré.</p>');

  const source = req.method === 'POST' ? (req.body || {}) : (req.query || {});
  const { id, action, token } = source;
  if (!Object.hasOwn(ACTIONS, action) || !verifyToken(id, action, token)) {
    return page(res, 403, 'Lien invalide', '<p>Ce lien de modération n\'est pas valide.</p>');
  }

  try {
    const listing = await loadListing(id);
    if (!listing) return page(res, 404, 'Annonce introuvable', '<p>Cette annonce n\'existe plus.</p>');

    if (req.method === 'GET') {
      const p = listing.pub;
      return page(res, 200, `${ACTIONS[action]} l'annonce ${id} ?`,
        `<p><b>${esc(p.model)}</b> — ${esc(p.type)}, ${esc(p.condition)}<br>${esc(p.location)} · ${esc(listing.priv.name)}</p>
<p style="white-space:pre-wrap">${esc(p.description)}</p>
<p>Statut actuel : <b>${esc(listing.status)}</b></p>
<form method="post"><input type="hidden" name="id" value="${esc(id)}"><input type="hidden" name="action" value="${esc(action)}">
<input type="hidden" name="token" value="${esc(token)}">
<button style="padding:10px 18px;font-size:16px">${ACTIONS[action]} l'annonce</button></form>`);
    }

    if (!originAllowed(req)) return page(res, 403, 'Origine refusée', '<p>Requête refusée.</p>');
    if (action === 'approve') {
      listing.status = 'approved';
      await redis('SET', listingKey(id), JSON.stringify(listing));
      await redis('ZADD', APPROVED_SET, listing.createdAt, id);
      return page(res, 200, 'Annonce publiée', `<p>L'annonce ${esc(id)} est visible sur le site.</p>`);
    }
    listing.status = 'rejected';
    await redis('SET', listingKey(id), JSON.stringify(listing));
    await redis('ZREM', APPROVED_SET, id);
    return page(res, 200, 'Annonce refusée', `<p>L'annonce ${esc(id)} n'est pas (ou plus) visible sur le site.</p>`);
  } catch (error) {
    console.error('Erreur modération', error);
    return page(res, 502, 'Erreur', '<p>L\'opération a échoué, réessayez dans un instant.</p>');
  }
}
