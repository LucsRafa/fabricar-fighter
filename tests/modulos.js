// Confere que o src/main.ts (entrada do Vite) importa todos os módulos de src/*.js
// na mesma ordem do build.js. Se faltar um, o jogo do Vite quebra e o dos testes não.
const fs = require('fs');
const path = require('path');
const src = path.join(__dirname, '..', 'src');
const want = fs.readdirSync(src).filter((f) => (f.endsWith('.js') || f.endsWith('.ts')) && !f.endsWith('.d.ts') && f !== 'main.ts').sort();
const main = fs.readFileSync(path.join(src, 'main.ts'), 'utf8');
const got = [...main.matchAll(/^import '\.\/([^'/]+\.[jt]s)';/gm)].map((m) => m[1]);
if (JSON.stringify(got) !== JSON.stringify(want)) {
  console.error('src/main.ts fora de ordem ou incompleto.\n  esperado: ' + want.join(', ') + '\n  encontrado: ' + got.join(', '));
  process.exit(1);
}
console.log(`ok · main.ts importa os ${want.length} módulos na ordem do build.js`);
