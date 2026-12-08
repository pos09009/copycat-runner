# Copycat Runner — 나를 따라 배우는 러너 게임 AI

> 소프트웨어랩(EE370) 2026-2 Term Project · 이도엽

내가 직접 플레이한 기록(상태 → 행동)으로 **로지스틱(소프트맥스) 회귀와 MLP를 C++로 직접 구현해 학습**시키고,
**같은 랜덤 맵(같은 시드)** 위에서 랜덤 AI · 로지스틱 AI · MLP AI · 나(고스트)의 생존 점수를 비교하는 웹 게임입니다.

| 부분 | 언어 | 파일 |
|---|---|---|
| 학습 (7강: 소프트맥스 회귀, MLP, 경사하강법, 역전파) | **C++** (강의와 같은 언어) | `src/cpp/softmax.hpp`, `mlp.hpp`, `train.cpp` |
| 난수 (5강: LCG, 지수·가우시안·cdf 샘플링) 검증 | **C++** | `src/cpp/rng.hpp`, `rng_check.cpp` |
| 게임·AI 대결 화면 (브라우저에서 바로 실행) | JavaScript | `src/index.html`, `src/js/` |
| 결과 그래프 | Python (matplotlib) | `src/tools/plot_results.py` |

게임은 브라우저에서 돌아가야 해서 JavaScript로 만들었고, C++로 학습한 가중치를 불러와 순전파(확률 계산)만 한다.
난수 생성기는 C++(`rng.hpp`)과 JS(`rng.js`)가 같은 식이라, 같은 시드에서 난수 1000개가 똑같이 나오는 것을 확인했다.

## 연계 강의

| 강의 | 프로그램에서 쓰이는 곳 |
|---|---|
| 7강 Machine Learning (핵심) | 소프트맥스 회귀·MLP를 직접 구현, 경사하강법으로 내 플레이 기록 학습 (행동 모방) |
| 5강 Random processing | 시드 난수 생성기(LCG), 장애물 간격=지수분포, 종류=pdf→cdf 샘플링, 크기=가우시안, 몬테카를로 평가 |
| 12~14강 Git·바이브코딩 | 게임 UI를 바이브코딩으로 개발, 기능 단위 브랜치·PR, GitHub Pages 배포 |

## 개발 환경

- OS: Windows 11 / Linux (브라우저만 있으면 실행 가능)
- 언어: C++17 (학습·난수 검증), JavaScript ES2020 + HTML5 Canvas (게임), Python 3 (그래프)
- 컴파일러: g++ 13 (MinGW-w64 또는 Linux). Visual Studio도 가능: `cl /O2 /std:c++17 /EHsc src\cpp\train.cpp /Fe:build\train.exe`
- 스크립트 실행: Node.js 22.x
- 외부 라이브러리: 없음 (C++ 표준 라이브러리만 사용, 모든 ML·난수 코드를 직접 구현). 그래프만 matplotlib

## 실행 방법

```bash
# 1) 게임: 파일을 브라우저로 열기 (빌드 필요 없음)
#    src/index.html 을 더블클릭하거나:
start src/index.html          # Windows
xdg-open src/index.html       # Linux

# (C++ 빌드, 최초 1회) 저장소 맨 위 폴더에서
mkdir build
g++ -O2 -std=c++17 -o build/train src/cpp/train.cpp
g++ -O2 -std=c++17 -o build/rng_check src/cpp/rng_check.cpp

# 2) 난수 분포 검증 (5강, C++): 이론 평균·분산과 비교, 결과는 results/ 에 저장
./build/rng_check
node src/tools/game_gap_check.js   # 게임(JS) 난수가 C++과 같은지 + 실제 게임 속 장애물 간격 검증

# 3) 난이도 설계 검증 (조합별 피하기 가능 간격, 전수 탐색으로 모든 맵 통과 가능 여부)
node src/tools/pair_feasibility.js
node src/tools/difficulty_check.js

# 4) 플레이 기록 재생 검증: data/ 의 기록을 시드+입력만으로 다시 진행해 결과가 같은지 확인
node src/tools/replay_check.js

# 5) AI 학습 → 평가 → 그래프 (7강)
node src/tools/export_dataset.js   # 플레이 기록 → 학습 데이터 CSV (data/generated/)
./build/train gradcheck            # C++: MLP 역전파 기울기를 수치 미분과 비교 (정확성 확인)
./build/train                      # C++: 소프트맥스 2개·MLP 학습 → results/model_weights.json (약 10초)
node src/tools/choose_tau.js       # 검증 맵에서 문턱값 τ 선택 → src/js/ml/trained_models.js (게임이 불러감)
node src/tools/evaluate.js         # 처음 보는 테스트 맵 100개에서 모델별 생존 시간
node src/tools/imitation_analysis.js  # 누르는 타이밍·죽는 원인을 나와 비교 ("얼마나 닮았나")
./build/train sweep                # C++: MLP 구조 실험 24개 학습
node src/tools/mlp_sweep.js        # 구조 실험 모델을 검증 맵에서 평가 (약 5분)
pip install matplotlib             # 그래프용 (최초 1회)
python src/tools/plot_results.py   # results/*.png 생성
```

AI 대결: 게임 화면 위쪽 **AI 대결** 탭(또는 `src/index.html#battle`). 같은 맵에서 랜덤 AI · 소프트맥스 AI · MLP AI · 나가 동시에 달린다.
"나"는 직접 조작하거나, 저장된 내 판을 고스트로 재생할 수 있다(고스트는 그 판의 맵으로 자동 설정, 2~8배속 가능).

플레이 기록: 판이 끝날 때마다 브라우저에 자동 저장되고, 화면 아래 **기록 내보내기**로 JSON 파일을 받아 `data/`에 넣는다.
한 판은 시드·시작 빈도·매 프레임 입력(0 가만히/1 점프/2 숙이기)만 저장한다. 게임이 결정적이라 이것만으로 판 전체가 재현된다.

조작: `Space`/`↑` 점프, `↓` 숙이기(누르면 0.45초 동안만 숙이고 자동으로 일어남, 공중에서 누르면 빨리 착지), `R` 재시작.

난이도: 속도는 거의 일정(360→450px/s)하고, 장애물 빈도 α(t) = min(10, 0.6 + 0.3·t) 회/초가 점점 커진다. 장애물 사이 최소 간격은 앞·뒤 장애물 종류 조합마다 다르다(0.35~0.65초).
반응 속도보다 점프·숙이기를 정확한 타이밍에 이어 넣는 컨트롤이 중요하다.

## 폴더 구조

```
README.md
src/        소스코드 (index.html, js/, css/, tools/)
data/       플레이 기록(학습 데이터) 샘플
results/    결과 그래프·CSV·실행 화면 캡처
slides/     발표자료.pdf
video/      발표영상.mp4, script.txt
etc/        기타 자료
```

## 결과 요약

처음 보는 테스트 맵 100개에서의 평균 생존 시간 (± 95% 신뢰구간), 학습 데이터: 내 플레이 33판(27,144 프레임)

| 플레이어 | 평균 생존 | 랜덤 대비 |
|---|---|---|
| 랜덤 AI (내 키 입력 빈도로 무작위) | 2.6초 ± 0.1 | 1.0배 |
| 소프트맥스 회귀 (기본 특징 18개) | 4.7초 ± 0.4 | 1.8배 |
| 소프트맥스 회귀 (+ 시간 구간 특징) | 10.9초 ± 1.4 | 4.2배 |
| **MLP (은닉층 32·32, 기본 특징만)** | **28.7초 ± 2.6** | **11.1배** |
| 나 (내가 플레이한 33개 맵) | 13.7초 ± 1.5 | 5.3배 |

- 내가 플레이한 33개 맵에서 같은 맵끼리 비교해도: 나 13.7초, 소프트맥스(+시간 구간) 9.7초, MLP 30.2초
- MLP는 시간 구간 특징을 주지 않아도 은닉층이 "언제 누를지"를 스스로 배웠다. 누르는 시점(장애물까지 남은 시간)의 평균은 나와 0.02초 차이지만,
  흩어짐(표준편차)은 0.07초로 나(0.11초)보다 작다 → 내 습관은 따라 하되 손이 떨리는 실수는 없어서 나보다 오래 버틴다 (`results/press_timing.png`)
- 은닉층 2개가 1개보다 검증 맵에서 약 4초 길게 버텼고, 32개보다 크게 해도 나아지지 않았다. 초기화 시드에 따라 ±4초 정도 달라진다 (`results/mlp_sweep.png`)

## AI 활용 내역

| 도구 | 용도 | 검증 방법 |
|---|---|---|
| Claude | 주제 기획, 게임 뼈대·난수 생성기 초안 작성 | 강의자료(5강) 공식과 대조, `rng_check.cpp`로 이론 평균·분산과 비교(오차 0.5% 이내), C++과 JS 난수 1000개 일치 확인 |
| Claude | 소프트맥스 회귀·MLP(역전파) 코드 초안 (처음엔 JS로 작성 → 강의와 같은 C++로 옮김) | 7강 C++ 예제(forward/loss/gradient 구조)와 한 줄씩 대조, `train gradcheck`로 역전파 기울기를 수치 미분과 비교(최대 상대 오차 1.3e-9), C++ 학습 결과가 이전 JS 구현과 같은지 비교(검증 비용·생존 시간 소수 3자리까지 같음), 학습·튜닝에 안 쓴 테스트 맵으로만 최종 평가 |
| Claude | AI 대결 화면(브라우저) | 브라우저 대결 결과가 Node 평가와 같은지 확인 (예: 맵 16817에서 MLP 41.42초, 소프트맥스 2.65초로 `same_map_vs_me.csv`와 일치) |

## GitHub 저장소

https://github.com/pos09009/copycat-runner

기능마다 `feature/*` 브랜치에서 작업하고 main에 병합했다 (`git log --graph`로 확인 가능).

## 참고 출처

- 소프트웨어랩 강의자료 7강(Machine Learning), 5강(Random processing), 12강(Git)
- W. H. Press et al., *Numerical Recipes*, 3rd ed. — 선형 합동 생성기(LCG) 상수
- G. E. P. Box, M. E. Muller, "A Note on the Generation of Random Normal Deviates," 1958 — 가우시안 샘플링
