// Tipos da Central de Novidades (compartilhados pelo gerador das notas e pelo aplicativo).
export type Suporte = 'suportado' | 'nao-suportado' | 'em-revisao';
export type Mudanca = 'buff' | 'nerf' | 'misto' | 'rework' | 'ajuste';
export type TipoItem = 'novo' | 'alterado' | 'removido' | 'regra' | 'mecanica' | 'melhoria' | 'correcao' | 'limitacao' | 'info';
/** o que decide o suporte (guardado para medir de novo depois da revisão de uma atualização B) */
export interface Medida { fora?: boolean; dominio?: string; desconhecidos?: string[]; campos?: string[]; naoRefletido?: boolean }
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
  /** identificador do item dentro da novidade (endereço próprio: ?novidades=<id>&item=<chave>) */
  chave?: string;
  /** conteúdo novo: o que a interface mostra como cartão (imagem, raridade, encaixe, efeitos, obtenção) */
  conteudo?: Conteudo;
  /** alteração: cada valor com antes e depois (melhora = 1, piora = -1) */
  valores?: Valor[];
  /** frase curta para leigos (mecânicas e regras) */
  explicacao?: string;
  /** passou a ser calculado pelo RagnaForge depois do anúncio (o anúncio original fica como estava) */
  suportadoDesde?: { versao: string; data: string };
}
export interface Conteudo {
  /** carta, equipamento, habilidade, gema... (área) */
  tipo: string;
  raridade?: string;
  /** onde encaixa / se equipa */
  slot?: string;
  /** imagem própria do conteúdo (caminho em assets); null = sem imagem própria (marcador visual) */
  imagem?: string | null;
  /** efeitos com o texto do jogo (descrição oficial) ou, sem ela, a formatação do RagnaForge */
  efeitos: string[];
  /** forma de obtenção, quando o jogo informa */
  obtencao?: string;
  /** como o RagnaForge calcula (ex.: autoconjuração que entra ou não no DPS) */
  calculo?: string[];
  /** de onde vieram os efeitos */
  fonteEfeitos: 'descricao-do-jogo' | 'dados';
}
export interface Valor { nome: string; de?: string; para?: string; texto: string; dir: 1 | -1 | 0 }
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

