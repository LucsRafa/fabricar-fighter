// Realismo: efeitos do Three.js que só existem no desenho (nada aqui é lido pela lógica).
// Por arena, a configuração vem de FF.Arena.DEFS[id].look3d (o motor clássico ignora):
// - luz baseada em imagem (IBL): um céu/chão/lâmpadas da arena num PMREM, como scene.environment;
// - reflexo planar: os lutadores (e a arena, se reflArena) desenhados espelhados num alvo de meia
//   resolução e lidos pela tela num plano do chão; poças por um mapa alfa (só onde tem água reflete muito);
// - partículas na GPU: chuva, respingos, brasas e poeira sem estado (posição = semente + tempo no shader);
// - luz volumétrica: cones aditivos de borda suave (com poeira passando) que a arena tapa;
// - hologramas com mapa alfa (linhas de varredura) e relâmpagos;
// - desfoque de movimento: pelo movimento da câmera entre dois quadros, no pós-processamento.
import * as THREE from 'three';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { FF } from './ff';

export interface Feixe {
  deg: number;
  r: number;
  h: number;
  rad: number;
  col: string;
  k: number;
  sweep?: number;
}
export interface Look3D {
  env?: [string, string, string];
  envK?: number;
  refl?: number;
  reflArena?: boolean;
  puddles?: boolean;
  rain?: boolean;
  lightning?: boolean;
  embers?: boolean;
  dust?: boolean;
  holo?: boolean;
  beams?: Feixe[];
}

export interface Camadas {
  arena: number;
  fight: number;
  floor: number;
  fx: number;
}

const MIRROR = new THREE.Matrix4().makeScale(1, -1, 1);
const SEM_CLIP: THREE.Plane[] = [];
const CLIP_CHAO = [new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.5)];

// ---------------- partículas ----------------
const PART_VS = `
attribute vec4 aSeed;
uniform float uTime, uSplit, uLado, uTam, uAltura, uVel, uTipo, uEscala;
uniform vec3 uCentro;
uniform vec2 uSpan;
varying float vA;
varying float vFase;
void main() {
  vec2 base = aSeed.xy * uSpan;
  vec2 xz = uCentro.xz + mod( base - uCentro.xz, uSpan ) - uSpan * 0.5;
  float t = uTime * uVel * ( 0.75 + 0.5 * aSeed.w );
  vec3 p;
  vFase = 0.0;
  if ( uTipo < 0.5 ) {
    float y = mod( aSeed.z * uAltura - t, uAltura );
    p = vec3( xz.x + y * 0.06, y, xz.y );
  } else if ( uTipo < 1.5 ) {
    float y = mod( aSeed.z * uAltura + t, uAltura );
    p = vec3( xz.x + sin( t * 0.004 + aSeed.w * 6.28 ) * 70.0, y, xz.y + cos( t * 0.0037 + aSeed.z * 6.28 ) * 70.0 );
    vFase = y / uAltura;
  } else if ( uTipo < 2.5 ) {
    vFase = fract( uTime * 1.7 * ( 0.6 + aSeed.w ) + aSeed.z * 7.0 );
    p = vec3( xz.x, 3.0, xz.y );
  } else {
    p = vec3( xz.x + sin( uTime * 0.3 + aSeed.z * 20.0 ) * 40.0, 60.0 + aSeed.z * uAltura + sin( uTime * 0.5 + aSeed.w * 9.0 ) * 30.0, xz.y );
  }
  vec4 mv = modelViewMatrix * vec4( p, 1.0 );
  float depth = - mv.z;
  if ( depth < 1.0 || ( uLado > 0.0 && depth > uSplit ) || ( uLado < 0.0 && depth <= uSplit ) ) {
    gl_Position = vec4( 2.0, 2.0, 2.0, 1.0 );
    gl_PointSize = 0.0;
    return;
  }
  gl_Position = projectionMatrix * mv;
  gl_PointSize = min( uTam * uEscala / depth, 160.0 );
  vA = smoothstep( 120.0, 500.0, depth );
}`;

const PART_FS = `
uniform vec3 uCor;
uniform float uTipo, uK;
varying float vA;
varying float vFase;
void main() {
  vec2 c = gl_PointCoord - 0.5;
  float a;
  if ( uTipo < 0.5 ) a = smoothstep( 0.05, 0.0, abs( c.x ) ) * smoothstep( 0.5, 0.15, abs( c.y ) );
  else if ( uTipo < 1.5 ) a = smoothstep( 0.5, 0.0, length( c ) ) * ( 1.0 - vFase );
  else if ( uTipo < 2.5 ) {
    float d = length( vec2( c.x, c.y * 3.0 ) );
    a = smoothstep( 0.06, 0.0, abs( d - vFase * 0.48 ) ) * ( 1.0 - vFase ) * step( abs( c.y ), 0.17 );
  } else a = smoothstep( 0.5, 0.0, length( c ) ) * 0.6;
  a *= vA * uK;
  if ( a < 0.004 ) discard;
  gl_FragColor = vec4( uCor * a, a );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

interface Part {
  tipo: number;
  pts: [THREE.Points, THREE.Points];
  mats: THREE.ShaderMaterial[];
}

function particulas(n: number, tipo: number, o: { cor: THREE.Color; k: number; tam: number; vel: number; altura: number; span: [number, number]; aditivo: boolean }, cam: Camadas): Part {
  const geo = new THREE.BufferGeometry();
  const seed = new Float32Array(n * 4);
  for (let i = 0; i < seed.length; i++) seed[i] = Math.random();
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 4));
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  const mats: THREE.ShaderMaterial[] = [];
  const pts = [1, -1].map((lado) => {
    const m = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uSplit: { value: 1440 },
        uLado: { value: lado },
        uTam: { value: o.tam },
        uAltura: { value: o.altura },
        uVel: { value: o.vel },
        uTipo: { value: tipo },
        uEscala: { value: 500 },
        uCentro: { value: new THREE.Vector3() },
        uSpan: { value: new THREE.Vector2(o.span[0], o.span[1]) },
        uCor: { value: o.cor },
        uK: { value: o.k },
      },
      vertexShader: PART_VS,
      fragmentShader: PART_FS,
      transparent: true,
      depthWrite: false,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: o.aditivo ? THREE.OneFactor : THREE.OneMinusSrcAlphaFactor,
    });
    mats.push(m);
    const p = new THREE.Points(geo, m);
    p.frustumCulled = false;
    p.matrixAutoUpdate = false;
    // a metade na frente do plano da luta vai por cima dos lutadores; a de trás, com a arena (que a tapa)
    p.layers.set(lado > 0 ? cam.fx : cam.arena);
    p.renderOrder = 5;
    return p;
  }) as unknown as [THREE.Points, THREE.Points];
  return { tipo, pts, mats };
}

// ---------------- feixes de luz ----------------
const FEIXE_VS = `
varying vec3 vN;
varying vec3 vV;
varying float vY;
varying vec3 vW;
void main() {
  vY = uv.y;
  vec4 w = modelMatrix * vec4( position, 1.0 );
  vW = w.xyz;
  vec4 mv = viewMatrix * w;
  vV = - mv.xyz;
  vN = normalize( mat3( viewMatrix ) * mat3( modelMatrix ) * normal );
  gl_Position = projectionMatrix * mv;
}`;
const FEIXE_FS = `
uniform vec3 uCor;
uniform float uK, uTime;
varying vec3 vN;
varying vec3 vV;
varying float vY;
varying vec3 vW;
void main() {
  float borda = pow( abs( dot( normalize( vN ), normalize( vV ) ) ), 2.2 );
  float ao_longo = mix( 0.25, 1.0, vY ) * smoothstep( 0.0, 0.1, vY );
  float poeira = 0.78 + 0.22 * sin( vW.y * 0.021 + uTime * 1.3 + sin( vW.x * 0.013 + uTime * 0.7 ) * 2.0 );
  vec3 c = uCor * uK * borda * ao_longo * poeira;
  gl_FragColor = vec4( c, 1.0 );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

// ---------------- reflexo no chão ----------------
const CHAO_VS = `
varying vec3 vW;
void main() {
  vec4 w = modelMatrix * vec4( position, 1.0 );
  vW = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
const CHAO_FS = `
uniform sampler2D tRefl;
uniform sampler2D tPoca;
uniform vec2 uRes;
uniform vec2 uCentro;
uniform float uK, uTime, uChuva, uPocas;
varying vec3 vW;
void main() {
  vec2 uv = gl_FragCoord.xy / uRes;
  vec2 rip = vec2( 0.0 );
  if ( uChuva > 0.0 ) rip = vec2( sin( vW.x * 0.021 + uTime * 2.1 ) + sin( vW.z * 0.033 - uTime * 1.7 ), cos( vW.z * 0.027 + uTime * 1.9 ) + sin( vW.x * 0.017 + uTime * 1.3 ) ) * 0.0008 * uChuva;
  vec4 r = texture2D( tRefl, uv + rip );
  float poca = 1.0;
  if ( uPocas > 0.0 ) poca = mix( 0.3, 1.0, texture2D( tPoca, vW.xz / 1300.0 ).r );
  float fade = 1.0 - smoothstep( 1000.0, 2800.0, length( vW.xz - uCentro ) );
  float k = uK * poca * fade;
  gl_FragColor = vec4( r.rgb * k, r.a * k );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

// mapa alfa das poças: manchas suaves que se repetem (gerado uma vez num canvas)
function texPocas(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  g.fillStyle = '#000';
  g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 26; i++) {
    const x = Math.random() * 256, y = Math.random() * 256, r = 14 + Math.random() * 40;
    for (const [dx, dy] of [[0, 0], [256, 0], [-256, 0], [0, 256], [0, -256]]) {
      const gr = g.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, r);
      gr.addColorStop(0, 'rgba(255,255,255,0.95)');
      gr.addColorStop(0.7, 'rgba(255,255,255,0.6)');
      gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr;
      g.beginPath();
      g.ellipse(x + dx, y + dy, r * 1.4, r, i, 0, Math.PI * 2);
      g.fill();
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.NoColorSpace;
  return t;
}

// hologramas do fim do mundo: janelas de erro (mapa de cor) + linhas de varredura e borda (mapa alfa)
const ERROS = ['ERRO 418: CONSCIÊNCIA NÃO ENCONTRADA', 'TOKENS ESGOTADOS', 'ALUCINAÇÃO DETECTADA', 'PROMPT RECUSADO', 'RETRY 9999 DE 9999', 'MODELO SEM CONTEXTO', 'TREINO CORROMPIDO', 'DEPLOY DO APOCALIPSE'];
function texHolo(i: number): [THREE.CanvasTexture, THREE.CanvasTexture] {
  const W = 512, H = 256;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d')!;
  g.fillStyle = '#2A0A06';
  g.fillRect(0, 0, W, H);
  g.fillStyle = '#FF5A2E';
  g.fillRect(0, 0, W, 40);
  g.fillStyle = '#1A0503';
  g.font = 'bold 24px monospace';
  g.fillText('⚠ sistema.ia', 14, 28);
  g.fillStyle = '#FFB347';
  g.font = 'bold 30px monospace';
  const msg = ERROS[i % ERROS.length];
  const palavras = msg.split(' ');
  let linha = '', y = 100;
  for (const p of palavras) {
    if (g.measureText(linha + p).width > W - 40) {
      g.fillText(linha, 20, y);
      linha = '';
      y += 40;
    }
    linha += p + ' ';
  }
  g.fillText(linha, 20, y);
  g.fillStyle = '#FF7A3D';
  g.fillRect(20, H - 50, ((i * 97) % 380) + 40, 18);
  const a = document.createElement('canvas');
  a.width = W;
  a.height = H;
  const ga = a.getContext('2d')!;
  ga.fillStyle = '#000';
  ga.fillRect(0, 0, W, H);
  for (let yy = 0; yy < H; yy += 4) {
    ga.fillStyle = yy % 8 ? '#9a9a9a' : '#ffffff';
    ga.fillRect(6, yy, W - 12, 3);
  }
  ga.strokeStyle = '#fff';
  ga.lineWidth = 6;
  ga.strokeRect(3, 3, W - 6, H - 6);
  const tc = new THREE.CanvasTexture(c);
  tc.colorSpace = THREE.SRGBColorSpace;
  const ta = new THREE.CanvasTexture(a);
  ta.colorSpace = THREE.NoColorSpace;
  return [tc, ta];
}

// ---------------- desfoque de movimento ----------------
const BorraoShader = {
  uniforms: {
    tDiffuse: { value: null },
    uVel: { value: new THREE.Vector2() },
    uZoom: { value: 0 },
    uCentro: { value: new THREE.Vector2(0.5, 0.5) },
  },
  vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }`,
  fragmentShader: `
uniform sampler2D tDiffuse;
uniform vec2 uVel;
uniform float uZoom;
uniform vec2 uCentro;
varying vec2 vUv;
void main() {
  vec2 v = uVel + ( vUv - uCentro ) * uZoom;
  vec4 s = vec4( 0.0 );
  for ( int i = 0; i < 8; i++ ) {
    float t = float( i ) / 7.0 - 0.5;
    s += texture2D( tDiffuse, vUv - v * t );
  }
  gl_FragColor = s / 8.0;
}`,
};

// ---------------- o pacote ----------------
export class Realismo {
  private look: Look3D = {};
  private id = '';
  private pmrem: THREE.PMREMGenerator;
  private envs = new Map<string, THREE.Texture>();
  // reflexo
  private rt: THREE.WebGLRenderTarget;
  private chao: THREE.Mesh;
  private chaoMat: THREE.ShaderMaterial;
  private refOn = false;
  private vRef = new THREE.Matrix4();
  private vSalva = new THREE.Matrix4();
  private wSalva = new THREE.Matrix4();
  // partículas, feixes, extras
  private parts = new Map<string, Part>();
  private feixes: { mesh: THREE.Mesh; f: Feixe; lamp: THREE.Mesh }[] = [];
  private grupo = new THREE.Group();
  private holos: THREE.Mesh[] = [];
  private raio: THREE.Mesh | null = null;
  private flashAte = 0;
  private proxFlash = 0;
  flash = 0;
  // desfoque
  readonly borrao = new ShaderPass(BorraoShader);
  private vpAnt = new THREE.Matrix4();
  private temAnt = false;
  private tmp = new THREE.Vector4();
  private tmp2 = new THREE.Vector4();

  constructor(
    private gl: THREE.WebGLRenderer,
    private scene: THREE.Scene,
    private cam: Camadas,
  ) {
    this.pmrem = new THREE.PMREMGenerator(gl);
    this.rt = new THREE.WebGLRenderTarget(64, 64, { type: THREE.HalfFloatType });
    this.chaoMat = new THREE.ShaderMaterial({
      uniforms: {
        tRefl: { value: this.rt.texture },
        tPoca: { value: null },
        uRes: { value: new THREE.Vector2(1, 1) },
        uCentro: { value: new THREE.Vector2() },
        uK: { value: 0 },
        uTime: { value: 0 },
        uChuva: { value: 0 },
        uPocas: { value: 0 },
      },
      vertexShader: CHAO_VS,
      fragmentShader: CHAO_FS,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide, // a view do jogo tem determinante −1: a face de cima chega como "de trás"
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
    });
    const pg = new THREE.PlaneGeometry(12000, 12000);
    pg.rotateX(-Math.PI / 2);
    this.chao = new THREE.Mesh(pg, this.chaoMat);
    this.chao.position.y = 0.6;
    this.chao.updateMatrixWorld();
    this.chao.matrixAutoUpdate = false;
    this.chao.frustumCulled = false;
    this.chao.layers.set(cam.floor);
    this.chao.renderOrder = -1; // antes das luzes/sombras do chão
    this.chao.visible = false;
    scene.add(this.chao, this.grupo);
    this.borrao.enabled = false;
  }

  /** troca de arena: ambiente, partículas, feixes, hologramas */
  arena(id: string): void {
    if (id === this.id) return;
    this.id = id;
    const def = FF().Arena.DEFS[id] || {};
    this.look = def.look3d || {};
    const L = this.look;
    // limpa o que era da arena anterior
    for (const p of this.parts.values()) for (const o of p.pts) this.scene.remove(o);
    this.grupo.clear();
    this.feixes = [];
    this.holos = [];
    this.raio = null;
    const add = (k: string, p: () => Part) => {
      let v = this.parts.get(k);
      if (!v) this.parts.set(k, (v = p()));
      for (const o of v.pts) this.scene.add(o);
    };
    if (L.rain) {
      add('chuva', () => particulas(5200, 0, { cor: new THREE.Color(0.55, 0.62, 0.78), k: 0.4, tam: 46, vel: 1900, altura: 1700, span: [4200, 3600], aditivo: false }, this.cam));
      add('respingo', () => particulas(700, 2, { cor: new THREE.Color(0.6, 0.7, 0.85), k: 0.4, tam: 34, vel: 1, altura: 1, span: [3400, 3000], aditivo: false }, this.cam));
    }
    if (L.embers) {
      add('brasa', () => particulas(1600, 1, { cor: new THREE.Color(4.0, 1.3, 0.35), k: 1, tam: 13, vel: 140, altura: 2200, span: [4200, 3600], aditivo: true }, this.cam));
      add('cinza', () => particulas(1200, 3, { cor: new THREE.Color(0.35, 0.3, 0.3), k: 0.55, tam: 12, vel: 0, altura: 1200, span: [4000, 3400], aditivo: false }, this.cam));
    }
    if (L.dust) add('poeira', () => particulas(500, 3, { cor: new THREE.Color(1.0, 0.92, 0.75), k: 0.45, tam: 9, vel: 0, altura: 700, span: [3400, 2800], aditivo: true }, this.cam));
    const U = FF().U;
    for (const f of L.beams || []) {
      const a = f.deg * U.D2R;
      const x = Math.cos(a) * f.r, z = Math.sin(a) * f.r;
      const geo = new THREE.CylinderGeometry(f.rad * 0.1, f.rad, f.h, 40, 1, true);
      geo.translate(0, -f.h / 2, 0); // pivô no topo (a lâmpada)
      const mat = new THREE.ShaderMaterial({
        uniforms: { uCor: { value: new THREE.Color(f.col) }, uK: { value: f.k }, uTime: { value: 0 } },
        vertexShader: FEIXE_VS,
        fragmentShader: FEIXE_FS,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(x, f.h, z);
      mesh.layers.set(this.cam.floor);
      mesh.frustumCulled = false;
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(f.rad * 0.14, 20, 12), new THREE.MeshBasicMaterial({ color: new THREE.Color(f.col).multiplyScalar(5) }));
      lamp.position.set(x, f.h, z);
      lamp.layers.set(this.cam.arena);
      this.grupo.add(mesh, lamp);
      this.feixes.push({ mesh, f, lamp });
    }
    if (L.holo) {
      for (let i = 0; i < 7; i++) {
        const [map, alphaMap] = texHolo(i);
        const m = new THREE.Mesh(
          new THREE.PlaneGeometry(720, 360),
          new THREE.MeshBasicMaterial({ map, alphaMap, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, color: new THREE.Color(3, 3, 3) }),
        );
        const deg = i * 51 + 20;
        const r = FF().Arena.R + 700 + (i % 3) * 300;
        const a = deg * U.D2R;
        m.position.set(Math.cos(a) * r, 520 + (i % 4) * 170, Math.sin(a) * r);
        m.lookAt(0, m.position.y, 0);
        m.scale.x = -1; // a view do jogo espelha: sem isso o texto sai ao contrário
        m.userData.y0 = m.position.y;
        m.layers.set(this.cam.arena);
        this.grupo.add(m);
        this.holos.push(m);
      }
    }
    if (L.lightning) {
      this.raio = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ color: new THREE.Color(6, 6.5, 9) }));
      this.raio.layers.set(this.cam.arena);
      this.raio.visible = false;
      this.raio.frustumCulled = false;
      this.grupo.add(this.raio);
      this.proxFlash = performance.now() + 3000;
    }
    if (L.puddles && !this.chaoMat.uniforms.tPoca.value) this.chaoMat.uniforms.tPoca.value = texPocas();
    this.chaoMat.uniforms.uPocas.value = L.puddles ? 1 : 0;
    this.chaoMat.uniforms.uChuva.value = L.rain ? 1 : 0;
  }

  /** luz de ambiente da arena (PMREM gerado uma vez por arena) */
  ambiente(): { tex: THREE.Texture | null; k: number } {
    const L = this.look;
    if (!L.env) return { tex: null, k: 0 };
    let t = this.envs.get(this.id);
    if (!t) {
      const [ceu, chao, luz] = L.env.map((c) => new THREE.Color(c));
      const sc = new THREE.Scene();
      const geo = new THREE.SphereGeometry(10, 32, 16);
      const pos = geo.getAttribute('position');
      const cols = new Float32Array(pos.count * 3);
      const c = new THREE.Color();
      for (let i = 0; i < pos.count; i++) {
        const k = THREE.MathUtils.smoothstep(pos.getY(i) / 10, -0.3, 0.4);
        c.copy(chao).lerp(ceu, k);
        cols.set([c.r, c.g, c.b], i * 3);
      }
      geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
      sc.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
      // lâmpadas da arena (a cor de destaque, em HDR) em volta e uma em cima
      const lm = new THREE.MeshBasicMaterial({ color: luz.clone().multiplyScalar(5) });
      for (let i = 0; i < 6; i++) {
        const b = new THREE.Mesh(new THREE.BoxGeometry(3, 0.6, 0.3), lm);
        const a = (i / 6) * Math.PI * 2;
        b.position.set(Math.cos(a) * 8, 2.5, Math.sin(a) * 8);
        b.lookAt(0, 2.5, 0);
        sc.add(b);
      }
      const topo = new THREE.Mesh(new THREE.BoxGeometry(6, 0.2, 6), new THREE.MeshBasicMaterial({ color: ceu.clone().lerp(new THREE.Color(1, 1, 1), 0.5).multiplyScalar(2.5) }));
      topo.position.y = 9;
      sc.add(topo);
      t = this.pmrem.fromScene(sc, 0.04).texture;
      this.envs.set(this.id, t);
      geo.dispose();
    }
    return { tex: t, k: L.envK ?? 0.5 };
  }

  get reflexoK(): number {
    return this.look.refl || 0;
  }

  /** tem algo para a passada do chão (reflexo ou feixes)? */
  chaoAtivo(on: boolean): boolean {
    return on && (this.refOn || this.feixes.length > 0);
  }
  /** tem partículas na frente dos lutadores? */
  frenteAtiva(on: boolean): boolean {
    return on && this.parts.size > 0 && this.algumaParticula();
  }
  private algumaParticula(): boolean {
    for (const p of this.parts.values()) if (p.pts[0].parent) return true;
    return false;
  }

  /** por quadro, antes de desenhar: tempos, centro da luta, tamanho dos pontos, relâmpago */
  quadro(on: boolean, centro: [number, number], P: Float32Array, h: number, w: number, cena: boolean): void {
    const t = performance.now() / 1000;
    const vis = on && !cena;
    for (const p of this.parts.values()) {
      const dentro = !!p.pts[0].parent;
      for (const o of p.pts) o.visible = vis && dentro;
      for (const m of p.mats) {
        m.uniforms.uTime.value = t;
        (m.uniforms.uCentro.value as THREE.Vector3).set(centro[0], 0, centro[1]);
        m.uniforms.uEscala.value = (P[5] * h) / 2;
      }
    }
    for (const b of this.feixes) {
      b.mesh.visible = on;
      (b.mesh.material as THREE.ShaderMaterial).uniforms.uTime.value = t;
      if (b.f.sweep) {
        b.mesh.rotation.z = Math.sin(t * b.f.sweep) * 0.42;
        b.mesh.rotation.x = Math.cos(t * b.f.sweep * 0.7) * 0.25;
      }
    }
    this.grupo.visible = on;
    for (const [i, m] of this.holos.entries()) {
      m.position.y = m.userData.y0 + Math.sin(t * 0.8 + i) * 18;
      const pisca = Math.sin(t * 13 + i * 3) > 0.93 ? 0.3 : 1;
      (m.material as THREE.MeshBasicMaterial).opacity = pisca;
    }
    // relâmpago: clarão duplo de ~0,35 s a cada 5–13 s (só visual: relógio do navegador)
    this.flash = 0;
    if (this.raio) {
      const now = performance.now();
      if (on && now > this.proxFlash) {
        this.proxFlash = now + 5000 + Math.random() * 8000;
        this.flashAte = now + 380;
        this.novoRaio(centro);
      }
      const r = this.flashAte - now;
      if (on && r > 0) {
        const k = r / 380;
        this.flash = k > 0.55 ? 1 : k > 0.35 ? 0.15 : k * 1.6;
      }
      this.raio.visible = this.flash > 0.12;
    }
    // reflexo
    this.refOn = on && !cena && this.reflexoK > 0;
    this.chao.visible = this.refOn;
    if (this.refOn) {
      const rw = Math.max(32, Math.round(w / 2)), rh = Math.max(32, Math.round(h / 2));
      if (this.rt.width !== rw || this.rt.height !== rh) this.rt.setSize(rw, rh);
      const u = this.chaoMat.uniforms;
      (u.uRes.value as THREE.Vector2).set(w, h);
      (u.uCentro.value as THREE.Vector2).set(centro[0], centro[1]);
      u.uK.value = this.reflexoK;
      u.uTime.value = t;
    }
  }

  private novoRaio(centro: [number, number]): void {
    if (!this.raio) return;
    const a = Math.random() * Math.PI * 2;
    const r = 3200 + Math.random() * 900;
    let x = centro[0] + Math.cos(a) * r, z = centro[1] + Math.sin(a) * r;
    const pts: THREE.Vector3[] = [];
    for (let y = 3600; y >= 200; y -= 340) {
      pts.push(new THREE.Vector3(x, y, z));
      x += (Math.random() - 0.5) * 380;
      z += (Math.random() - 0.5) * 380;
    }
    this.raio.geometry.dispose();
    this.raio.geometry = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.1), 40, 12, 5, false);
  }

  /** desenha o reflexo (os lutadores e, se for o caso, a arena, espelhados no chão) no alvo próprio */
  reflexo(cam: THREE.PerspectiveCamera): void {
    if (!this.refOn) return;
    const gl = this.gl;
    this.vSalva.copy(cam.matrixWorldInverse);
    this.wSalva.copy(cam.matrixWorld);
    this.vRef.copy(cam.matrixWorldInverse).multiply(MIRROR);
    cam.matrixWorldInverse.copy(this.vRef);
    cam.matrixWorld.copy(this.vRef).invert();
    const mask0 = cam.layers.mask;
    cam.layers.set(this.cam.fight);
    if (this.look.reflArena) cam.layers.enable(this.cam.arena);
    const prevRT = gl.getRenderTarget();
    const cc = gl.getClearColor(new THREE.Color()), ca = gl.getClearAlpha();
    gl.setRenderTarget(this.rt);
    gl.setClearColor(0x000000, 0);
    gl.clear(true, true, true);
    gl.clippingPlanes = CLIP_CHAO;
    try {
      gl.render(this.scene, cam);
    } finally {
      gl.clippingPlanes = SEM_CLIP;
      gl.setRenderTarget(prevRT);
      gl.setClearColor(cc, ca);
      cam.matrixWorldInverse.copy(this.vSalva);
      cam.matrixWorld.copy(this.wSalva);
      cam.layers.mask = mask0;
    }
  }

  /** velocidade da câmera na tela entre dois quadros (para o desfoque); zera em cortes de cena */
  movimento(on: boolean, VP: THREE.Matrix4, alvo: [number, number, number], lado: [number, number]): void {
    const u = this.borrao.uniforms;
    this.borrao.enabled = on;
    if (!on || !this.temAnt) {
      (u.uVel.value as THREE.Vector2).set(0, 0);
      u.uZoom.value = 0;
      this.vpAnt.copy(VP);
      this.temAnt = on;
      return;
    }
    const proj = (M: THREE.Matrix4, x: number, y: number, z: number, out: THREE.Vector4) => {
      out.set(x, y, z, 1).applyMatrix4(M);
      return [(out.x / out.w + 1) / 2, (out.y / out.w + 1) / 2];
    };
    const [ax, ay] = proj(VP, alvo[0], alvo[1], alvo[2], this.tmp);
    const [px, py] = proj(this.vpAnt, alvo[0], alvo[1], alvo[2], this.tmp2);
    const [bx, by] = proj(VP, alvo[0] + lado[0] * 500, alvo[1], alvo[2] + lado[1] * 500, this.tmp);
    const [qx, qy] = proj(this.vpAnt, alvo[0] + lado[0] * 500, alvo[1], alvo[2] + lado[1] * 500, this.tmp2);
    let vx = ax - px, vy = ay - py;
    const dAtual = Math.hypot(bx - ax, by - ay), dAnt = Math.hypot(qx - px, qy - py);
    let zoom = dAnt > 1e-4 ? dAtual / dAnt - 1 : 0;
    // corte (troca de round, câmera da cena): nada de rastro
    if (Math.hypot(vx, vy) > 0.06 || Math.abs(zoom) > 0.08) vx = vy = zoom = 0;
    const lim = 0.014;
    const m = Math.hypot(vx, vy);
    if (m > lim) {
      vx *= lim / m;
      vy *= lim / m;
    }
    zoom = Math.max(-0.02, Math.min(0.02, zoom));
    (u.uVel.value as THREE.Vector2).set(vx * 0.8, vy * 0.8);
    u.uZoom.value = zoom * 0.8;
    (u.uCentro.value as THREE.Vector2).set(ax, ay);
    this.borrao.enabled = Math.hypot(vx, vy) > 0.0006 || Math.abs(zoom) > 0.0006;
    this.vpAnt.copy(VP);
  }
}
