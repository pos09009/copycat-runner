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
const recStats = document.getElementById('rec-stats');
const exportBtn = document.getElementById('rec-export');
const importInput = document.getElementById('rec-import');
const clearBtn = document.getElementById('rec-clear');

const recorder = new PlayRecorder();

// 색은 CSS 변수에서 읽어 다크 모드와 맞춘다
const css = getComputedStyle(document.documentElement);
const color = name => css.getPropertyValue(name).trim();

let game = null;
let best = 0;
let accumulator = 0;
let lastTimestamp = null;
let waitingForStart = true;   // 첫 키 입력 전까지 멈춰 있음 (준비 안 된 판이 기록되지 않게)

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
  if (isGameKey && waitingForStart && !game.dead) {   // 첫 입력은 "시작" 신호로만 쓴다
    waitingForStart = false;
    recorder.start(game.seedValue, game.config.SPAWN_RATE);
    return;
  }
  if (e.code === 'Space' || e.code === 'ArrowUp') input.jumpQueued = true;
  if (e.code === 'ArrowDown') input.duckQueued = true;
  if (e.code === 'KeyR') startGame();
});

function startGame() {
  const seed = parseInt(seedInput.value, 10) || 1;
  const rate = parseFloat(rateInput.value) || CONFIG.SPAWN_RATE;
  game = new RunnerGame(seed, { SPAWN_RATE: rate });
  recorder.discard();          // 끝나기 전에 다시 시작한 판은 저장하지 않음
  waitingForStart = true;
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

  ctx.fillStyle = color('--text');
  ctx.font = '600 22px system-ui, sans-serif';
  ctx.textAlign = 'center';
  if (game.dead) {
    ctx.fillText(`생존 ${game.time.toFixed(2)}초 · 기록 저장됨 · R 또는 다시 시작`, canvas.width / 2, canvas.height / 2);
  } else if (waitingForStart) {
    ctx.fillText('Space · ↑ · ↓ 중 아무 키나 누르면 시작', canvas.width / 2, canvas.height / 2);
  }
}

function updateHud() {
  hudTime.textContent = game.time.toFixed(2);
  hudBest.textContent = best.toFixed(2);
  hudRate.textContent = game.spawnRateAt(game.time).toFixed(2);
}

function onDeath() {
  best = Math.max(best, game.time);
  recorder.finish(game.time);
  updateRecordStats();
}

// ── 플레이 기록 (학습 데이터) ──
function updateRecordStats() {
  const st = recorder.stats();
  recStats.textContent = st.count
    ? `저장된 판 ${st.count}개 · ${st.frames.toLocaleString()} 프레임 · 평균 ${st.meanSurvival.toFixed(1)}초 · 최고 ${st.best.toFixed(1)}초`
    : '아직 저장된 판이 없어요. 플레이하면 판이 끝날 때마다 자동으로 저장돼요.';
}

exportBtn.addEventListener('click', () => {
  const blob = new Blob([recorder.toJSON()], { type: 'application/json' });
  const a = document.createElement('a');
  const stamp = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '');
  a.href = URL.createObjectURL(blob);
  a.download = `play_records_${stamp}.json`;
  a.click();
  URL.revokeObjectURL(a.href);
});

importInput.addEventListener('change', async () => {
  const file = importInput.files[0];
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    const added = recorder.merge(data.runs || []);
    recStats.textContent = `${added}판을 불러왔어요.`;
    setTimeout(updateRecordStats, 1500);
  } catch (e) {
    recStats.textContent = '불러오기 실패: 이 게임에서 내보낸 JSON 파일인지 확인해 주세요.';
  }
  importInput.value = '';
});

clearBtn.addEventListener('click', () => {
  // 실수로 누르는 것을 막기 위해 두 번 눌러야 지워진다 (확인 창 대신)
  if (clearBtn.dataset.armed === '1') {
    recorder.clear();
    clearBtn.dataset.armed = '';
    clearBtn.textContent = '기록 지우기';
    updateRecordStats();
  } else {
    clearBtn.dataset.armed = '1';
    clearBtn.textContent = '한 번 더 누르면 지워져요';
    setTimeout(() => { clearBtn.dataset.armed = ''; clearBtn.textContent = '기록 지우기'; }, 3000);
  }
});

// ── 메인 루프: 고정 시간 간격으로 시뮬레이션 ──
function loop(timestamp) {
  if (lastTimestamp !== null) {
    // 탭이 잠깐 멈췄을 때 수백 스텝이 한꺼번에 돌지 않도록 최대 0.25초로 제한
    accumulator += Math.min((timestamp - lastTimestamp) / 1000, 0.25);
  }
  lastTimestamp = timestamp;

  if (waitingForStart) accumulator = 0;
  while (accumulator >= CONFIG.DT && !game.dead) {
    const action = currentAction();
    recorder.record(action);
    if (game.step(action)) onDeath();
    accumulator -= CONFIG.DT;
  }

  drawWorld();
  updateHud();
  requestAnimationFrame(loop);
}

startGame();
updateRecordStats();
requestAnimationFrame(loop);
