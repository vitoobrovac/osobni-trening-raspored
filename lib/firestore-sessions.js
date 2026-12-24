import { createHash, randomBytes } from 'node:crypto';
import { rememberedSessionDuration, sessionDuration } from './http.js';

export function firestoreSessions(firestore) {
  const sessions = firestore.collection('formaSessions');
  const lookup = ticket => sessions.doc(createHash('sha256').update(ticket).digest('hex'));
  const valid = ticket => typeof ticket === 'string' && /^[a-f0-9]{64}$/.test(ticket);
  return {
    async issue(user,remember) {
      const ticket = randomBytes(32).toString('hex');
      const duration = remember ? rememberedSessionDuration(user.role) : sessionDuration;
      await lookup(ticket).create({userId:user.id,version:user.authVersion || 0,remember,expires:Date.now()+duration});
      return ticket;
    },
    async verify(ticket) {
      if (!valid(ticket)) return null;
      const session = (await lookup(ticket).get()).data();
      return session?.expires > Date.now() ? session : null;
    },
    async renew(ticket,user) {
      if (!valid(ticket)) return false;
      return firestore.runTransaction(async tx => {
        const ref = lookup(ticket);
        const session = (await tx.get(ref)).data();
        if (!session?.remember || session.expires <= Date.now()) return false;
        if (session.expires - Date.now() > rememberedSessionDuration(user.role) - 86_400_000) return false;
        tx.update(ref,{expires:Date.now()+rememberedSessionDuration(user.role)});
        return true;
      });
    },
    async revoke(ticket) {
      if (valid(ticket)) await lookup(ticket).delete();
    }
  };
}
