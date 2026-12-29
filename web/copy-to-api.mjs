// Puts the built web app where the API serves it from.
import { cpSync, rmSync } from 'node:fs';

rmSync('../api/wwwroot', { recursive: true, force: true });
cpSync('dist/browser', '../api/wwwroot', { recursive: true });
console.log('Copied the web app to api/wwwroot.');
