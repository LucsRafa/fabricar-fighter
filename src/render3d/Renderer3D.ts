// ============================================================
// RENDERER 3D (Three.js) — a luta desenhada num WebGLRenderer só,
// num canvas ATRÁS do canvas 2D (que fica transparente e mostra HUD,
// efeitos e textos por cima). Acaba com a cópia drawImage do 3D para
// o 2D (o "GPU stall due to ReadPixels" do FF.GL) e com o envio peça
// por peça: as peças vão em lotes instanciados.
//
// Ordem de cada quadro (render manual, autoClear desligado):
//   1. arena (camada 0) + mapa de sombra dos lutadores
//   2. escurecimento dos especiais / névoa (tela inteira)
//   3. luzes no chão e sombras simples (camada 2)
//   4. camada 2D do meio (Cladiio, rastros, aura): canvas → textura, só quando existe
//   5. limpa a profundidade e desenha lutadores e carro (camada 1)
//
// O FF.GL antigo continua: menus, retratos e a opção "Clássico" nas Configurações.
// ============================================================
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { Pass } from 'three/addons/postprocessing/Pass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { FF } from './ff';
import { GeomBank } from './geoms';
import { Batches } from './Batches';
import { fillArena } from './ArenaView';
import { place, pushItems, SkinPool } from './FighterView';
import { drawCar } from './Props';
import { AnimatedFighters } from './AnimatedFighter';
import { Fx3D } from './Fx3D';
import { cladiioItems } from './CladiioView';
import { Realismo } from './Realismo';
import { Ambiente } from './Ambiente';
import { REAL, SHADER } from './materials';

const L_ARENA = 0, L_FIGHT = 1, L_FLOOR = 2, L_FX = 3;

// as passadas da luta como primeira etapa do EffectComposer (no lugar de um RenderPass único)
class FightPass extends Pass {
  constructor(private draw: () => void) {
    super();
    this.needsSwap = false;
  }
  render(renderer: THREE.WebGLRenderer, _w: THREE.WebGLRenderTarget, readBuffer: THREE.WebGLRenderTarget): void {
    renderer.setRenderTarget(readBuffer);
    this.draw();
  }
}

interface Entity {
  f: any;
  built: any;
  A: any;
  W: Float32Array;
  s: number;
  flash: boolean;
}

class Renderer3D {
  ok = false;
  why = '';
  renderer = '';
  res = 1; // fração da resolução do canvas 2D (DPR adaptativo)
  capturing = false;
  lastCalls = 0; // chamadas de desenho do último quadro (diagnóstico: F4 / testes)

  private gl!: THREE.WebGLRenderer;
  private canvas!: HTMLCanvasElement;
  private game!: HTMLCanvasElement;
  private scene = new THREE.Scene();
  private overlay = new THREE.Scene();
  private cam = new THREE.PerspectiveCamera();
  private ocam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 2);
  private key = new THREE.DirectionalLight(0xfff3e4, 2.8);
  private hemi = new THREE.HemisphereLight(0x9aa6d4, 0x2c2024, 2.1);
  private arena!: Batches;
  private fight!: Batches;
  private darkA = 0;
  private clearEsc = new THREE.Color();
  private fx3d!: Fx3D; // faíscas e poeira (por cima dos lutadores, como no 2D)
  private nFx = 0;
  private ghosts!: Batches; // rastros: desenhados antes dos lutadores, que ficam por cima (como no 2D)
  /** lutadores com modelo .glb animado (Fase 2); sem modelo, o boneco de primitivas */
  models!: AnimatedFighters;
  private nGhost = 0;
  private skins!: SkinPool;
  private geoms = new GeomBank();

  // estado do quadro
  private B: any = null;
  private lastB: any = null;
  private drew = false;
  private shownLast = false;
  private V = new Float32Array(16);
  private P = new Float32Array(16);
  private clear = new THREE.Color();
  private ents: Entity[] = [];
  private darkQ!: THREE.Mesh;
  private tintQ!: THREE.Mesh;
  private midQ!: THREE.Mesh;
  private mid: HTMLCanvasElement | null = null;
  private midCtx: CanvasRenderingContext2D | null = null;
  private midTex: THREE.CanvasTexture | null = null;
  private midUsed = false;
  private glows: THREE.Mesh[] = [];
  private nGlow = 0;
  private blobs: THREE.Mesh[] = [];
  private nBlob = 0;
  private glowGeo!: THREE.PlaneGeometry;
  private blobGeo = new THREE.CircleGeometry(1, 40);
  private texCache = new WeakMap<object, THREE.CanvasTexture>();
  private shadowsOn = true;
  private target = new THREE.Object3D();
  private composer: EffectComposer | null = null;
  private bloom: UnrealBloomPass | null = null;
  private wantBloom = false;
  private aquecer = 2; // quadros de bloom fora da tela antes de mostrar (ver o render com bloom)
  private real!: Realismo;
  private amb!: Ambiente; // grama, névoa e fogo da arena (ver Ambiente.ts)
  private hemiBase = 2.1;
  private keyBase = 2.8;
  /** realismo ligado neste quadro (Configurações e desempenho) */
  realOn = false;
  /** desligado nesta sessão pelo ajuste automático de desempenho (16-main) */
  semRealismo = false;
  private envK = 0;
  private vp = new THREE.Matrix4();
  /** WebGL por software (SwiftShader, llvmpipe): o Three fica mais lento que o clássico, então a luta usa o clássico. */
  soft = false;

  // ---------------- inicialização ----------------
  init(): boolean {
    const ff = FF();
    if (this.ok) return true;
    if (!ff.GL || !ff.GL.ok) {
      this.why = 'sem-webgl';
      return false;
    }
    try {
      this.game = document.getElementById('game') as HTMLCanvasElement;
      // os dois canvas no mesmo retângulo: o 3D atrás, o 2D (HUD) por cima
      const wrap = document.createElement('div');
      wrap.id = 'stage3d';
      wrap.style.cssText = 'position:relative;line-height:0;';
      this.game.parentNode!.insertBefore(wrap, this.game);
      this.canvas = document.createElement('canvas');
      this.canvas.id = 'gl';
      this.canvas.setAttribute('aria-hidden', 'true');
      this.canvas.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;pointer-events:none;visibility:hidden;background:none;';
      wrap.appendChild(this.canvas);
      wrap.appendChild(this.game);
      this.game.style.position = 'relative';
      this.gl = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, alpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: false });
      this.gl.setPixelRatio(1);
      const ctxGL = this.gl.getContext();
      const dbgInfo = ctxGL.getExtension('WEBGL_debug_renderer_info');
      const name = String(dbgInfo ? ctxGL.getParameter(dbgInfo.UNMASKED_RENDERER_WEBGL) : ctxGL.getParameter(ctxGL.RENDERER));
      this.soft = /swiftshader|llvmpipe|softpipe|software|microsoft basic render/i.test(name);
      this.gl.autoClear = false;
      this.gl.outputColorSpace = THREE.SRGBColorSpace;
      this.gl.toneMapping = THREE.ACESFilmicToneMapping;
      this.gl.toneMappingExposure = 1.3;
      this.gl.shadowMap.enabled = true;
      this.gl.shadowMap.type = THREE.PCFShadowMap; // já é suave desde a r182 (o PCFSoftShadowMap foi descontinuado)
      this.gl.shadowMap.autoUpdate = false;
      this.canvas.addEventListener('webglcontextlost', (ev) => {
        ev.preventDefault();
        this.ok = false;
        this.why = 'contexto';
        this.hide();
        if (ff.notify) ff.notify('A placa de vídeo reiniciou o 3D: voltando para o motor clássico nesta sessão.', 6000);
      });
      try {
        const g = this.gl.getContext();
        const dbg = g.getExtension('WEBGL_debug_renderer_info');
        this.renderer = String(g.getParameter(dbg ? dbg.UNMASKED_RENDERER_WEBGL : g.RENDERER) || '');
      } catch (e) {
        this.renderer = '';
      }
      // shader que a placa não compila: o Three só avisaria no console e a luta ficaria sem lutadores
      this.gl.debug.onShaderError = (g, prog, vs, fs) => this.shaderFalhou(g, prog, vs, fs);
      this.setup();
      this.ok = true;
    } catch (err) {
      console.warn('Three.js indisponível, usando o motor 3D clássico', err);
      this.ok = false;
      this.why = 'three';
    }
    return this.ok;
  }

  private setup(): void {
    const s = this.scene;
    // A view do jogo tem determinante −1 (inclui uma reflexão). O Camera.updateMatrixWorld do Three
    // decompõe a matriz e descarta a "escala" −1, o que espelharia a imagem: por isso as matrizes da
    // câmera são escritas direto (V e sua inversa) e a atualização automática fica desligada.
    this.cam.matrixAutoUpdate = false;
    this.cam.matrixWorldAutoUpdate = false;
    // luzes valem para todas as passadas
    this.hemi.layers.enableAll();
    this.key.layers.enableAll();
    this.key.castShadow = true;
    const sh = this.key.shadow;
    sh.mapSize.set(2048, 2048);
    const oc = sh.camera as THREE.OrthographicCamera;
    oc.left = -1400;
    oc.right = 1400;
    oc.top = 1400;
    oc.bottom = -1400;
    oc.near = 100;
    oc.far = 6000;
    sh.bias = -0.0006;
    sh.normalBias = 2.5;
    sh.camera.layers.set(L_FIGHT); // só os lutadores fazem sombra (a arena só recebe)
    this.key.target = this.target;
    s.add(this.hemi, this.key, this.target);
    this.arena = new Batches(s, this.geoms, L_ARENA, 'arena', { cast: false, receive: true });
    this.fight = new Batches(s, this.geoms, L_FIGHT, 'fighter', { cast: true, receive: false });
    this.ghosts = new Batches(s, this.geoms, L_FLOOR, 'fighter', { cast: false, receive: false });
    this.skins = new SkinPool(s, L_FIGHT);
    this.models = new AnimatedFighters(s, L_FIGHT, this.fight.rim);
    this.models.carregar();
    this.fx3d = new Fx3D(L_FX);
    s.add(this.fx3d.mesh);
    this.real = new Realismo(this.gl, s, { arena: L_ARENA, fight: L_FIGHT, floor: L_FLOOR, fx: L_FX });
    this.amb = new Ambiente(s, { arena: L_ARENA, fight: L_FIGHT, floor: L_FLOOR, fx: L_FX });
    // camadas de tela inteira
    const quad = new THREE.PlaneGeometry(2, 2);
    const basic = (o: THREE.MeshBasicMaterialParameters) => new THREE.MeshBasicMaterial(Object.assign({ transparent: true, depthTest: false, depthWrite: false, toneMapped: false }, o));
    this.darkQ = new THREE.Mesh(quad, basic({ color: 0x08051a }));
    this.tintQ = new THREE.Mesh(quad, basic({ color: 0xcdd2e1 }));
    this.midQ = new THREE.Mesh(quad, basic({}));
    this.midQ.layers.set(1);
    for (const q of [this.darkQ, this.tintQ, this.midQ]) {
      q.frustumCulled = false;
      this.overlay.add(q);
    }
    this.ocam.position.z = 1;
    this.ocam.updateMatrixWorld();
    // brilho do chão (sprite 840×590 recortado de um canvas 840×840)
    this.glowGeo = new THREE.PlaneGeometry(840, 590);
    const uv = this.glowGeo.getAttribute('uv') as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) if (uv.getY(i) < 0.5) uv.setY(i, 1 - 590 / 840);
  }

  // ajuste fino de luz (diagnóstico e calibração pelo console: FF.R3.tune({ exposure: 1.2 }))
  tune(o: { exposure?: number; hemi?: number; key?: number }): void {
    if (o.exposure != null) this.gl.toneMappingExposure = o.exposure;
    if (o.hemi != null) this.hemiBase = o.hemi;
    if (o.key != null) this.keyBase = o.key;
  }

  /** gera o .glb animado de um personagem a partir do próprio jogo (ver anim/assar.ts e docs/modelos.md) */
  async assarModelo(id: string) {
    return (await import('./anim/assar')).assarModelo(id);
  }
  /** idem, e baixa `<id>.glb` para pôr em modelos/ */
  async baixarModelo(id: string) {
    return (await import('./anim/assar')).baixarModelo(id);
  }

  on(): boolean {
    const ff = FF();
    return this.ok && !this.soft && ff.Settings.data && ff.Settings.data.engine !== 'classic' && !ff.force2D && !ff.lite;
  }

  // ---------------- quadro da luta ----------------
  frame(B: any, ctx: CanvasRenderingContext2D): void {
    this.quadros++;
    this.B = B;
    this.capturing = false; // se um quadro anterior parou no meio (exceção), os bonecos dos menus não vêm para cá
    if (B !== this.lastB) {
      this.lastB = B;
      this.skins.reset();
      this.models.reset();
    }
    if (B.arena) {
      this.real.arena(B.arena.id);
      this.amb.arena(B.arena.id);
    }
    this.drew = false;
    this.ents.length = 0;
    this.nGlow = this.nBlob = this.nFx = 0;
    this.midUsed = false;
    this.darkQ.visible = this.tintQ.visible = false;
    this.darkA = 0;
    this.arena.begin();
    this.fight.begin();
    this.ghosts.begin();
    this.nGhost = 0;
    this.skins.begin();
    this.models.begin();
    const sOn = FF().Settings.data.shadows !== false;
    if (sOn !== this.shadowsOn) {
      this.shadowsOn = sOn;
      this.gl.shadowMap.enabled = sOn;
      this.key.castShadow = sOn;
      this.fight.setShadows(sOn, false);
      this.skins.setShadows(sOn);
      this.models.setShadows(sOn);
      this.scene.traverse((o) => {
        const m = (o as THREE.Mesh).material as THREE.Material | undefined;
        if (m) m.needsUpdate = true;
      });
    }
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    ctx.restore();
    if ((FF().dbg || {}).forceMid) this.midLayer(ctx).fillRect(0, 0, 4, 4); // diagnóstico: pior caso da camada do meio
  }

  drawArena(_ctx: CanvasRenderingContext2D, items: any[], V: Float32Array, P: Float32Array, clear: string, time: number): boolean {
    if (!this.ok) return false;
    this.V.set(V);
    this.P.set(P);
    this.clear.set(clear);
    fillArena(this.arena, items, V, time);
    return true;
  }

  // escurecimento dos especiais e névoa de fumaça (tela inteira, atrás dos lutadores)
  // com luz: a arena perde a luz ambiente e a principal (o que é emissivo, telas e letreiros, continua
  // aceso); o retângulo fica só como resto, para o céu e o emissivo também baixarem um pouco
  dark(a: number): void {
    this.darkA = a;
    this.darkQ.visible = a > 0;
    (this.darkQ.material as THREE.MeshBasicMaterial).opacity = a * 0.3;
  }
  tint(a: number): void {
    this.tintQ.visible = a > 0;
    (this.tintQ.material as THREE.MeshBasicMaterial).opacity = a;
  }

  private tex(img: HTMLCanvasElement): THREE.CanvasTexture {
    let t = this.texCache.get(img);
    if (!t) {
      t = new THREE.CanvasTexture(img);
      t.colorSpace = THREE.SRGBColorSpace;
      this.texCache.set(img, t);
    }
    return t;
  }

  // matriz no plano da luta (x da luta, altura, profundidade z), virada para a câmera
  private onPlane(o: THREE.Object3D, x: number, h: number, z: number, sx: number, sy: number): void {
    const st = this.B.arena;
    const w = st.world(x, z);
    const dx = st.d[0], dz = st.d[1];
    o.matrix.set(dx * sx, 0, dz, w[0], 0, sy, 0, h, dz * sx, 0, -dx, w[1], 0, 0, 0, 1);
    o.matrixWorld.copy(o.matrix);
  }

  // matriz deitada no chão: x local no eixo da luta, y local na profundidade (para elipses de sombra)
  private onFloor(o: THREE.Object3D, x: number, h: number, z: number, sx: number, sz: number): void {
    const st = this.B.arena;
    const w = st.world(x, z);
    const dx = st.d[0], dz = st.d[1];
    o.matrix.set(dx * sx, dz * sz, 0, w[0], 0, 0, 1, h, dz * sx, -dx * sz, 0, w[1], 0, 0, 0, 1);
    o.matrixWorld.copy(o.matrix);
  }

  // luz colorida no chão embaixo do lutador (sprite do 14-battle)
  glow(img: HTMLCanvasElement, x: number): void {
    let m = this.glows[this.nGlow];
    if (!m) {
      m = new THREE.Mesh(this.glowGeo, new THREE.MeshBasicMaterial({ transparent: true, depthTest: false, depthWrite: false, toneMapped: false }));
      m.matrixAutoUpdate = false;
      m.frustumCulled = false;
      m.layers.set(L_FLOOR);
      m.renderOrder = 0;
      this.scene.add(m);
      this.glows.push(m);
    }
    this.nGlow++;
    const mat = m.material as THREE.MeshBasicMaterial;
    const t = this.tex(img);
    if (mat.map !== t) {
      mat.map = t;
      mat.needsUpdate = true;
    }
    this.onPlane(m, x, 275, 0, 1, 1);
  }

  // sombra simples (elipse) quando as sombras de verdade estão desligadas
  blob(f: any): boolean {
    if (this.shadowsOn) return true;
    let m = this.blobs[this.nBlob];
    if (!m) {
      m = new THREE.Mesh(this.blobGeo, new THREE.MeshBasicMaterial({ color: 0x050414, transparent: true, opacity: 0.45, depthTest: false, depthWrite: false, toneMapped: false, side: THREE.DoubleSide }));
      m.matrixAutoUpdate = false;
      m.frustumCulled = false;
      m.layers.set(L_FLOOR);
      m.renderOrder = 1;
      this.scene.add(m);
      this.blobs.push(m);
    }
    this.nBlob++;
    const h = Math.max(0, -f.y);
    const s = Math.max(0.35, 1 - h / 500);
    this.onFloor(m, f.x, 1, f.z || 0, f.def.width * 0.9 * s, 18 * s);
    return true;
  }

  // canvas 2D do meio: o que o 2D desenhava entre a arena e os lutadores (raro)
  midLayer(ctx: CanvasRenderingContext2D): CanvasRenderingContext2D {
    // metade da resolução e canvas na memória (willReadFrequently): enviar para a placa sai barato
    const w = Math.ceil(ctx.canvas.width / 2), h = Math.ceil(ctx.canvas.height / 2);
    if (!this.mid || this.mid.width !== w || this.mid.height !== h) {
      this.mid = document.createElement('canvas');
      this.mid.width = w;
      this.mid.height = h;
      this.midCtx = this.mid.getContext('2d', { willReadFrequently: true });
      if (this.midTex) this.midTex.dispose();
      this.midTex = new THREE.CanvasTexture(this.mid);
      this.midTex.colorSpace = THREE.SRGBColorSpace;
      this.midTex.generateMipmaps = false;
      this.midTex.minFilter = THREE.LinearFilter;
      const mm = this.midQ.material as THREE.MeshBasicMaterial;
      mm.map = this.midTex;
      mm.needsUpdate = true;
    }
    const c = this.midCtx!;
    if (!this.midUsed) {
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.clearRect(0, 0, w, h);
      this.midUsed = true;
    }
    c.setTransform(ctx.getTransform().preMultiplySelf(new DOMMatrix([0.5, 0, 0, 0.5, 0, 0])));
    c.globalAlpha = 1;
    return c;
  }

  // ---------------- lutadores (mesma API do FF.GL) ----------------
  begin(): void {
    this.capturing = true;
  }

  drawActor(ctx: CanvasRenderingContext2D, f: any, p: any, flash: boolean): any {
    const ff = FF();
    const pl = place(ctx, this.B);
    if (!pl) return null;
    const G = ff.GL, M = G.M;
    const facing = ctx.getTransform().a < 0 ? -1 : 1;
    const A = M.mul(M.mul(M.Ry(-G.yaw * facing), M.S(facing, 1, 1)), f.spinZ ? M.Rz(f.spinZ) : M.id());
    const ga = ctx.globalAlpha == null ? 1 : ctx.globalAlpha;
    // modelo animado (Fase 2). Rolando como bola, o boneco de primitivas continua (não há clip disso).
    const bola = f.rolling || (f.state === 'attack' && f.move && f.move.ball);
    const built = G.buildActor(f, p, { actor: A, vivo: true });
    // com skin .glb (04c) equipada, a skin manda: fica no boneco de primitivas. Com o corpo esculpido
    // (pronto ou a caminho), o modelo animado só entra se for um modelo próprio que pede a vez (prefere)
    const esc = built.esculpido || !!(ff.Escultura && ff.Escultura.planejado(f.id));
    const skinGlb = built.skinned && !built.esculpido;
    if (!bola && !skinGlb && (!esc || this.models.prefere(f.id)) && this.models.pronto(f.id) && !(esc && this.models.assado(f.id)) && this.models.draw(f, pl.W, A, flash, ga)) {
      // objetos na mão (notebook, celular, raquete, bolacha, caixa): as peças do buildActor, levadas até
      // a mão do modelo. No modelo assado a pose é a mesma das primitivas, então já batem.
      // no modelo assado a cabeça (rosto, expressões, cabelo) também vem das primitivas, no mesmo lugar
      const assado = this.models.assado(f.id);
      const props = built.items.filter((it: any) => it.prop || (assado && it.rosto));
      if (props.length) {
        let W = pl.W as Float32Array;
        if (!assado && this.models.maoMundo(f, this.vMao)) {
          const J = built.J;
          const zA = 0;
          const h = M.apply(A, [J.fh.x, built.ground - J.fh.y, zA]);
          this.vPrim.set(h[0], h[1], h[2]).applyMatrix4(this.mTmp.fromArray(pl.W as any));
          this.vMao.sub(this.vPrim);
          W = this.wMao;
          W.set(pl.W);
          W[12] += this.vMao.x;
          W[13] += this.vMao.y;
          W[14] += this.vMao.z;
        }
        for (const it of props) {
          if (flash) {
            it.col = WHITE;
            it.emit = 0.75;
          }
          if (ga < 1) it.a *= ga;
        }
        pushItems(this.fight, W, props, this.skins, f);
      }
      // estampas do peito (</>, PHP...): só no modelo assado, que tem o mesmo peito das primitivas
      if (assado) this.ents.push({ f, built, A, W: new Float32Array(pl.W), s: pl.s, flash });
      return built.J;
    }
    if (flash)
      for (const it of built.items) {
        it.col = WHITE;
        it.emit = 0.75;
      }
    if (ga < 1) for (const it of built.items) it.a *= ga;
    const W = new Float32Array(pl.W);
    pushItems(this.fight, W, built.items, this.skins, f);
    this.ents.push({ f, built, A, W, s: pl.s, flash });
    return built.J;
  }

  // rastro de golpe: a pose antiga em cor chapada e translúcida (sem estampas nem skin)
  ghost(ctx: CanvasRenderingContext2D, f: any, p: any, col: string, alpha: number): void {
    const pl = place(ctx, this.B);
    if (!pl || alpha <= 0.01) return;
    // modelo do Mixamo: o rastro de primitivas não combina com ele; o assado tem a mesma forma das primitivas
    if (this.models.carregado(f.id) && !this.models.assado(f.id)) return;
    const G = FF().GL, M = G.M;
    const facing = ctx.getTransform().a < 0 ? -1 : 1;
    const A = M.mul(M.mul(M.Ry(-G.yaw * facing), M.S(facing, 1, 1)), f.spinZ ? M.Rz(f.spinZ) : M.id());
    const built = G.buildActor(f, p, { actor: A, primitivas: true }); // rastro: peças soltas (o corpo esculpido é uma malha só)
    const c = this.rgb(col);
    for (const it of built.items) {
      if (it.sk) continue;
      it.col = c;
      it.emit = 1;
      it.a = Math.min(0.99, alpha);
    }
    pushItems(this.ghosts, pl.W, built.items.filter((it: any) => !it.sk), this.skins, f);
    this.nGhost++;
  }
  private vMao = new THREE.Vector3();
  private vPrim = new THREE.Vector3();
  private mTmp = new THREE.Matrix4();
  private wMao = new Float32Array(16);
  private rgbCache = new Map<string, number[]>();
  private rgb(css: string): number[] {
    let v = this.rgbCache.get(css);
    if (!v) {
      const c = new THREE.Color();
      c.setStyle(css);
      const o = { r: 0, g: 0, b: 0 };
      c.getRGB(o, THREE.SRGBColorSpace); // sRGB como as cores do FF.GL: o Batches.push converte para linear uma vez só
      v = [o.r, o.g, o.b];
      this.rgbCache.set(css, v);
    }
    return v;
  }

  // as estampas do peito (</>, { }, PHP, QA) são texto no 2D, por cima do boneco
  flush(ctx: CanvasRenderingContext2D): void {
    this.capturing = false;
    const ff = FF();
    const M = ff.GL.M;
    const VP = new THREE.Matrix4().fromArray(this.P).multiply(new THREE.Matrix4().fromArray(this.V));
    const v = new THREE.Vector4();
    const cw = ctx.canvas.width, ch = ctx.canvas.height;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    for (const e of this.ents) {
      if (e.flash) continue;
      for (const d of ff.GL.decals(e.f, e.built)) {
        const a = M.apply(e.A, d.v);
        const W = e.W;
        v.set(W[0] * a[0] + W[4] * a[1] + W[8] * a[2] + W[12], W[1] * a[0] + W[5] * a[1] + W[9] * a[2] + W[13], W[2] * a[0] + W[6] * a[1] + W[10] * a[2] + W[14], 1).applyMatrix4(VP);
        if (v.w <= 0) continue;
        const x = ((v.x / v.w + 1) / 2) * cw, y = ((1 - v.y / v.w) / 2) * ch;
        ff.text(ctx, d.txt, x, y, { size: d.size * e.s, color: d.col, stroke: '#1A1033', lw: 4 * e.s });
      }
    }
    ctx.restore();
  }

  /** partículas do FF.FX que viram 3D (faíscas, poeira); o 2D desenha só o resto (`fx.draw(ctx, true)`) */
  fx(effects: any): void {
    this.nFx = this.fx3d.fill(effects, this.B.arena);
  }

  /** Cladiio em 3D (ctx já transladado até ele, no mundo do jogo) */
  cladiio(ctx: CanvasRenderingContext2D, e: any, time: number): void {
    const pl = place(ctx, this.B);
    if (!pl) return;
    const M = FF().GL.M;
    // os punhos vão para o lado em que ele olha; um pouco atrás do plano dos lutadores (no 2D ficava atrás)
    const W = M.mul(pl.W, M.mul(M.T(0, 0, -40), M.S(e.facing || 1, 1, 1)));
    pushItems(this.fight, W, cladiioItems(e, time), this.skins, e);
  }

  drawCar(ctx: CanvasRenderingContext2D, car: any): boolean {
    return drawCar(ctx, this.B, this.fight, this.skins, car);
  }

  // ---------------- desenho de verdade ----------------
  end(ctx: CanvasRenderingContext2D): void {
    const ff = FF();
    const gl = this.gl;
    // DPR adaptativo: o 3D segue o tamanho do canvas 2D vezes a fração res
    const w = Math.max(64, Math.round(ctx.canvas.width * this.res)), h = Math.max(64, Math.round(ctx.canvas.height * this.res));
    const cur = gl.getDrawingBufferSize(new THREE.Vector2());
    if (cur.x !== w || cur.y !== h) gl.setSize(w, h, false);
    this.arena.end();
    this.fight.end();
    this.ghosts.end();
    this.skins.end();
    this.models.end();
    for (let i = 0; i < this.glows.length; i++) this.glows[i].visible = i < this.nGlow;
    for (let i = 0; i < this.blobs.length; i++) this.blobs[i].visible = i < this.nBlob;
    // câmera = matrizes do jogo
    const cam = this.cam;
    cam.projectionMatrix.fromArray(this.P);
    cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
    cam.matrixWorldInverse.fromArray(this.V);
    cam.matrixWorld.copy(cam.matrixWorldInverse).invert();
    cam.matrix.copy(cam.matrixWorld);
    // luz principal presa à câmera (como no FF.GL: de cima, à esquerda e da frente), centrada na luta
    const st = this.B.arena, c = st.world(this.B.cam.x, 0);
    const dx = st.d[0], dz = st.d[1];
    const kx = -0.38 * dx + 0.58 * dz, ky = 0.72, kz = -0.38 * dz - 0.58 * dx;
    this.target.position.set(c[0], 0, c[1]);
    this.target.updateMatrixWorld();
    this.key.position.set(c[0] + kx * 3000, ky * 3000, c[1] + kz * 3000);
    this.key.updateMatrixWorld();
    gl.info.autoReset = false;
    gl.info.reset();
    gl.shadowMap.needsUpdate = this.shadowsOn;
    const B = this.B;
    // brilho (bloom) forte só nos supers e congelamentos de especial, se ligado nas Configurações
    // (na cutscene do fechamento o vencedor usa a pose do super: ali não tem brilho)
    const cena = !!(B.finisher && B.finisher.phase === 'sig');
    const sd = ff.Settings.data;
    this.wantBloom = sd.bloom !== false && !cena && !!(B.freeze || B.f.some((f: any) => f.state === 'super'));
    // realismo (Configurações): IBL, reflexo, partículas, feixes, relevo, verniz, HDR e desfoque
    const on = (this.realOn = sd.realismo !== false && !this.semRealismo);
    this.real.quadro(on, c, this.P, h, w, cena);
    this.amb.quadro(on, c);
    const amb = on ? this.real.ambiente() : { tex: null, k: 0 };
    this.scene.environment = amb.tex;
    this.envK = amb.k * (1 + this.real.flash * 3);
    this.scene.environmentIntensity = this.envK;
    // com a luz do ambiente, a hemisférica baixa (a soma fica parecida, mas com reflexos de verdade)
    this.hemi.intensity = this.hemiBase * (amb.tex ? 0.62 : 1) * (1 + this.real.flash * 2.5);
    this.key.intensity = this.keyBase * (1 + this.real.flash * 0.8);
    for (const [rim, k] of [[this.arena.rim, REAL.arena], [this.fight.rim, REAL.fighter], [this.skins.rim, REAL.fighter]] as const) {
      rim.uRelevo!.value = on ? k.relevo : 0;
      rim.uVerniz!.value = on ? k.verniz : 0;
      rim.uPele!.value = on && k === REAL.fighter ? 1 : 0;
    }
    this.models.relevo.uRelevo.value = on ? REAL.fighter.relevo : 0;
    // pós-processamento sempre ligado com o realismo: o emissivo vira HDR (passa de 1) e o bloom pega só ele
    const usaComp = this.wantBloom || on;
    const comp = usaComp ? this.ensureComposer(w, h) : null;
    const boost = comp ? 3.2 : 1;
    this.arena.rim.uEmitBoost!.value = boost;
    this.fight.rim.uEmitBoost!.value = boost;
    this.skins.rim.uEmitBoost!.value = boost;
    if (this.bloom) {
      // limiar pelo canal mais forte (ver brilhoMax): superfície iluminada fica abaixo, luz HDR passa
      // raio curto: o brilho fica em volta da luz. Raio largo espalhava as lâmpadas do teto num véu
      // leitoso sobre a tela toda (imagem lavada, sem contraste)
      this.bloom.strength = this.wantBloom ? 0.6 : 0.38;
      this.bloom.threshold = this.wantBloom ? 1.0 : 1.6;
      this.bloom.radius = this.wantBloom ? 0.3 : 0.12;
    }
    this.vp.fromArray(this.P).multiply(new THREE.Matrix4().fromArray(this.V));
    this.real.movimento(on && !!comp && sd.shake !== false && !cena, this.vp, [c[0], 150, c[1]], [dx, dz]);
    // reflexo do chão: antes das passadas (usa as matrizes da câmera já postas)
    this.real.reflexo(cam);
    if (comp && this.aquecer > 0) {
      // bloom recém-criado: os buffers novos podem vir com lixo no 1º quadro (um clarão branco na tela
      // inteira). Os 2 primeiros quadros rodam fora da tela; na tela vai a cena sem bloom.
      this.aquecer--;
      comp.renderToScreen = false;
      comp.render();
      comp.renderToScreen = true;
      gl.setRenderTarget(null);
      this.passes();
    } else if (comp) {
      comp.render();
    } else {
      gl.setRenderTarget(null);
      this.passes();
    }
    this.drew = true;
    this.lastCalls = gl.info.render.calls;
  }

  private ensureComposer(w: number, h: number): EffectComposer {
    if (!this.composer) {
      this.aquecer = 2;
      const rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: 4 });
      this.composer = new EffectComposer(this.gl, rt);
      this.composer.addPass(new FightPass(() => this.passes()));
      this.composer.addPass(this.real.borrao);
      this.bloom = new UnrealBloomPass(new THREE.Vector2(w, h), 0.55, 0.45, 0.97); // limiar alto: só o que emite luz brilha (roupa branca iluminada não)
      brilhoMax(this.bloom);
      this.composer.addPass(this.bloom);
      this.composer.addPass(new OutputPass());
    }
    const rt = this.composer.renderTarget1;
    if (rt.width !== w || rt.height !== h) {
      this.composer.setSize(w, h);
      // buffers novos: limpa todos agora (o lixo é que dava o clarão) em vez de dois quadros desenhados em dobro
      if (this.aquecer === 0) this.limparBuffers();
    }
    return this.composer;
  }

  private limparBuffers(): void {
    const gl = this.gl, c = this.composer!, b = this.bloom as unknown as { renderTargetBright?: THREE.WebGLRenderTarget; renderTargetsHorizontal?: THREE.WebGLRenderTarget[]; renderTargetsVertical?: THREE.WebGLRenderTarget[] } | null;
    const alvos = [c.renderTarget1, c.renderTarget2, b?.renderTargetBright, ...(b?.renderTargetsHorizontal || []), ...(b?.renderTargetsVertical || [])];
    const cc = gl.getClearColor(new THREE.Color()), ca = gl.getClearAlpha();
    gl.setClearColor(0x000000, 0);
    for (const t of alvos) {
      if (!t) continue;
      gl.setRenderTarget(t);
      gl.clear(true, true, true);
    }
    gl.setRenderTarget(null);
    gl.setClearColor(cc, ca);
  }

  // as passadas da luta, no alvo de render atual (tela ou buffer do composer)
  private passes(): void {
    const ff = FF();
    const gl = this.gl;
    const cam = this.cam;
    // 1. arena (no escurecimento dos especiais, com menos luz e o fundo mais escuro)
    const a = this.darkA;
    gl.setClearColor(a > 0 ? this.clearEsc.copy(this.clear).lerp(ESCURO, 0.7 * a) : this.clear, 1);
    gl.clear(true, true, true);
    const h0 = this.hemi.intensity, k0 = this.key.intensity;
    if (a > 0) {
      this.hemi.intensity = h0 * (1 - 0.7 * a);
      this.key.intensity = k0 * (1 - 0.75 * a);
      this.scene.environmentIntensity = this.envK * (1 - 0.7 * a);
    }
    cam.layers.set(L_ARENA);
    try {
      gl.render(this.scene, cam);
    } finally {
      this.hemi.intensity = h0;
      this.key.intensity = k0;
      this.scene.environmentIntensity = this.envK;
    }
    // 2. escurecimento / névoa
    if (this.darkQ.visible || this.tintQ.visible) {
      this.ocam.layers.set(0);
      gl.render(this.overlay, this.ocam);
    }
    // 3. luzes e sombras simples no chão, rastros dos golpes
    if (this.nGlow || this.nBlob || this.nGhost || this.real.chaoAtivo(this.realOn)) {
      cam.layers.set(L_FLOOR);
      gl.render(this.scene, cam);
    }
    // 4. camada 2D do meio
    const dbg = ff.dbg || {};
    if (this.midUsed && this.midTex && !dbg.noMid) {
      this.midTex.needsUpdate = true;
      this.ocam.layers.set(1);
      gl.render(this.overlay, this.ocam);
    }
    // 5. lutadores por cima da arena (como no FF.GL)
    gl.clearDepth();
    cam.layers.set(L_FIGHT);
    gl.render(this.scene, cam);
    // 6. faíscas e poeira por cima de tudo
    if (this.nFx || this.real.frenteAtiva(this.realOn) || this.amb.frenteAtiva(this.realOn)) {
      cam.layers.set(L_FX);
      gl.render(this.scene, cam);
    }
  }

  // ---------------- shader que não compila ----------------
  quadros = 0;
  /** quadro em que os materiais foram mandados recompilar na versão segura */
  private seguroEm = -1;
  /** motivo da última troca (aparece no aviso e em __FF.R3.ultimoErro) */
  private shaderFalhou(g: WebGLRenderingContext, prog: WebGLProgram, vs: WebGLShader, fs: WebGLShader): void {
    const linha = (t: string | null) => (t || '').trim().split('\n').slice(0, 3).join(' / ');
    const msg = `shader: ${linha(g.getProgramInfoLog(prog))} | vs: ${linha(g.getShaderInfoLog(vs))} | fs: ${linha(g.getShaderInfoLog(fs))}`.slice(0, 600);
    this.ultimoErro = msg;
    console.warn('[R3] a placa de vídeo não compilou um shader:', msg, '| placa:', this.renderer);
    // outros programas que falharam no mesmo quadro já estão cobertos pela troca
    if (this.quadros <= this.seguroEm) return;
    const ff = FF();
    if (SHADER.real) {
      SHADER.real = false;
      this.semRealismo = true;
      this.seguroEm = this.quadros;
      this.scene.traverse((o: any) => {
        const ms = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
        for (const m of ms) {
          if ('clearcoat' in m) m.clearcoat = 0; // tira o USE_CLEARCOAT: shader bem menor
          m.needsUpdate = true;
        }
      });
      this.models.recompila();
      if (ff.notify) ff.notify('Sua placa de vídeo não aceitou o realismo do 3D: desligado nesta sessão.', 7000);
      return;
    }
    if (!this.ok) return;
    this.ok = false;
    this.why = 'shader';
    this.hide();
    if (ff.notify) ff.notify('Sua placa de vídeo não compilou o 3D novo: voltando para o motor clássico nesta sessão.', 7000);
  }

  // quadro que lançou exceção: guarda o erro e, com 3 seguidos, desliga o Three.js nesta sessão
  // (a luta segue no motor clássico em vez de ficar sem arena e sem lutadores)
  falhas = 0;
  ultimoErro = '';
  falhou(e: unknown): void {
    this.ultimoErro = e instanceof Error ? String(e.stack || e.message) : String(e);
    this.drew = false;
    if (++this.falhas < 3 || !this.ok) return;
    console.warn('[R3] desligado depois de 3 quadros com erro:', this.ultimoErro);
    this.ok = false;
    this.why = 'erro';
    this.hide();
    const ff = FF();
    if (ff.notify) ff.notify('O 3D novo deu erro: voltando para o motor clássico nesta sessão.', 6000);
  }

  // chamado pelo laço principal depois de cada quadro: mostra o 3D só quando ele desenhou
  after(): void {
    if (!this.ok) return;
    if (this.drew === this.shownLast) {
      this.drew = false;
      return;
    }
    this.shownLast = this.drew;
    this.canvas.style.visibility = this.drew ? 'visible' : 'hidden';
    this.game.style.background = this.drew ? 'transparent' : '';
    this.drew = false;
  }

  private hide(): void {
    if (this.canvas) this.canvas.style.visibility = 'hidden';
    if (this.game) this.game.style.background = '';
    this.shownLast = false;
  }
}

// o bloom do Three separa o brilho pela luminância: um LED vermelho ou uma brasa laranja em HDR ficam abaixo
// do limiar e uma camisa branca iluminada passa. Pelo canal mais forte, quem emite luz passa e o resto não.
function brilhoMax(b: UnrealBloomPass): void {
  const m = (b as unknown as { materialHighPassFilter: THREE.ShaderMaterial }).materialHighPassFilter;
  m.fragmentShader = `
uniform sampler2D tDiffuse;
uniform vec3 defaultColor;
uniform float defaultOpacity;
uniform float luminosityThreshold;
uniform float smoothWidth;
varying vec2 vUv;
void main() {
  vec4 texel = texture2D( tDiffuse, vUv );
  float v = max( texel.r, max( texel.g, texel.b ) );
  float alpha = smoothstep( luminosityThreshold, luminosityThreshold + smoothWidth, v );
  gl_FragColor = mix( vec4( defaultColor.rgb, defaultOpacity ), texel, alpha );
}`;
  m.needsUpdate = true;
}

const WHITE = [1, 1, 1];
const ESCURO = new THREE.Color(0x08051a);

const R3 = new Renderer3D();
window.FF.R3 = R3;
export default R3;
