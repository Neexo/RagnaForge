// Builds individuais extras contra o simulador OFICIAL, em 3 alvos (capturados por
// scripts/official-capture.mjs): alvo padrão do oficial (Poring, boneco), chefe (Ifrit, Nv 175) e
// monstro comum (Rigid Sky Deleter). Compara tudo o que o builder oficial exibe: ficha, intervalo,
// DPS, dano por golpe, crítico, bloco "No combate", arquétipo ativo, multiplicador de cada arquétipo
// e nível efetivo dos buffs (potência). Valores com arredondamento de tela são comparados no mesmo formato.
import { describe, expect, it } from 'vitest';
import padrao from './fixtures/official-builds-extra.json';
import ifrit from './fixtures/official-builds-extra-ifrit.json';
import comum from './fixtures/official-builds-extra-comum.json';
import { loadData } from './helpers';
import { decodeHash } from '../src/utils/share';
import { evaluate } from '../src/engine/build';

const data = loadData();
const n1 = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });
const n2 = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2, minimumFractionDigits: 2 });
const pctTxt = (x: number) => `${n1.format(x * 100)}%`;
const multTxt = (x: number) => `×${n1.format(x)}`;
const alvoId = (mob: string | undefined) => (mob ? data.targets.targets.find((t) => t.mob.name === mob)!.id : undefined);

const SETS: [string, typeof padrao, string | undefined][] = [
  ['alvo padrão (Poring)', padrao, undefined],
  ['chefe Ifrit', ifrit as typeof padrao, alvoId('Ifrit')],
  ['comum Rigid Sky Deleter', comum as typeof padrao, alvoId('Rigid Sky Deleter')],
];

for (const [label, fixture, alvo] of SETS) {
  describe(`builds extras = simulador oficial · ${label}`, () => {
    for (const b of fixture.builds) {
      it(`${b.nome} · ${b.config}`, async () => {
        const r = await decodeHash(b.hash);
        expect(r).not.toBeNull();
        // o oficial ignora a extensão "alvo" do link: usamos o mesmo alvo escolhido na captura
        const ev = evaluate({ ...r!.build, alvo });
        const o = b.oficial!;
        for (const k of ['maxHp', 'maxSp', 'atk', 'matk', 'def', 'mdef', 'hit', 'flee', 'crit'] as const)
          expect(Math.round((ev.sheet as unknown as Record<string, number>)[k]), k).toBe(o[k]);
        expect(ev.sheet.interval, 'intervalo').toBe(o.interval);
        expect(Math.round(ev.fight.dps), 'DPS').toBe(o.dps);
        expect(ev.fight.perCast, 'dano por golpe').toBe(o.porGolpe);
        expect(n1.format(ev.fight.critRate * 100), 'crítico %').toBe(n1.format(o.critPct!));
        expect(n1.format(ev.fight.critMult), 'multiplicador crítico').toBe(n1.format(o.critMult!));
        const c = ev.ind.com;
        const mine = { crit: pctTxt(c.crit), critDmg: multTxt(c.critDmg), hpDmg: multTxt(c.hpDmg), summonDmg: multTxt(c.summonDmg), comboDmg: multTxt(c.comboDmg), cdr: pctTxt(c.cdr), red: pctTxt(c.red), redMag: pctTxt(c.redMag), reflexo: pctTxt(c.reflexo) };
        for (const [k, v] of Object.entries(o.combate)) expect(mine[k as keyof typeof mine], `no combate: ${k}`).toBe(v);
        const win = ev.arch.filter((a) => a.ok).sort((x, y) => y.valor - x.valor)[0];
        expect(win ? `${win.nome} ×${n2.format(win.mult)}` : 'nenhum ativo ×1,00', 'arquétipo ativo').toBe(o.arquetipo);
        for (const a of ev.arch) if (o.arquetipos[a.nome as keyof typeof o.arquetipos] != null)
          expect(Number(a.mult.toFixed(2)), `arquétipo ${a.nome}`).toBe(o.arquetipos[a.nome as keyof typeof o.arquetipos]);
        for (const bf of o.buffs) {
          const mineBuff = ev.activeBuffs.find((x) => x.name === bf.nome);
          expect(mineBuff, `buff ${bf.nome}`).toBeTruthy();
          expect(n1.format(mineBuff!.effLv), `nível efetivo de ${bf.nome}`).toBe(n1.format(bf.nivelEfetivo!));
        }
      });
    }
  });
}
