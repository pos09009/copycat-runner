# 코드 설명 노트 0: JavaScript 읽는 법 (C++·파이썬과 비교)

수업은 C++과 파이썬으로 했고, 이 프로젝트는 JavaScript(JS)로 썼다. 브라우저에서 설치 없이 바로 돌아가는 게임을 만들기 위해서다.
HTML은 화면 틀(`index.html`) 하나뿐이고, 실제 로직은 전부 JS다. 이 노트만 알면 핵심 코드를 C++처럼 읽을 수 있다.

## 1. 발표에서 설명해야 하는 파일 (읽는 순서)
| 순서 | 파일 | 내용 | 강의 |
|---|---|---|---|
| 1 | `src/js/rng.js` | 시드 난수(LCG), 지수·가우시안·cdf 샘플링 | 5강 |
| 2 | `src/js/game.js` | 게임 규칙, 1/60초씩 진행, 장애물 생성 | 5강 |
| 3 | `src/js/ml/features.js` | 게임 상태 → 숫자 18개 | 7강 |
| 4 | `src/js/ml/softmax.js` | 소프트맥스(로지스틱) 회귀, 경사하강법 | 7강 |
| 5 | `src/js/ml/mlp.js` | MLP, 역전파 | 7강 |
| 6 | `src/js/ml/agents.js` | 확률 → 누를지 말지 (문턱값 τ) | 7강 |

`main.js`, `battle.js`, `render.js`, CSS는 화면 그리기·키 입력이다. "AI에게 맡긴 UI 부분(바이브코딩)이고, 결과가 Node 평가와 같은지로 검증했다"고 말하면 된다.

## 2. 문법 대응표
| 하고 싶은 것 | C++ | 파이썬 | JavaScript |
|---|---|---|---|
| 변수 | `double x = 1.0;` | `x = 1.0` | `let x = 1.0;` |
| 상수 | `const int N = 3;` | `N = 3` | `const N = 3;` |
| 반복 | `for (int i = 0; i < n; i++)` | `for i in range(n):` | `for (let i = 0; i < n; i++)` |
| 배열 원소 돌기 | `for (auto v : arr)` | `for v in arr:` | `for (const v of arr)` |
| 배열 만들기 | `vector<double> a(n, 0);` | `a = [0] * n` | `const a = new Array(n).fill(0);` |
| 2차원 배열 | `vector<vector<double>> W(K, vector<double>(D, 0));` | `W = [[0]*D for _ in range(K)]` | `Array.from({ length: K }, () => new Array(D).fill(0))` |
| 길이 | `a.size()` | `len(a)` | `a.length` |
| 함수 | `double f(double x) { return x*x; }` | `def f(x): return x*x` | `function f(x) { return x * x; }` |
| 짧은 함수(람다) | `[](double x){ return x*x; }` | `lambda x: x*x` | `x => x * x` |
| 클래스 | `class A { A(int s) {...} };` | `class A: def __init__(self, s):` | `class A { constructor(s) {...} }` |
| 자기 자신 | `this->state` | `self.state` | `this.state` |
| 수학 | `exp`, `log`, `sqrt`, `cos` | `math.exp` ... | `Math.exp`, `Math.log`, `Math.sqrt`, `Math.cos` |
| 같다 | `==` | `==` | `===` (자료형까지 같은지, 보통 이것만 씀) |
| 출력 | `cout << x;` | `print(x)` | `console.log(x);` |
| 문자열에 값 넣기 | `"t=" + to_string(t)` | `f"t={t}"` | `` `t=${t}` `` |

## 3. 코드에 자주 나오는 JS 표현
- `arr.map(v => v * 2)`: 각 원소에 함수를 적용한 **새 배열**. 파이썬 `[v*2 for v in arr]`와 같다.
- `arr.reduce((s, v) => s + v, 0)`: 0에서 시작해 차례로 더한다. 파이썬 `sum(arr)`. 내적이면 `w.reduce((s, wi, i) => s + wi * x[i], b)` = b + Σ wᵢxᵢ.
- `Math.max(...z)`: `...`은 배열을 풀어서 인자로 넘긴다. 파이썬 `max(z)`.
- `const { epochs = 300, lr = 0.5 } = opt;`: opt 객체에서 값을 꺼내고 없으면 기본값. 파이썬 `epochs = opt.get('epochs', 300)`.
- `x >>> 0`: 32비트 **부호 없는** 정수로 자르기. C++ `uint32_t`로 형변환하는 것과 같다.
- `Math.imul(a, b)`: 32비트 정수 곱셈(넘치면 C++처럼 버림). JS 숫자는 기본이 double이라 이걸 써야 C++ `uint32_t` 곱셈과 결과가 같다.
- `if (typeof module !== 'undefined' && module.exports) module.exports = {...}`: 같은 파일을 브라우저와 Node.js(명령줄) 양쪽에서 쓰기 위한 내보내기. 파이썬 `import`에 대응하는 게 `require(...)`.

## 4. 핵심 코드를 C++·파이썬으로 옮겨 보면

### LCG 난수 (`rng.js` nextUint32): 5강 rand()의 원리
```js
// JS
this.state = (Math.imul(LCG_A, this.state) + LCG_C) >>> 0;
```
```cpp
// C++
state = (uint32_t)(LCG_A * state + LCG_C);   // uint32_t라서 자동으로 mod 2^32
```

### 지수분포 샘플링 (`rng.js` exponential): 역변환
```js
exponential(rate) { const u = this.uniform(); return -Math.log(1 - u) / rate; }
```
```python
def exponential(self, rate):
    u = self.uniform()
    return -math.log(1 - u) / rate
```

### 소프트맥스 확률 (`softmax.js` predictProba)
```js
const z = this.W.map((w, k) => w.reduce((s, wi, i) => s + wi * x[i], this.b[k]));
const zMax = Math.max(...z);
const e = z.map(v => Math.exp(v - zMax));
const sum = e.reduce((s, v) => s + v, 0);
return e.map(v => v / sum);
```
```python
z = [sum(W[k][i] * x[i] for i in range(D)) + b[k] for k in range(K)]   # z_k = w_k·x + b_k
z_max = max(z)
e = [math.exp(v - z_max) for v in z]
s = sum(e)
return [v / s for v in e]                                              # p_k = e^{z_k} / Σ e^{z_j}
```

### 경사하강법 한 단계 (`softmax.js` fit 안쪽)
```js
const err = c * (p[k] - (k === y[n] ? 1 : 0));   // (예측 확률 − 정답)
gb[k] += err;
for (let i = 0; i < this.D; i++) gW[k][i] += err * x[i];
...
this.W[k][i] -= lr * (gW[k][i] / N + l2 * this.W[k][i]);
```
```cpp
double err = c * (p[k] - (k == y[n] ? 1 : 0));
gb[k] += err;
for (int i = 0; i < D; i++) gW[k][i] += err * x[i];
...
W[k][i] -= lr * (gW[k][i] / N + l2 * W[k][i]);   // w ← w − η·(평균 기울기 + 정규화)
```
→ C++와 **한 글자도 거의 안 다르다.** 다른 건 `let`/`const`와 `===` 정도.

### MLP 역전파 (`mlp.js` fit 안쪽)
```cpp
// 이 층의 기울기 누적
for (int j = 0; j < delta.size(); j++) {
  gb[l][j] += delta[j];
  for (int i = 0; i < input.size(); i++) gW[l][j][i] += delta[j] * input[i];   // ∂J/∂W = δ·입력
}
// 아래층으로 δ 전달: δ_prev = (Wᵀ δ) ⊙ (1 − h²)
vector<double> prev(input.size(), 0);
for (int j = 0; j < delta.size(); j++)
  for (int i = 0; i < input.size(); i++) prev[i] += W[l][j][i] * delta[j];
for (int i = 0; i < input.size(); i++) prev[i] *= (1 - input[i] * input[i]);
delta = prev;
```
JS 코드도 같은 순서·같은 변수 이름이다. `mlp.js`를 열어 이 C++과 나란히 보면 된다.

## 5. 질문 대비
- **Q. 왜 수업에서 쓴 C++/파이썬이 아니라 JS인가?** 결과물이 "직접 플레이하고 AI와 대결하는 게임"이라 브라우저에서 설치 없이 바로 돌아가야 했다. JS는 안내서가 허용한 언어이고, 핵심 알고리즘(LCG, 경사하강법, 역전파)은 라이브러리 없이 반복문으로 직접 짜서 C++ 코드와 구조가 같다. 그래프는 파이썬(matplotlib)으로 그렸다.
- **Q. 라이브러리(TensorFlow 등)를 썼나?** 안 썼다. 행렬곱·softmax·역전파 모두 `for` 문으로 직접 구현했고, `gradient_check.js`로 역전파가 수치 미분과 같은지 확인했다.
