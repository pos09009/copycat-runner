/**
 * export_dataset.js — 플레이 기록을 C++ 학습 프로그램이 읽을 CSV로 바꾼다
 *
 * 실행: node src/tools/export_dataset.js
 * 출력: data/generated/{base,timing}_{train,val}.csv   (한 줄 = 한 프레임: label, 특징들)
 *
 * 게임은 브라우저(JS)에서 돌아가므로, 기록을 재생해 "그 순간 화면 → 숫자 벡터(특징)"로 바꾸는 일은 JS가 하고,
 * 학습(7강: 소프트맥스 회귀·MLP·경사하강법)은 C++(src/cpp/train.cpp)이 한다.
 * 기록 5판 중 1판은 검증용으로 따로 뺀다 (eval_config.js).
 */
const fs = require('fs');
const path = require('path');
const { RULES_VERSION } = require('../js/game.js');
const { replayRun } = require('../js/recorder.js');
const { buildDataset, FEATURE_SETS } = require('../js/ml/features.js');
const EVAL = require('./eval_config.js');

const ROOT = path.join(__dirname, '..', '..');
const DATA_DIR = path.join(ROOT, 'data');
const OUT_DIR = path.join(DATA_DIR, 'generated');

const runs = fs.readdirSync(DATA_DIR).filter(f => f.endsWith('.json'))
  .flatMap(f => JSON.parse(fs.readFileSync(path.join(DATA_DIR, f), 'utf8')).runs || [])
  .filter(r => r.rulesVersion === RULES_VERSION);
const split = {
  train: runs.filter((_, i) => !EVAL.VALIDATION_RUN(i)),
  val: runs.filter((_, i) => EVAL.VALIDATION_RUN(i)),
};
console.log(`기록 ${runs.length}판 → 학습 ${split.train.length}판, 검증 ${split.val.length}판`);

fs.mkdirSync(OUT_DIR, { recursive: true });
for (const featureSet of Object.keys(FEATURE_SETS)) {
  for (const [name, part] of Object.entries(split)) {
    const { X, y } = buildDataset(part, replayRun, featureSet);
    const lines = [['label', ...X[0].map((_, i) => `x${i}`)].join(',')];
    // 특징은 대부분 0~1이라 소수 6자리면 충분하다 (학습 결과에 영향 없음)
    X.forEach((x, n) => lines.push([y[n], ...x.map(v => +v.toFixed(6))].join(',')));
    const file = path.join(OUT_DIR, `${featureSet}_${name}.csv`);
    fs.writeFileSync(file, lines.join('\n') + '\n');
    console.log(`  ${path.relative(ROOT, file)}: ${X.length}프레임 × 특징 ${X[0].length}개`);
  }
}
