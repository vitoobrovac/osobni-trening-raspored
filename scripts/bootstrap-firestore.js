import { Firestore } from '@google-cloud/firestore';
import { id, passwordHash } from '../lib/domain.js';
import { newStudioSettings } from '../lib/studio-settings.js';
import { firestoreStore } from '../lib/firestore-store.js';

const projectId = process.argv[2];
const username = process.env.FORMA_ADMIN_USERNAME?.trim().toLowerCase();
const password = process.env.FORMA_ADMIN_PASSWORD;
if (!projectId || !/^[\p{L}\p{N}._-]{3,40}$/u.test(username || '') || !password) {
  console.error('Navedite projekt i postavite FORMA_ADMIN_USERNAME i FORMA_ADMIN_PASSWORD.');
  process.exitCode = 1;
} else {
  try {
    const admin = {
      id:id(), role:'admin', username, password:passwordHash(password), authVersion:1,
      first:'Administrator', last:'studija', email:'', phone:'', blocked:false
    };
    const state = {settings:newStudioSettings(),availability:{},staffNotices:{},users:[admin]};
    await firestoreStore(new Firestore({projectId})).initialize(state);
    console.log(`Studio i prvi administrator postavljeni su u projektu ${projectId}.`);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
