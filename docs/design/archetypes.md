# Tower archetypes: what the forge can build

A tower is one **Delivery** + one **Element** (+ a grafted second element) + up to 3 **Modifiers** (more with
levels and relics) + an optional **Trigger → Bonus cast**, then specialisation paths at levels 3/6/9 and
socketed Cores. This file audits which classic tower-defence roles that grammar can actually express.

Verdicts: **Strong** (a clear, distinct build exists), **Weak** (buildable but it doesn't feel like the role,
or it's numerically indistinct), **Missing** (no parts express it).

## Audit (before this pass)

| Archetype | How you build it today | Verdict | Why |
|---|---|---|---|
| Sniper | Gatling + Overcharge ×2, Sharpshooter spec | **Weak** | Overcharge is +80% dmg / −30% rate: two of them make a 23-dmg bolt at 4.4/s. Per hit that is only ~4× a Hasten gatling and range tops out at 17 m (+35% at L3). Nothing ignores armour, nothing favours big targets, the projectile is still a slow ballista bolt. It reads as "a slower gatling", not a rifle. |
| Machine gun | Gatling (+ Hasten, Belt-Fed) | **Weak** | The base Gatling already *is* 9 shots/s, but there is no wind-up, no heat, no spray: Hasten just makes the number bigger. Indistinct from a slightly stronger bolt tower. |
| Artillery / AoE | Siege Orb, Sky Anchor, Detonator on anything | **Strong** | Lobbed 3.4 m bursts, meteors on the densest cluster, Fracture cluster-bombs. |
| DoT / affliction | Ember (burn), Blight (venom) | **Weak** | Two DoTs only. Burn does not stack (strongest wins), venom stacks without cap. No status that rewards *movement*, no "damage taken" debuff, no way to cash stacks in. Spreading exists only as hard-coded element riders (burn/venom on death) and a relic. |
| Seeker / hunter | Seeker mod (homing), Familiar Kiln | **Weak** | Homing steers into the *nearest* foe. Tower targeting is a hidden cycle on the tower panel (First / Strong / Elite / Air / Cluster / Last / Close) and is never part of the build; no Weakest/execute, Fastest, Nearest-the-Fortress or Most-afflicted. |
| Control (slow / stun / displace) | Rime (chill → freeze), Storm (micro-stun), Void (pull, lift), Colossus knockback | **Strong** | Several distinct levers, plus Steam / Gauss reactions. |
| Chain | Tesla Coil, Conductor, Storm Filament | **Strong** | Instant zaps, chain jumps, Stormgun evolution. |
| Summoner | Familiar Kiln, Mitosis, The Pack / Brood / Alpha | **Strong** | Hunting familiars that multiply. |
| Support / aura | Resonance Crystal | **Weak** | One part (+20 % dmg, +10 % rate to neighbours). Nothing that debuffs foes for the other towers. |
| Economy | Midas Ingot, Market Crash, gold relics | **Strong** | Double bounty, damage grows with hoard. |
| Trap / mine | Rune Layer (+ Cluster Mines, Minefield) | **Strong** | Road mines, cluster bomblets. |
| Beam | Focus Lens (ramp), Lighthouse (Halo), Railgun evolution | **Strong** | Ramping single target, sweeping lighthouse, pierce line. |
| Rail / line pierce | Focus Lens + Lance Tip (beam pierce line) | **Weak** | Only beams draw lines; bolts pierce 3 foes in whatever order they happen to meet them. |
| Execute | none | **Missing** | No part rewards finishing low-HP foes. |
| Odd ones | Event Horizon (black holes), Boomerang, Halo orbit, recursion triggers, split payloads | **Strong** | The "broken combos" pillar. |

## Gaps this pass fills

1. **Targeting as a forge choice** (Seeker / hunter, Execute). The recipe carries a priority, the forge shows it,
   the tower panel shows and cycles it.
2. **Sniper** via a Longshot Scope and a Rail Slug.
3. **Machine gun** via Spin-Up Barrels (wind-up, heat, spray).
4. **DoT depth** via Serrated (Bleed), Hex (Curse), Contagion and Catalyst (Detonate), with one stacking-rules table.
