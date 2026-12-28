import { PiperVoice } from './piper.ts';
import type { Answer, Line } from './speaker.ts';

const voices = new Map<string, Promise<PiperVoice>>();

process.on('message', (m: Line) => {
  void (async () => {
    const answer = (a: Answer): void => void process.send!(a);
    try {
      if (!voices.has(m.model)) voices.set(m.model, PiperVoice.load(m.dir, m.model));
      const voice = await voices.get(m.model)!;
      answer({ n: m.n, ...(await voice.speak(m.text, m.how)) });
    } catch (e) {
      answer({ n: m.n, error: (e as Error).message });
    }
  })();
});
process.on('disconnect', () => process.exit(0));
