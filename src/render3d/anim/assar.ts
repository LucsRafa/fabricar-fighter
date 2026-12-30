// "Assa" um personagem do jogo num .glb animado de verdade: a malha é a soma das peças do boneco
// (FF.GL.buildActor), cada peça presa a um osso, e cada estado e golpe vira um clip gravado
// quadro a quadro a partir das poses do próprio jogo (FF.Anim.pose). O resultado é o mesmo visual
// de hoje, só que como modelo com esqueleto, pronto para o AnimatedFighter (e para ser trocado,
// mais tarde, por um modelo feito no Mixamo/Blender com os mesmos nomes de clip).
//
// Uso (console do navegador, com `npm run dev`): await FF.R3.baixarModelo('andinho')
import * as THREE from 'three';
import { FF } from '../ff';
import { estadosAssados, LIMPO, porGolpe } from './estados';
import { duracaoGolpe } from './tabela';

interface Peca {
  key: string;
  col: ArrayLike<number>;
  ordem: string; // chave + número de ordem (para casar as peças entre poses)
}

/** um clip: nome, quantos quadros, e como pôr o lutador em cada quadro */
interface Gravacao {
  nome: string;
  quadros: number;
  passo?: number; // gravar a cada N quadros (clips longos)
  por: (f: any, i: number) => void;
  /** golpes: frações do impacto (1º quadro ativo) e do fim do ativo */
  marca?: { i: number; a: number };
}


function golpes(ff: any, id: string): [string, any][] {
  const def = ff.Chars[id];
  const vistos = new Map<string, any>();
  const add = (m: any) => m && m.anim && !vistos.has(m.anim) && vistos.set(m.anim, m);
  for (const m of Object.values(def.moves) as any[]) add(m);
  for (const sp of def.specialList || []) add(ff.Chars.special(id, sp.id, 'm'));
  add(ff.Chars.special(id, 'secondary', 'm'));
  return [...vistos.entries()];
}

function gravacoes(ff: any, id: string): Gravacao[] {
  const def = ff.Chars[id];
  // estados: a mesma tabela que o AnimatedFighter usa para escolher o quadro em jogo
  const g: Gravacao[] = estadosAssados(def).map((e) => ({ nome: e.nome, quadros: e.quadros, passo: e.passo, por: e.por }));

  // golpes: um clip por animação, gravado nos quadros da lógica
  for (const [anim, m] of golpes(ff, id)) {
    const hit0 = m.hits && m.hits.length ? m.hits[0].f0 : m.startup;
    const hit1 = m.hits && m.hits.length ? m.hits[m.hits.length - 1].f1 : m.startup + 5;
    const total = duracaoGolpe(m);
    g.push({
      nome: 'golpe:' + anim,
      quadros: total,
      marca: { i: hit0 / total, a: hit1 / total },
      por: (f, fr) => porGolpe(f, m, fr),
    });
    // golpe de chão que sobe (upper com untilLand): a pose muda de base quando sai do chão
    if (m.untilLand && !m.air)
      g.push({
        nome: 'golpe:' + anim + ':ar',
        quadros: total,
        marca: { i: hit0 / total, a: hit1 / total },
        por: (f, fr) => porGolpe(f, m, fr, true),
      });
  }
  return g;
}

/** monta a pose (no espaço do boneco, olhando para a direita) e devolve as peças */
function pecas(ff: any, f: any): { itens: any[]; ordem: string[] } {
  const p = ff.Anim.pose(f);
  // primitivas: o corpo esculpido é desenhado à parte (malha própria), o assado continua com as peças
  const built = ff.GL.buildActor(f, p, { actor: ff.GL.M.id(), primitivas: true });
  // a cabeça (rosto e expressões) e os objetos na mão vêm sempre das primitivas, presos no mesmo lugar
  const itens = built.items.filter((it: any) => !it.sk && !it.rosto && !it.prop);
  const cont = new Map<string, number>();
  const ordem = itens.map((it: any) => {
    const k = it.mesh.key;
    const n = cont.get(k) || 0;
    cont.set(k, n + 1);
    return k + '#' + n;
  });
  return { itens, ordem };
}

export interface Assado {
  glb: ArrayBuffer;
  ossos: number;
  clips: number;
  erroTRS: number;
}

export async function assarModelo(id: string): Promise<Assado> {
  const ff = FF();
  const { GLTFExporter } = await import('three/addons/exporters/GLTFExporter.js');
  const def = ff.Chars[id];
  if (!def) throw new Error('personagem desconhecido: ' + id);
  const f: any = Object.assign({}, LIMPO, { id, def, x: 0, y: 0, z: 0 });
  // fighter "de mentira" com o que o FF.Anim e o FF.GL leem (cores, medidas, look)
  f.def = def;

  // pose de repouso: parado, quadro 0
  Object.assign(f, LIMPO);
  const repouso = pecas(ff, f);
  const lista: Peca[] = repouso.itens.map((it: any, i: number) => ({ key: it.mesh.key, col: it.col, ordem: repouso.ordem[i] }));
  const idx = new Map(lista.map((p, i) => [p.ordem, i]));

  // 1) grava todas as poses: matriz de cada peça (ou null se ela some) em cada amostra de cada clip
  const grav = gravacoes(ff, id);
  const amostrasDe: { gr: Gravacao; qs: number[]; mats: (Float32Array | null)[][] }[] = [];
  for (const gr of grav) {
    const passo = gr.passo || 1;
    const qs: number[] = [];
    for (let q = 0; q < gr.quadros; q += passo) qs.push(q);
    if (qs[qs.length - 1] !== gr.quadros) qs.push(gr.quadros);
    const mats: (Float32Array | null)[][] = [];
    for (const q of qs) {
      Object.assign(f, LIMPO);
      gr.por(f, q);
      const { itens, ordem } = pecas(ff, f);
      const linha: (Float32Array | null)[] = new Array(lista.length).fill(null);
      ordem.forEach((o, k) => {
        const j = idx.get(o);
        if (j != null) linha[j] = Float32Array.from(itens[k].m);
      });
      mats.push(linha);
    }
    amostrasDe.push({ gr, qs, mats });
  }
  const restM = repouso.itens.map((it: any) => Float32Array.from(it.m));

  // 2) peças rígidas entre si (cabeça + olhos + óculos + cabelo...) dividem um osso: a matriz
  //    relativa inv(M_líder)·M_peça é a mesma em todas as amostras (e as duas somem juntas)
  const inv = new THREE.Matrix4(), ma = new THREE.Matrix4(), mb = new THREE.Matrix4(), rel = new THREE.Matrix4();
  const relDe = (a: ArrayLike<number>, b: ArrayLike<number>, out: THREE.Matrix4) => out.multiplyMatrices(inv.copy(ma.fromArray(a as any)).invert(), mb.fromArray(b as any));
  const lider: number[] = new Array(lista.length).fill(-1);
  const lideres: number[] = [];
  const r0 = new THREE.Matrix4();
  for (let i = 0; i < lista.length; i++) {
    for (const L of lideres) {
      relDe(restM[L], restM[i], r0);
      let igual = true;
      for (const a of amostrasDe) {
        for (const linha of a.mats) {
          const mL = linha[L], mi = linha[i];
          if (!mL || !mi) {
            if (mL !== mi && !(mL === null && mi === null)) igual = false;
          } else {
            relDe(mL, mi, rel);
            for (let k = 0; k < 16 && igual; k++) if (Math.abs(rel.elements[k] - r0.elements[k]) > 1e-3 * (k % 4 === 3 || k >= 12 ? 1 : 1)) igual = false;
          }
          if (!igual) break;
        }
        if (!igual) break;
      }
      if (igual) {
        lider[i] = L;
        break;
      }
    }
    if (lider[i] < 0) {
      lider[i] = i;
      lideres.push(i);
    }
  }
  const ossoDe = new Map(lideres.map((L, n) => [L, n + 1])); // 0 = raiz

  // esqueleto: raiz + um osso por grupo rígido (o osso carrega a matriz do líder do grupo)
  const m4 = new THREE.Matrix4(), pos = new THREE.Vector3(), rot = new THREE.Quaternion(), esc = new THREE.Vector3();
  const raiz = new THREE.Bone();
  raiz.name = 'raiz';
  const ossos: THREE.Bone[] = [raiz];
  let erroTRS = 0;
  const volta = new THREE.Matrix4();
  const trs = (m: ArrayLike<number>) => {
    m4.fromArray(m as any);
    m4.decompose(pos, rot, esc);
    // confere se a peça é T·R·S de verdade (sem cisalhamento): o glTF só guarda TRS
    volta.compose(pos, rot, esc);
    for (let k = 0; k < 16; k++) erroTRS = Math.max(erroTRS, Math.abs(volta.elements[k] - m4.elements[k]));
    return [pos.toArray(), rot.toArray(), esc.toArray()] as const;
  };
  lideres.forEach((L, n) => {
    const b = new THREE.Bone();
    b.name = 'osso_' + String(n).padStart(2, '0');
    const [t, r, sc] = trs(restM[L]);
    b.position.fromArray(t);
    b.quaternion.fromArray(r);
    b.scale.fromArray(sc);
    raiz.add(b);
    ossos.push(b);
  });

  // malha única: cada peça na pose de repouso, com peso 1 no osso do seu grupo e cor por vértice (linear)
  const P: number[] = [], N: number[] = [], C: number[] = [], SI: number[] = [], SW: number[] = [], I: number[] = [];
  const nm = new THREE.Matrix3(), v = new THREE.Vector3(), cor = new THREE.Color();
  lista.forEach((p, i) => {
    const raw = ff.GL.mesh(p.key).raw;
    m4.fromArray(restM[i]);
    nm.getNormalMatrix(m4);
    cor.setRGB(p.col[0], p.col[1], p.col[2], THREE.SRGBColorSpace);
    const base = P.length / 3;
    const osso = ossoDe.get(lider[i])!;
    for (let k = 0; k < raw.pos.length; k += 3) {
      v.set(raw.pos[k], raw.pos[k + 1], raw.pos[k + 2]).applyMatrix4(m4);
      P.push(v.x, v.y, v.z);
      v.set(raw.nor[k], raw.nor[k + 1], raw.nor[k + 2]).applyMatrix3(nm).normalize();
      N.push(v.x, v.y, v.z);
      C.push(cor.r, cor.g, cor.b);
      SI.push(osso, 0, 0, 0);
      SW.push(1, 0, 0, 0);
    }
    for (let k = 0; k < raw.idx.length; k++) I.push(base + raw.idx[k]);
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(SI, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(SW, 4));
  geo.setIndex(I);
  const corpo = new THREE.SkinnedMesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0 }));
  corpo.name = 'corpo';
  const grupo = new THREE.Group();
  grupo.name = id;
  grupo.add(raiz, corpo);
  grupo.updateMatrixWorld(true);
  corpo.bind(new THREE.Skeleton(ossos));

  // 3) clips: uma trilha por osso (posição e rotação; escala só se mudar)
  const clips: THREE.AnimationClip[] = [];
  const marcas: Record<string, { i: number; a: number }> = {};
  for (const { gr, qs, mats } of amostrasDe) {
    const dur = gr.quadros / 60;
    const tempos = qs.map((q) => q / 60);
    const tracks: THREE.KeyframeTrack[] = [];
    lideres.forEach((L, n) => {
      const b = ossos[n + 1];
      const T: number[] = [], R: number[] = [], S: number[] = [];
      for (const linha of mats) {
        const m = linha[L];
        if (m) {
          const [t, r, sc] = trs(m);
          T.push(...t);
          R.push(...r);
          S.push(...sc);
        } else {
          // grupo que some nesta pose: escala zero no lugar do repouso
          T.push(b.position.x, b.position.y, b.position.z);
          R.push(b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w);
          S.push(0, 0, 0);
        }
      }
      // garante o caminho curto entre quatérnios vizinhos (q e −q são a mesma rotação)
      for (let k = 4; k < R.length; k += 4) {
        if (R[k] * R[k - 4] + R[k + 1] * R[k - 3] + R[k + 2] * R[k - 2] + R[k + 3] * R[k - 1] < 0) for (let c = 0; c < 4; c++) R[k + c] = -R[k + c];
      }
      const parado = (arr: number[], n0: number, ref: number[]) => arr.every((x, k) => Math.abs(x - ref[k % n0]) < 1e-4);
      if (!parado(T, 3, b.position.toArray())) tracks.push(new THREE.VectorKeyframeTrack(b.name + '.position', tempos, T));
      if (!parado(R, 4, b.quaternion.toArray()) && !parado(R.map((x) => -x), 4, b.quaternion.toArray()))
        tracks.push(new THREE.QuaternionKeyframeTrack(b.name + '.quaternion', tempos, R));
      if (!parado(S, 3, b.scale.toArray())) tracks.push(new THREE.VectorKeyframeTrack(b.name + '.scale', tempos, S));
    });
    const clip = new THREE.AnimationClip(gr.nome, dur, tracks);
    clip.optimize(); // tira as chaves repetidas
    clips.push(clip);
    if (gr.marca) marcas[gr.nome] = gr.marca;
  }
  // volta ao repouso antes de exportar
  Object.assign(f, LIMPO);
  // informações para o AnimatedFighter: o modelo já está no espaço do boneco (sem ajuste de escala/giro)
  grupo.userData = { fabricar: { assado: true, versao: 1, marcas, ossoMao: null } };

  const glb = (await new GLTFExporter().parseAsync(grupo, { binary: true, animations: clips })) as ArrayBuffer;
  // o glTF só guarda T·R·S: peça com cisalhamento sairia torta no modelo
  if (erroTRS > 1e-3) console.warn(`modelo ${id}: peça com cisalhamento (erro TRS ${erroTRS.toFixed(4)}), pode sair torta`);
  return { glb, ossos: ossos.length, clips: clips.length, erroTRS };
}

/** gera e baixa `<id>.glb` (para pôr em modelos/) */
export async function baixarModelo(id: string): Promise<Assado> {
  const r = await assarModelo(id);
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([r.glb], { type: 'model/gltf-binary' }));
  a.download = id + '.glb';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  return r;
}
