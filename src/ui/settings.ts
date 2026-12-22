// The settings screen: picture, sound and play in three groups, and erasing far from everything else.
import { QUALITIES, type QualityId } from '../perf/governor';
import { saveMeta, type Meta } from '../game/run';
import { everything } from '../game/stages';
import { PAUSE_KEY } from './inspector';

const icon = (n: string) => `<i class="gi gi-${n}"></i>`;

/** erasing asks once more, on the same screen */
export const settingsState = { erase: false };

const row = (name: string, control: string, note = '') => `<div class="su-row"><div class="su-name"><b>${name}</b>${note ? `<small>${note}</small>` : ''}</div><div class="su-pick">${control}</div></div>`;
const pick = (act: string, now: unknown, list: readonly (readonly [string | number, string])[]) =>
  `<div class="seg">${list.map(([v, t]) => `<button class="${now === v ? 'on' : ''}" aria-pressed="${now === v}" data-act="${act}" data-arg="${v}">${t}</button>`).join('')}</div>`;
const flip = (key: string, on: boolean, name: string) => `<button class="sw ${on ? 'on' : ''}" role="switch" aria-checked="${on}" aria-label="${name}" data-act="toggle" data-arg="${key}"><i></i>${on ? 'On' : 'Off'}</button>`;
const slide = (key: 'volume' | 'music', v: number, name: string) => `<input type="range" min="0" max="100" step="5" value="${Math.round(v * 100)}" data-slide="${key}" aria-label="${name}"><output>${Math.round(v * 100)}%</output>`;

export function settingsHTML(meta: Meta, text: Record<QualityId, string>, sure = false): string {
  const s = meta.settings, flag = s as unknown as Record<string, boolean>;
  return `<div class="panel su" data-screen><button class="btn small close" data-act="screen" data-arg="menu" title="Back (Esc)">${icon('close')}</button>
    <h1>Settings</h1>
    <h3>Picture</h3>
    ${row('Graphics', pick('quality', s.quality, QUALITIES.map((q) => [q, q[0].toUpperCase() + q.slice(1)] as const)), (text[s.quality as QualityId] ?? '').split(/[:.]/)[0])}
    ${row('Interface size', pick('uiscale', s.uiScale, [[0.85, '85%'], [1, '100%'], [1.15, '115%'], [1.3, '130%']]))}
    ${row('Screen shake', flip('shake', s.shake, 'Screen shake'))}
    ${row('Damage numbers', flip('numbers', s.numbers, 'Damage numbers'))}
    <h3>Sound</h3>
    ${row('Sound', flip('mute', !s.mute, 'Sound'))}
    ${row('Effects', slide('volume', s.volume, 'Volume of the effects'))}
    ${row('Music', slide('music', s.music ?? 0.6, 'Volume of the music'))}
    <h3>Play</h3>
    ${row('Forge step by step', flip('forgeFree', !flag.forgeFree, 'Forge step by step'), 'One question at a time')}
    ${row('Pause while inspecting', flip(PAUSE_KEY, !!flag[PAUSE_KEY], 'Pause while inspecting'), 'The battle waits while you look at an enemy')}
    ${row('Road marks', pick('routes', s.routes ?? 'build', [['build', 'While building'], ['always', 'Always'], ['off', 'Off']]), 'P shows or hides them')}
    ${everything(meta) ? '' : row('Tools', sure ? '<button class="btn small" data-act="open-ask">Not now</button><button class="btn primary small" data-act="open-all">Open all</button>' : '<button class="btn small" data-act="open-ask">Unlock everything</button>', sure ? 'Open every tool and the Long Siege?' : 'They open one at a time as you play')}
    <div class="su-erase">${settingsState.erase
    ? `<span>Every goal, unlock and record will be gone for good.</span><button class="btn small" data-act="wipe" data-arg="no">Keep it</button><button class="btn danger small" data-act="wipe" data-arg="yes">Erase it all</button>`
    : '<button class="su-quiet" data-act="wipe">Erase all progress…</button>'}</div></div>`;
}

/** a slider is heard while it moves; the screen is not drawn again, so the thumb and the focus stay */
export function onSlide(e: Event, meta: Meta) {
  const n = e.target as HTMLInputElement, key = n.dataset?.slide as 'volume' | 'music' | undefined;
  if (!key) return;
  meta.settings[key] = Number(n.value) / 100;
  (n.nextElementSibling as HTMLElement).textContent = `${n.value}%`;
  if (e.type === 'change') saveMeta(meta);
}
