import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
export * from '../public/domain.js';

export function passwordHash(password) {
  const salt = randomBytes(16).toString('hex');
  return salt + ':' + scryptSync(password, salt, 64).toString('hex');
}
export function passwordMatches(password, saved) {
  const [salt, hash] = saved.split(':');
  return timingSafeEqual(scryptSync(password, salt, 64), Buffer.from(hash, 'hex'));
}
