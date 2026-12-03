// Aviso para builds salvas com uma versão anterior dos dados do RagnaIdle. A build nunca é alterada nem apagada:
// os números já são recalculados com os dados atuais; o aviso diz o que mudou desde que ela foi salva (quando o
// histórico de atualizações cobre o período) e o que deixou de existir (perdidos, da importação).
import { gd } from '../engine/data';
import type { BuildState } from '../engine/build';

export interface DataHistoryEntry {
  data: string;
  dados: string;
  dadosAnteriores?: string | null;
  categoria?: string;
  adicionados?: number;
  modificados?: number;
  removidos?: number;
  categorias?: string[];
  resumo?: string[];
  rebalanceamentos?: { area: string; id: string; nome: string; campos: { campo: string; antes: unknown; depois: unknown }[] }[];
  ids?: Record<string, string[]>;
}
export interface DataHistory { atualizacoes: DataHistoryEntry[] }

const nameOf = (id: string) => gd().items.equip[id]?.name ?? gd().items.cards[id]?.name ?? gd().skillById[id]?.name ?? id;

/** null quando a build foi salva com os dados atuais (ou não se sabe com quais). */
export function dataChangeNotice(savedId: string | undefined | null, currentId: string | undefined, history: DataHistory | null, b: BuildState): string | null {
  if (!savedId || !currentId || savedId === currentId) return null;
  const list = history?.atualizacoes ?? [];
  const since: DataHistoryEntry[] = [];
  let covered = false;
  for (const h of list) {
    since.push(h);
    if (h.dadosAnteriores === savedId) { covered = true; break; }
  }
  const head = `Esta build foi salva com os dados ${savedId}; os dados do RagnaIdle foram atualizados desde então (agora ${currentId}). Os números já estão recalculados com os dados atuais; para reotimizar, use a forja.`;
  if (!covered) return `${head} O histórico disponível não cobre todas as atualizações desde que ela foi salva.`;
  const ids = new Set(since.flatMap((h) => Object.values(h.ids ?? {}).flat()));
  const used = [...Object.values(b.eq).flatMap((p) => (p ? [p.aegis, ...p.cards] : [])), ...Object.keys(b.skillLv).filter((k) => b.skillLv[k] > 0)];
  const hit = [...new Set(used.filter((x) => ids.has(x)))];
  return hit.length
    ? `${head} Desta build, mudaram: ${hit.slice(0, 12).map(nameOf).join(', ')}${hit.length > 12 ? '…' : ''}.`
    : `${head} Nenhum item, carta ou habilidade desta build mudou nessas atualizações.`;
}
