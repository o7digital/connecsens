import { createHmac, timingSafeEqual } from 'node:crypto';

export const CMS = 'https://directus-production-9d562552.up.railway.app';
export const mediaLimit = 3_000_000;
export const validId = /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i;
export const mediaTypes = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/avif', 'video/mp4', 'video/webm']);
const signature = (id, secret) => createHmac('sha256', secret).update(`public-connecsens-media:${id}`).digest('hex');

export function publicMediaUrl(id, secret) {
  return `/api/media?id=${id}&signature=${signature(id, secret)}`;
}

export function validMediaSignature(id, value, secret) {
  return typeof value === 'string' && /^[a-f0-9]{64}$/.test(value) &&
    timingSafeEqual(Buffer.from(value, 'hex'), Buffer.from(signature(id, secret), 'hex'));
}

export function mediaMatches(bytes, type) {
  if (bytes.length < 12 || !mediaTypes.has(type)) return false;
  switch (type) {
    case 'image/jpeg': return bytes.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]));
    case 'image/png': return bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
    case 'image/webp': return bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP';
    case 'image/avif': return bytes.toString('ascii', 4, 8) === 'ftyp' && /avif|avis/.test(bytes.toString('ascii', 8, 40));
    case 'video/mp4': return bytes.toString('ascii', 4, 8) === 'ftyp';
    case 'video/webm': return bytes.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]));
    default: return false;
  }
}
