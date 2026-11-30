// Compara rodadas do benchmark das gemas: node tests/perf/compare-gems.mjs v1 v2 [v3 ...]
import fs from 'node:fs';
const labels = process.argv.slice(2);
const runs = labels.map((l) => JSON.parse(fs.readFileSync(new URL(`bench-gems-${l}.json`, import.meta.url))));
const key = (r) => `${r.chave}|${r.objective}|${r.gemMax}|d${r.depth}`;
const pct = (a, b) => (b === 0 ? 0 : ((a - b) / Math.abs(b)) * 100);
const tot = (rs, f) => rs.reduce((s, r) => s + f(r), 0);
for (const [i, rs] of runs.entries()) {
  console.log(`${labels[i].padEnd(4)} casas ${tot(rs, (r) => r.sockets)} · gemas ${tot(rs, (r) => r.gems)} · vazias ${tot(rs, (r) => r.emptySockets)} · linhas ${tot(rs, (r) => r.lines)}/${tot(rs, (r) => r.lineCapacity)} (livres ${tot(rs, (r) => r.freeLines)}) · desperdício ${tot(rs, (r) => r.wasteLines).toFixed(2)} linhas · tempo ${tot(rs, (r) => r.seconds).toFixed(1)} s · avaliações ${tot(rs, (r) => r.evaluations)}`);
}
const base = runs[0];
for (let i = 1; i < runs.length; i++) {
  let w = 0, e = 0, l = 0;
  const rows = [];
  for (const r of runs[i]) {
    const a = base.find((x) => key(x) === key(r));
    if (!a) continue;
    const d = r.score - a.score;
    if (d > 1e-9) w++; else if (d < -1e-9) l++; else e++;
    rows.push(`${key(r).padEnd(40)} nota ${d >= 0 ? '+' : ''}${d.toFixed(5)}  DPS ${pct(r.dps, a.dps).toFixed(2)}%  ehp ${pct(r.ehp, a.ehp).toFixed(1)}%  cura ${pct(r.heal, a.heal).toFixed(2)}%  pot ${pct(r.potency, a.potency).toFixed(2)}%  vazias ${a.emptySockets}→${r.emptySockets}  linhas ${a.lines}→${r.lines}  t ${a.seconds}→${r.seconds}`);
  }
  console.log(`\n${labels[i]} × ${labels[0]}: ${w} melhores, ${e} iguais, ${l} piores (nota do objetivo)`);
  console.log(rows.join('\n'));
}
