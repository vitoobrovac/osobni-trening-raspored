import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { startServer } from '../server.js';
import { localStore } from './local-store.js';

const directory = pathToFileURL(resolve(process.env.FORMA_DATA_DIR) + '/');
await startServer({store:localStore(directory)});
