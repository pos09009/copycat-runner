// rng.hpp — 5강 Random processing: 시드 난수 생성기와 샘플링 (C++)
//
// 강의에서는 srand(seed)/rand()와 <random>의 분포 객체를 썼다.
// 여기서는 그 원리를 직접 구현한다. 브라우저 게임(src/js/rng.js)도 "같은 식"을 쓰므로
// 같은 시드면 C++과 JS가 똑같은 수열을 만든다 (rng_check.cpp → rng_cross_check.js 로 확인).
#pragma once
#include <cmath>
#include <cstdint>
#include <vector>

class SeededRandom {
public:
    explicit SeededRandom(uint32_t seed = 1) : state(seed) {}

    // 선형 합동 생성기(LCG): x_{n+1} = (A·x_n + C) mod 2^32
    // uint32_t는 2^32를 넘으면 자동으로 잘리므로 mod 2^32가 저절로 된다.
    uint32_t nextUint32() {
        state = A * state + C;
        return state;
    }

    // [0, 1) 균등분포
    double uniform() { return nextUint32() / 4294967296.0; }

    // 지수분포 — 역변환 샘플링: F(t) = 1 − e^(−a t)  →  t = −ln(1 − u) / a
    //   E[T] = 1/a, Var[T] = 1/a²
    double exponential(double rate) {
        double u = uniform();              // 0 <= u < 1 → 1 − u > 0 이라 log가 안전
        return -std::log(1.0 - u) / rate;
    }

    // 가우시안 N(mean, std²) — Box-Muller: z = sqrt(−2 ln u1) · cos(2π u2)
    double gaussian(double mean = 0.0, double std = 1.0) {
        double u1 = 1.0 - uniform();       // (0, 1] : log(0) 방지
        double u2 = uniform();
        double z = std::sqrt(-2.0 * std::log(u1)) * std::cos(2.0 * PI * u2);
        return mean + std * z;
    }

    // 이산분포 — pdf를 누적해 cdf를 만들고 u가 처음으로 cdf보다 작아지는 칸 (강의 테트리스 예제)
    int discrete(const std::vector<double>& pdf) {
        double total = 0;
        for (double p : pdf) total += p;
        double u = uniform() * total;
        double cdf = 0;
        for (size_t i = 0; i < pdf.size(); i++) {
            cdf += pdf[i];
            if (u < cdf) return (int)i;
        }
        return (int)pdf.size() - 1;        // 부동소수 오차 대비
    }

private:
    static constexpr double PI = 3.14159265358979323846;   // M_PI는 Visual Studio에 없어서 직접 정의
    static const uint32_t A = 1664525u;     // Numerical Recipes 상수
    static const uint32_t C = 1013904223u;
    uint32_t state;
};
