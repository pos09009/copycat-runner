/**
 * features.js — 게임 상태를 AI 입력용 숫자 벡터로 바꾼다 (특징 추출)
 *
 * 7강의 회귀 모델은 숫자 벡터 x를 입력으로 받는다. 그래서 "지금 화면"을
 * 크기가 비슷한(대략 0~1) 숫자들로 정리해 준다. 크기를 맞추지 않으면
 * 큰 값(거리 수백 px)이 경사하강법을 지배해서 학습이 느리고 불안정해진다.
 */

const FeatureDeps = (typeof module !== 'undefined' && module.exports)
  ? require('../game.js')
  : { ObstacleType };

/** 정규화 기준값 (게임 CONFIG의 대략적인 최대값) */
const SCALE = Object.freeze({
  TIME: 1.0,        // 닿기까지 시간 [s]
  WIDTH: 80,        // 장애물 폭 [px]
  HEIGHT: 200,      // 높이 [px]
  JUMP_Y: 120,      // 점프 최고 높이 [px]
  JUMP_V: 750,      // 점프 초속도 [px/s]
  DUCK_T: 0.45,     // 숙이기 시간 [s]
  SPEED: 450,       // 최대 속도 [px/s]
});
const FAR_AWAY_S = 3;   // 장애물이 없을 때 "아주 멀리 있다"로 처리 [s]

const FEATURE_NAMES = [
  'next_tti',            // 다음 장애물에 닿기까지 시간 (거리 / 속도)
  'next_is_cactus', 'next_is_wide', 'next_is_bar',
  'next_width', 'next_top', 'next_bottom',
  'next2_tti',           // 그다음 장애물까지 시간
  'next2_is_cactus', 'next2_is_wide', 'next2_is_bar',
  'player_y', 'player_vy', 'on_ground', 'ducking', 'duck_left', 'can_duck',
  'speed',
];

function obstacleFeatures(o, speed, full) {
  if (!o) return full ? [FAR_AWAY_S, 0, 0, 0, 0, 0, 0] : [FAR_AWAY_S, 0, 0, 0];
  const tti = Math.max(-0.5, Math.min(FAR_AWAY_S, o.dx / speed));
  const oneHot = [0, 0, 0];
  oneHot[o.type] = 1;
  if (!full) return [tti / SCALE.TIME, ...oneHot];
  return [tti / SCALE.TIME, ...oneHot, o.w / SCALE.WIDTH, (o.bottom + o.h) / SCALE.HEIGHT, o.bottom / SCALE.HEIGHT];
}

/**
 * @param {object} obs RunnerGame.observe()의 결과
 * @returns {number[]} 길이 FEATURE_NAMES.length 인 특징 벡터
 */
function extractFeatures(obs) {
  return [
    ...obstacleFeatures(obs.next, obs.speed, true),
    ...obstacleFeatures(obs.next2, obs.speed, false),
    obs.playerY / SCALE.JUMP_Y,
    obs.playerVy / SCALE.JUMP_V,
    obs.onGround ? 1 : 0,
    obs.ducking ? 1 : 0,
    obs.duckTimer / SCALE.DUCK_T,
    obs.canDuck ? 1 : 0,
    obs.speed / SCALE.SPEED,
  ];
}

/**
 * 시간 구간(bin) 특징 — 소프트맥스 회귀용 특징 공학
 *
 * 사람은 선인장에 "닿기 0.1~0.3초 전"에 점프한다. 그런데 선형 모델의 점수 z = w·x 는
 * 닿기까지 시간 t에 대해 한 방향으로만 커지거나 작아져서 "이 구간 안에서만 누른다"를 표현하지 못한다.
 * (7강의 다항 회귀에서 x² 항을 추가했던 것처럼) t를 구간별 0/1 특징으로 펼쳐 주면
 * 선형 모델도 구간마다 다른 가중치를 가질 수 있다. 점프할 장애물(선인장류)과 숙일 장애물(기둥)을 따로 펼친다.
 */
const TIMING_EDGES = [-0.1, 0, 0.05, 0.1, 0.15, 0.2, 0.25, 0.3, 0.35, 0.4, 0.5, 0.6, 0.8];

function addTimingBins(x) {
  const tti = x[0];
  const isBar = x[3];
  const bins = TIMING_EDGES.map((lo, i) => {
    const hi = i + 1 < TIMING_EDGES.length ? TIMING_EDGES[i + 1] : Infinity;
    return tti >= lo && tti < hi ? 1 : 0;
  });
  return [...x, ...bins.map(b => b * (1 - isBar)), ...bins.map(b => b * isBar)];
}

/** 특징 세트: base = 기본 18개, timing = 기본 + 시간 구간 26개 */
const FEATURE_SETS = {
  base: obs => extractFeatures(obs),
  timing: obs => addTimingBins(extractFeatures(obs)),
};

/**
 * 저장된 플레이 기록에서 (특징, 행동) 학습 데이터를 만든다.
 * @param {object[]} runs  PlayRecorder 기록
 * @param {function} replayRun recorder.js의 replayRun
 * @param {string} featureSet 'base' 또는 'timing'
 * @returns {{X:number[][], y:number[], runIndex:number[]}}
 */
function buildDataset(runs, replayRun, featureSet = 'base') {
  const featurize = FEATURE_SETS[featureSet];
  const X = [], y = [], runIndex = [];
  runs.forEach((run, i) => {
    replayRun(run, (game, action) => {
      X.push(featurize(game.observe()));
      y.push(action);
      runIndex.push(i);
    });
  });
  return { X, y, runIndex };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { extractFeatures, addTimingBins, buildDataset, FEATURE_NAMES, FEATURE_SETS, TIMING_EDGES };
}
