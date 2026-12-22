# Rune audit

Written by `tools/balance/contracts.mts`. One tower beside a real road, enemies walking past, the same fight with and without the rune.
A number is how much more of the enemies’ health is lost with the rune: 1.00 = the slot could as well be empty. **Bold** = the enemies its card is for (`tests/rune-contracts.ts`).
Hex and Resonance are measured with three plain towers beside them, the whole group counted.

## Rune by enemy

| Rune | swarm | brutes | ogres | juggernaut | flyers | undead | shaman | burrower | champions | boss | lone | wall |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Fracture | **1.17** | 1.12 | 1.13 | 1.03 | 1.19 | **1.15** | 1.16 | 1.13 | 1.05 | 1.05 | 1.00 | **1.12** |
| Volley | **1.38** | 1.30 | 1.19 | 1.08 | 1.31 | **1.35** | 1.39 | 1.22 | 1.19 | 1.06 | 1.08 | **1.25** |
| Lance Tip | 1.16 | **1.17** | **1.23** | **1.31** | 1.28 | 1.22 | 1.22 | 1.13 | 1.14 | 1.15 | 1.06 | **1.22** |
| Ricochet | **1.09** | 1.05 | 1.14 | 1.01 | 1.16 | **1.10** | 1.13 | 1.01 | 1.00 | 1.04 | 1.00 | **1.12** |
| Conductor | **1.22** | 1.18 | 1.29 | 1.01 | 1.23 | **1.17** | 1.20 | 1.22 | 1.21 | 0.99 | 0.99 | **1.10** |
| Boomerang | **1.13** | 1.26 | 1.20 | **1.15** | 1.31 | 1.19 | 1.23 | 1.24 | 1.24 | **1.10** | 1.24 | 1.10 |
| Halo | **1.21** | 1.01 | 0.90 | 0.78 | 0.26 | **1.07** | 0.90 | 0.93 | 0.88 | 0.71 | 0.55 | **0.99** |
| Ramjet | **1.23** | **1.27** | 1.43 | **1.49** | 1.26 | 1.26 | 1.39 | 1.23 | 1.26 | **1.28** | 1.63 | 1.20 |
| Seeker | **1.18** | 1.29 | 1.25 | 0.98 | **1.07** | 1.21 | 1.32 | 1.29 | 1.32 | 1.07 | **1.42** | 1.16 |
| Detonator | **1.12** | 1.00 | 0.94 | 0.92 | 1.05 | **1.05** | 0.99 | 1.01 | 0.98 | 0.90 | 1.03 | **1.00** |
| Swell | **1.21** | **1.27** | 1.31 | **1.26** | 1.27 | 1.22 | 1.32 | 1.30 | 1.25 | **1.13** | 1.50 | 1.09 |
| Overcharge | 1.29 | **1.28** | **1.31** | **1.23** | 1.28 | 1.31 | 1.50 | 1.24 | 1.20 | 1.23 | 1.26 | 1.24 |
| Hasten | **1.14** | 1.15 | 1.15 | 1.11 | **1.14** | **1.15** | 1.23 | 1.07 | 1.10 | 1.09 | 1.17 | 1.13 |
| Colossus | **1.25** | 1.24 | 1.28 | 1.15 | 1.25 | **1.29** | 1.20 | 1.23 | 1.19 | 1.13 | 1.17 | **1.14** |
| Residue | **1.24** | 1.27 | 1.73 | 1.67 | 1.00 | **1.19** | 1.21 | 1.32 | 1.22 | 1.45 | 1.29 | **1.21** |
| Mitosis | **1.06** | **1.06** | 1.12 | **1.12** | 1.06 | 1.06 | 1.08 | 1.08 | 1.08 | **1.09** | 1.20 | 1.06 |
| Brittle Hex | **1.22** | 1.10 | 1.03 | 1.02 | 1.02 | **1.13** | 1.10 | 1.03 | 1.02 | 1.06 | 1.00 | **1.16** |
| Resonance Crystal | **1.07** | **1.08** | 1.03 | **1.04** | 1.17 | 1.08 | 1.13 | 1.05 | 1.09 | **1.01** | 1.09 | 1.05 |
| Event Horizon | **1.49** | 1.47 | 1.18 | 1.36 | 1.65 | **1.42** | 1.08 | 1.37 | 1.68 | 1.02 | 1.53 | **1.29** |
| Longshot Scope | 1.39 | 1.68 | **1.99** | **2.05** | 1.30 | 1.62 | 1.88 | 1.33 | 1.43 | **2.01** | 1.50 | 1.47 |
| Rail Slug | **1.41** | **1.46** | **1.46** | **1.47** | 1.27 | 1.42 | 1.48 | 1.41 | 1.20 | 1.40 | 1.09 | **1.51** |
| Spin-Up Barrels | **1.28** | 1.43 | 1.63 | **1.60** | 1.21 | 1.35 | 1.49 | 1.33 | 1.26 | **1.49** | 1.25 | 1.29 |
| Serrated Edge | 1.11 | 1.26 | **1.52** | **1.64** | 1.12 | 1.17 | 1.18 | 1.26 | 1.26 | **1.46** | 1.41 | 1.12 |
| Hex Mark | 1.09 | 1.14 | **1.26** | **1.24** | 1.09 | 1.11 | 1.13 | 1.14 | 1.14 | **1.24** | 1.24 | 1.10 |
| Catalyst | 1.48 | 1.47 | **1.42** | **1.27** | 1.44 | 1.47 | 1.49 | 1.29 | 1.16 | **1.25** | 1.31 | 1.57 |

## Rune by weapon

Against the enemies it is for: alone / beside two common runes.

| Rune | Gatling | Siege Orb | Focus Lens | Tesla Coil | Pulse Obelisk | Mine Layer | Familiar Kiln | Sky Anchor | Harpoon Gun | Boulder Cradle |
|---|---|---|---|---|---|---|---|---|---|---|
| Fracture | 1.30 / 1.39 | 1.02 / 1.02 | 1.49 / 1.12 | – | 1.00 / 1.00 | 1.15 / 1.09 | 1.07 / 1.07 | 1.05 / 1.08 | 1.43 / 1.46 | 1.44 / 1.68 |
| Volley | 1.44 / 1.01 | 1.62 / 1.11 | 1.17 / 0.91 | 1.78 / 1.17 | – | 1.73 / 1.14 | 1.73 / 1.19 | 1.72 / 1.22 | 1.35 / 1.40 | 1.58 / 1.14 |
| Lance Tip | 1.36 / 1.35 | – | 1.34 / 1.15 | – | – | – | 1.21 / 1.27 | – | 1.37 / 1.33 | 1.35 / 1.30 |
| Ricochet | 1.18 / 1.20 | – | – | – | – | – | 1.09 / 1.10 | – | – | 1.40 / 1.54 |
| Conductor | 1.40 / 1.52 | 1.05 / 1.07 | 1.32 / 1.07 | 1.16 / 1.14 | 1.01 / 1.01 | 1.09 / 1.06 | 1.08 / 1.08 | 1.05 / 1.05 | 1.52 / 1.44 | 1.29 / 1.21 |
| Boomerang | 1.25 / 1.25 | – | – | – | – | – | – | – | – | 1.03 / 1.04 |
| Halo | 1.08 / 1.42 | 1.30 / 1.41 | 0.82 / 0.67 | – | – | – | – | – | – | – |
| Ramjet | 1.19 / 1.17 | 1.29 / 1.35 | 1.59 / 1.56 | – | – | – | 1.32 / 1.43 | – | – | 1.19 / 1.14 |
| Seeker | 1.30 / 1.80 | 0.92 / 0.98 | – | – | – | – | – | – | – | 1.30 / 1.37 |
| Detonator | 1.30 / 1.48 | 0.97 / 0.98 | 1.13 / 0.92 | 0.97 / 0.96 | 0.96 / 0.94 | 1.00 / 0.97 | 0.86 / 0.89 | 0.97 / 0.97 | 1.33 / 1.24 | 1.36 / 1.33 |
| Swell | 1.15 / 1.15 | 1.13 / 1.27 | 1.20 / 1.16 | – | 1.43 / 1.44 | 1.11 / 1.13 | 1.25 / 1.33 | – | – | 1.16 / 1.31 |
| Overcharge | 1.26 / 1.21 | 1.29 / 1.30 | 1.18 / 1.20 | 1.26 / 1.24 | 1.32 / 1.29 | 1.23 / 1.27 | 1.26 / 1.30 | 1.24 / 1.25 | 1.55 / 1.43 | 1.29 / 1.27 |
| Hasten | 1.20 / 1.18 | 1.11 / 1.15 | 1.21 / 1.21 | 1.23 / 1.15 | 1.13 / 1.05 | 1.18 / 1.10 | 1.11 / 1.13 | 1.17 / 1.06 | 1.34 / 1.08 | 1.12 / 1.09 |
| Colossus | 1.33 / 1.25 | 1.25 / 1.28 | 1.12 / 1.12 | 1.15 / 1.15 | 1.38 / 1.03 | 1.27 / 1.30 | 1.23 / 1.28 | 1.33 / 1.33 | 1.32 / 1.11 | 1.35 / 1.39 |
| Residue | 1.53 / 1.52 | 1.11 / 1.10 | 1.12 / 1.02 | 1.32 / 1.30 | 1.11 / 1.08 | 1.34 / 1.32 | 1.20 / 1.19 | 1.10 / 1.08 | 1.32 / 1.22 | 1.24 / 1.18 |
| Mitosis | 1.11 / 1.14 | 1.10 / 1.10 | – | 1.10 / 1.03 | – | – | 1.04 / 1.01 | – | 1.09 / 1.11 | 1.09 / 1.03 |
| Brittle Hex | 1.38 / 1.40 | 1.11 / 1.12 | 1.19 / 1.07 | 1.25 / 1.38 | 1.06 / 1.05 | 1.19 / 1.22 | 1.04 / 1.10 | 1.08 / 1.09 | 1.49 / 1.22 | 1.06 / 1.12 |
| Resonance Crystal | 1.09 / 1.06 | 1.07 / 1.04 | 1.02 / 1.02 | 1.12 / 1.06 | 1.07 / 1.02 | 1.09 / 1.04 | 1.13 / 1.09 | 1.01 / 0.95 | 1.01 / 0.97 | 1.07 / 1.00 |
| Event Horizon | 1.87 / 1.91 | 1.20 / 1.10 | 1.72 / 1.32 | 1.50 / 1.69 | – | – | – | 1.25 / 1.26 | 1.50 / 1.36 | 1.08 / 1.19 |
| Longshot Scope | 2.63 / 2.43 | 2.03 / 2.01 | 1.44 / 1.45 | 2.36 / 2.49 | 1.95 / 2.15 | 1.92 / 2.05 | 2.09 / 2.41 | 1.66 / 1.65 | 2.43 / 2.14 | 1.45 / 1.90 |
| Rail Slug | 1.46 / 1.46 | – | – | – | – | – | – | – | – | – |
| Spin-Up Barrels | 1.59 / 1.61 | 1.38 / 1.46 | – | 1.45 / 1.58 | – | 1.31 / 1.43 | 1.33 / 1.46 | 1.39 / 1.42 | – | – |
| Serrated Edge | 1.24 / 1.11 | 1.79 / 1.73 | 1.18 / 1.16 | 1.60 / 1.28 | 1.68 / 1.77 | 1.64 / 1.41 | 1.66 / 1.48 | 1.71 / 1.73 | 1.60 / 1.55 | 1.84 / 1.96 |
| Hex Mark | 1.26 / 1.30 | 1.18 / 1.28 | 1.25 / 1.27 | 1.26 / 1.30 | 1.18 / 1.24 | 1.21 / 1.29 | 1.24 / 1.30 | 1.15 / 1.28 | 1.25 / 1.27 | 1.07 / 1.20 |
| Catalyst | 1.64 / 1.67 | 1.18 / 1.35 | 1.20 / 1.19 | 1.42 / 1.62 | 1.30 / 1.34 | 1.29 / 1.52 | 1.26 / 1.54 | 1.12 / 1.37 | 1.05 / 1.07 | 1.07 / 1.33 |

## What breaks its promise

| Rune | Weapon | Fault | Alone | Beside two | Everybody else | Metres walked |
|---|---|---|---|---|---|---|
| Halo | Focus Lens | worse than an empty slot | 0.82 | 0.67 | 0.32 | -1.9 |
| Detonator | Familiar Kiln | worse than an empty slot | 0.86 | 0.89 | 0.67 | -4.2 |
| Volley | Focus Lens | worse than an empty slot | 1.17 | 0.91 | 0.91 | -3.8 |
| Detonator | Focus Lens | worse than an empty slot | 1.13 | 0.92 | 0.91 | -4.9 |
| Seeker | Siege Orb | worse than an empty slot; better against everybody else | 0.92 | 0.98 | 1.10 | 0.2 |
| Detonator | Pulse Obelisk | worse than an empty slot; better against everybody else | 0.96 | 0.94 | 1.00 | -4.9 |
| Resonance Crystal | Sky Anchor | worse than an empty slot | 1.01 | 0.95 | 1.01 | -2.9 |
| Detonator | Tesla Coil | worse than an empty slot | 0.97 | 0.96 | 0.97 | -2.3 |
| Detonator | Sky Anchor | worse than an empty slot | 0.97 | 0.97 | 0.98 | -5.4 |
| Resonance Crystal | Harpoon Gun | worse than an empty slot | 1.01 | 0.97 | 1.01 | -0.9 |
| Detonator | Mine Layer | does nothing | 1.00 | 0.97 | 0.95 | -1.1 |
| Detonator | Siege Orb | does nothing | 0.97 | 0.98 | 0.98 | -8.0 |
| Fracture | Pulse Obelisk | does nothing | 1.00 | 1.00 | 1.03 | -1.8 |
| Resonance Crystal | Boulder Cradle | weak beside other runes | 1.07 | 1.00 | 1.07 | -1.7 |
| Conductor | Pulse Obelisk | does nothing | 1.01 | 1.01 | 1.02 | -1.0 |
| Volley | Gatling | weak beside other runes | 1.44 | 1.01 | 1.04 | -1.6 |
| Mitosis | Familiar Kiln | does nothing | 1.04 | 1.01 | 1.03 | -0.6 |
| Residue | Focus Lens | weak beside other runes | 1.12 | 1.02 | 1.02 | -0.1 |
| Resonance Crystal | Focus Lens | weak beside other runes; better against everybody else | 1.02 | 1.02 | 1.10 | -1.4 |
| Resonance Crystal | Pulse Obelisk | does nothing | 1.07 | 1.02 | 1.10 | -0.2 |
| Fracture | Siege Orb | does nothing | 1.02 | 1.02 | 1.04 | -4.2 |
| Mitosis | Tesla Coil | does nothing | 1.10 | 1.03 | 1.07 | -0.2 |
| Boomerang | Boulder Cradle | does nothing | 1.03 | 1.04 | 1.09 | 0.2 |
| Colossus | Pulse Obelisk | weak beside other runes | 1.38 | 1.03 | 1.20 | -20.8 |
| Mitosis | Boulder Cradle | weak beside other runes; better against everybody else | 1.09 | 1.03 | 1.13 | -2.8 |
| Resonance Crystal | Siege Orb | does nothing; better against everybody else | 1.07 | 1.04 | 1.13 | -2.0 |
| Brittle Hex | Familiar Kiln | does nothing | 1.04 | 1.10 | 1.03 | -1.1 |
| Resonance Crystal | Mine Layer | weak beside other runes | 1.09 | 1.04 | 1.10 | -1.7 |
| Fracture | Sky Anchor | weak alone | 1.05 | 1.08 | 1.03 | -5.8 |
| Conductor | Sky Anchor | does nothing | 1.05 | 1.05 | 1.10 | -0.1 |
| Conductor | Siege Orb | does nothing; better against everybody else | 1.05 | 1.07 | 1.16 | -1.2 |
| Hasten | Pulse Obelisk | weak beside other runes | 1.13 | 1.05 | 1.08 | -3.9 |
| Brittle Hex | Pulse Obelisk | does nothing | 1.06 | 1.05 | 1.02 | -0.8 |
| Catalyst | Harpoon Gun | does nothing | 1.05 | 1.07 | 1.03 | 1.3 |
| Brittle Hex | Boulder Cradle | weak alone | 1.06 | 1.12 | 1.04 | -7.7 |
| Conductor | Mine Layer | weak beside other runes; better against everybody else | 1.09 | 1.06 | 1.18 | -1.0 |
| Resonance Crystal | Gatling | weak beside other runes | 1.09 | 1.06 | 1.11 | -0.8 |
| Resonance Crystal | Tesla Coil | weak beside other runes | 1.12 | 1.06 | 1.08 | -2.0 |
| Hasten | Sky Anchor | weak beside other runes | 1.17 | 1.06 | 1.16 | -4.8 |
| Hex Mark | Boulder Cradle | weak alone | 1.07 | 1.20 | 1.14 | -0.0 |
| Conductor | Focus Lens | weak beside other runes | 1.32 | 1.07 | 1.09 | -3.7 |
| Brittle Hex | Focus Lens | weak beside other runes | 1.19 | 1.07 | 1.02 | -3.4 |
| Fracture | Familiar Kiln | does nothing | 1.07 | 1.07 | 1.08 | -4.2 |
| Catalyst | Boulder Cradle | weak alone | 1.07 | 1.33 | 1.24 | -0.9 |
| Halo | Gatling | weak alone | 1.08 | 1.42 | 1.01 | -4.4 |
| Residue | Sky Anchor | weak beside other runes; better against everybody else | 1.10 | 1.08 | 1.40 | -9.7 |
| Conductor | Familiar Kiln | weak beside other runes | 1.08 | 1.08 | 1.12 | -4.3 |
| Hasten | Harpoon Gun | weak beside other runes | 1.34 | 1.08 | 1.14 | -0.4 |
| Event Horizon | Boulder Cradle | weak alone | 1.08 | 1.19 | 1.00 | -2.7 |
| Brittle Hex | Sky Anchor | weak alone | 1.08 | 1.09 | 1.03 | -4.9 |
| Residue | Pulse Obelisk | weak beside other runes; better against everybody else | 1.11 | 1.08 | 1.30 | -0.1 |
| Resonance Crystal | Familiar Kiln | weak beside other runes | 1.13 | 1.09 | 1.15 | -1.6 |
| Mitosis | Harpoon Gun | weak alone | 1.09 | 1.11 | 1.10 | -2.6 |
| Fracture | Mine Layer | weak beside other runes | 1.15 | 1.09 | 1.09 | -2.9 |
| Hasten | Boulder Cradle | weak beside other runes | 1.12 | 1.09 | 1.00 | -9.8 |
| Ricochet | Familiar Kiln | weak alone | 1.09 | 1.10 | 1.03 | -1.4 |
| Event Horizon | Siege Orb | better against everybody else | 1.20 | 1.10 | 1.34 | -17.7 |
| Mitosis | Siege Orb | weak alone | 1.10 | 1.10 | 1.09 | -1.0 |
| Hasten | Mine Layer | weak beside other runes | 1.18 | 1.10 | 1.13 | -1.0 |
| Residue | Siege Orb | better against everybody else | 1.11 | 1.10 | 1.35 | -0.1 |
| Catalyst | Sky Anchor | better against everybody else | 1.12 | 1.37 | 1.35 | -8.0 |
| Swell | Siege Orb | better against everybody else | 1.13 | 1.27 | 1.32 | -15.5 |
| Swell | Boulder Cradle | better against everybody else | 1.16 | 1.31 | 1.54 | -4.8 |
| Catalyst | Siege Orb | better against everybody else | 1.18 | 1.35 | 1.40 | -7.0 |
| Residue | Boulder Cradle | better against everybody else | 1.24 | 1.18 | 1.86 | 3.4 |
| Catalyst | Focus Lens | better against everybody else | 1.20 | 1.19 | 1.36 | 3.1 |
| Residue | Familiar Kiln | better against everybody else | 1.20 | 1.19 | 1.29 | -0.1 |
| Boomerang | Gatling | better against everybody else | 1.25 | 1.25 | 1.34 | -0.9 |
| Event Horizon | Sky Anchor | better against everybody else | 1.25 | 1.26 | 1.36 | -27.6 |
| Overcharge | Familiar Kiln | better against everybody else | 1.26 | 1.30 | 1.36 | -0.0 |
| Catalyst | Familiar Kiln | better against everybody else | 1.26 | 1.54 | 1.60 | 0.0 |
| Residue | Tesla Coil | better against everybody else | 1.32 | 1.30 | 1.42 | -0.2 |
| Catalyst | Pulse Obelisk | better against everybody else | 1.30 | 1.34 | 1.44 | 0.2 |
| Residue | Mine Layer | better against everybody else | 1.34 | 1.32 | 1.54 | -2.4 |
| Detonator | Boulder Cradle | better against everybody else | 1.36 | 1.33 | 1.58 | 0.5 |

## Notes

### What was broken and is repaired

| Card | What went wrong | Now |
|---|---|---|
| Boomerang on a Gatling | a round that reached the ground never came home | x1.25 against those it is for, up to x1.6 |
| Halo | each shot hit an enemy once in six seconds, and its ring often missed whoever stood still | a hit every lap, out where the target is; flyers stay out of reach |
| Detonator and Boomerang on a Gatling | silently took away its run through two more enemies | it keeps it; only a Longshot stops in the first |
| Catalyst with poison | wiped the poison before it had grown, half the damage on what lives long | the poison stays and grows, and bursts at most every 5 s |
| Volley on a Focus Lens | the extra beams were half beams | whole beams |
| Mitosis and Twin Souls on a Familiar Kiln | split-off familiars split again without end: 27 times the bare tower in a crowd with two Longshots | they do not split again; about 6 times |
| Plague Censer | passed poison on at its first strength | as strong as it had grown |

### Weak, and a question of numbers, not a fault

- **Resonance Crystal** adds 1 to 9% to the group in the table above; the towers beside it here are plain ones.
- **Detonator** only pays on a Gatling, a Harpoon Gun and a Boulder Cradle, and alone on a Focus Lens. Weapons that already explode lose 15% and gain width the limit on crowds eats.
- **Fracture, Conductor and Brittle Hex** do little on a Pulse Obelisk, whose pulse already meets everybody.
- **Volley** a second time (the "beside" figures have one already) adds nothing on a Gatling and costs on a Focus Lens.
- **Mitosis** adds about as much as its share of twin shots, 1 to 14%.

Most of these have a changed version behind a switch, see [runes.md](runes.md).

### Keystones, Laws and relics

Measured alone on one tower at level 6. Those that add under 5%: Plague Censer x1.00, Echo Chamber x1.00 to 1.04, Eternal Pyre x1.01 to 1.03, Twin Souls x1.03 to 1.04, Bloodmoon Pact x1.03 to 1.04, Splinterheart x0.89 to 1.03. Usury pays in gold (x1.26 to 1.41) and costs damage, as it says.

### How it stays true

- `tests/rune-gains.test.ts`: every rune on every weapon that takes it adds at least 5% against somebody it is for. Known exceptions are listed there with their reason.
- `tests/rune-contracts.test.ts`: a new rune, path, Keystone or relic fails until its promise is written down.
- `tests/no-dud.test.ts`: no pair of runes leaves a weapon doing nothing to an enemy in range.
- `tests/bare-towers.test.ts`: no plain tower gains or loses a third of its damage unnoticed.

The tables were measured on f63e097, the Boulder Cradle on 29b837e, all switches off. Repeat them on GitHub by changing `tools/balance/audit.json`, then `contracts.mts report <files> docs/design/rune-audit.md`; these notes are kept.
