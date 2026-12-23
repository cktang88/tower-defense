// The settings screen: picture, sound and play in three groups, and erasing far from everything else.
import { QUALITIES, type QualityId } from '../perf/governor';
import { saveMeta, type Meta } from '../game/run';
import { everything } from '../game/stages';
import { allRewards } from '../game/meta';
import { PAUSE_KEY } from './inspector';
import { settingsState } from './screen-state';

const icon = (n: string) => `<i class="gi gi-${n}"></i>`;

const row = (name: string, control: string, note = '', wide = false) => `<div class="su-row${wide ? ' wide' : ''}"><div class="su-name"><b>${name}</b>${note ? `<small>${note}</small>` : ''}</div><div class="su-pick">${control}</div></div>`;
/** a brass knob on a notched rail: every notch is a button with its word above it */
const notches = (act: string, now: unknown, list: readonly (readonly [string | number, string])[]) =>
  `<div class="rail" style="--n:${list.length}">${list.map(([v, t]) => `<button class="${now === v ? 'on' : ''}" aria-pressed="${now === v}" data-act="${act}" data-arg="${v}">${t}<i></i></button>`).join('')}</div>`;
/** a throw lever; its lamp burns while the thing is on */
const lever = (key: string, on: boolean, name: string) => `<button class="lever ${on ? 'on' : ''}" role="switch" aria-checked="${on}" aria-label="${name}" data-act="toggle" data-arg="${key}"><i></i><b>${on ? 'On' : 'Off'}</b></button>`;
/** a knob that slides in a channel of molten metal */
const slide = (key: 'volume' | 'music', v: number, name: string) => `<input type="range" min="0" max="100" step="5" value="${Math.round(v * 100)}" style="--v:${v}" data-slide="${key}" aria-label="${name}"><output>${Math.round(v * 100)}%</output>`;

export function settingsHTML(meta: Meta, text: Record<QualityId, string>, sure = false): string {
  const s = meta.settings, flag = s as unknown as Record<string, boolean>;
  return `<div class="panel parch su" data-screen><button class="btn small close" data-act="screen" data-arg="menu" title="Back (Esc)">${icon('close')}</button>
    <h1>Settings</h1><i class="rule"></i>
    <div class="su-page"><section>
    <h3>Picture</h3>
    ${row('Graphics', notches('quality', s.quality, QUALITIES.map((q) => [q, q[0].toUpperCase() + q.slice(1)] as const)), (text[s.quality as QualityId] ?? '').split(/[:.]/)[0], true)}
    ${row('Interface size', notches('uiscale', s.uiScale, [[0.85, '85%'], [1, '100%'], [1.15, '115%'], [1.3, '130%']]), '', true)}
    ${row('Road marks', notches('routes', s.routes ?? 'build', [['build', 'While building'], ['always', 'Always'], ['off', 'Off']]), 'P shows or hides them', true)}
    ${row('Health bars', notches('bars', s.bars ?? 'auto', [['auto', 'Automatic'], ['always', 'Always'], ['never', 'Never']]), 'Automatic: only strong enemies in a crowd', true)}
    ${row('Screen shake', lever('shake', s.shake, 'Screen shake'))}
    ${row('Damage numbers', lever('numbers', s.numbers, 'Damage numbers'))}
    </section><section>
    <h3>Sound</h3>
    ${row('Sound', lever('mute', !s.mute, 'Sound'))}
    ${row('Effects', slide('volume', s.volume, 'Volume of the effects'))}
    ${row('Music', slide('music', s.music ?? 0.6, 'Volume of the music'))}
    <h3>Play</h3>
    ${row('Camera speed', notches('camspeed', s.camSpeed ?? 1, [[0.6, 'Slow'], [1, 'Normal'], [1.6, 'Fast']]), 'Zooming, turning and moving by key', true)}
    ${row('Forge step by step', lever('forgeFree', !flag.forgeFree, 'Forge step by step'), 'One question at a time')}
    ${row('Pause while inspecting', lever(PAUSE_KEY, !!flag[PAUSE_KEY], 'Pause while inspecting'), 'The battle waits while you look at an enemy')}
    ${allRewards(meta) && everything(meta) ? '' : row('Unlock everything', sure ? '<button class="btn small" data-act="open-ask">Not now</button><button class="btn primary small" data-act="open-whole">Unlock</button>' : '<button class="btn small" data-act="open-ask">Unlock</button>', sure ? 'This cannot be undone' : 'Weapons, Keystones, Masters, looks, Danger')}
    </section></div>
    <div class="su-erase">${settingsState.erase
    ? `<span>Every goal, unlock and record will be gone for good.</span><button class="btn small" data-act="wipe" data-arg="no">Keep it</button><button class="btn danger small" data-act="wipe" data-arg="yes">Erase it all</button>`
    : '<button class="su-quiet" data-act="wipe">Erase all progress…</button>'}</div></div>`;
}

/** a slider is heard while it moves; the screen is not drawn again, so the thumb and the focus stay */
export function onSlide(e: Event, meta: Meta) {
  const n = e.target as HTMLInputElement, key = n.dataset?.slide as 'volume' | 'music' | undefined;
  if (!key) return;
  meta.settings[key] = Number(n.value) / 100;
  n.style.setProperty('--v', String(meta.settings[key]));
  (n.nextElementSibling as HTMLElement).textContent = `${n.value}%`;
  if (e.type === 'change') saveMeta(meta);
}
