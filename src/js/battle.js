/**
 * battle.js — AI 대결 모드 (F6)
 *
 * 같은 시드의 게임을 참가자 수만큼 따로 만들고, 매 스텝(1/60초) 모두 같이 진행한다.
 * 장애물은 시드로만 정해지고 플레이어 행동과 무관하므로(game.js stepWorld)
 * 모든 참가자가 완전히 같은 맵을 달린다 → 생존 시간을 공정하게 비교할 수 있다.
 *
 * 참가자: 랜덤 AI · 소프트맥스 AI · MLP AI · 나(직접 조작 또는 저장된 판의 고스트)
 */

const battleCanvas = document.getElementById('battle');
const bctx = battleCanvas.getContext('2d');
const bMe = document.getElementById('b-me');
const bGhost = document.getElementById('b-ghost');
const bGhostWrap = document.getElementById('b-ghost-wrap');
const bSeed = document.getElementById('b-seed');
const bNewSeed = document.getElementById('b-new-seed');
const bSpeed = document.getElementById('b-speed');
const bStart = document.getElementById('b-start');
const bBoard = document.getElementById('b-board');
const bResult = document.getElementById('b-result');

const LANE_H = 140;
const WORLD_W = 560;                       // 각 줄에서 게임 화면이 차지하는 폭 (나머지는 점수판)
const LANE_SCALE = WORLD_W / 800;          // 게임 세계 800px → 560px
const BATTLE_MAX_TIME = 120;

const battle = {
  state: 'ready',      // ready → waiting(직접 조작일 때 첫 키 대기) → running → done
  players: [],
  accumulator: 0,
  lastTimestamp: null,
  input: { jumpQueued: false, duckQueued: false },
};

/** 학습된 모델 하나로 AI 참가자를 만든다 */
function modelPlayer(key, name, colorVar, note) {
  const entry = TRAINED_MODELS[key];
  const Model = entry.model.type === 'mlp' ? MLP : SoftmaxRegression;
  const agent = makeModelAgent(Model.fromJSON(entry.model), entry.featureSet, entry.tau);
  return { name, colorVar, note, agent };
}

function humanAction() {
  const inp = battle.input;
  if (inp.jumpQueued) { inp.jumpQueued = false; inp.duckQueued = false; return Action.JUMP; }
  if (inp.duckQueued) { inp.duckQueued = false; return Action.DUCK; }
  return Action.NONE;
}

function selectedGhostRun() {
  return recorder.validRuns()[parseInt(bGhost.value, 10)] || null;
}

/** 참가자와 게임을 새로 만든다 (아직 시작은 안 함) */
function setupBattle() {
  const ghost = bMe.value === 'ghost' ? selectedGhostRun() : null;
  if (ghost) bSeed.value = ghost.seed;          // 고스트는 그 판의 맵에서만 의미가 있다
  const seed = parseInt(bSeed.value, 10) || 1;
  const spawnRate = ghost ? ghost.spawnRate : CONFIG.SPAWN_RATE;

  const me = ghost
    ? { name: '나 (고스트)', colorVar: '--player', note: `저장된 판 재생 · ${ghost.survival.toFixed(1)}초 기록`, agent: makeGhostAgent(ghost) }
    : { name: '나 (직접 조작)', colorVar: '--player', note: 'Space·↑ 점프, ↓ 숙이기', agent: humanAction, human: true };

  const list = [
    { name: '랜덤 AI', colorVar: '--c-random', note: '내 키 입력 빈도로 아무 때나 누름', agent: makeRandomAgent(HUMAN_ACTION_PROBS, seed) },
    modelPlayer('softmax_timing', '소프트맥스 AI', '--c-softmax', '선형 모델 + 시간 구간 특징'),
    modelPlayer('mlp', 'MLP AI', '--c-mlp', '은닉층 2개 (32·32), 기본 특징만'),
    me,
  ];
  battle.players = list.map(p => ({ ...p, game: new RunnerGame(seed, { SPAWN_RATE: spawnRate }), endTime: null }));
  battle.state = 'ready';
  battle.accumulator = 0;
  battle.input.jumpQueued = battle.input.duckQueued = false;
  bResult.textContent = '';
  bSpeed.disabled = !!me.human;                  // 직접 조작은 1배속으로만
  if (me.human) bSpeed.value = '1';
  bStart.textContent = '대결 시작';
  renderBoard();
}

function startBattle() {
  if (battle.state !== 'ready') setupBattle();
  const human = battle.players.some(p => p.human);
  battle.state = human ? 'waiting' : 'running';
  bStart.textContent = '처음부터 다시';
  battleCanvas.focus();
}

/** 한 스텝(1/60초): 살아 있는 참가자만 행동을 고르고 진행 */
function stepBattle() {
  for (const p of battle.players) {
    if (p.endTime !== null) continue;
    p.game.step(p.agent(p.game));
    if (p.game.dead || p.game.time >= BATTLE_MAX_TIME) p.endTime = p.game.time;
  }
  if (battle.players.every(p => p.endTime !== null)) finishBattle();
}

function ranking() {
  // 아직 달리는 참가자가 위, 그다음 오래 버틴 순
  return [...battle.players].sort((a, b) =>
    ((a.endTime === null) - (b.endTime === null)) * -1 || b.game.time - a.game.time);
}

function finishBattle() {
  battle.state = 'done';
  const ranked = ranking();
  const winner = ranked[0];
  const me = battle.players.find(p => p.colorVar === '--player');
  let msg = `1위 ${winner.name} (${winner.game.time.toFixed(2)}초).`;
  if (winner !== me) {
    msg += ` ${winner.name}가 나보다 ${(winner.game.time - me.game.time).toFixed(2)}초 더 버텼어요.`;
  } else {
    msg += ` 내가 AI들을 이겼어요! 2위보다 ${(me.game.time - ranked[1].game.time).toFixed(2)}초 더 버텼어요.`;
  }
  bResult.textContent = msg;
  renderBoard();
}

// ── 화면 ──
function statusText(p) {
  if (p.endTime === null) return battle.state === 'running' ? '달리는 중' : '대기';
  return p.game.dead ? '탈락' : `${BATTLE_MAX_TIME}초 완주`;
}

function renderBoard() {
  const rows = ranking().map((p, i) => `<tr${p.endTime === null ? '' : ' class="out"'}>
      <td>${i + 1}</td>
      <td><span class="dot" style="background:var(${p.colorVar})"></span>${p.name}</td>
      <td class="num">${p.game.time.toFixed(2)}초</td>
      <td>${statusText(p)}</td></tr>`).join('');
  bBoard.innerHTML = `<thead><tr><th>순위</th><th>플레이어</th><th class="num">생존 시간</th><th>상태</th></tr></thead><tbody>${rows}</tbody>`;
}

function drawProbBar(x, y, label, p, tau, colorValue) {
  const W = 130;
  bctx.fillStyle = themeColor('--muted');
  bctx.font = '12px system-ui, sans-serif';
  bctx.textAlign = 'left';
  bctx.fillText(label, x, y + 9);
  bctx.fillStyle = themeColor('--border');
  bctx.fillRect(x + 42, y, W, 10);
  bctx.fillStyle = colorValue;
  bctx.fillRect(x + 42, y, Math.min(1, p / 0.5) * W, 10);   // 0~0.5 범위를 막대 전체로
  bctx.fillStyle = themeColor('--text');
  bctx.fillRect(x + 42 + (tau / 0.5) * W - 1, y - 3, 2, 16);  // 문턱값 τ 위치
}

function drawBattle() {
  bctx.fillStyle = themeColor('--bg');
  bctx.fillRect(0, 0, battleCanvas.width, battleCanvas.height);

  battle.players.forEach((p, i) => {
    const y = i * LANE_H;
    const c = themeColor(p.colorVar);
    drawRunner(bctx, p.game, { x: 0, y: y + 4, w: WORLD_W, h: LANE_H - 8, scale: LANE_SCALE, groundOffset: 18 }, c);

    if (p.endTime !== null && p.game.dead) {     // 탈락한 줄은 흐리게
      bctx.fillStyle = themeColor('--bg');
      bctx.globalAlpha = 0.55;
      bctx.fillRect(0, y + 4, WORLD_W, LANE_H - 8);
      bctx.globalAlpha = 1;
      bctx.fillStyle = themeColor('--text');
      bctx.font = '600 20px system-ui, sans-serif';
      bctx.textAlign = 'center';
      bctx.fillText(`탈락 · ${p.endTime.toFixed(2)}초`, WORLD_W / 2, y + LANE_H / 2);
    }

    // 오른쪽 점수판
    const x = WORLD_W + 16;
    bctx.textAlign = 'left';
    bctx.fillStyle = c;
    bctx.fillRect(x, y + 14, 6, 26);
    bctx.fillStyle = themeColor('--text');
    bctx.font = '700 16px system-ui, sans-serif';
    bctx.fillText(p.name, x + 14, y + 26);
    bctx.font = '700 22px system-ui, sans-serif';
    bctx.fillText(`${p.game.time.toFixed(2)}초`, x + 14, y + 52);
    bctx.fillStyle = themeColor('--muted');
    bctx.font = '12px system-ui, sans-serif';
    bctx.fillText(p.note, x, y + 74);
    if (p.agent.last) {
      drawProbBar(x, y + 88, '점프 p', p.agent.last.pJump, p.agent.tau, c);
      drawProbBar(x, y + 108, '숙이기 p', p.agent.last.pDuck, p.agent.tau, c);
    }
    if (i > 0) {
      bctx.fillStyle = themeColor('--border');
      bctx.fillRect(0, y, battleCanvas.width, 1);
    }
  });

  if (battle.state === 'waiting') {
    bctx.fillStyle = themeColor('--text');
    bctx.font = '600 22px system-ui, sans-serif';
    bctx.textAlign = 'center';
    bctx.fillText('Space · ↑ · ↓ 중 아무 키나 누르면 시작', WORLD_W / 2, battleCanvas.height - LANE_H / 2);
  }
}

// ── 메인 루프 ──
let boardTick = 0;
function battleLoop(timestamp) {
  if (App.mode === 'battle') {
    if (battle.lastTimestamp !== null && battle.state === 'running') {
      const speed = parseInt(bSpeed.value, 10) || 1;
      battle.accumulator += Math.min((timestamp - battle.lastTimestamp) / 1000, 0.25) * speed;
      while (battle.accumulator >= CONFIG.DT && battle.state === 'running') {
        stepBattle();
        battle.accumulator -= CONFIG.DT;
      }
      if (++boardTick % 10 === 0) renderBoard();
    }
    battle.lastTimestamp = timestamp;
    drawBattle();
  } else {
    battle.lastTimestamp = null;
  }
  requestAnimationFrame(battleLoop);
}

// ── 입력 ──
window.addEventListener('keydown', e => {
  if (App.mode !== 'battle') return;
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
  const isGameKey = ['Space', 'ArrowUp', 'ArrowDown'].includes(e.code);
  if (isGameKey) e.preventDefault();
  if (e.repeat) return;
  if (e.code === 'KeyR') { setupBattle(); startBattle(); return; }
  if (!isGameKey) return;
  if (battle.state === 'waiting') { battle.state = 'running'; return; }   // 첫 키는 시작 신호
  if (battle.state === 'ready') { startBattle(); return; }
  if (e.code === 'Space' || e.code === 'ArrowUp') battle.input.jumpQueued = true;
  if (e.code === 'ArrowDown') battle.input.duckQueued = true;
});

// ── 설정 UI ──
function refreshGhostList() {
  const runs = recorder.validRuns();
  const order = runs.map((r, i) => i).sort((a, b) => runs[b].survival - runs[a].survival);
  bGhost.innerHTML = order.map(i =>
    `<option value="${i}">${runs[i].survival.toFixed(1)}초 · 맵 ${runs[i].seed}</option>`).join('');
  const ghostOption = bMe.querySelector('option[value="ghost"]');
  ghostOption.disabled = runs.length === 0;
  ghostOption.textContent = runs.length ? '내 기록 고스트' : '내 기록 고스트 (저장된 판 없음)';
  if (!runs.length) bMe.value = 'live';
  bGhostWrap.hidden = bMe.value !== 'ghost';
}

bMe.addEventListener('change', () => { bGhostWrap.hidden = bMe.value !== 'ghost'; setupBattle(); });
bGhost.addEventListener('change', setupBattle);
bSeed.addEventListener('change', () => {
  if (bMe.value === 'ghost') bMe.value = 'live';   // 맵을 바꾸면 고스트 판과 맵이 달라지므로 직접 조작으로
  bGhostWrap.hidden = bMe.value !== 'ghost';
  setupBattle();
});
bNewSeed.addEventListener('click', () => {
  bSeed.value = Math.floor(Math.random() * 100000);
  bSeed.dispatchEvent(new Event('change'));
});
bStart.addEventListener('click', () => { if (battle.state !== 'ready') setupBattle(); startBattle(); });

// ── 화면 전환 (탭) ──
function setMode(mode) {
  App.mode = mode;
  document.getElementById('play-view').hidden = mode !== 'play';
  document.getElementById('battle-view').hidden = mode !== 'battle';
  document.querySelectorAll('.tab').forEach(t => t.setAttribute('aria-selected', String(t.dataset.mode === mode)));
  if (mode === 'battle') {
    startGame();                 // 하던 판은 저장하지 않고 정리
    refreshGhostList();
    setupBattle();
    battleCanvas.focus();
  } else {
    updateRecordStats();
    canvas.focus();
  }
  try { history.replaceState(null, '', mode === 'battle' ? '#battle' : '#'); } catch (e) { /* file:// 등에서 막히면 무시 */ }
}
document.querySelectorAll('.tab').forEach(t => t.addEventListener('click', () => setMode(t.dataset.mode)));

setMode(location.hash === '#battle' ? 'battle' : 'play');
requestAnimationFrame(battleLoop);
