// ============================================================
// SINCRONIA — base do modo online: resumo (hash) do estado da luta
// e o pacote de entradas de um quadro (bitmask dos botões).
// Dois PCs com a mesma semente e as mesmas entradas precisam chegar
// ao mesmo hash em todo quadro; se não chegarem, dessincronizou.
// ============================================================
FF.Sync = (function () {
  // ---- entradas: um bit por ação de FF.Input.ACTIONS ----
  function mask(r) {
    const A = FF.Input.ACTIONS;
    let m = 0;
    for (let i = 0; i < A.length; i++) if (r && r[A[i]]) m |= 1 << i;
    return m;
  }
  function unmask(m) {
    const A = FF.Input.ACTIONS;
    const r = {};
    for (let i = 0; i < A.length; i++) r[A[i]] = !!(m & (1 << i));
    return r;
  }

  // ---- hash FNV-1a de 32 bits sobre números (com casas fixas) e textos ----
  function Hasher() {
    let h = 0x811c9dc5;
    const byte = (b) => {
      h ^= b & 0xff;
      h = Math.imul(h, 0x01000193) >>> 0;
    };
    const int = (v) => {
      v |= 0;
      byte(v);
      byte(v >> 8);
      byte(v >> 16);
      byte(v >> 24);
    };
    return {
      num(v) {
        // 3 casas: o bastante para pegar divergência sem depender do último bit do float
        int(typeof v === 'number' && isFinite(v) ? Math.round(v * 1000) : v === true ? 1 : 0);
      },
      str(v) {
        const t = v == null ? '' : String(v);
        int(t.length);
        for (let i = 0; i < t.length; i++) int(t.charCodeAt(i));
      },
      get: () => h >>> 0,
    };
  }
  const NUM = ['hp', 'x', 'y', 'z', 'vx', 'vy', 'vz', 'facing', 'meter', 'stateFrame', 'moveFrame', 'hitstun', 'blockstun', 'hitstop', 'stun', 'dizzyT', 'invulnT', 'comboHits', 'juggleCount', 'superFrame', 'caged', 'smokeDot', 'armorLeft', 'airborne', 'rolling', 'superActive'];
  // resumo do estado: vida, posição, estado e quadro de cada lutador, barras, projéteis,
  // invocações, round, timer e o sorteio da lógica
  function hash(B) {
    const H = Hasher();
    H.num(B.time);
    H.num(FF.RNG.state() / 1000);
    const R = B.rounds;
    H.str(R.phase);
    H.num(R.round);
    H.num(R.timer);
    H.num(R.t);
    H.num(R.wins[0]);
    H.num(R.wins[1]);
    for (const f of B.f) {
      H.str(f.id);
      H.str(f.state);
      H.str(f.move ? f.move.name : '');
      for (const k of NUM) H.num(f[k]);
    }
    H.num(B.projectiles.length);
    for (const p of B.projectiles) {
      H.str(p.type);
      H.num(p.x);
      H.num(p.y);
      H.num(p.life);
    }
    H.num(B.stands.length);
    for (const s of B.stands) {
      H.num(s.x);
      H.num(s.y);
      H.num(s.t);
    }
    if (B.finisher) {
      H.str(B.finisher.phase);
      H.num(B.finisher.st);
      H.num(B.finisher.chain);
    }
    return H.get();
  }

  return { mask, unmask, hash };
})();

// ============================================================
// FOTO DA LUTA (rollback do online v2): salva o estado inteiro e restaura
// NO LUGAR (mesmos objetos), para quem guarda referência (tela, rede) continuar valendo.
// Percorre tudo que sai da Battle, menos o que é fixo (dados dos personagens e da
// arena), os efeitos (só visual) e os campos "_" (caches do desenho, guardados como estão).
// ============================================================
FF.Snap = (function () {
  const PULA = new Set(['def', 'sigDef', 'fx', 'onFinish', 'opts', 'hazardDefs']);
  function salvar(B) {
    const objs = [], vals = [];
    const visto = new Set();
    const ir = (o) => {
      if (o === null || typeof o !== 'object' || visto.has(o)) return;
      visto.add(o);
      if (o instanceof Set || o instanceof Map) {
        objs.push(o);
        vals.push([...o]);
        for (const v of o.values()) ir(v);
        return;
      }
      if (ArrayBuffer.isView(o)) {
        objs.push(o);
        vals.push(o.slice());
        return;
      }
      if (Array.isArray(o)) {
        objs.push(o);
        vals.push(o.slice());
        for (let i = 0; i < o.length; i++) ir(o[i]);
        return;
      }
      const c = {};
      for (const k in o) {
        if (!Object.prototype.hasOwnProperty.call(o, k)) continue;
        if (PULA.has(k)) continue; // fixo ou só visual: nem grava nem restaura
        const v = o[k];
        c[k] = v;
        if (v !== null && typeof v === 'object' && k.charCodeAt(0) !== 95 /* _ */) ir(v);
      }
      objs.push(o);
      vals.push(c);
    };
    ir(B);
    return { objs, vals, rng: FF.RNG.state() };
  }
  function restaurar(s) {
    const { objs, vals } = s;
    for (let i = 0; i < objs.length; i++) {
      const o = objs[i], v = vals[i];
      if (o instanceof Set) {
        o.clear();
        for (const x of v) o.add(x);
      } else if (o instanceof Map) {
        o.clear();
        for (const [k, x] of v) o.set(k, x);
      } else if (ArrayBuffer.isView(o)) o.set(v);
      else if (Array.isArray(o)) {
        o.length = v.length;
        for (let j = 0; j < v.length; j++) o[j] = v[j];
      } else {
        for (const k in o) if (Object.prototype.hasOwnProperty.call(o, k) && !(k in v) && !PULA.has(k)) delete o[k];
        for (const k in v) o[k] = v[k];
      }
    }
    FF.RNG.seed(s.rng);
  }
  return { salvar, restaurar, PULA };
})();
