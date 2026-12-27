// what `npm run setup` found on this computer (its FFmpeg, its browser) also counts for the tests
import { existsSync } from 'node:fs';
if (existsSync('.env')) process.loadEnvFile('.env');
