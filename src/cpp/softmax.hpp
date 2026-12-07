// softmax.hpp — 7강 로지스틱 회귀를 클래스 3개(가만히/점프/숙이기)로 확장한 소프트맥스 회귀
//
//   z_k = w_k · x + b_k,   p_k = e^{z_k} / Σ_j e^{z_j}          (클래스가 2개면 로지스틱 회귀와 같다)
//   비용  J = −(1/N) Σ log p_정답  + (λ/2)·Σ w²                (교차 엔트로피 + L2 정규화)
//   기울기 ∂J/∂w_k = (1/N) Σ (p_k − [정답 = k]) · x  + λ w_k
//   갱신  w ← w − η · 기울기   (전체 배치 경사하강법)
#pragma once
#include <algorithm>
#include <cmath>
#include <functional>
#include <vector>
using namespace std;

struct SoftmaxRegression {
    int D, K;
    vector<vector<double>> W;   // K × D
    vector<double> b;           // K

    SoftmaxRegression(int numFeatures, int numClasses = 3)
        : D(numFeatures), K(numClasses), W(numClasses, vector<double>(numFeatures, 0.0)), b(numClasses, 0.0) {}

    // 순전파: 클래스별 확률 p
    vector<double> forward(const vector<double>& x) const {
        vector<double> z(K);
        for (int k = 0; k < K; k++) {
            z[k] = b[k];
            for (int i = 0; i < D; i++) z[k] += W[k][i] * x[i];
        }
        double zMax = *max_element(z.begin(), z.end());   // 오버플로 방지: 모든 z에서 같은 값을 빼도 결과는 같다
        double sum = 0;
        for (int k = 0; k < K; k++) { z[k] = exp(z[k] - zMax); sum += z[k]; }
        for (int k = 0; k < K; k++) z[k] /= sum;
        return z;
    }

    // 전체 배치 경사하강법. 매 epoch이 끝나면 onEpoch(epoch)을 부른다 (비용 기록용).
    void fit(const vector<vector<double>>& X, const vector<int>& y,
             int epochs, double lr, double l2, function<void(int)> onEpoch = nullptr) {
        const int N = (int)X.size();
        for (int epoch = 0; epoch < epochs; epoch++) {
            vector<vector<double>> gW(K, vector<double>(D, 0.0));
            vector<double> gb(K, 0.0);
            for (int n = 0; n < N; n++) {
                vector<double> p = forward(X[n]);
                for (int k = 0; k < K; k++) {
                    double err = p[k] - (k == y[n] ? 1.0 : 0.0);   // softmax + 교차 엔트로피의 기울기
                    gb[k] += err;
                    for (int i = 0; i < D; i++) gW[k][i] += err * X[n][i];
                }
            }
            for (int k = 0; k < K; k++) {
                b[k] -= lr * gb[k] / N;
                for (int i = 0; i < D; i++) W[k][i] -= lr * (gW[k][i] / N + l2 * W[k][i]);
            }
            if (onEpoch) onEpoch(epoch);
        }
    }
};
