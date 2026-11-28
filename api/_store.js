// Stockage des annonces (Upstash Redis via son API REST) et jetons de modération.
// Fichier préfixé par "_" : non exposé comme route.
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

const url = () => process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
const token = () => process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;

export const storeConfigured = () => Boolean(url() && token());
// La modération par lien signé exige en plus un secret.
export const moderationConfigured = () => storeConfigured() && Boolean(process.env.ADMIN_SECRET);

export async function redis(...command) {
  const res = await fetch(url(), {
    method: 'POST',
    headers: { Authorization: `Bearer ${token()}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(command)
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.error) throw new Error(`Redis : ${data.error || res.status}`);
  return data.result;
}

// Champs visibles par tous / réservés à l'équipe et au vendeur.
export const PUBLIC_FIELDS = ['type', 'model', 'movement', 'condition', 'qty', 'price', 'negotiable', 'description', 'location'];
export const PRIVATE_FIELDS = ['name', 'email', 'phone', 'contact_pref'];

export const pick = (obj, keys) => Object.fromEntries(keys.map(k => [k, obj[k] ?? '']));
export const newListingId = () => 'WR-' + randomBytes(4).toString('hex').toUpperCase();
export const listingKey = id => `listing:${id}`;
export const APPROVED_SET = 'listings:approved';
export const validId = id => typeof id === 'string' && /^WR-[0-9A-F]{8}$/.test(id);

export async function loadListing(id) {
  if (!validId(id)) return null;
  const raw = await redis('GET', listingKey(id));
  if (!raw) return null;
  try { return JSON.parse(raw); } catch (_) { return null; }
}

// Version publique d'une annonce : jamais de coordonnées.
export const publicListing = (id, listing) => ({ ref: id, createdAt: listing.createdAt, ...listing.pub });

const sign = (id, action) => createHmac('sha256', process.env.ADMIN_SECRET).update(`${id}:${action}`).digest('hex');
export const signToken = sign;
export function verifyToken(id, action, given) {
  if (!process.env.ADMIN_SECRET || typeof given !== 'string') return false;
  const expected = Buffer.from(sign(id, action));
  const actual = Buffer.from(given);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

export function siteUrl(req) {
  return (process.env.SITE_URL || `https://${req.headers.host}`).replace(/\/+$/, '');
}
