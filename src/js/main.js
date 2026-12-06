/**
 * main.js — 화면 그리기와 키보드 입력 (사람 플레이 모드)
 *
 * 시뮬레이션은 game.js의 RunnerGame이 고정 간격(1/60초)으로 진행하고,
 * 여기서는 requestAnimationFrame마다 밀린 스텝을 처리한 뒤 화면만 그린다.
 */

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const GROUND_Y = canvas.height - 40;   // 화면에서 땅의 y 좌표 [px]

const seedInput = document.getElementById('seed');
const rateInput = document.getElementById('rate');
const restartBtn = document.getElementById('restart');
const randomSeedBtn = document.getElementById('random-seed');
const hudTime = document.getElementById('hud-time');
const hudBest = document.getElementById('hud-best');
const hudSeed = document.getElementById('hud-seed');
const hudRate = document.getElementById('hud-rate');

// 색은 CSS 변수에서 읽어 다크 모드와 맞춘다
const css = getComputedStyle(document.documentElement);
const color = name => css.getPropertyValue(name).trim();

let game = null;
let best = 0;
let accumulator = 0;
let lastTimestamp = null;

// ── 입력 상태: 점프·숙이기 모두 "누른 순간" 1번만 전달 ──
//    숙이기를 얼마나 유지할지는 게임 규칙(DUCK_DURATION)이 정한다. 꾹 누르고 있어도 연장되지 않음.
const input = { jumpQueued: false, duckQueued: false };

function currentAction() {
  if (input.jumpQueued) { input.jumpQueued = false; input.duckQueued = false; return Action.JUMP; }
  if (input.duckQueued) { input.duckQueued = false; return Action.DUCK; }
  return Action.NONE;
}

window.addEventListener('keydown', e => {
  const isGameKey = ['Space', 'ArrowUp', 'ArrowDown'].includes(e.code);
  if (isGameKey) e.preventDefault();
  if (e.repeat) return;   // 키를 꾹 눌러 생기는 자동 반복 입력은 무시
  if (e.code === 'Space' || e.code === 'ArrowUp') input.jumpQueued = true;
  if (e.code === 'ArrowDown') input.duckQueued = true;
  if (e.code === 'KeyR') startGame();
});

function startGame() {
  const seed = parseInt(seedInput.value, 10) || 1;
  const rate = parseFloat(rateInput.value) || CONFIG.SPAWN_RATE;
  game = new RunnerGame(seed, { SPAWN_RATE: rate });
  input.jumpQueued = false;
  input.duckQueued = false;
  accumulator = 0;
  hudSeed.textContent = seed;
}

restartBtn.addEventListener('click', () => { startGame(); canvas.focus(); });
randomSeedBtn.addEventListener('click', () => {
  // 새 맵을 위한 시드만 Math.random으로 정한다 (게임 안의 난수는 모두 시드 기반)
  seedInput.value = Math.floor(Math.random() * 100000);
  startGame();
  canvas.focus();
});

// ── 그리기 ──
function drawWorld() {
  ctx.fillStyle = color('--canvas-bg');
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.strokeStyle = color('--ground');
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, GROUND_Y);
  ctx.lineTo(canvas.width, GROUND_Y);
  ctx.stroke();

  for (const o of game.obstacles) {
    ctx.fillStyle = o.type === ObstacleType.BAR ? color('--bar') : color('--cactus');
    ctx.fillRect(o.x, GROUND_Y - o.bottom - o.h, o.w, o.h);
  }

  const h = game.playerHeight();
  ctx.fillStyle = color('--player');
  ctx.fillRect(CONFIG.PLAYER_X, GROUND_Y - game.player.y - h, CONFIG.PLAYER_W, h);

  if (game.dead) {
    ctx.fillStyle = color('--text');
    ctx.font = '600 22px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`생존 ${game.time.toFixed(2)}초 · R 또는 다시 시작`, canvas.width / 2, canvas.height / 2);
  }
}

function updateHud() {
  hudTime.textContent = game.time.toFixed(2);
  hudBest.textContent = best.toFixed(2);
  hudRate.textContent = game.spawnRateAt(game.time).toFixed(2);
}

// ── 메인 루프: 고정 시간 간격으로 시뮬레이션 ──
function loop(timestamp) {
  if (lastTimestamp !== null) {
    // 탭이 잠깐 멈췄을 때 수백 스텝이 한꺼번에 돌지 않도록 최대 0.25초로 제한
    accumulator += Math.min((timestamp - lastTimestamp) / 1000, 0.25);
  }
  lastTimestamp = timestamp;

  while (accumulator >= CONFIG.DT && !game.dead) {
    game.step(currentAction());
    accumulator -= CONFIG.DT;
  }
  if (game.dead) best = Math.max(best, game.time);

  drawWorld();
  updateHud();
  requestAnimationFrame(loop);
}

startGame();
requestAnimationFrame(loop);
