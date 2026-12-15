import { Firestore } from '@google-cloud/firestore';
import { id, passwordHash } from '../lib/domain.js';
import { newStudioSettings, seed } from '../lib/seed.js';
import { firestoreStore } from '../lib/firestore-store.js';

const projectId = process.argv[2];
const demo = process.argv[3] === '--demo';
const username = process.env.FORMA_ADMIN_USERNAME?.trim().toLowerCase();
const password = process.env.FORMA_ADMIN_PASSWORD;
if (!projectId || (!demo && (!/^[\p{L}\p{N}._-]{3,40}$/u.test(username || '') || !password ||
  (!process.env.FIRESTORE_EMULATOR_HOST && password.length < 16)))) {
  console.error('Navedite projekt i postavite FORMA_ADMIN_USERNAME i FORMA_ADMIN_PASSWORD. Za prvo postavljanje uživo koristite lozinku od najmanje 16 znakova.');
  process.exitCode = 1;
} else {
  try {
    const admin = demo ? null : {
      id:id(), role:'admin', username, password:passwordHash(password), authVersion:1,
      first:'Administrator', last:'studija', email:'', phone:'', blocked:false
    };
    const state = demo ? seed() : {settings:newStudioSettings(),availability:{},staffNotices:{},users:[admin]};
    await firestoreStore(new Firestore({projectId}),demo ? 'demo' : 'studio').initialize(state);
    console.log(`${demo ? 'Demo s izmišljenim podacima' : 'Prazan studio s prvim administratorom'} postavljen je u projektu ${projectId}.`);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
