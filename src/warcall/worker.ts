// Plays the war calls into memory, away from the frame loop: the page asks for a call, this answers with its samples.
import type { Call } from './plan';
import { render, renderAnswer, type Rendered } from './score';
import type { Bank } from './synth';

export type Ask = { bank: Record<string, Float32Array> } | { id: number; call: Call; side2: number; short: boolean };
const bank: Bank = {};
const port = self as unknown as { onmessage: (e: MessageEvent<Ask>) => void; postMessage(m: unknown, t: Transferable[]): void };
port.onmessage = ({ data }) => {
  if ('bank' in data) { Object.assign(bank, data.bank); return; }
  const r: Rendered = data.short ? renderAnswer(data.call, bank) : render(data.call, bank, 0, data.side2);
  port.postMessage({ id: data.id, r }, [r.L.buffer, r.R.buffer]);
};
