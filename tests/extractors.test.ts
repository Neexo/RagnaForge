// Extratores diante de builds novos do jogo, com trechos SINTÉTICOS (não dependem dos bundles baixados):
// - gemas: a forma antiga (teto da soma por status) e a forma nova do build de 03/12/2026 (sem teto) são
//   reconhecidas; qualquer outra forma bloqueia em vez de chutar;
// - arena dos chefes: as regex não dependem dos nomes minificados (o mesmo código com outros nomes dá o mesmo).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
// @ts-expect-error módulo .mjs sem tipos
import { extractGems } from '../scripts/gems.mjs';
// @ts-expect-error módulo .mjs sem tipos
import { extractArena } from '../scripts/endgame-content.mjs';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rf-extr-'));
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));
const file = (name: string, src: string) => { const f = path.join(dir, name); fs.writeFileSync(f, src); return f; };

const TABLES = 'const ST=[{s:"str",nome:"STR",un:"",grupo:"atributo",tipos:["arma"],motor:"str",faixa:{rare:[1,3],epic:[2,5],legendary:[4,8],mythic:[6,12]}}],' +
  'CF={engastes:{epic:1,legendary:2,mythic:2},limite:{epic:12,legendary:15,mythic:20}},TE={cdr:3,pierce:3,reflect:5,crit:5};function g1(e,a){const t={};for(const l of e)t[l]=1;return t}' +
  'const LP={Right_Hand:"arma",Both_Hand:"arma"},TN=[["arma","de Arma"]],RN=[["rare","Rara"],["epic","Épica"],["legendary","Lendária"],["mythic","Mítica"]],TR={arma:"Arma",escudo:"Escudo"},CO={rare:"#5aa9ff",epic:"#b07cff",legendary:"#ffb340",mythic:"#ff5a6e"};';
const OLD = 'const n4s=1,FAM={atributo:2},MEM={atributo:["str"]};function e4s(e,a=null){var n;if(!((n=e==null?void 0:e.l)!=null&&n.length))return null;return{}}' +
  'function f1(e){const a=globalThis.__GEMA_SOMA_LINHAS__,t=typeof a=="number"&&Number.isFinite(a)?a:n4s;const b=globalThis.__GEMA_SOMA_FAMILIA__??FAM;for(const u of b){const y=MEM[u]??[];}return t}';
const NEW = 'function y4s(e){var t;if(!((t=e==null?void 0:e.l)!=null&&t.length))return null;const a={};for(const n of e.l){const r=ST[n.s];if(!(r!=null&&r.motor)||!Number.isFinite(n.v))continue;}return a}';

describe('extrator de gemas: teto da soma por status', () => {
  it('forma antiga: lê o teto e as famílias', () => {
    const g = extractGems({ gamedataFile: file('old.js', TABLES + OLD), gameChunkFile: null });
    expect(g.somaLinhas).toBe(1);
    expect(g.familias).toEqual([{ id: 'atributo', membros: ['str'], linhas: 2 }]);
  });
  it('forma nova (sem fator nas linhas): sem teto, comprovado pelo código', () => {
    const g = extractGems({ gamedataFile: file('new.js', TABLES + NEW), gameChunkFile: null });
    expect(g.somaLinhas).toBeNull();
    expect(g.familias).toEqual([]);
    expect(g.tetoExtra).toEqual({ cdr: 3, pierce: 3, reflect: 5, crit: 5 });
  });
  it('forma desconhecida (nem uma nem outra): bloqueia', () => {
    expect(() => extractGems({ gamedataFile: file('unk.js', TABLES + 'function x(e,b){return b}'), gameChunkFile: null })).toThrow(/forma nova sem teto/);
    // a forma antiga da função de linha ainda presente sem o marcador também não passa
    expect(() => extractGems({ gamedataFile: file('mix.js', TABLES + NEW + 'function e4s(e,a=null){var n;if(!((n=e==null?void 0:e.l)!=null&&n.length))return null;return{}}'), gameChunkFile: null })).toThrow();
  });
});

describe('arena dos chefes: independente dos nomes minificados', () => {
  const arena = (n: Record<string, string>) =>
    `const ${n.DUR}=6e4,${n.MARC}=["F","E","D","C","B","A","S","SS","SSS"],${n.MV}=[0,5e5,2e6,8e6,3e7,1.2e8,1e9,1.2e10,8e10],${n.JD}=7e3,${n.JM}=1.5,${n.MM}=3,${n.RC}=12e3,${n.RT}=[45e3,25e3],${n.RCAST}=5e3;` +
    `function f(t){x={fase:"luta",startedAt:t,endsAt:t+${n.DUR},lutaMs:0};const ${n.le}=1;if(${n.le}>1){const J=${n.le}>=${n.MM}&&t>=${n.Au}&&${n.wt}.fase!=="janela";if(J){${n.Au}=t+${n.RC};const ${n.G}=${n.wt}.fase==="cast";${n.wt}={fase:"janela",ate:t+${n.JD},quebra:0,alvo:0,danoNoInicio:0},u.anim="die",u.animUntil=t+900,(u.buffs??(u.buffs=[])).push({kind:"def",mult:${n.JM},until:t+${n.JD}})}}` +
    `if(${n.wt}.fase==="padrao"&&${n.gl}<${n.RT}.length&&${n.re}<=${n.RT}[${n.gl}]&&${n.re}>${n.RCAST}+2e3&&t>=${n.Su})${n.gl}++}`;
  const A = { DUR: 'xu', MARC: 'o_', MV: 'n_', JD: 'tr', JM: 'Dm', MM: 'b5', RC: 'y5', RT: 'c_', RCAST: 'Ti', le: 'le', Au: 'Au', wt: 'wt', G: 'G', gl: 'gl', re: 're', Su: 'Su' };
  const B = { DUR: 'Yu', MARC: 'OM', MV: 'NM', JD: 'lr', JM: 'bp', MM: 'Ej', RC: 'kj', RT: 'FM', RCAST: 'Yi', le: 'me', Au: 'Zu', wt: 'Ft', G: 'ae', gl: 'Bl', re: 'ue', Su: 'Ju' };
  it('o mesmo código com outros nomes dá a mesma arena', () => {
    const a = extractArena(arena(A)), b = extractArena(arena(B));
    expect(b).toEqual(a);
    expect(a.janelaRuina).toEqual({ duracaoS: 7, multDefChefe: 1.5, marcoMinimo: 'C', recargaS: 12 });
    expect(a.ruina).toEqual({ restanteS: [45, 25], conjuracaoS: 5 });
    expect(a.duracaoS).toBe(60);
  });
  it('código de outra forma: bloqueia com o motivo', () => {
    expect(() => extractArena(arena(A).replace('fase:"janela"', 'fase:"pausa"'))).toThrow(/janela de ruína/);
  });
});
