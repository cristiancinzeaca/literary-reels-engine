import { fork, type ChildProcess } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import type { SpeechTake } from '../core/timeline.ts';

/*
 * The voice model runs in a process of its own, which ends with the last line of each film: filming
 * needs the memory, and whatever the library does on its way out stays there (on macOS it aborts).
 */
export type How = { rate: number; pitch: number; speaker?: number; takes?: number };
export type Line = { n: number; dir: string; model: string; text: string; how: How };
export type Spoken = { audio: Float32Array; take: SpeechTake };
export type Answer = { n: number } & (Spoken | { error: string });

export class Speaker {
  private child: ChildProcess | null = null;
  private waiting = new Map<number, { yes: (s: Spoken) => void; no: (e: Error) => void }>();
  private n = 0;
  private complaints = '';

  private open(): ChildProcess {
    const c = fork(fileURLToPath(new URL('../../bin/voice.mjs', import.meta.url)), [], { execArgv: [], serialization: 'advanced', stdio: ['ignore', 'ignore', 'pipe', 'ipc'] });
    c.stderr!.on('data', (d: Buffer) => (this.complaints = (this.complaints + d.toString()).slice(-600)));
    c.on('message', (a: Answer) => {
      const w = this.waiting.get(a.n);
      this.waiting.delete(a.n);
      if ('error' in a) w?.no(new Error(a.error));
      else w?.yes({ audio: a.audio, take: a.take });
    });
    const lost = (why: string): void => {
      this.child = null;
      for (const w of this.waiting.values()) w.no(new Error(`the voice engine stopped (${why}). ${this.complaints.trim() || 'Is there enough free memory?'}`));
      this.waiting.clear();
    };
    c.on('error', (e) => lost(e.message));
    c.on('exit', (code, signal) => lost(signal ?? `code ${code}`));
    return c;
  }

  say(dir: string, model: string, text: string, how: How): Promise<Spoken> {
    this.child ??= this.open();
    const line: Line = { n: ++this.n, dir, model, text, how };
    return new Promise((yes, no) => {
      this.waiting.set(line.n, { yes, no });
      this.child!.send(line, (e) => e && no(e));
    });
  }

  close(): void {
    this.child?.removeAllListeners('exit');
    this.child?.kill('SIGKILL');
    this.child = null;
  }
}
