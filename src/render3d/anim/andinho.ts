// Andinho com modelo animado (Fase 2). O arquivo é `modelos/andinho.glb` (ver docs/modelos.md).
// Enquanto o arquivo não existir, a luta usa o boneco de primitivas do FF.GL.
import type { Chave } from './tabela';

export interface ModeloDef {
  /** id do personagem no 03-characters */
  id: string;
  /** papel → nome da animação dentro do .glb (o que faltar usa o próprio nome do papel) */
  clips: Partial<Record<Chave, string>> & Record<string, string>;
  /** fração do clip em que cada golpe encosta (padrão 0,4) */
  impacto?: Partial<Record<Chave, number>>;
  /** giro (radianos, em torno do eixo vertical) para o modelo olhar para a direita; Mixamo olha para +Z */
  giro?: number;
  /** altura do modelo em unidades do jogo (padrão: def.height do personagem) */
  altura?: number;
  /** osso da mão da frente (Mixamo: 'mixamorigRightHand'); os objetos na mão seguem este osso */
  ossoMao?: string;
  /** modelo próprio (Mixamo/Blender) que vence o corpo esculpido. Sem isto, com o corpo esculpido
   * o .glb nem é baixado (o assado é igual às primitivas, e o esculpido fica no lugar delas) */
  prefere?: boolean;
}

export const ANDINHO: ModeloDef = {
  id: 'andinho',
  // Nomes como sugeridos em docs/modelos.md (renomeie as ações no Blender para estes nomes).
  clips: {
    parado: 'parado',
    andarFrente: 'andarFrente',
    andarTras: 'andarTras',
    pular: 'pular',
    agachar: 'agachar',
    defender: 'defender',
    defenderBaixo: 'defenderBaixo',
    socoFraco: 'socoFraco',
    socoMedio: 'socoMedio',
    socoForte: 'socoForte',
    chuteFraco: 'chuteFraco',
    chuteMedio: 'chuteMedio',
    chuteForte: 'chuteForte',
    apanharAlto: 'apanharAlto',
    apanharBaixo: 'apanharBaixo',
    cair: 'cair',
    levantar: 'levantar',
    vitoria: 'vitoria',
    derrota: 'derrota',
    // especiais e super do Andinho (Cladiio): clip próprio se houver, senão os de reserva da tabela
    'especial:cast': 'especialCladiio',
    super: 'superCladiio',
  },
  impacto: { socoFraco: 0.32, socoMedio: 0.36, socoForte: 0.42, chuteFraco: 0.34, chuteMedio: 0.4, chuteForte: 0.45 },
  giro: Math.PI / 2,
};

/** Todos os modelos animados conhecidos. Fase 3: um por personagem. */
export const MODELOS: ModeloDef[] = [ANDINHO];
