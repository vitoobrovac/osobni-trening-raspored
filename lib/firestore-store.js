import { isDeepStrictEqual } from 'node:util';
import { fail, reminders } from './domain.js';

import { collections, encodeStudioConfig, readConfig } from '../public/firestore-config.js';
export { encodeStudioConfig } from '../public/firestore-config.js';

export function initialDocuments(dataset,state) {
  if (!['studio','demo'].includes(dataset)) throw new Error('Nepoznat Firestore prostor.');
  const root = 'forma/' + dataset;
  return [[root,{...encodeStudioConfig(state),revision:0}],...collections.flatMap(key =>
    (state[key] || []).map((row,index) => [root+'/'+key+'/'+row.id,{data:row,order:[0,index]}]))];
}

export function firestoreStore(firestore,dataset = 'studio') {
  const studio = firestore.doc('forma/' + dataset);
  const collection = key => studio.collection(key);
  const unwrap = document => document.data()?.data;
  const rowsFrom = snapshot => snapshot.docs.map(doc => doc.data()).sort((a,b) =>
    a.order[0] - b.order[0] || a.order[1] - b.order[1]);

  async function load(transaction) {
    const root = await transaction.get(studio);
    if (!root.exists) fail('Podatkovni prostor još nije postavljen.',503);
    const { revision, ...config } = root.data();
    const snapshots = await Promise.all(collections.map(key => transaction.get(collection(key))));
    const rows = Object.fromEntries(collections.map((key,i) => [key,rowsFrom(snapshots[i])]));
    const state = { ...readConfig(config),...Object.fromEntries(collections.map(key => [key,rows[key].map(row => row.data)])) };
    return { state, rows, revision };
  }

  return {
    async checkConnection() {
      if (!(await studio.get()).exists) fail('Podatkovni prostor još nije postavljen.',503);
    },
    async read() {
      return firestore.runTransaction(async tx => (await load(tx)).state,{readOnly:true});
    },
    async userByName(username) {
      const row = await collection('users').where('data.username','==',username).limit(1).get();
      return row.empty ? undefined : unwrap(row.docs[0]);
    },
    async userById(id) {
      return unwrap(await collection('users').doc(id).get());
    },
    async update(change) {
      return firestore.runTransaction(async tx => {
        const { state,rows,revision } = await load(tx);
        const next = structuredClone(state);
        const result = change(next);
        tx.set(studio,{...encodeStudioConfig(next),revision:revision+1});
        for (const key of collections) {
          const saved = new Map(rows[key].map(row => [row.data.id,row]));
          for (const [index,row] of next[key].entries()) {
            const previous = saved.get(row.id);
            if (!previous || !isDeepStrictEqual(previous.data,row)) {
              tx.set(collection(key).doc(row.id),{data:row,order:previous?.order || [revision+1,index]});
            }
            saved.delete(row.id);
          }
          for (const id of saved.keys()) tx.delete(collection(key).doc(id));
        }
        return result;
      });
    },
    async notificationsForUser(userId, now) {
      return firestore.runTransaction(async tx => {
        const { state,revision } = await load(tx);
        const account = state.users.find(u => u.id === userId);
        if (userId && (!account || account.deletedAt || account.blocked)) return state;
        const before = state.notifications.length;
        reminders(state,now);
        for (const [index, notice] of state.notifications.slice(before).entries()) {
          tx.set(collection('notifications').doc(notice.id),{data:notice,order:[revision+1,index]});
        }
        if (state.notifications.length !== before) tx.set(studio,{...encodeStudioConfig(state),revision:revision+1});
        return state;
      });
    },
    async initialize(state) {
      return firestore.runTransaction(async tx => {
        if ((await tx.get(studio)).exists) fail('Projekt već ima podatke. Postavljanje je prekinuto.',409);
        for (const [path,doc] of initialDocuments(dataset,state)) tx.create(firestore.doc(path),doc);
      });
    }
  };
}
