// Tipos da Central de Novidades (compartilhados pelo gerador das notas e pelo aplicativo).
export type Suporte = 'suportado' | 'nao-suportado' | 'em-revisao';
export type Mudanca = 'buff' | 'nerf' | 'misto' | 'rework' | 'ajuste';
export type TipoItem = 'novo' | 'alterado' | 'removido' | 'regra' | 'mecanica' | 'melhoria' | 'correcao' | 'limitacao' | 'info';
/** o que decide o suporte (guardado para medir de novo depois da revisão de uma atualização B) */
export interface Medida { fora?: boolean; desconhecidos?: string[]; campos?: string[]; naoRefletido?: boolean }
export interface NotaItem {
  area: string;
  tipo: TipoItem;
  /** direção de uma alteração (buff, nerf, misto, rework, ajuste) */
  mudanca?: Mudanca;
  /** classe do conteúdo (habilidade de classe, equipamento exclusivo) */
  classe?: string;
  /** nome do registro (habilidade, equipamento, carta, gema...) */
  nome?: string;
  titulo: string;
  detalhes: string[];
  suporte: Suporte;
  /** por que o suporte é esse (medido) */
  motivoSuporte?: string;
  medida?: Medida;
  ids?: string[];
}
export interface Novidade {
  id: string;
  tipo: 'dados' | 'aplicativo';
  data: string;
  titulo: string;
  resumo: string;
  itens: NotaItem[];
  versaoApp?: string;
  dados?: string;
  dadosAnteriores?: string | null;
  bundle?: string | null;
  origem: string;
  /** pendente = gerada sem revisão (categoria B): o suporte é medido de novo quando aprovada */
  revisao?: 'pendente' | 'revisada';
  assinatura?: string;
}

