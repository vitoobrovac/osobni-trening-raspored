import { Firestore } from '@google-cloud/firestore';
import { firestoreStore } from '../lib/firestore-store.js';

const projectId = process.argv[2];
const apply = process.argv.includes('--apply');
if (!projectId) {
  console.error('Navedite Firestore projekt. Za spremanje promjena dodajte --apply.');
  process.exitCode = 1;
} else {
  const firestore = new Firestore({projectId});
  const store = firestoreStore(firestore);
  const migrate = state => {
    let updated = 0;
    for (const membership of state.memberships) {
      if (typeof membership.paid === 'boolean' && Array.isArray(membership.pauses)) continue;
      membership.paid = membership.paid === true;
      membership.pauses = Array.isArray(membership.pauses) ? membership.pauses : [];
      updated++;
    }
    return updated;
  };
  try {
    const updated = apply ? await store.update(migrate) : migrate(await store.read());
    console.log(`${apply ? 'Ažurirano' : 'Za ažuriranje'} članarina: ${updated}`);
  } finally {
    await firestore.terminate();
  }
}
