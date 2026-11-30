// Benchmark do gerador: npm run test:bench [-- rótulo]   (padrão: "atual")
// Grava tests/perf/bench-<rótulo>.json e compara com tests/perf/bench-antes.json quando existir.
import { execSync } from 'node:child_process';
import fs from 'node:fs';

const label = process.argv[2] ?? 'atual';
execSync('npx vitest run tests/perf/bench.test.ts', { stdio: 'inherit', env: { ...process.env, RF_BENCH: label } });
const file = `tests/perf/bench-${label}.json`;
if (fs.existsSync('tests/perf/bench-antes.json') && label !== 'antes') {
  const a = JSON.parse(fs.readFileSync('tests/perf/bench-antes.json', 'utf8'));
  const b = JSON.parse(fs.readFileSync(file, 'utf8'));
  let w = 0, e = 0, l = 0, ta = 0, tb = 0;
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    const d = b[i].score - a[i].score;
    if (d > 1e-6) w++; else if (d < -1e-6) l++; else e++;
    ta += a[i].seconds; tb += b[i].seconds;
  }
  console.log(`\nEficiência contra bench-antes: ${w} melhores, ${e} iguais, ${l} piores · tempo ${ta.toFixed(1)} → ${tb.toFixed(1)} s`);
}
