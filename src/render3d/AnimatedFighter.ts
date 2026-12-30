// Lutadores com modelo animado de verdade (.glb com esqueleto e clips, ex.: Mixamo).
// Um AnimationMixer por lutador; o tempo de cada clip é escrito direto a partir do estado do jogo
// (anim/tabela.ts) e as transições são feitas aqui, por quadros da lógica (param junto com a pausa).
// Se o .glb não existir ou falhar, `draw` devolve false e o Renderer3D usa o boneco de primitivas.
import * as THREE from 'three';
import { patchModelo, REAL, type RelevoUniforms, type RimUniforms } from './materials';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { FF } from './ff';
import { RESERVA, escolher, tempo, duracaoGolpe, type Chave } from './anim/tabela';
import { estadosAssados, estadoAssado, LIMPO, porGolpe, type EstadoAssado } from './anim/estados';
import { MODELOS, type ModeloDef } from './anim/andinho';

// Os .glb ficam em modelos/ (raiz do projeto), puros ou comprimidos com gzip (.glb.gz, ~5× menores).
// O Vite só inclui no build os que existem, então um modelo que ainda não foi feito não gera nenhum
// pedido nem erro no console. Cada modelo só é baixado quando o personagem entra numa luta.
const ARQUIVOS = import.meta.glob(['../../modelos/*.glb', '../../modelos/*.glb.gz'], { query: '?url', import: 'default', eager: true }) as Record<string, string>;
const urlDe = (id: string): string | null => {
  for (const k in ARQUIVOS) if (k.endsWith('/' + id + '.glb') || k.endsWith('/' + id + '.glb.gz')) return ARQUIVOS[k];
  return null;
};
/** baixa o arquivo e descomprime se vier em gzip (pelos bytes, não pela extensão: o servidor pode já ter descomprimido) */
async function baixar(url: string): Promise<ArrayBuffer> {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const buf = await r.arrayBuffer();
  const u = new Uint8Array(buf, 0, 2);
  if (u[0] !== 0x1f || u[1] !== 0x8b) return buf;
  if (typeof DecompressionStream !== 'function') throw new Error('navegador sem DecompressionStream (gzip)');
  return new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}

interface Modelo {
  def: ModeloDef;
  cena: THREE.Object3D;
  clips: Map<string, THREE.AnimationClip>;
  /** corrige o modelo: pés no chão, centrado, na altura do personagem e olhando para a direita */
  ajuste: THREE.Matrix4;
  /** gerado pelo jogo (anim/assar.ts): já no espaço do boneco, clips nos quadros da lógica */
  assado: boolean;
  /** golpes do modelo assado: fração do impacto e do fim do ativo, por clip */
  marcas: Record<string, { i: number; a: number }>;
  /** osso da mão da frente (objetos na mão: notebook, celular, raquete) */
  ossoMao: string | null;
  /** modelo assado: estados gravados e como ler o quadro de cada um (anim/estados.ts) */
  estados: EstadoAssado[];
}


interface Inst {
  root: THREE.Object3D;
  mixer: THREE.AnimationMixer;
  acoes: Map<string, THREE.AnimationAction>;
  cur: THREE.AnimationAction | null;
  /** clips saindo: tempo congelado e peso no começo da transição atual (a soma com o atual dá 1) */
  saindo: { acao: THREE.AnimationAction; t: number; w0: number }[];
  desde: number; // frameCount em que o clip atual começou
  fade: number;
  k: number; // progresso da transição atual (0–1)
  base: number; // peso do clip atual no começo da transição (0, ou o que tinha se estava saindo)
  mats: { m: THREE.MeshStandardMaterial; emissive: THREE.Color; ei: number; opacity: number; transparent: boolean }[];
  outros: THREE.Material[];
  used: boolean;
  flash: boolean;
  alpha: number;
}

const mW = new THREE.Matrix4();
const mA = new THREE.Matrix4();

export class AnimatedFighters {
  private modelos = new Map<string, Modelo>();
  private pedidos = new Set<string>();
  private inst = new Map<object, Inst>();
  /** relevo do realismo nos corpos animados (o Renderer3D zera com o realismo desligado) */
  readonly relevo: RelevoUniforms = { uRelevo: { value: REAL.fighter.relevo }, uRelFreq: { value: REAL.fighter.freq } };
  /** com `FF.R3.models.desligado = true` a luta ignora os modelos (comparar com o boneco antigo) */
  desligado = false;

  /** rim dos corpos: o mesmo objeto das primitivas do lutador (arena e especiais mexem nele) */
  constructor(private scene: THREE.Scene, private layer: number, private rim?: RimUniforms) {}

  /** id → há arquivo? (para o menu e os testes) */
  static existe(id: string): boolean {
    return !!urlDe(id);
  }

  /** começa a baixar os modelos que existem; é barato chamar de novo */
  /** nada a fazer no começo: cada modelo é pedido na primeira vez que o personagem aparece (pronto) */
  carregar(): void {}
  /** materiais dos corpos animados recompilam (troca para os shaders seguros) */
  recompila(): void {
    for (const it of this.inst.values()) it.root.traverse((o: any) => {
      const ms = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
      for (const m of ms) m.needsUpdate = true;
    });
  }
  private pedir(id: string): void {
    if (this.pedidos.has(id)) return;
    this.pedidos.add(id);
    const url = urlDe(id);
    if (!url) return;
    const def: ModeloDef = MODELOS.find((m) => m.id === id) || { id, clips: {} };
    baixar(url)
      .then((buf) => new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(buf, ''))
      .then((g) => this.preparar(def, g.scene, g.animations))
      .catch((e) => {
        console.warn(`[R3] modelo ${id} não carregou; usando o boneco de primitivas.`, e);
        // falha de rede: tenta de novo na próxima luta (não a cada quadro)
        if (e instanceof TypeError) setTimeout(() => this.pedidos.delete(id), 30000);
      });
  }
  /** a definição pede este modelo no lugar do corpo esculpido (ver ModeloDef.prefere) */
  prefere(id: string): boolean {
    return !!MODELOS.find((m) => m.id === id && m.prefere);
  }
  /** já carregado (não pede o download) */
  carregado(id: string): boolean {
    return !this.desligado && this.modelos.has(id);
  }
  pronto(id: string): boolean {
    if (this.desligado) return false;
    if (!this.modelos.has(id)) {
      this.pedir(id); // até chegar, as primitivas (o modelo assado é igual a elas)
      return false;
    }
    return true;
  }

  private preparar(def: ModeloDef, cena: THREE.Object3D, anims: THREE.AnimationClip[]): void {
    const ff = FF();
    let info: any = null;
    cena.traverse((o: any) => {
      if (!info && o.userData && o.userData.fabricar) info = o.userData.fabricar;
    });
    if (info && info.assado) {
      // modelo assado pelo jogo: sem escala, giro nem trava de raiz (já é o espaço do boneco)
      const clips = new Map(anims.map((c) => [c.name, c] as [string, THREE.AnimationClip]));
      this.modelos.set(def.id, { def, cena, clips, ajuste: new THREE.Matrix4(), assado: true, marcas: info.marcas || {}, ossoMao: null, estados: estadosAssados(ff.Chars[def.id]) });
      return;
    }
    const ch = ff.Chars && ff.Chars[def.id];
    const altura = def.altura || (ch && ch.height) || 330;
    // tamanho na pose de repouso (com esqueleto): pés no chão, centrado
    cena.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(cena, true);
    const h = Math.max(1e-3, box.max.y - box.min.y);
    const s = altura / h;
    const cx = (box.min.x + box.max.x) / 2, cz = (box.min.z + box.max.z) / 2;
    // modelo → boneco: gira para olhar para +x, escala e apoia os pés em y=0
    const ajuste = new THREE.Matrix4()
      .makeRotationY(def.giro ?? Math.PI / 2)
      .multiply(new THREE.Matrix4().makeScale(s, s, s))
      .multiply(new THREE.Matrix4().makeTranslation(-cx, -box.min.y, -cz));
    // sem root motion: quem anda é a lógica. O osso raiz mantém só a altura (agachar, pular).
    let raiz = '';
    cena.traverse((o: any) => {
      if (!raiz && o.isBone) raiz = o.name;
    });
    const clips = new Map<string, THREE.AnimationClip>();
    for (const c of anims) {
      for (const tr of c.tracks) {
        if (tr.name === raiz + '.position' && tr.values.length >= 3) {
          const x0 = tr.values[0], z0 = tr.values[2];
          for (let i = 0; i < tr.values.length; i += 3) {
            tr.values[i] = x0;
            tr.values[i + 2] = z0;
          }
        }
      }
      clips.set(c.name, c);
    }
    if (!clips.size) {
      console.warn(`[R3] modelo ${def.id} não tem animações; usando o boneco de primitivas (ver docs/modelos.md).`);
      return;
    }
    const nome = (k: string) => def.clips[k] || k;
    const faltam = ['parado', 'andarFrente', 'agachar', 'defender', 'socoFraco', 'chuteFraco', 'apanharAlto', 'cair'].filter((k) => !clips.has(nome(k)));
    if (faltam.length) console.warn(`[R3] modelo ${def.id}: faltam as animações ${faltam.join(', ')} (tem: ${[...clips.keys()].join(', ')}).`);
    this.modelos.set(def.id, { def, cena, clips, ajuste, assado: false, marcas: {}, ossoMao: def.ossoMao ?? 'mixamorigRightHand', estados: [] });
  }

  private instancia(owner: object, mod: Modelo): Inst {
    let it = this.inst.get(owner);
    if (it && it.root.userData.modelo === mod) return it;
    if (it) this.solta(owner, it);
    const root = SkeletonUtils.clone(mod.cena);
    root.userData.modelo = mod;
    root.matrixAutoUpdate = false;
    const mats: Inst['mats'] = [];
    const outros: THREE.Material[] = []; // clonados sem piscar/transparência: só para o dispose
    root.traverse((o: any) => {
      o.layers.set(this.layer);
      if (o.isMesh) {
        o.castShadow = true;
        o.receiveShadow = false;
        o.frustumCulled = false; // a caixa do SkinnedMesh é da pose de repouso
        const lista = Array.isArray(o.material) ? o.material : [o.material];
        const novos = lista.map((m: any) => {
          const c = m.clone();
          c.side = THREE.DoubleSide; // como as primitivas: o espelho pelo facing e malhas abertas (cabelo, óculos)
          if (c.isMeshStandardMaterial) {
            mats.push({ m: c, emissive: c.emissive.clone(), ei: c.emissiveIntensity, opacity: c.opacity, transparent: c.transparent });
            // relevo do realismo em unidades do jogo: o corpo inteiro tem ~420 de altura
            if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
            const bb = o.geometry.boundingBox;
            const alt = bb ? Math.max(1e-3, bb.max.y - bb.min.y, bb.max.z - bb.min.z) : 1;
            patchModelo(c, this.relevo, 420 / alt, this.rim);
          }
          return c;
        });
        o.material = Array.isArray(o.material) ? novos : novos[0];
        for (const c of novos) if (!c.isMeshStandardMaterial) outros.push(c);
      }
    });
    this.scene.add(root);
    it = { root, mixer: new THREE.AnimationMixer(root), acoes: new Map(), cur: null, saindo: [], desde: 0, fade: 1, k: 1, base: 1, mats, outros, used: false, flash: false, alpha: 1 };
    this.inst.set(owner, it);
    return it;
  }

  private solta(owner: object, it: Inst): void {
    this.scene.remove(it.root);
    it.mixer.stopAllAction();
    it.mixer.uncacheRoot(it.root);
    for (const x of it.mats) x.m.dispose();
    for (const m of it.outros) m.dispose();
    // cada clone tem o seu Skeleton (e a textura dos ossos na placa); a geometria é compartilhada e fica
    const skel = new Set<THREE.Skeleton>();
    it.root.traverse((o: any) => o.isSkinnedMesh && skel.add(o.skeleton));
    for (const k of skel) k.dispose();
    this.inst.delete(owner);
  }

  /** papel → clip do .glb, seguindo a lista de reserva; devolve também o papel que achou (para o impacto) */
  private clip(mod: Modelo, chave: Chave, extra: string[]): { c: THREE.AnimationClip; k: string } | null {
    const nome = (k: string) => mod.def.clips[k] || k;
    const fila: string[] = [...extra, chave, ...(RESERVA[chave] || []), 'parado', 'estado:idle'];
    for (const k of fila) {
      const c = mod.clips.get(nome(k));
      if (c) return { c, k };
    }
    const c = mod.clips.values().next().value;
    return c ? { c, k: chave } : null;
  }

  /**
   * Troca de clip sem salto: tudo o que está tocando (o atual e os que já saíam) passa a sair com o
   * peso que tinha neste quadro, parado no tempo em que estava. Se o novo clip já estava entre eles
   * (A → B → A), ele parte do peso que já tinha. Os pesos sempre somam 1.
   */
  private troca(it: Inst, acao: THREE.AnimationAction, fc: number, fade: number): void {
    const k = it.cur ? it.k : 1;
    const todos = it.saindo.map((s) => ({ acao: s.acao, t: s.t, w0: s.w0 * (1 - k) }));
    if (it.cur) todos.push({ acao: it.cur, t: it.cur.time, w0: it.base + (1 - it.base) * k });
    let base = 0;
    const fica: typeof todos = [];
    for (const s of todos) {
      if (s.acao === acao) base += s.w0;
      else fica.push(s);
    }
    // o que pesa quase nada sai de vez; no máximo 3 saindo (combos muito rápidos)
    fica.sort((a, b) => b.w0 - a.w0);
    while (fica.length && (fica.length > 3 || fica[fica.length - 1].w0 < 0.02)) fica.pop()!.acao.stop();
    const soma = fica.reduce((x, y) => x + y.w0, 0);
    if (soma > 1e-6 && base < 1 - 1e-6) for (const s of fica) s.w0 *= (1 - base) / soma;
    else {
      for (const s of fica) s.acao.stop();
      fica.length = 0;
      base = 1;
    }
    it.saindo = fica;
    it.base = base;
    it.cur = acao;
    it.desde = fc;
    it.fade = Math.max(1, fade);
    it.k = 0;
    if (!acao.isScheduled()) acao.reset().play(); // (isRunning é sempre falso: timeScale 0)
  }

  /** quadros desenhados com o modelo e com as primitivas, por personagem (medição) */
  estat = new Map<string, { modelo: number; primitivas: number }>();
  private ref: any = {};
  /** a pose do jogo (sem a mistura de troca de estado) é a gravada no clip assado neste quadro? */
  private confere(f: any, ea: EstadoAssado | null, nome: string): boolean {
    const A = FF().Anim;
    const r = this.ref;
    Object.assign(r, LIMPO, { id: f.id, def: f.def, facing: 1 });
    if (f.state === 'attack' && f.move) {
      const m = f.move;
      const hit1 = m.hits && m.hits.length ? m.hits[m.hits.length - 1].f1 : m.startup + 5;
      let fr = Math.min(f.moveFrame || 0, duracaoGolpe(m));
      if (m.untilLand && fr > hit1) fr = hit1; // segura a extensão no ar (como o tempo do clip)
      porGolpe(r, m, fr, nome.endsWith(':ar') || !!m.air);
    } else if (ea) ea.por(r, ea.quadro(f));
    else return false;
    const a = A.rawPose(f), b = A.rawPose(r);
    for (const k of A.KEYS) {
      let d = (a[k] || 0) - (b[k] || 0);
      if (k === 'rot') d = ((((d % 360) + 540) % 360) - 180);
      if (Math.abs(d) > 3) return false; // graus (ou unidades de inclinação)
    }
    return true;
  }

  /** posição (mundo) do osso da mão da frente no quadro atual, para os objetos na mão */
  maoMundo(f: any, out: THREE.Vector3): boolean {
    const it = this.inst.get(f);
    const mod = it && (it.root.userData.modelo as Modelo);
    if (!it || !mod || !mod.ossoMao) return false;
    const osso = it.root.getObjectByName(mod.ossoMao);
    if (!osso) return false;
    it.root.updateMatrixWorld(true);
    osso.getWorldPosition(out);
    return true;
  }

  /** o modelo deste lutador é o assado (mesma pose das primitivas: objetos na mão já batem) */
  assado(id: string): boolean {
    const m = this.modelos.get(id);
    return !!m && m.assado;
  }

  begin(): void {
    for (const it of this.inst.values()) it.used = false;
  }

  /**
   * Desenha o lutador `f` com o modelo animado. `W`: boneco → mundo (do place); `A`: base do boneco
   * (yaw e espelho pelo facing), os dois coluna-maior. Devolve false se o modelo não está pronto.
   */
  draw(f: any, W: ArrayLike<number>, A: ArrayLike<number>, flash: boolean, alpha: number): boolean {
    const mod = this.modelos.get(f.id);
    if (!mod || this.desligado) return false;
    // clip e tempo pelo estado do jogo
    // modelo assado girando no ar (arremessos, finalização): o giro não está gravado, ficam as primitivas
    if (mod.assado && f.state === 'thrown' && f.thrownRot) return false;
    const e = escolher(f);
    // modelo assado, fora dos golpes: a tabela de estados diz o clip e o quadro (vy, relógio, superFrame...)
    const ea = mod.assado && f.state !== 'attack' ? estadoAssado(mod.estados, f) : null;
    const achou = ea && mod.clips.has(ea.nome) ? { c: mod.clips.get(ea.nome)!, k: ea.nome } : this.clip(mod, e.chave, e.extra);
    if (!achou) return false;
    const clip = achou.c;
    // modelo assado: só desenha se a pose do jogo for a que está gravada neste ponto do clip.
    // Se não for (guarda parcial, super com campos próprios...), ficam as primitivas: a mesma aparência.
    const est = this.estat.get(f.id) || { modelo: 0, primitivas: 0 };
    this.estat.set(f.id, est);
    if (mod.assado && !this.confere(f, ea && achou.k === ea.nome ? ea : null, achou.k)) {
      est.primitivas++;
      const it = this.inst.get(f);
      if (it && it.cur) {
        // ao voltar, entra direto na pose certa (sem misturar com a de antes da troca)
        it.mixer.stopAllAction();
        it.cur = null;
        it.saindo.length = 0;
      }
      return false;
    }
    est.modelo++;
    const it = this.instancia(f, mod);
    it.used = true;
    it.root.visible = true;
    let acao = it.acoes.get(clip.name);
    if (!acao) {
      acao = it.mixer.clipAction(clip);
      acao.timeScale = 0; // o tempo é escrito à mão
      acao.setLoop(THREE.LoopRepeat, Infinity);
      it.acoes.set(clip.name, acao);
    }
    const fc = f.frameCount || 0;
    if (acao !== it.cur) this.troca(it, acao, fc, e.fade);
    const marca = mod.marcas[achou.k];
    const imp = marca ? marca.i : ((mod.def.impacto as Record<string, number> | undefined)?.[achou.k] ?? 0.4);
    // um pouco antes do fim, para o LoopRepeat não voltar ao quadro 0 no último quadro
    const t = ea && achou.k === ea.nome ? ea.quadro(f) / 60 : tempo(e, f, clip.duration, imp, marca ? marca.a : undefined);
    acao.time = Math.min(clip.duration - 1e-4, Math.max(0, t));
    // assado: o mesmo progresso da mistura de pose do jogo (blendFrom/blendT, com easeOut), para o
    // corpo andar junto com a cabeça, que vem das primitivas; impacto não mistura (k = 1 direto)
    const kJogo = f.blendT > 0 && f.blendDur > 0 ? FF().U.easeOut(Math.min(1, Math.max(0, 1 - f.blendT / f.blendDur))) : 1;
    const k = (it.k = mod.assado ? kJogo : Math.min(1, Math.max(0, (fc - it.desde) / it.fade)));
    acao.setEffectiveWeight(it.saindo.length ? it.base + (1 - it.base) * k : 1);
    for (const s of it.saindo) {
      s.acao.time = s.t;
      s.acao.setEffectiveWeight(s.w0 * (1 - k));
    }
    if (k >= 1 && it.saindo.length) {
      for (const s of it.saindo) if (s.acao !== it.cur) s.acao.stop();
      it.saindo.length = 0;
    }
    it.mixer.update(0);

    // posição: mundo · boneco · ajuste do modelo
    mW.fromArray(W as any).multiply(mA.fromArray(A as any)).multiply(mod.ajuste);
    it.root.matrix.copy(mW);
    it.root.matrixWorldNeedsUpdate = true;

    // piscar branco ao apanhar e transparência (globalAlpha do 2D)
    if (it.flash !== flash || it.alpha !== alpha) {
      it.flash = flash;
      it.alpha = alpha;
      for (const x of it.mats) {
        if (flash) x.m.emissive.setRGB(1, 1, 1);
        else x.m.emissive.copy(x.emissive);
        x.m.emissiveIntensity = flash ? 0.75 : x.ei;
        x.m.opacity = x.opacity * alpha;
        const tr = x.transparent || alpha < 1;
        if (tr !== x.m.transparent) {
          x.m.transparent = tr;
          x.m.needsUpdate = true;
        }
      }
    }
    return true;
  }

  end(): void {
    for (const it of this.inst.values()) if (!it.used) it.root.visible = false;
  }

  /** troca de luta: solta as instâncias (os modelos carregados ficam em cache) */
  reset(): void {
    for (const [o, it] of [...this.inst]) this.solta(o, it);
  }

  setShadows(on: boolean): void {
    for (const it of this.inst.values()) it.root.traverse((o: any) => o.isMesh && (o.castShadow = on));
  }
}
