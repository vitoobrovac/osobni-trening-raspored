import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { rememberedSessionDuration, sessionDuration } from './http.js';

export function localSessions(file) {
  const active = new Map(existsSync(file) ? JSON.parse(readFileSync(file,'utf8')) : []);

  function save() {
    const now = Date.now();
    const remembered = [...active].filter(([,session]) => session.remember && session.expires > now);
    mkdirSync(dirname(file),{recursive:true});
    writeFileSync(file + '.tmp',JSON.stringify(remembered),{mode:0o600});
    renameSync(file + '.tmp',file);
  }

  return {
    issue(user,remember) {
      const ticket = randomBytes(32).toString('hex');
      const now = Date.now();
      for (const [key,session] of active) if (session.expires <= now) active.delete(key);
      const duration = remember ? rememberedSessionDuration(user.role) : sessionDuration;
      active.set(ticket,{userId:user.id,version:user.authVersion || 0,remember,expires:now+duration});
      if (remember) save();
      return ticket;
    },
    verify(ticket) {
      const session = active.get(ticket);
      return session?.expires > Date.now() ? session : null;
    },
    renew(ticket,user) {
      const session = active.get(ticket);
      if (!session?.remember || session.expires <= Date.now()) return false;
      session.expires = Date.now() + rememberedSessionDuration(user.role);
      save();
      return true;
    },
    revoke(ticket) {
      const session = active.get(ticket);
      active.delete(ticket);
      if (session?.remember) save();
    }
  };
}
