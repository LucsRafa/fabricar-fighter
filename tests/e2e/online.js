// dois "PCs" (dois Chromium separados) jogando online pelo servidor público do PeerJS
// Uso: npm run build && npx vite preview --port 3000  (em outro terminal)
//      node tests/e2e/online.js http://localhost:3000/ 25
// Precisa do Playwright (npm i -D playwright, ou PLAYWRIGHT=/caminho/do/playwright-core) e de internet
// (servidor público de salas do PeerJS). Os prints vão para a pasta atual (on-*.png).
let pw;
for (const m of [process.env.PLAYWRIGHT, 'playwright', 'playwright-core'].filter(Boolean)) {
  try {
    pw = require(m);
    break;
  } catch (e) {
    /* tenta o próximo */
  }
}
if (!pw) {
  console.error('Playwright não encontrado: npm i -D playwright (ou PLAYWRIGHT=/caminho/do/playwright-core)');
  process.exit(2);
}
const { chromium } = pw;
const url = process.argv[2] || 'http://localhost:3000/';
const SEG = +(process.argv[3] || 25);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const args = ['--ignore-gpu-blocklist', '--use-angle=gl', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'];
  const [bA, bB] = await Promise.all([chromium.launch({ headless: false, args }), chromium.launch({ headless: false, args })]);
  const pages = await Promise.all([bA, bB].map((b) => b.newPage({ viewport: { width: 1280, height: 720 } })));
  // CPU=4: simula um PC 4x mais lento
  if (+process.env.CPU > 1) for (const p of pages) { const cdp = await p.context().newCDPSession(p); await cdp.send('Emulation.setCPUThrottlingRate', { rate: +process.env.CPU }); }
  const logs = [[], []];
  pages.forEach((p, i) => {
    p.on('console', (m) => { if (['warning', 'error'].includes(m.type()) && !/GPU stall|GL Driver|404/.test(m.text())) logs[i].push(m.text().slice(0, 200)); });
    p.on('pageerror', (e) => logs[i].push('pageerror: ' + e.message));
  });
  await Promise.all(pages.map((p) => p.goto(url)));
  await Promise.all(pages.map((p) => p.waitForFunction(() => window.__FF && window.__FF.Scenes.current(), null, { timeout: 30000 })));
  // guarda os resumos trocados (para comparar depois) e vai para o menu online
  await Promise.all(pages.map((p) => p.evaluate((sem) => {
    const FF = window.__FF;
    window.__h = {};
    const orig = FF.Net.Lockstep.prototype.check;
    FF.Net.Lockstep.prototype.check = function (f, h) { if (f % 60 === 0) window.__h[f] = h; return orig.call(this, f, h); };
    // medição: tempo gasto pela rede+lógica por quadro de tela, quadros segurados e tempo das correções
    const m = (window.__m = { passos: 0, segurou: 0, ms: 0, maior: 0, corr: 0, corrMaior: 0 });
    const P = FF.Net.Rollback.prototype, passo = P.passo, corrigir = P.corrigir;
    P.passo = function (B, mask) { const t = performance.now(); const r = passo.call(this, B, mask); const d = performance.now() - t; m.passos++; m.ms += d; m.maior = Math.max(m.maior, d); if (!r) m.segurou++; return r; };
    P.corrigir = function (B) { const t = performance.now(); const r = corrigir.call(this, B); const d = performance.now() - t; m.corr += d; m.corrMaior = Math.max(m.corrMaior, d); return r; };
    if (sem) FF.Settings.data.realismo = false; // REALISMO=0: compara o desempenho sem os efeitos do Three.js
    FF.Scenes.go(new FF.Scenes.Online());
  }, process.env.REALISMO === '0')));
  await sleep(500);
  const [A, B] = pages;
  await A.keyboard.press('Enter'); // Criar sala
  await A.waitForFunction(() => { const s = window.__FF.Scenes.current().sala; return s && (s.estado === 'esperando' || s.estado === 'erro'); }, null, { timeout: 30000 });
  const codigo = await A.evaluate(() => { const s = window.__FF.Scenes.current().sala; return s.estado === 'erro' ? 'ERRO ' + s.erro : s.codigo; });
  console.log('sala criada:', codigo);
  await A.screenshot({ path: 'on-sala.png' });
  await B.keyboard.press('ArrowDown');
  await B.keyboard.press('Enter'); // Entrar com código
  await sleep(200);
  for (const d of codigo.slice(4)) await B.keyboard.press('Digit' + d);
  await B.screenshot({ path: 'on-codigo.png' });
  await B.keyboard.press('Enter');
  const t0 = Date.now();
  // v2: o anfitrião vê "alguém quer entrar" e aceita
  await A.waitForFunction(() => { const s = window.__FF.Scenes.current().sala; return s && (s.estado === 'pedido' || s.estado === 'erro'); }, null, { timeout: 40000 });
  console.log('convidado esperando o aceite:', await B.evaluate(() => window.__FF.Scenes.current().sala.estado));
  await A.keyboard.press('Enter'); // Aceitar
  await Promise.all(pages.map((p) => p.waitForFunction(() => { const c = window.__FF.Scenes.current(); return c instanceof window.__FF.Scenes.OnlineSelect || (c.sala && c.sala.estado === 'erro'); }, null, { timeout: 40000 })));
  console.log('conectou e entrou na seleção em', Date.now() - t0, 'ms');
  console.log('estados:', await A.evaluate(() => window.__FF.Scenes.current().sala.estado), await B.evaluate(() => window.__FF.Scenes.current().sala.estado));
  await A.keyboard.press('ArrowRight'); await A.keyboard.press('ArrowRight'); await A.keyboard.press('Enter');
  await B.keyboard.press('ArrowDown'); await B.keyboard.press('Enter');
  await sleep(1500);
  await A.screenshot({ path: 'on-sel-A.png' });
  await B.screenshot({ path: 'on-sel-B.png' });
  // ARENA=3: escolhe a arena pelo índice em FF.Arena.LIST (o anfitrião manda o nome no início da luta)
  if (process.env.ARENA) await A.evaluate((i) => { window.__FF.Scenes.current().arena = i; }, +process.env.ARENA);
  await A.keyboard.press('ArrowDown'); await A.keyboard.press('ArrowDown'); await A.keyboard.press('Enter'); // começar
  await Promise.all(pages.map((p) => p.waitForFunction(() => window.__FF.Scenes.current() instanceof window.__FF.Scenes.OnlineFight, null, { timeout: 15000 })));
  console.log('luta começou nos dois');
  if (process.env.MEDIR) {
    const r = await Promise.all(pages.map((p) => p.evaluate(() => new Promise((res) => {
      const c = window.__FF.Scenes.current(), B = c.battle, L = c.sala.lock, t0 = performance.now(), q0 = B.time, f0 = L.frame, m0 = Object.assign({}, window.__m);
      let raf = 0; const f = () => { raf++; if (performance.now() - t0 < 10000) requestAnimationFrame(f); else res({ logica: (B.time - q0) / 10, quadros: (L.frame - f0) / 10, passos: (window.__m.passos - m0.passos) / 10, segurou: (window.__m.segurou - m0.segurou) / 10, raf: raf / 10, delay: L.delay }); };
      requestAnimationFrame(f);
    }))));
    console.log('por segundo, sem apertar teclas:', JSON.stringify(r));
  }
  const tLuta = Date.now(), q0 = await Promise.all(pages.map((p) => p.evaluate(() => window.__FF.Scenes.current().sala.lock.frame)));
  // os dois apertando teclas ao mesmo tempo
  const KEYS = ['KeyA', 'KeyD', 'KeyW', 'KeyS', 'KeyU', 'KeyI', 'KeyO', 'KeyJ', 'KeyK', 'KeyL'];
  const fim = Date.now() + SEG * 1000;
  let shot = 0, piscou = 0, viuReconectando = false, voltou = false;
  while (Date.now() < fim) {
    // no meio: derruba a conexão do convidado (como a internet piscando); a sala tem que voltar à mesma partida
    if (!piscou && !process.env.SEM_QUEDA && Date.now() > fim - SEG * 600) {
      piscou = Date.now();
      await B.evaluate(() => window.__FF.Scenes.current().sala.conn.close());
      console.log('conexão derrubada no convidado');
    }
    if (piscou && !voltou) {
      const e = await Promise.all(pages.map((p) => p.evaluate(() => window.__FF.Scenes.current().sala.estado)));
      if (e.includes('reconectando')) viuReconectando = true;
      if (viuReconectando && e.every((x) => x === 'conectado')) { voltou = true; console.log(`reconectou em ${((Date.now() - piscou) / 1000).toFixed(1)} s`); }
    }
    await Promise.all(pages.map(async (p, i) => {
      const k = KEYS[Math.floor(Math.random() * KEYS.length)];
      await p.keyboard.down(k); await sleep(40 + Math.random() * 120); await p.keyboard.up(k);
    }));
    if (!shot && Date.now() > fim - SEG * 500) { shot = 1; await A.screenshot({ path: 'on-luta-A.png' }); await B.screenshot({ path: 'on-luta-B.png' }); }
  }
  const st = await Promise.all(pages.map((p) => p.evaluate(() => { const c = window.__FF.Scenes.current(); const s = c.sala; return { tela: c.constructor.name || '?', estado: s.estado, erro: s.erro, frame: s.lock && s.lock.frame, desync: s.lock && s.lock.desync, ping: s.ping, h: window.__h, fps: window.__FF.perf && Math.round(window.__FF.perf.fps), esperou: s.lock && s.lock.waiting, voltas: s.lock && s.lock.voltas, refeitos: s.lock && s.lock.refeitos }; })));
  const dt = (Date.now() - tLuta) / 1000;
  for (const [i, p] of pages.entries()) {
    const m = await p.evaluate(() => window.__m);
    const vel = (st[i].frame - q0[i]) / dt / 60;
    console.log(`${i ? 'B' : 'A'} velocidade da luta: ${(vel * 100).toFixed(0)}% · rede+lógica ${(m.ms / m.passos).toFixed(2)} ms/quadro (maior ${m.maior.toFixed(1)}) · segurou ${m.segurou}/${m.passos} · correções ${m.corr.toFixed(0)} ms (maior ${m.corrMaior.toFixed(1)})`);
  }
  const comuns = Object.keys(st[0].h).filter((f) => f in st[1].h);
  const dif = comuns.filter((f) => st[0].h[f] !== st[1].h[f]);
  for (const [i, s] of st.entries()) console.log(i ? 'B' : 'A', JSON.stringify({ estado: s.estado, erro: s.erro, frame: s.frame, desync: s.desync, ping: s.ping, fps: s.fps, voltas: s.voltas, refeitos: s.refeitos }));
  console.log(`resumos comparados: ${comuns.length}, diferentes: ${dif.length}`);
  // sair pelo menu: o outro tem que ver o aviso
  await A.keyboard.press('Escape'); await sleep(300); await A.keyboard.press('ArrowDown'); await A.keyboard.press('Enter');
  await sleep(1500);
  console.log('depois de A sair, B:', await B.evaluate(() => { const s = window.__FF.Scenes.current().sala; return s ? s.estado + ' · ' + s.erro : 'sem sala'; }));
  await B.screenshot({ path: 'on-saiu-B.png' });
  console.log('console A:', logs[0].slice(0, 5)); console.log('console B:', logs[1].slice(0, 5));
  await bA.close(); await bB.close();
  const ok = (voltou || process.env.SEM_QUEDA) && st.every((s) => s.estado === 'conectado' && s.desync < 0 && s.frame > 600) && comuns.length > 5 && !dif.length && !logs.flat().some((l) => /pageerror/.test(l));
  console.log(ok ? '\nonline ok' : '\nFALHOU');
  process.exitCode = ok ? 0 : 1;
})().catch((e) => { console.error('ERRO', e); process.exit(1); });
