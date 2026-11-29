// Liste publique des annonces publiées : jamais de coordonnées du vendeur.
import { clientIp, rateLimiter } from './_guard.js';
import { redis, storeConfigured, listingKey, publicListing, APPROVED_SET } from './_store.js';

const rateLimited = rateLimiter(60);
const MAX_LISTINGS = 50;

export default async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
  if (rateLimited(clientIp(req))) return res.status(429).json({ error: 'Trop de requêtes, réessayez dans une minute.' });
  if (!storeConfigured()) return res.status(200).json({ listings: [] });

  try {
    const ids = await redis('ZREVRANGE', APPROVED_SET, 0, MAX_LISTINGS - 1);
    if (!ids.length) return res.status(200).json({ listings: [] });
    const raws = await redis('MGET', ...ids.map(listingKey));
    const listings = [];
    raws.forEach((raw, i) => {
      try {
        const listing = JSON.parse(raw);
        if (listing.status === 'approved') listings.push(publicListing(ids[i], listing));
      } catch (_) { /* entrée absente ou illisible : ignorée */ }
    });
    res.setHeader('Cache-Control', 's-maxage=30, stale-while-revalidate=120');
    return res.status(200).json({ listings });
  } catch (error) {
    console.error('Erreur liste des annonces', error);
    return res.status(502).json({ error: 'Les annonces sont momentanément indisponibles.' });
  }
}
