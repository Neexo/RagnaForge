// Nomes dos sprites do personagem — mesmas regras do jogo (hll, N3s, D3s, vll).
// Os arquivos (PNG + JSON de quadros) ficam em public/assets/sprites/{job,acc,weapon}
// quando baixados com `npm run extract -- --sprites`.
import { gd, equipItem } from './data';
import type { Hero } from '../types/game';

/** Jobs que têm sprite de corpo próprio (Rn no jogo). */
const SPRITE_JOBS = new Set([
  'Novice', 'Swordman', 'Mage', 'Archer', 'Acolyte', 'Merchant', 'Thief', 'Knight', 'Crusader', 'Wizard', 'Sage', 'Hunter', 'Bard',
  'Dancer', 'Priest', 'Monk', 'Assassin', 'Rogue', 'Blacksmith', 'Alchemist', 'Lord Knight', 'Paladin', 'High Wizard', 'Scholar',
  'Sniper', 'Clown', 'Gypsy', 'High Priest', 'Champion', 'Assassin Cross', 'Stalker', 'Whitesmith', 'Creator', 'Rune Knight',
  'Royal Guard', 'Guillotine Cross', 'Shadow Chaser', 'Ranger', 'Minstrel', 'Wanderer', 'Warlock', 'Sorcerer', 'Arch Bishop', 'Sura',
  'Mechanic', 'Genetic', 'Gunslinger', 'Rebellion', 'Taekwon', 'Star Gladiator', 'Soul Linker', 'Star Emperor', 'Soul Reaper', 'Ninja',
  'Kagerou', 'Oboro',
]);
const ONLY_MALE = new Set(['Bard', 'Clown', 'Minstrel', 'Kagerou']);
const ONLY_FEMALE = new Set(['Dancer', 'Gypsy', 'Wanderer', 'Oboro']);

export interface Look {
  hair: number;
  hairColor: number;
  mounted?: boolean;
}

export interface SpriteSet {
  body: string | null;
  head: string | null;
  hats: string[];
  weapon: string | null;
  shield: string | null;
}

const snake = (s: string) => s.toLowerCase().replace(/ /g, '_');

/** o1/hll: corpo. */
function bodySprite(job: string, gender: 'm' | 'f', mounted: boolean): string | null {
  const sp = gd().sprites;
  const n = sp.jobAlias[job] ?? job;
  if (!SPRITE_JOBS.has(n)) return null;
  const g = ONLY_MALE.has(n) ? 'm' : ONLY_FEMALE.has(n) ? 'f' : gender;
  const m = mounted ? sp.mounts[n] : null;
  const name = m ? `${m.sprite}_${g}` : `${snake(n)}_${g}`;
  return sp.bodies[name] ? name : null;
}

/** N3s: arma e escudo. */
function gearSprites(h: Hero): { weapon: string | null; shield: string | null } {
  const sp = gd().sprites;
  const t = snake(h.job);
  const n = sp.transAlias[t];
  const weapons = new Set(sp.weapons);
  const pick = (A: string) => {
    const c = `${t}_${h.gender}_${A}`;
    if (weapons.has(c)) return c;
    if (n) {
      const r = `${n}_${h.gender}_${A}`;
      if (weapons.has(r)) return r;
    }
    return null;
  };
  let weapon: string | null = null;
  let shield: string | null = null;
  const rh = h.equip.rightHand ? equipItem(h.equip.rightHand.aegis) : undefined;
  if (rh?.subType && sp.weaponType[rh.subType]) weapon = pick(sp.weaponType[rh.subType]);
  const lh = h.equip.leftHand ? equipItem(h.equip.leftHand.aegis) : undefined;
  if (lh?.view && lh.view >= 1 && lh.view <= 4) shield = pick(`s${lh.view}`);
  return { weapon, shield };
}

/** D3s: chapéus (baixo, topo, meio). */
function hatSprites(h: Hero): string[] {
  const views = new Set(gd().sprites.hatViews);
  const out: string[] = [];
  for (const slot of ['headLow', 'headTop', 'headMid'] as const) {
    const p = h.equip[slot];
    const v = p ? equipItem(p.aegis)?.view : undefined;
    if (v != null && views.has(v)) out.push(`${v}_${h.gender}`);
  }
  return out;
}

/** vll: cabeça. */
export function headSprite(gender: 'm' | 'f', hair: number, color: number): string {
  const sp = gd().sprites;
  const n = Math.max(1, Math.min(sp.hairMax, hair || sp.hairDefault));
  const c = Math.max(0, Math.min(sp.hairColors - 1, color || 0));
  return `head_${n}_${gender}_c${c}`;
}

export function spriteSet(h: Hero, look: Look): SpriteSet {
  const body = bodySprite(h.job, h.gender, !!look.mounted);
  const g = gearSprites(h);
  return { body, head: headSprite(h.gender, look.hair, look.hairColor), hats: hatSprites(h), ...g };
}

export const DEFAULT_LOOK: Look = { hair: 2, hairColor: 0 };
export const canMount = (job: string) => !!gd().sprites.mounts[gd().sprites.jobAlias[job] ?? job];
