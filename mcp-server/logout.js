#!/usr/bin/env node
// `npm run logout`: forget the saved sign-in.
import { credentialsPath } from './lib/config.js';
import { deleteCredentials } from './lib/auth.js';

const file = credentialsPath();
deleteCredentials(file);
console.log(`Signed out. Removed ${file}`);
