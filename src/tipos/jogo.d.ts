// Tipos do jogo (Fase 4). Descrevem os objetos que os módulos legados montam em window.FF.
// São tipos "abertos" ([k: string]: any) de propósito: tipam o que é comum a todos e deixam passar
// os campos de cada personagem/especial, para converter os arquivos sem mudar comportamento.
/* eslint-disable @typescript-eslint/no-explicit-any */

/** caixa de golpe: [x à frente, y (negativo = acima do pé), largura, altura] */
type Caixa = [number, number, number, number];

type Nivel = 'light' | 'medium' | 'heavy';
type Altura = 'mid' | 'low' | 'overhead' | 'high';

/** parâmetros de cada nível de golpe (FF.Chars.LV) */
interface NivelDef {
  hitstun: number;
  blockstun: number;
  push: number;
  hitstop: number;
  stun: number;
  sfx: string;
}

/** uma janela ativa de um golpe (quadros f0..f1, contados a partir de 1) */
interface Hit {
  f0: number;
  f1: number;
  box: Caixa;
  dmg: number;
  level: Nivel | string;
  height: Altura | string;
  hitstun: number;
  blockstun: number;
  push: number;
  hitstop: number;
  stun: number;
  sfx: string;
  launch?: boolean;
  knockdown?: boolean;
  kbBig?: boolean;
  [k: string]: any;
}

/** um acerto montado na hora (projétil, contra do Cladiio): sem quadros nem caixa, mas com o que o applyHit lê */
type HitParcial = Partial<Hit> & Pick<Hit, 'dmg' | 'level' | 'height' | 'hitstun' | 'push' | 'hitstop' | 'stun' | 'sfx'>;

/** um golpe (normal, especial, super, agarrão) */
interface Move {
  name: string;
  anim: string;
  kind: 'normal' | 'special' | 'throw' | 'cmdgrab' | string;
  level: Nivel;
  startup: number;
  total: number;
  hits: Hit[];
  cancel?: 'chain' | 'special' | null | string;
  chainable?: boolean;
  jumpCancel?: boolean;
  air?: boolean;
  untilLand?: boolean;
  landRec?: number;
  invuln?: [number, number] | any;
  armor?: any;
  range?: number;
  dmg?: number;
  [k: string]: any;
}

/** proporções do boneco */
interface Dims {
  thigh: number;
  shin: number;
  torso: number;
  upper: number;
  fore: number;
  head: number;
  neck: number;
  hipW: number;
  chest: number;
  waist: number;
  limbW: number[];
  [k: string]: any;
}

/** um personagem (FF.Chars[id]) */
interface CharacterDef {
  id: string;
  name: string;
  title?: string;
  stats: { str: number; spd: number; def: number; int: number };
  hp: number;
  dims: Dims;
  width: number;
  height: number;
  walkF: number;
  walkB: number;
  jumpV: number;
  jumpX: number;
  gravity: number;
  jumpSquat: number;
  dashF: { frames: number; speed: number; [k: string]: any };
  dashB: { frames: number; speed: number; invuln?: number; [k: string]: any };
  buffer: number;
  stunMax: number;
  colors: Record<string, any>;
  /** golpes por botão (lp, mp, ..., throw); montados logo depois da definição */
  moves?: Record<string, Move>;
  /** especiais da lista de comandos (o golpe em si vem de FF.Chars.special) */
  specialList?: Array<{ id: string; key: string; motion: number[]; win: number; btn: string; label: string; name: string; [k: string]: any }>;
  /** multiplicadores de dano feito/recebido, a partir de stats */
  strMul?: number;
  defMul?: number;
  heavy?: boolean;
  super?: string;
  superName?: string;
  lines: Record<string, any>;
  [k: string]: any;
}

/** um lutador em luta (instância de FF.Fighter) */
interface Fighter {
  def: CharacterDef;
  id: string;
  slot: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  facing: 1 | -1 | number;
  hp: number;
  meter: number;
  state: string;
  stateFrame: number;
  move: Move | null;
  curFrame: number;
  airborne: boolean;
  blocking: boolean;
  hitstun: number;
  blockstun: number;
  hitstop: number;
  /** o adversário (getter) */
  readonly opp: Fighter;
  battle: Battle;
  [k: string]: any;
}

/** a luta (FF.Battle) */
interface Battle {
  lockstep?: boolean;
  f: Fighter[];
  fx: any;
  stands: any[];
  projectiles: any[];
  arena: any;
  cam: any;
  time: number;
  freeze: any;
  [k: string]: any;
}

/** o objeto global do jogo: cada módulo põe o que expõe aqui */
interface FFGlobal {
  U: any;
  Chars: {
    LV: Record<Nivel, NivelDef>;
    list: string[];
    secret: string[];
    special: any;
    [id: string]: any;
  };
  Fighter: any;
  Combat: Combate;
  Specials: Especiais;
  [k: string]: any;
}

declare var FF: FFGlobal;

/** o mesmo que Fighter, com outro nome: dentro do 07-fighter a classe local esconde o nome global */
type LutadorDados = Fighter;

/** um acerto encontrado por FF.Combat.findStrike */
interface Acerto {
  hit: Hit;
  idx: number;
  pt: { x: number; y: number };
  tag?: string;
}

/** opções de FF.Combat.applyHit / canBlock */
interface OpcoesAcerto {
  proj?: boolean;
  tag?: string;
  unblockable?: boolean;
  [k: string]: any;
}

/** o motor de combate (FF.Combat, 08-combat) */
interface Combate {
  /** diferença de profundidade que um golpe reto ainda pega */
  Z_REACH: number;
  step(B: Battle): void;
  separate(a: Fighter, b: Fighter): void;
  bounds(B: Battle): void;
  atWall(f: Fighter): any;
  wallSlam(B: Battle, f: Fighter): any;
  projectiles(B: Battle): void;
  checkThrow(att: Fighter, def: Fighter): void;
  tech(a: Fighter, b: Fighter): any;
  findStrike(att: Fighter, def: Fighter): Acerto | null;
  resolveStrike(att: Fighter, def: Fighter, s: Acerto): void;
  canBlock(def: Fighter, hit: HitParcial, opts?: OpcoesAcerto): boolean;
  calcDamage(att: Fighter, def: Fighter, base: number, counter: boolean): number;
  /** hit: o de um golpe, ou um montado na hora (projétil, contra do Cladiio) */
  applyHit(att: Fighter, def: Fighter, hit: HitParcial, pt: { x: number; y: number }, opts?: OpcoesAcerto): any;
  damage(def: Fighter, dmg: number, chip?: boolean): void;
  debugCounter(andinho: Fighter, att: Fighter, pt: { x: number; y: number }): any;
}

/** especiais e supers (FF.Specials, 09-specials): constantes de cada super e as funções de quadro */
interface Especiais {
  CLADIIO_DMG: number;
  CLADIIO_HITS: number;
  TADALAS_FRAMES: number;
  startSuper(f: Fighter): any;
  superUpdate(f: Fighter): any;
  WHIP_HITS: number;
  WHIP_DMG: number;
  WHIP_RANGE: number;
  chicoteUpdate(f: Fighter): any;
  whipHit(f: Fighter, o: Fighter): any;
  TB_BALLS: number;
  TB_DMG: number;
  TB_START: number;
  TB_EVERY: number;
  tamboreuUpdate(f: Fighter): any;
  tbHit(f: Fighter, o: Fighter, b: any): any;
  drawTBall(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, spin: number): any;
  drawTamboreu(ctx: CanvasRenderingContext2D, f: Fighter, time: number): any;
  ROLL_HITS: number;
  ROLL_DMG: number;
  rolamentoUpdate(f: Fighter): any;
  rollHit(f: Fighter, o: Fighter): any;
  TESTER_HEAL: number;
  TESTER_SLEEP: number;
  testerUpdate(f: Fighter): any;
  CAGE_FRAMES: number;
  CAGE_DMG: number;
  DOT_FRAMES: number;
  DOT_DMG: number;
  SMOKE_RANGE: number;
  fumadaUpdate(f: Fighter): any;
  cageStart(f: Fighter, o: Fighter): any;
  smokeTick(o: Fighter): any;
  endFumada(f: Fighter): any;
  cladiioUpdate(f: Fighter): any;
  Cladiio: any;
  UBER_PASSES: number;
  UBER_DMG: number;
  UBER_SPEED: number;
  uberUpdate(f: Fighter): any;
  uberHit(f: Fighter, o: Fighter): any;
  GLPI_HITS: number;
  GLPI_DMG: number;
  glpiUpdate(f: Fighter): any;
  glpiHit(f: Fighter, o: Fighter): any;
  glpiRelease(f: Fighter, o: Fighter, launch: boolean): any;
  glpiDrop(f: Fighter, t: number): any;
  ADM_TYPE: number;
  ADM_HOLD: number;
  ADM_CRY: number;
  admLine(o: Fighter): any;
  admUpdate(f: Fighter): any;
  admFinish(f: Fighter): any;
  cryTick(B: Battle, f: Fighter): any;
  cineCovers(B: Battle): any;
  drawCine(ctx: CanvasRenderingContext2D, B: Battle): any;
  abortSuper(f: Fighter, fromSetState?: boolean): any;
  uberRelease(f: Fighter, o: Fighter, launch: boolean): any;
  beginThrow(a: Fighter, d: Fighter, hug: boolean): any;
  throwUpdate(a: Fighter): any;
  Projectile: any;
  spawnProjectile(f: Fighter, s: any): any;
  [k: string]: any;
}

/** o Cladiio, "stand" do super do Andinho (FF.Specials.Cladiio; fica em B.stands) */
interface CladiioDados {
  owner: Fighter;
  target: Fighter;
  facing: number;
  x: number;
  y: number;
  alpha: number;
  phase: 'emerge' | 'dash' | string;
  t: number;
  strikes: number;
  landed: number;
  wait: number;
  striking: boolean;
  punchExt: number;
  done: boolean;
  kw: string[];
  [k: string]: any;
}

/** um projétil (FF.Specials.Projectile; fica em B.projectiles) */
interface ProjetilDados {
  owner: Fighter;
  type: 'code' | 'wave' | 'tire' | 'smoke' | 'cookie' | 'tball' | string;
  facing: number;
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  vx: number;
  life: number;
  t: number;
  dead: boolean;
  hit: HitParcial;
  [k: string]: any;
}

/** a cena do super do Lucas (ADM): frase digitada e o close do rival (B.cine) */
interface CineAdm {
  t: number;
  f: Fighter;
  o: Fighter;
  line: string;
  lines: string[] | null;
  spoken: boolean;
  cryAt: number;
  /** quadro em que a frase termina de ser digitada */
  typed?: number;
  [k: string]: any;
}

/** o mínimo para posicionar a mão do robô GLPI (um lutador ou uma sonda com a mesma pose) */
interface ComPose {
  x: number;
  y: number;
  facing: number;
  poseOverride?: Record<string, number>;
  [k: string]: any;
}
