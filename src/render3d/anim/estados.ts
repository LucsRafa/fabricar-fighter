// Estados do modelo "assado" (anim/assar.ts): como cada clip é gravado e, em jogo, qual quadro dele
// mostrar. Gravação e reprodução usam a mesma tabela, então não têm como divergir.
// A pose de alguns estados não segue o stateFrame: o pulo e o juggle seguem a velocidade vertical,
// a respiração e o tonto seguem o relógio da luta, o super segue o superFrame.

/** lutador "limpo": o que o FF.Anim e o FF.GL leem, num estado neutro (gravação e conferência) */
export const LIMPO = {
  state: 'idle', stateFrame: 30, frameCount: 0, move: null, moveFrame: 0, airborne: false, vy: 0, jumpDir: 0,
  blocking: false, blockW: null, crouchBlock: false, hitHigh: true, crouchHit: false, walkPhase: 0, superFrame: 0,
  superWake: 0, superStow: 0, sleeping: 0, prop: null, flash: 0, pump: 0, poseOverride: null, blendT: 0, blendFrom: null,
  spinZ: 0, thrownRot: 0, throwData: null, whip: null, tb: null, glpi: null, rollPhase: null, rollT: 0, facing: 1, vanish: 0,
};

/** põe o lutador de mentira no quadro fr do golpe m (como o clip 'golpe:<anim>' é gravado) */
export function porGolpe(f: any, m: any, fr: number, ar = !!m.air): void {
  f.state = 'attack';
  f.move = m;
  f.moveFrame = fr;
  f.stateFrame = fr;
  f.frameCount = fr;
  f.airborne = ar; // golpes de chão que sobem (upper com untilLand) têm uma variante no ar
  f.vy = m.air ? 4 : 0;
}

export interface EstadoAssado {
  nome: string;
  st: string;
  quadros: number;
  passo?: number; // gravar a cada N quadros (clips longos e lentos)
  /** variação: só vale quando isto é verdade (a primeira que casar ganha) */
  quando?: (f: any) => boolean;
  /** põe o lutador de mentira no quadro q (gravação) */
  por: (f: any, q: number) => void;
  /** em jogo: qual quadro do clip (0 a quadros) mostrar */
  quadro: (f: any) => number;
}

const cl = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
const mod = (x: number, n: number) => ((x % n) + n) % n;
const TAU = Math.PI * 2;

export function estadosAssados(def: any): EstadoAssado[] {
  const lista: EstadoAssado[] = [];
  // estado que segue o stateFrame (para no último quadro)
  const porQuadro = (st: string, quadros: number, extra?: (f: any) => void, quando?: (f: any) => boolean, sufixo = '') =>
    lista.push({
      nome: 'estado:' + st + sufixo,
      st,
      quadros,
      quando,
      por: (f, q) => {
        f.state = st;
        f.stateFrame = q;
        f.frameCount = q;
        if (extra) extra(f);
      },
      quadro: (f) => cl(f.stateFrame || 0, 0, quadros),
    });
  // estado em laço no relógio da luta (frameCount). `quadros` é o período exato (pode não ser inteiro):
  // um laço arredondado acumula erro de fase a cada volta
  const laco = (st: string, quadros: number, passo: number) =>
    lista.push({
      nome: 'estado:' + st,
      st,
      quadros,
      passo,
      por: (f, q) => {
        f.state = st;
        f.stateFrame = 30;
        f.frameCount = q;
      },
      quadro: (f) => mod(f.frameCount || 0, quadros),
    });

  // respiração: sin(fc·0,11) e sin(fc·0,06) só voltam juntos ao começo em 200π ≈ 628 quadros
  // (pesados: 0,07 e 0,045, em 400π ≈ 1257)
  laco('idle', def.heavy ? 400 * Math.PI : 200 * Math.PI, 4);
  for (const st of ['walkF', 'walkB'])
    lista.push({
      nome: 'estado:' + st,
      st,
      quadros: 24,
      por: (f, q) => {
        f.state = st;
        f.walkPhase = (q / 24) * TAU;
      },
      quadro: (f) => (mod(f.walkPhase || 0, TAU) / TAU) * 24,
    });
  porQuadro('crouch', 8, (f) => (f.blocking = true), (f) => !!f.blocking, ':bloqueio');
  porQuadro('crouch', 8);
  porQuadro('crouchDown', 2);
  porQuadro('jumpSquat', 2);
  porQuadro('land', 20); // a pose segue t/4 sem limite: depois de golpes com aterrissagem longa ela passa do agachado
  porQuadro('dashF', 2);
  porQuadro('dashB', 2);
  porQuadro('step', 16);
  porQuadro('blockstun', 2, (f) => (f.crouchBlock = true), (f) => !!f.crouchBlock, ':baixo');
  porQuadro('blockstun', 2);
  porQuadro('hitstun', 24, (f) => (f.crouchHit = true), (f) => !!f.crouchHit, ':agachado');
  porQuadro('hitstun', 24, (f) => (f.hitHigh = false), (f) => f.hitHigh === false, ':corpo');
  porQuadro('hitstun', 24, (f) => (f.hitHigh = true));
  porQuadro('knockdown', 14);
  porQuadro('wakeup', 18);
  porQuadro('throw', 22);
  porQuadro('thrown', 2); // girando (thrownRot), quem desenha são as primitivas
  laco('win', TAU / 0.15, 2); // o Marcelão balança (sin(fc·0,15)); os outros ficam parados
  porQuadro('lose', 2);
  porQuadro('intro', 61);
  // tonto: sin(fc·0,12), um período ≈ 52,4 quadros; preso na fumaça: sin(fc·0,35), ≈ 17,95
  laco('dizzy', TAU / 0.12, 2);
  laco('caged', TAU / 0.35, 1);

  // pulo: a pose segue a velocidade vertical (sobe → cai); para a frente ainda dá a cambalhota
  const voo = Math.ceil((-2 * def.jumpV) / def.gravity);
  const qVoo = (f: any) => cl((f.vy - def.jumpV) / def.gravity, 0, voo);
  for (const frente of [true, false])
    lista.push({
      nome: 'estado:air' + (frente ? ':frente' : ''),
      st: 'air',
      quadros: voo,
      quando: frente ? (f) => (f.jumpDir || 0) * (f.facing || 1) > 0 : undefined,
      por: (f, q) => {
        f.state = 'air';
        f.airborne = true;
        f.stateFrame = q;
        f.vy = def.jumpV + def.gravity * q;
        f.jumpDir = frente ? 1 : 0;
      },
      // a cambalhota gira com o stateFrame; o pulo reto segue o vy
      quadro: frente ? (f) => cl(f.stateFrame || 0, 0, voo) : qVoo,
    });
  // juggle: o corpo deita conforme cai (vy de −10 a 20)
  lista.push({
    nome: 'estado:juggle',
    st: 'juggle',
    quadros: 30,
    por: (f, q) => {
      f.state = 'juggle';
      f.airborne = true;
      f.vy = q - 10;
    },
    quadro: (f) => cl((f.vy || 0) + 10, 0, 30),
  });

  if (def.super === 'cladiio') {
    // super do Andinho: guardando o notebook (superStow 0→14); abertura até o 14 e depois a digitação,
    // sin(t·2,1) e cos(t·2,4), que voltam juntos ao começo em 14π/2,1 = 16π/2,4 ≈ 20,9 quadros
    const dig = (14 * Math.PI) / 2.1;
    lista.push({
      nome: 'estado:super:guardar',
      st: 'super',
      quadros: 14,
      quando: (f) => (f.superStow || 0) > 0,
      por: (f, q) => {
        f.state = 'super';
        f.superFrame = 70;
        f.superStow = q;
      },
      quadro: (f) => cl(f.superStow || 0, 0, 14),
    });
    lista.push({
      nome: 'estado:super',
      st: 'super',
      quadros: 14 + dig,
      por: (f, q) => {
        f.state = 'super';
        f.superFrame = q;
      },
      quadro: (f) => {
        const t = f.superFrame || 0;
        return t < 14 ? t : 14 + mod(t - 14, dig);
      },
    });
  } else {
    // os outros supers: a pose segue o superFrame nos primeiros 2 s; o que depende de outros campos
    // (robô, chicote, raquete...) a conferência de pose manda para as primitivas
    lista.push({
      nome: 'estado:super',
      st: 'super',
      quadros: 120,
      passo: 2,
      por: (f, q) => {
        f.state = 'super';
        f.superFrame = q;
      },
      quadro: (f) => cl(f.superFrame || 0, 0, 120),
    });
  }
  return lista;
}

/** o estado assado que vale para este lutador agora (ou null) */
export function estadoAssado(lista: EstadoAssado[], f: any): EstadoAssado | null {
  const st = f.state || 'idle';
  for (const e of lista) if (e.st === st && (!e.quando || e.quando(f))) return e;
  return null;
}
