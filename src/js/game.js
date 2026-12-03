/**
 * game.js — 러너 게임 시뮬레이션 (화면 그리기와 분리된 순수 로직)
 *
 * 핵심 설계: "결정적(deterministic) 시뮬레이션"
 *   - 고정 시간 간격 DT로만 진행하고, 난수는 SeededRandom만 사용한다.
 *   - 그래서 (시드, 매 프레임 행동 목록)이 같으면 결과가 100% 똑같다.
 *   - 덕분에 사람·랜덤 AI·로지스틱 AI·MLP AI를 "같은 맵"에서 공정하게 비교할 수 있고,
 *     화면 없이(Node.js) 수백 판을 빠르게 돌리는 몬테카를로 평가도 가능하다.
 *
 * 좌표계: x는 오른쪽(+), y는 "땅에서부터의 높이"(위쪽 +). 그리기는 main.js가 담당.
 */

const SeededRandomRef =
  (typeof module !== 'undefined' && module.exports) ? require('./rng.js').SeededRandom : SeededRandom;

/** 행동(AI 출력 클래스와 동일): 0=가만히, 1=점프, 2=숙이기 */
const Action = Object.freeze({ NONE: 0, JUMP: 1, DUCK: 2 });
const ACTION_NAMES = ['none', 'jump', 'duck'];

/** 장애물 종류. pdf 순서와 같아야 한다. */
const ObstacleType = Object.freeze({ CACTUS: 0, WIDE: 1, BAR: 2 });
const OBSTACLE_NAMES = ['cactus', 'wide', 'bar'];

/** 게임 상수 (매직넘버를 한곳에 모음) */
const CONFIG = Object.freeze({
  DT: 1 / 60,               // 시뮬레이션 1스텝 = 1/60초
  WORLD_WIDTH: 800,         // 장애물이 나타나는 오른쪽 끝 x [px]
  SPEED: 360,               // 시작 속도 [px/s]
  SPEED_ACCEL: 50,          // 시간이 갈수록 빨라짐 [px/s²] → 30초에 1860px/s
  MAX_SPEED: 3000,          // 30초 무렵 장애물이 화면에 보이는 시간이 약 0.37초, 40초면 0.29초로
                            // 사람 반응 속도(약 0.25초)로는 대응이 어려워짐. 1프레임 이동 50px < 최소 충돌폭 56px라 통과 버그 없음
  GRAVITY: 2400,            // 중력 가속도 [px/s²]
  JUMP_VELOCITY: 750,       // 점프 초속도 [px/s] → 체공 약 0.63초, 최고 높이 약 117px
  FAST_FALL_GRAVITY: 5400,  // 공중에서 숙이면 빨리 떨어짐
  PLAYER_X: 80,
  PLAYER_W: 40,
  PLAYER_STAND_H: 50,
  PLAYER_DUCK_H: 26,

  // ── 5강: 장애물 생성 확률 모델 ──
  SPAWN_RATE: 1.0,          // 지수분포 α [회/s] (난이도). 간격 = MIN_GAP + Exp(α)
  MIN_SPAWN_GAP: 0.75,      // 최소 간격 [s] (물리적으로 피할 수 있게 보장)
  TYPE_PDF: [0.5, 0.3, 0.2],// 선인장 : 넓은 선인장 : 천장 기둥 (cdf 샘플링)

  // 가우시안 크기 흔들림 [평균, 표준편차, 최소, 최대] (px)
  CACTUS_W: [24, 3, 16, 32],
  CACTUS_H: [42, 6, 30, 56],
  WIDE_W: [62, 8, 45, 80],
  WIDE_H: [36, 5, 26, 48],
  // 천장 기둥: 위에서 내려온 기둥. 아래 끝이 32px라서 서 있으면(50) 부딪히고 숙이면(26) 통과.
  // 위 끝이 점프 최고점(약 117px)보다 높아서 점프로는 절대 넘을 수 없다 → 반드시 숙이기.
  BAR_W: [40, 6, 28, 56],
  BAR_BOTTOM: 32,
  BAR_TOP: 200,

  MAX_TIME: 120,            // 자동 평가 시 한 판 최대 시간 [s]
});

function clamp(v, lo, hi) {
  return Math.min(hi, Math.max(lo, v));
}

class RunnerGame {
  /**
   * @param {number} seed  맵을 결정하는 시드
   * @param {object} overrides  CONFIG 일부를 바꿀 때 (예: { SPAWN_RATE: 1.5 })
   */
  constructor(seed = 1, overrides = {}) {
    this.config = Object.assign({}, CONFIG, overrides);
    this.rng = new SeededRandomRef(seed);
    this.seedValue = seed;
    this.reset();
  }

  reset(seed = this.seedValue) {
    this.seedValue = seed;
    this.rng.seed(seed);
    this.time = 0;            // 경과 시간 [s] = 생존 점수
    this.speed = this.config.SPEED;
    this.frame = 0;
    this.dead = false;
    this.obstacles = [];
    this.spawnLog = [];       // 분포 검증용: {time, gap, type}
    this.player = { y: 0, vy: 0, ducking: false };
    this.nextSpawnTime = 0.5; // 시작 직후 잠깐 여유
  }

  /** 현재 플레이어 높이 (숙이면 낮아짐) */
  playerHeight() {
    return this.player.ducking ? this.config.PLAYER_DUCK_H : this.config.PLAYER_STAND_H;
  }

  onGround() {
    return this.player.y <= 0;
  }

  /** 다음 장애물까지의 시간 간격을 뽑는다: MIN_GAP + Exp(α)  (지수분포 = 도착 간격) */
  sampleGap() {
    return this.config.MIN_SPAWN_GAP + this.rng.exponential(this.config.SPAWN_RATE);
  }

  /** 장애물 하나를 만든다. 종류는 cdf 샘플링, 크기는 가우시안. */
  spawnObstacle() {
    const c = this.config;
    const type = this.rng.discrete(c.TYPE_PDF);
    const g = ([mean, std, lo, hi]) => clamp(this.rng.gaussian(mean, std), lo, hi);
    let w, h, bottom = 0;
    if (type === ObstacleType.CACTUS) {
      w = g(c.CACTUS_W); h = g(c.CACTUS_H);
    } else if (type === ObstacleType.WIDE) {
      w = g(c.WIDE_W); h = g(c.WIDE_H);
    } else {
      w = g(c.BAR_W); bottom = c.BAR_BOTTOM; h = c.BAR_TOP - c.BAR_BOTTOM;
    }
    this.obstacles.push({ type, x: c.WORLD_WIDTH, w, h, bottom });
    return type;
  }

  /**
   * 시뮬레이션을 DT만큼 진행한다.
   * @param {number} action Action.NONE / JUMP / DUCK
   * @returns {boolean} 이번 스텝에서 죽었는지
   */
  step(action) {
    if (this.dead) return true;
    const c = this.config;
    const p = this.player;
    const dt = c.DT;

    // 1) 플레이어 조작
    if (action === Action.JUMP && this.onGround()) {
      p.vy = c.JUMP_VELOCITY;
    }
    p.ducking = (action === Action.DUCK);

    // 2) 물리: 중력 → 속도 → 위치 (오일러 적분)
    const g = (p.ducking && !this.onGround()) ? c.FAST_FALL_GRAVITY : c.GRAVITY;
    p.vy -= g * dt;
    p.y += p.vy * dt;
    if (p.y <= 0) { p.y = 0; p.vy = 0; }

    // 3) 장애물 이동 및 화면 밖으로 나간 것 제거
    this.speed = Math.min(c.MAX_SPEED, c.SPEED + c.SPEED_ACCEL * this.time);
    for (const o of this.obstacles) o.x -= this.speed * dt;
    this.obstacles = this.obstacles.filter(o => o.x + o.w > 0);

    // 4) 새 장애물 생성 (확률 모델)
    this.time += dt;
    this.frame += 1;
    if (this.time >= this.nextSpawnTime) {
      const type = this.spawnObstacle();
      const gap = this.sampleGap();
      this.spawnLog.push({ time: this.time, gap, type });
      this.nextSpawnTime = this.time + gap;
    }

    // 5) 충돌 판정 (축 정렬 사각형 겹침)
    if (this.collides()) this.dead = true;
    return this.dead;
  }

  collides() {
    const c = this.config;
    const px0 = c.PLAYER_X, px1 = c.PLAYER_X + c.PLAYER_W;
    const py0 = this.player.y, py1 = this.player.y + this.playerHeight();
    return this.obstacles.some(o =>
      px0 < o.x + o.w && px1 > o.x && py0 < o.bottom + o.h && py1 > o.bottom);
  }

  /**
   * AI 입력으로 쓸 관측값. 플레이어보다 앞에 있는 가장 가까운 장애물 2개 정보.
   * (특징 정규화는 ML 모듈에서 한다)
   */
  observe() {
    const c = this.config;
    const ahead = this.obstacles
      .filter(o => o.x + o.w > c.PLAYER_X)
      .sort((a, b) => a.x - b.x);
    const describe = o => o ? {
      dx: o.x - (c.PLAYER_X + c.PLAYER_W),  // 장애물 앞면까지 거리 [px]
      type: o.type, w: o.w, h: o.h, bottom: o.bottom,
    } : null;
    return {
      playerY: this.player.y,
      playerVy: this.player.vy,
      onGround: this.onGround(),
      speed: this.speed,
      next: describe(ahead[0]),
      next2: describe(ahead[1]),
    };
  }
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { RunnerGame, Action, ACTION_NAMES, ObstacleType, OBSTACLE_NAMES, CONFIG };
}
