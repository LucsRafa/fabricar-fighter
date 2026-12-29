// Teste de fumaça sem navegador: carrega o jogo com um DOM/canvas falso
// e roda lutas inteiras CPU x CPU em todas as arenas, com todos os
// personagens, até o fim (Fechamento incluído). Falha se lançar erro.
// Uso: node build.js && node tests/smoke.js
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const html = fs.readFileSync(path.join(__dirname, '..', 'dist-legacy', 'index.html'), 'utf8');
const code = html.split('<script>')[1].split('</script>')[0];

// contexto 2D que aceita qualquer chamada
function fakeCtx(canvas) {
  const grad = { addColorStop() {} };
  const base = {
    canvas,
    getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }),
    createRadialGradient: () => grad,
    createLinearGradient: () => grad,
    createPattern: () => ({}),
    measureText: (t) => ({ width: String(t).length * 10 }),
    getImageData: () => ({ data: new Uint8ClampedArray(4) }),
  };
  return new Proxy(base, {
    get(t, k) {
      if (k in t) return t[k];
      return () => {};
    },
    set(t, k, v) {
      t[k] = v;
      return true;
    },
  });
}
function fakeCanvas() {
  const c = { width: 300, height: 150, style: {}, addEventListener() {}, focus() {}, getBoundingClientRect: () => ({ left: 0, top: 0, width: 1920, height: 1080 }) };
  c.getContext = (t) => (t === '2d' ? fakeCtx(c) : null); // sem WebGL: cai no 2D
  return c;
}
const store = {};
// FF_SEMENTE=<n>: Math.random e relógio determinísticos, para comparar a saída dos testes antes e depois
// de uma mudança que não deve alterar comportamento (Fase 4: conversão para TypeScript)
const semente = process.env.FF_SEMENTE;
let Mat = Math, DateS = Date, agora = () => Date.now();
if (semente) {
  if (!/^\d+$/.test(semente)) throw new Error(`FF_SEMENTE precisa ser um número inteiro (veio "${semente}")`);
  let a = Number(semente) >>> 0 || 1;
  Mat = Object.create(Math);
  Mat.random = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  let relogio = 1.7e12;
  agora = () => (relogio += 16);
  DateS = class extends Date {
    constructor(...r) {
      if (r.length) super(...r);
      else super(agora());
    }
    static now() {
      return agora();
    }
  };
}
const sandbox = {
  console,
  Math: Mat, JSON, Date: DateS, Set, Map, Promise, Array, Object, Number, String, Float32Array, Uint16Array, Uint8ClampedArray, Error,
  setTimeout: () => 0, clearTimeout() {},
  requestAnimationFrame: () => 0,
  performance: { now: () => agora() },
  localStorage: { getItem: (k) => store[k] || null, setItem: (k, v) => (store[k] = String(v)) },
  matchMedia: () => ({ matches: false, addEventListener() {} }),
  navigator: { getGamepads: () => [] },
  speechSynthesis: null,
  document: {
    createElement: () => fakeCanvas(),
    getElementById: () => fakeCanvas(),
    addEventListener() {},
    fonts: { ready: { then() {} }, load: () => ({ then() {} }) },
    body: { appendChild() {} },
  },
  addEventListener() {},
  innerWidth: 1920, innerHeight: 1080, devicePixelRatio: 1,
};
sandbox.window = sandbox;
vm.createContext(sandbox);
vm.runInContext("'use strict';\n" + code, sandbox); // como no Vite (módulos ES são estritos)
const FF = sandbox.FF;
FF.Settings.load();
FF.Save.load();
FF.force2D = true;
FF.Audio.sfx = () => {};
FF.Audio.speak = () => {};
FF.Audio.announce = () => {};
FF.Audio.playMusic = () => {};
module.exports = { FF, fakeCtx, fakeCanvas };

