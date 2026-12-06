/**
 * recorder.js — 플레이 기록 저장 (AI 학습 데이터, 기능 F3)
 *
 * 무엇을 저장하나?
 *   한 판마다 { 시드, 시작 빈도 α0, 규칙 버전, 매 프레임 입력, 생존 시간 } 만 저장한다.
 *   게임이 결정적이라(같은 시드 + 같은 입력 → 같은 결과) 이것만 있으면 판 전체를 그대로 다시 만들 수 있다.
 *   → 학습할 때 매 프레임의 상태(장애물까지 거리 등)를 다시 계산해 (상태, 행동) 쌍을 만들고,
 *     AI 대결 모드에서는 내 기록을 "고스트"로 재생한다.
 *
 * 입력 문자열: 프레임마다 한 글자. '0' 가만히, '1' 점프, '2' 숙이기 (Action 값과 같음)
 *   예) 30초 생존 = 1800 프레임 = 1800 글자
 */

const RecorderDeps = (typeof module !== 'undefined' && module.exports)
  ? require('./game.js')
  : { RunnerGame, RULES_VERSION };

const STORAGE_KEY = 'copycat-runner-records';

class PlayRecorder {
  constructor() {
    this.runs = this.load();
    this.current = null;
  }

  /** 새 판 시작 */
  start(seed, spawnRate) {
    this.current = { seed, spawnRate, actions: [] };
  }

  /** 이번 프레임에 실제로 들어간 입력 기록 */
  record(action) {
    if (this.current) this.current.actions.push(action);
  }

  /** 죽었을 때 호출. 끝까지 플레이한 판만 저장한다 (도중에 R로 다시 시작한 판은 버림). */
  finish(survival) {
    if (!this.current) return null;
    const run = {
      rulesVersion: RecorderDeps.RULES_VERSION,
      seed: this.current.seed,
      spawnRate: this.current.spawnRate,
      survival: Number(survival.toFixed(4)),
      frames: this.current.actions.length,
      actions: this.current.actions.join(''),
      playedAt: new Date().toISOString(),
    };
    this.current = null;
    this.runs.push(run);
    this.save();
    return run;
  }

  /** 진행 중인 판을 저장하지 않고 버림 */
  discard() {
    this.current = null;
  }

  /** 현재 규칙 버전으로 저장된 판들 */
  validRuns() {
    return this.runs.filter(r => r.rulesVersion === RecorderDeps.RULES_VERSION);
  }

  stats() {
    const runs = this.validRuns();
    const frames = runs.reduce((a, r) => a + r.frames, 0);
    const mean = runs.length ? runs.reduce((a, r) => a + r.survival, 0) / runs.length : 0;
    return { count: runs.length, frames, meanSurvival: mean, best: Math.max(0, ...runs.map(r => r.survival)) };
  }

  /** 다른 파일의 기록을 합친다 (같은 판이 중복되지 않게) */
  merge(runs) {
    const key = r => `${r.seed}|${r.playedAt}|${r.frames}`;
    const seen = new Set(this.runs.map(key));
    let added = 0;
    for (const r of runs) {
      if (!seen.has(key(r))) { this.runs.push(r); seen.add(key(r)); added++; }
    }
    this.save();
    return added;
  }

  clear() {
    this.runs = [];
    this.save();
  }

  toJSON() {
    return JSON.stringify({ format: 'copycat-runner-records', version: 1, runs: this.runs }, null, 1);
  }

  // 브라우저 저장소(localStorage)는 막혀 있을 수 있으므로 실패해도 게임은 계속 돌아가게 한다
  load() {
    try {
      const raw = typeof localStorage !== 'undefined' && localStorage.getItem(STORAGE_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch (e) {
      return [];
    }
  }

  save() {
    try {
      if (typeof localStorage !== 'undefined') localStorage.setItem(STORAGE_KEY, JSON.stringify(this.runs));
    } catch (e) {
      /* 저장 공간이 없거나 막힘: JSON 내보내기로 저장 가능 */
    }
  }
}

/**
 * 저장된 판을 처음부터 다시 진행한다.
 * @param {object} run  PlayRecorder가 저장한 판
 * @param {function} onFrame  (game, action) => void : 행동을 넣기 "직전" 상태로 매 프레임 호출 (학습 데이터 추출용)
 * @returns {RunnerGame} 재생이 끝난 게임 (재생 결과 검증용)
 */
function replayRun(run, onFrame = null) {
  const game = new RecorderDeps.RunnerGame(run.seed, { SPAWN_RATE: run.spawnRate });
  for (let i = 0; i < run.actions.length && !game.dead; i++) {
    const action = run.actions.charCodeAt(i) - 48;   // '0' → 0
    if (onFrame) onFrame(game, action);
    game.step(action);
  }
  return game;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { PlayRecorder, replayRun };
}
