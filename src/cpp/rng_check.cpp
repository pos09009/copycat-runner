// rng_check.cpp — 5강 난수 분포를 이론값과 비교한다 (C++)
//
// 빌드: g++ -O2 -std=c++17 -o build/rng_check src/cpp/rng_check.cpp     (저장소 맨 위 폴더에서)
// 실행: ./build/rng_check
// 출력: results/rng_check_summary.txt, results/rng_exponential_hist.csv, results/rng_type_ratio_by_n.csv
//       results/rng_sequence_cpp.csv  (처음 1000개 난수: JS 게임의 rng.js와 같은지 비교용)
//
// 검증 항목
//   1) 지수분포  : 표본 평균·분산 vs 이론 1/α, 1/α²  + 히스토그램 vs 이론 pdf α e^(−αt)
//   2) 가우시안  : 표본 평균·분산 vs 설정한 μ, σ²
//   3) cdf 샘플링: 시행 횟수 N별 종류 비율 오차 (N이 커질수록 0에 가까워져야 함 → 큰 수의 법칙)
#include <cmath>
#include <cstdio>
#include <fstream>
#include <iostream>
#include <sstream>
#include <string>
#include <vector>
#include "rng.hpp"
using namespace std;

// 게임 설정값 (src/js/game.js CONFIG와 같은 값)
const double ALPHA = 0.6;                         // 시작 장애물 빈도 α0 [회/s]
const double CACTUS_H_MEAN = 42, CACTUS_H_STD = 6;  // 선인장 높이 N(42, 6²)
const vector<double> TYPE_PDF = {0.5, 0.3, 0.2};  // 선인장 : 넓은 선인장 : 기둥
const uint32_t SEED = 2026;
const int N = 100000;

ostringstream summary;
void log(const string& s) { cout << s << "\n"; summary << s << "\n"; }

string fmt(const char* f, double a) { char buf[64]; snprintf(buf, sizeof buf, f, a); return buf; }
string pct(double measured, double theory) { return fmt("%.3f%%", 100 * fabs(measured - theory) / theory); }

void meanVar(const vector<double>& xs, double& mean, double& var) {
    mean = 0;
    for (double x : xs) mean += x;
    mean /= xs.size();
    var = 0;
    for (double x : xs) var += (x - mean) * (x - mean);
    var /= xs.size();
}

int main() {
    SeededRandom rng(SEED);

    // ── 1) 지수분포 ──
    vector<double> expSamples(N);
    for (double& t : expSamples) t = rng.exponential(ALPHA);
    double m, v;
    meanVar(expSamples, m, v);
    log("[1] 지수분포 (α=0.6, N=100000)");
    log("    평균  측정 " + fmt("%.4f", m) + "  이론 " + fmt("%.4f", 1 / ALPHA) + "  오차 " + pct(m, 1 / ALPHA));
    log("    분산  측정 " + fmt("%.4f", v) + "  이론 " + fmt("%.4f", 1 / (ALPHA * ALPHA)) + "  오차 " + pct(v, 1 / (ALPHA * ALPHA)));

    const double BIN = 0.1;
    const int BINS = 50;
    vector<int> counts(BINS, 0);
    for (double t : expSamples) { int i = (int)floor(t / BIN); if (i < BINS) counts[i]++; }
    ofstream hist("results/rng_exponential_hist.csv");
    hist << "t_center,measured_density,theory_density\n";
    for (int i = 0; i < BINS; i++) {
        double t = (i + 0.5) * BIN;
        hist << fmt("%.2f", t) << "," << fmt("%.5f", counts[i] / (N * BIN)) << "," << fmt("%.5f", ALPHA * exp(-ALPHA * t)) << "\n";
    }

    // ── 2) 가우시안 (선인장 높이) ──
    vector<double> g(N);
    for (double& x : g) x = rng.gaussian(CACTUS_H_MEAN, CACTUS_H_STD);
    meanVar(g, m, v);
    log("[2] 가우시안 N(42, 6²), N=100000");
    log("    평균  측정 " + fmt("%.4f", m) + "  이론 42  오차 " + pct(m, CACTUS_H_MEAN));
    log("    분산  측정 " + fmt("%.4f", v) + "  이론 36  오차 " + pct(v, CACTUS_H_STD * CACTUS_H_STD));

    // ── 3) cdf 샘플링: N별 비율 오차 ──
    ofstream ratio("results/rng_type_ratio_by_n.csv");
    ratio << "n,cactus_ratio,wide_ratio,bar_ratio,max_abs_error\n";
    log("[3] 장애물 종류 cdf 샘플링 (설정 pdf 0.5 : 0.3 : 0.2)");
    for (int n : {100, 1000, 10000, 100000}) {
        SeededRandom r(SEED + n);
        vector<int> hits(TYPE_PDF.size(), 0);
        for (int i = 0; i < n; i++) hits[r.discrete(TYPE_PDF)]++;
        double maxErr = 0;
        string line = "    N=" + to_string(n) + string(7 - to_string(n).size(), ' ') + "비율 ";
        ratio << n;
        for (size_t k = 0; k < hits.size(); k++) {
            double p = (double)hits[k] / n;
            maxErr = max(maxErr, fabs(p - TYPE_PDF[k]));
            line += (k ? " : " : "") + fmt("%.4f", p);
            ratio << "," << fmt("%.5f", p);
        }
        ratio << "," << fmt("%.5f", maxErr) << "\n";
        log(line + "  최대 오차 " + fmt("%.4f", maxErr));
    }

    // ── JS 게임과 같은 수열인지 비교용 (node src/tools/game_gap_check.js 가 읽는다) ──
    SeededRandom a(SEED), b(SEED), c(SEED), d(SEED);
    ofstream seq("results/rng_sequence_cpp.csv");
    seq << "i,uint32,exponential,gaussian,discrete\n";
    for (int i = 0; i < 1000; i++) {
        char buf[200];
        snprintf(buf, sizeof buf, "%d,%u,%.17g,%.17g,%d\n", i, a.nextUint32(), b.exponential(ALPHA),
                 c.gaussian(CACTUS_H_MEAN, CACTUS_H_STD), d.discrete(TYPE_PDF));
        seq << buf;
    }

    ofstream("results/rng_check_summary.txt") << summary.str();
    cout << "\n결과 저장: results/rng_check_summary.txt, rng_exponential_hist.csv, rng_type_ratio_by_n.csv, rng_sequence_cpp.csv\n";
    return 0;
}
