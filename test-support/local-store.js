import { mkdirSync, existsSync, readFileSync, writeFileSync, renameSync } from 'node:fs';
import { seed, updateDemoSchedule } from './seed.js';
import { reminders } from '../lib/domain.js';

export function localStore(directory) {
  const file = new URL('forma.json',directory);
  const temporary = new URL('forma.tmp',directory);
  mkdirSync(directory,{recursive:true});
  function save(value) {
    writeFileSync(temporary,JSON.stringify(value,null,2));
    renameSync(temporary,file);
  }
  let state = existsSync(file) ? JSON.parse(readFileSync(file,'utf8')) : seed();
  if (!existsSync(file) || updateDemoSchedule(state)) save(state);

  return {
    read: () => state,
    userByName: username => state.users.find(user => user.username === username),
    userById: id => state.users.find(user => user.id === id),
    update(change) {
      const next = structuredClone(state);
      const result = change(next);
      save(next);
      state = next;
      return result;
    },
    notificationsForUser(userId, now) {
      const next = {
        users: state.users.filter(user => user.id === userId),
        memberships:state.memberships.filter(m => m.clientId === userId),
        bookings:state.bookings.filter(b => b.clientId === userId),
        notifications:[...state.notifications]
      };
      reminders(next,now);
      if (next.notifications.length !== state.notifications.length) {
        const updated = { ...state,notifications:next.notifications };
        save(updated);
        state = updated;
      }
      return next;
    }
  };
}
