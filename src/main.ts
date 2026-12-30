// Entrada do Vite: carrega os módulos do jogo NA MESMA ORDEM do build.js (ordem alfabética).
// Cada arquivo põe o que expõe em window.FF; como módulo ES, o nome FF solto cai no global window.FF.
// Arquivo novo em src/ precisa entrar aqui também (o npm test confere).

// PeerJS (modo online) entra como texto: só é executado quando o jogador abre o Online
import peerjs from '../vendor/peerjs.min.js?raw';
(window as unknown as { FF_PEERJS: string }).FF_PEERJS = peerjs;

import './00-core.js';
import './00b-save.js';
import './01-audio.js';
import './02-input.js';
import './02b-toque.js';
import './03-characters.ts';
import './04-animation.js';
import './04b-gl3d.js';
import './04c-skins.js';
import './04d-escultura.js';
import './04e-balanco.js';
import './05-collision.js';
import './05c-arena.js';
import './06-fx.js';
import './07-fighter.ts';
import './08-combat.ts';
import './09-specials.ts';
import './10-ai.js';
import './11-stage.js';
import './12-ui.js';
import './13-rounds.js';
import './13b-finisher.js';
import './13c-cenas.js';
import './13d-sincronia.js';
import './13e-rede.js';
import './14-battle.js';
import './14b-theme.js';
import './15-scenes.js';
import './15b-modes.js';
import './15c-online.js';
import './16-main.js';

// renderizador Three.js da luta (registra FF.R3; o 16-main o inicia junto com o FF.GL)
import './render3d/Renderer3D';
