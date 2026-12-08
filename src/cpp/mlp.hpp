// mlp.hpp — 7강 MLP: 은닉층 + 역전파 (직접 구현)
//
// 구조: 입력 x → [은닉층 h = tanh(W x + b)] × L → 출력 z = W h + b → softmax → p
// 비용: J = −log p_정답 (소프트맥스 회귀와 같은 교차 엔트로피)
// 역전파 (연쇄 법칙, 출력 쪽부터 거꾸로):
//   출력층 δ = p − onehot(y)
//   ∂J/∂W = δ · (그 층의 입력)ᵀ,   ∂J/∂b = δ
//   아래층 δ = (Wᵀ δ) ⊙ (1 − h²)            (tanh의 미분 = 1 − tanh²)
// 갱신: 미니배치 경사하강법 + 모멘텀   v ← μ v − η (기울기 + λ W),   W ← W + v
#pragma once
#include <algorithm>
#include <cmath>
#include <functional>
#include <vector>
#include "rng.hpp"
using namespace std;

struct MLP {
    vector<int> sizes;                      // [입력 D, 은닉1, ..., 출력 K]
    vector<vector<vector<double>>> W;       // W[l][j][i]: l층, 출력 j ← 입력 i
    vector<vector<double>> b;               // b[l][j]

    MLP(const vector<int>& layerSizes, uint32_t seed) : sizes(layerSizes) {
        SeededRandom rng(seed);
        for (size_t l = 0; l + 1 < sizes.size(); l++) {
            int nIn = sizes[l], nOut = sizes[l + 1];
            double std = sqrt(1.0 / nIn);   // Xavier 초기화: 층을 지나도 값의 크기가 비슷하게
            W.push_back(vector<vector<double>>(nOut, vector<double>(nIn)));
            for (int j = 0; j < nOut; j++)
                for (int i = 0; i < nIn; i++) W[l][j][i] = rng.gaussian(0.0, std);   // 0으로 시작하면 노드가 모두 똑같이 학습됨
            b.push_back(vector<double>(nOut, 0.0));
        }
    }

    int numLayers() const { return (int)W.size(); }

    // 순전파: 층별 출력을 모두 돌려준다. acts[0] = x, acts[마지막] = softmax 확률
    vector<vector<double>> forwardAll(const vector<double>& x) const {
        vector<vector<double>> acts = {x};
        const int L = numLayers();
        for (int l = 0; l < L; l++) {
            const vector<double>& input = acts[l];
            vector<double> a(W[l].size());
            for (size_t j = 0; j < a.size(); j++) {
                a[j] = b[l][j];
                for (size_t i = 0; i < input.size(); i++) a[j] += W[l][j][i] * input[i];
            }
            if (l < L - 1) {
                for (double& v : a) v = tanh(v);          // 은닉층: 비선형 tanh
            } else {
                double m = *max_element(a.begin(), a.end());
                double sum = 0;
                for (double& v : a) { v = exp(v - m); sum += v; }
                for (double& v : a) v /= sum;             // 출력층: softmax
            }
            acts.push_back(a);
        }
        return acts;
    }

    vector<double> forward(const vector<double>& x) const { return forwardAll(x).back(); }

    // 데이터 하나에 대한 기울기를 gW, gb에 더한다 (역전파)
    void backprop(const vector<double>& x, int label,
                  vector<vector<vector<double>>>& gW, vector<vector<double>>& gb) const {
        vector<vector<double>> acts = forwardAll(x);
        const int L = numLayers();
        // 출력층 δ = p − onehot(정답)
        vector<double> delta = acts[L];
        delta[label] -= 1.0;
        for (int l = L - 1; l >= 0; l--) {
            const vector<double>& input = acts[l];
            for (size_t j = 0; j < delta.size(); j++) {
                gb[l][j] += delta[j];
                for (size_t i = 0; i < input.size(); i++) gW[l][j][i] += delta[j] * input[i];
            }
            if (l > 0) {
                // 아래층으로 전달: δ_prev = (Wᵀ δ) ⊙ (1 − h²)
                vector<double> prev(input.size(), 0.0);
                for (size_t j = 0; j < delta.size(); j++)
                    for (size_t i = 0; i < input.size(); i++) prev[i] += W[l][j][i] * delta[j];
                for (size_t i = 0; i < input.size(); i++) prev[i] *= (1.0 - input[i] * input[i]);
                delta = prev;
            }
        }
    }

    // 미니배치 경사하강법 + 모멘텀
    void fit(const vector<vector<double>>& X, const vector<int>& y, int epochs, double lr, double momentum,
             int batchSize, double l2, uint32_t shuffleSeed, function<void(int)> onEpoch = nullptr) {
        SeededRandom rng(shuffleSeed);
        const int L = numLayers();
        auto zerosW = [&]() {
            vector<vector<vector<double>>> g;
            for (int l = 0; l < L; l++) g.push_back(vector<vector<double>>(W[l].size(), vector<double>(W[l][0].size(), 0.0)));
            return g;
        };
        auto zerosB = [&]() {
            vector<vector<double>> g;
            for (int l = 0; l < L; l++) g.push_back(vector<double>(b[l].size(), 0.0));
            return g;
        };
        vector<vector<vector<double>>> vW = zerosW();
        vector<vector<double>> vb = zerosB();
        vector<int> order(X.size());
        for (size_t i = 0; i < order.size(); i++) order[i] = (int)i;

        for (int epoch = 0; epoch < epochs; epoch++) {
            // 매 epoch 데이터 순서를 섞는다 (Fisher-Yates, 시드 고정 → 결과 재현 가능)
            for (int i = (int)order.size() - 1; i > 0; i--) {
                int j = (int)(rng.uniform() * (i + 1));
                swap(order[i], order[j]);
            }
            for (size_t start = 0; start < order.size(); start += batchSize) {
                size_t end = min(order.size(), start + batchSize);
                vector<vector<vector<double>>> gW = zerosW();
                vector<vector<double>> gb = zerosB();
                for (size_t t = start; t < end; t++) backprop(X[order[t]], y[order[t]], gW, gb);
                double m = (double)(end - start);
                for (int l = 0; l < L; l++) {
                    for (size_t j = 0; j < W[l].size(); j++) {
                        for (size_t i = 0; i < W[l][j].size(); i++) {
                            vW[l][j][i] = momentum * vW[l][j][i] - lr * (gW[l][j][i] / m + l2 * W[l][j][i]);
                            W[l][j][i] += vW[l][j][i];
                        }
                        vb[l][j] = momentum * vb[l][j] - lr * gb[l][j] / m;
                        b[l][j] += vb[l][j];
                    }
                }
            }
            if (onEpoch) onEpoch(epoch);
        }
    }
};
