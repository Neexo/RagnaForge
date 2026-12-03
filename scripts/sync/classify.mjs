// Classificação de uma sincronização:
//   'sem-alteracoes' → nada a publicar (ordem, formatação ou nome de bundle não contam);
//   'A' → segura: estrutura e mecânicas conhecidas, valores usados pelo motor; pode publicar sozinha depois dos testes;
//   'B' → revisão manual: algo pode exigir mudança no motor ou na interpretação dos dados (vai para PR);
//   'C' → falha: não publica e preserva os dados atuais.
// Na dúvida, B. As razões vão para o relatório.

/** campos de habilidade que, se mudarem de valor (não só de número), indicam rework/escalonamento novo */
const SKILL_CATEGORICAL = new Set(['slot', 'scaling_stat', 'dmg_type', 'element', 'archetype', 'trigger', 'scope', 'target', 'area', 'base_class', 'branch', 'class3', 'classT', 'ramo', 'summon', 'requer_buff', 'requer_na_party', 'requer_arma', 'requires']);

export function classify({ falha = null, validacao = null, cmp = null, impressao = null, motor = null, assets = null, testes = null, extracao = null }) {
  const C = [], B = [];
  if (falha) C.push(falha);
  if (validacao?.erros?.length) C.push(...validacao.erros.slice(0, 30).map((e) => `validação: ${e}`));
  if (motor?.erros?.length) C.push(...motor.erros.slice(0, 20).map((e) => `motor: ${e}`));
  if (assets?.corrompidos?.length) C.push(...assets.corrompidos.slice(0, 20).map((e) => `imagem corrompida: ${e}`));
  if (C.length) return { categoria: 'C', razoes: C };

  for (const f of extracao?.falhas ?? []) B.push(`o extrator de ${f.parte} não reconhece o código novo do jogo (${f.erro}); ${f.arquivo} ficou como na versão anterior — a mecânica pode ter mudado`);
  const formulas = impressao && !impressao.iguais;
  if (formulas) B.push(`código de cálculo do jogo mudou (${impressao.novas} função(ões) nova(s)/alterada(s), ${impressao.removidas} removida(s)): revisar as fórmulas transcritas no motor`);
  if (!cmp?.mudou) return B.length ? { categoria: 'B', razoes: B, semDados: true } : { categoria: 'sem-alteracoes', razoes: [] };
  if (cmp.massa?.length) B.push(`mudança em massa em ${cmp.massa.join(', ')} (mais de 30% dos registros): conferir se as tabelas foram lidas corretamente`);

  for (const e of cmp.estrutura) B.push(`estrutura: ${e.arquivo}.${e.chave} (${e.motivo})`);
  for (const r of cmp.regras) B.push(`regras do jogo alteradas: ${r.arquivo}.${r.chave} (${r.total} valor(es)) — fórmulas, tetos ou regras`);
  const unk = cmp.desconhecidas;
  if (unk.length) B.push(`${unk.length} propriedade(s)/valor(es) desconhecido(s): ${unk.slice(0, 8).map((u) => `${u.area} ${u.nome}: ${u.campo} (${u.motivo})`).join('; ')}`);
  for (const c of cmp.colecoes) {
    if (c.removidos.length) B.push(`${c.area}: ${c.removidos.length} removido(s) (${c.removidos.slice(0, 5).map((r) => r.nome).join(', ')}) — builds salvas podem perder conteúdo`);
    if (c.area === 'habilidades' && c.adicionados.length) B.push(`habilidades novas: ${c.adicionados.map((a) => a.nome).join(', ')} — mecânica precisa ser conferida no motor`);
    if (c.area === 'habilidades') {
      const rework = c.modificados.filter((m) => m.campos.some((f) => SKILL_CATEGORICAL.has(f.campo.split(/[.[]/)[0])));
      if (rework.length) B.push(`rework de habilidade (tipo, escalonamento, gatilho ou requisitos): ${rework.map((m) => m.nome).join(', ')}`);
    }
  }
  if (motor?.naoRefletidos?.length) B.push(`${motor.naoRefletidos.length} mudança(s) que o motor não refletiu no cálculo: ${motor.naoRefletidos.slice(0, 6).map((x) => `${x.area} ${x.nome} (${x.campos.slice(0, 3).join(', ')})`).join('; ')}`);
  if (assets?.obrigatoriosFaltando?.length) B.push(`imagem obrigatória indisponível: ${assets.obrigatoriosFaltando.slice(0, 5).join('; ')}`);
  if (testes && !testes.ok) B.push(`testes reprovados com os dados novos (${testes.resumo ?? 'ver o log'}): referências antigas podem ter mudado por balanceamento`);
  return B.length ? { categoria: 'B', razoes: B } : { categoria: 'A', razoes: ['alterações numéricas e conteúdo novo com estrutura conhecida; valores refletidos no motor'] };
}

/** Rebalanceamentos de habilidades e classes para o histórico: valores anteriores e novos. */
export function balanceChanges(cmp, max = 30) {
  const out = [];
  for (const c of cmp.colecoes) {
    if (!['habilidades', 'classes', 'equipamentos', 'cartas', 'status de gema'].includes(c.area)) continue;
    for (const m of c.modificados) {
      if (m.texto) continue;
      out.push({ area: c.area, id: m.id, nome: m.nome, campos: m.campos.slice(0, 6).map((f) => ({ campo: f.campo, antes: f.antes ?? null, depois: f.depois ?? null })) });
      if (out.length >= max) return out;
    }
  }
  return out;
}
