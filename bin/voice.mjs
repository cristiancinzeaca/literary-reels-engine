// The voice in a process of its own. src/voice/speaker.ts starts it and ends it.
import { register } from 'tsx/esm/api';
register();
await import('../src/voice/worker.ts');
