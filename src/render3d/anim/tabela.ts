// Estado do lutador → clip do modelo animado e o tempo dentro do clip.
// A lógica manda: o tempo dos golpes sai dos quadros do golpe (startup/active/recovery), para o
// soco "acertar" exatamente no quadro em que a hitbox está ativa. Nada aqui muda o lutador.

/** Nomes lógicos dos clips. Cada modelo diz, em `clips`, qual animação do .glb faz cada papel. */
export type Chave =
  | 'parado' | 'andarFrente' | 'andarTras' | 'pular' | 'agachar' | 'defender' | 'defenderBaixo'
  | 'socoFraco' | 'socoMedio' | 'socoForte' | 'chuteFraco' | 'chuteMedio' | 'chuteForte'
  | 'socoBaixo' | 'chuteBaixo' | 'rasteira' | 'upper' | 'socoAereo' | 'chuteAereo' | 'agarrar'
  | 'especial' | 'super' | 'apanharAlto' | 'apanharBaixo' | 'cair' | 'levantar' | 'tonto'
  | 'vitoria' | 'derrota' | 'intro';

/** Quando o clip pedido não existe no .glb, tenta estes, na ordem (e por fim 'parado'). */
export const RESERVA: Partial<Record<Chave, Chave[]>> = {
  andarTras: ['andarFrente'],
  defenderBaixo: ['defender', 'agachar'],
  socoBaixo: ['socoFraco'],
  chuteBaixo: ['rasteira', 'chuteFraco'],
  rasteira: ['chuteBaixo', 'chuteMedio'],
  upper: ['socoForte'],
  socoAereo: ['socoMedio'],
  chuteAereo: ['chuteMedio'],
  agarrar: ['socoMedio'],
  especial: ['socoForte'],
  super: ['especial', 'socoForte'],
  apanharBaixo: ['apanharAlto'],
  cair: ['apanharAlto'],
  tonto: ['parado'],
  intro: ['vitoria'],
};

/** anim do golpe (03-characters) → papel do clip. Especiais podem ter clip próprio: 'especial:<anim>'. */
export const GOLPE: Record<string, Chave> = {
  jab: 'socoFraco', straight: 'socoMedio', hook: 'socoForte',
  kickLow: 'chuteFraco', kickMid: 'chuteMedio', kickHigh: 'chuteForte',
  cJab: 'socoBaixo', cPunch: 'socoBaixo', cUpper: 'upper',
  cKickLow: 'chuteBaixo', cPoke: 'chuteBaixo', sweep: 'rasteira',
  airPunch: 'socoAereo', airHammer: 'socoAereo', airKick: 'chuteAereo', airKickH: 'chuteAereo',
  throwTry: 'agarrar',
};

/**
 * Como o tempo do clip anda:
 * - ciclo: em laço, pelo relógio da luta (frameCount/60), então para junto com a pausa;
 * - passo: a fase da caminhada (walkPhase) vira a fase do clip, sem pé deslizando;
 * - golpe: pelos quadros do golpe (fr), com o impacto no 1º quadro ativo;
 * - uma: uma vez, pelos quadros do estado (stateFrame), parando no fim.
 */
export type Modo = 'ciclo' | 'passo' | 'golpe' | 'uma';

export interface Escolha {
  chave: Chave;
  /**
   * nomes específicos tentados antes da chave, na ordem: 'golpe:<anim>' / 'especial:<anim>' para
   * golpes e 'estado:<state>[:variação]' para estados (o modelo assado do jogo tem todos)
   */
  extra: string[];
  modo: Modo;
  /** velocidade (modo ciclo e uma) */
  vel?: number;
  /** quadros de transição a partir do clip anterior */
  fade: number;
}

/** quadros de um golpe (o mesmo número no gerador do modelo, na reprodução e no teste) */
export function duracaoGolpe(m: any): number {
  const hit1 = m.hits && m.hits.length ? m.hits[m.hits.length - 1].f1 : m.startup + 5;
  return Math.max(hit1 + 1, m.total || hit1 + 10);
}

export function escolher(f: any): Escolha {
  const st = f.state;
  if (st === 'attack' && f.move) {
    const m = f.move;
    const chave: Chave = GOLPE[m.anim] || (m.kind === 'throw' ? 'agarrar' : 'especial');
    const extra = ['golpe:' + m.anim];
    if (f.airborne && !m.air) extra.unshift('golpe:' + m.anim + ':ar'); // upper que já saiu do chão
    if (m.kind !== 'normal') extra.push('especial:' + m.anim);
    return { chave, extra, modo: 'golpe', fade: 3 };
  }
  const e = base(f, st);
  // variações que mudam a pose dentro do mesmo estado
  const v =
    st === 'crouch' && f.blocking ? ':bloqueio'
    : st === 'blockstun' && f.crouchBlock ? ':baixo'
    : st === 'hitstun' && f.crouchHit ? ':agachado'
    : st === 'hitstun' && f.hitHigh === false ? ':corpo'
    : '';
  e.extra = v ? ['estado:' + st + v, 'estado:' + st] : ['estado:' + (st || 'idle')];
  return e;
}

function base(f: any, st: string): Escolha {
  const E = (chave: Chave, modo: Modo, fade: number, vel?: number): Escolha => ({ chave, modo, fade, vel, extra: [] });
  switch (st) {
    case 'walkF':
      return E('andarFrente', 'passo', 6);
    case 'walkB':
      return E('andarTras', 'passo', 6);
    case 'dashF':
      return E('andarFrente', 'ciclo', 3, 2.2);
    case 'dashB':
      return E('andarTras', 'ciclo', 3, 2.2);
    case 'crouch':
    case 'crouchDown':
      return E(f.blocking ? 'defenderBaixo' : 'agachar', 'ciclo', 4);
    case 'jumpSquat':
    case 'land':
    case 'step':
      return E('agachar', 'ciclo', 3);
    case 'air':
      return E('pular', 'uma', 4, 1);
    case 'blockstun':
      return E(f.crouchBlock ? 'defenderBaixo' : 'defender', 'ciclo', 2);
    case 'hitstun':
      return E(f.crouchHit || f.hitHigh === false ? 'apanharBaixo' : 'apanharAlto', 'uma', 2, 1.4);
    case 'juggle':
    case 'knockdown':
      return E('cair', 'uma', 3, 1);
    case 'thrown':
      return E('apanharAlto', 'uma', 2, 1);
    case 'wakeup':
      return E('levantar', 'uma', 3, 1.6);
    case 'caged':
    case 'dizzy':
      return E('tonto', 'ciclo', 8);
    case 'throw':
      return E('agarrar', 'uma', 3, 1);
    case 'super':
      return E('super', 'uma', 4, 1);
    case 'win':
      return E('vitoria', 'ciclo', 10);
    case 'lose':
      return E('derrota', 'uma', 10, 1);
    case 'intro':
      return E('intro', 'uma', 6, 1);
    default:
      return E('parado', 'ciclo', 8);
  }
}

/**
 * Tempo (segundos) dentro de um clip de duração `dur`.
 * `impacto`: fração do clip em que o golpe encosta (o 1º quadro ativo cai aqui).
 */
export function tempo(e: Escolha, f: any, dur: number, impacto: number, ativo?: number): number {
  if (!(dur > 1e-3)) return 0; // clip de uma pose só
  switch (e.modo) {
    case 'passo': {
      const ph = (f.walkPhase || 0) / (Math.PI * 2);
      return (ph - Math.floor(ph)) * dur;
    }
    case 'ciclo': {
      const t = ((f.frameCount || 0) / 60) * (e.vel || 1);
      return t - Math.floor(t / dur) * dur;
    }
    case 'uma':
      return Math.min(dur, ((f.stateFrame || 0) / 60) * (e.vel || 1));
    case 'golpe': {
      const m = f.move;
      const fr = f.moveFrame || 0;
      const hit0 = m.hits && m.hits.length ? m.hits[0].f0 : m.startup;
      const hit1 = m.hits && m.hits.length ? m.hits[m.hits.length - 1].f1 : m.startup + 5;
      const total = duracaoGolpe(m);
      const tImp = impacto * dur;
      // fim do quadro ativo: marcado no clip (modelo assado) ou logo depois do impacto
      const tAtivo = ativo != null ? Math.max(tImp, Math.min(dur, ativo * dur)) : Math.min(dur, tImp + 0.08 * dur);
      if (fr < hit0) return (fr / Math.max(1, hit0)) * tImp;
      if (m.untilLand && fr > hit1) return tAtivo; // golpe que só acaba ao pousar: segura a extensão no ar (como o 2D)
      if (fr <= hit1) return tImp + ((fr - hit0) / Math.max(1, hit1 - hit0)) * (tAtivo - tImp);
      return tAtivo + ((fr - hit1) / Math.max(1, total - hit1)) * (dur - tAtivo);
    }
  }
}
