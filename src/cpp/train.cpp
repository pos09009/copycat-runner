// train.cpp — 내 플레이 기록으로 AI 모델을 학습한다 (7강, C++)
//
// 빌드: g++ -O2 -std=c++17 -o build/train src/cpp/train.cpp        (저장소 맨 위 폴더에서)
// 실행: ./build/train              최종 모델 3개 학습 → results/model_weights.json, results/train_loss.csv
//       ./build/train sweep        MLP 구조 실험(은닉층 1·2개 × 8·16·32·64 × 시드 3개) → results/mlp_sweep_weights.json
//       ./build/train gradcheck    역전파 기울기를 수치 미분과 비교
//
// 입력: data/generated/{base,timing}_{train,val}.csv  (node src/tools/export_dataset.js 로 만든다)
// 학습이 끝난 가중치는 JSON으로 저장하고, 게임(JS)이 그 가중치로 순전파만 해서 플레이한다.
#include <cstdio>
#include <fstream>
#include <iomanip>
#include <iostream>
#include <sstream>
#include <string>
#include <vector>
#include "mlp.hpp"
#include "softmax.hpp"
using namespace std;

struct Dataset {
    vector<vector<double>> X;
    vector<int> y;
};

// CSV 읽기: 첫 줄은 머리말, 이후 한 줄 = label, x0, x1, ...
Dataset loadCsv(const string& path) {
    ifstream f(path);
    if (!f) {
        cerr << "파일을 열 수 없음: " << path << "\n먼저 node src/tools/export_dataset.js 를 실행하세요.\n";
        exit(1);
    }
    Dataset d;
    string line;
    getline(f, line);   // 머리말
    while (getline(f, line)) {
        if (line.empty()) continue;
        stringstream ss(line);
        string cell;
        getline(ss, cell, ',');
        d.y.push_back(stoi(cell));
        vector<double> x;
        while (getline(ss, cell, ',')) x.push_back(stod(cell));
        d.X.push_back(x);
    }
    return d;
}

// 평균 교차 엔트로피 (정규화항 없이) — 학습·검증 비용을 같은 식으로 잰다
template <typename Model>
double crossEntropy(const Model& m, const Dataset& d) {
    double s = 0;
    for (size_t n = 0; n < d.X.size(); n++) s -= log(max(m.forward(d.X[n])[d.y[n]], 1e-12));
    return s / d.X.size();
}

// ── JSON 쓰기 (가중치 저장용) ──
string toJson(const vector<double>& v) {
    ostringstream o;
    o << setprecision(17) << "[";
    for (size_t i = 0; i < v.size(); i++) o << (i ? "," : "") << v[i];
    return o.str() + "]";
}
string toJson(const vector<vector<double>>& m) {
    string s = "[";
    for (size_t i = 0; i < m.size(); i++) s += (i ? "," : "") + toJson(m[i]);
    return s + "]";
}
string toJson(const SoftmaxRegression& m) {
    return "{\"type\":\"softmax\",\"D\":" + to_string(m.D) + ",\"K\":" + to_string(m.K) +
           ",\"W\":" + toJson(m.W) + ",\"b\":" + toJson(m.b) + "}";
}
string toJson(const MLP& m) {
    string s = "{\"type\":\"mlp\",\"sizes\":[";
    for (size_t i = 0; i < m.sizes.size(); i++) s += (i ? "," : "") + to_string(m.sizes[i]);
    s += "],\"W\":[";
    for (size_t l = 0; l < m.W.size(); l++) s += (l ? "," : "") + toJson(m.W[l]);
    s += "],\"b\":" + toJson(m.b) + "}";
    return s;
}

// MLP 학습 설정 (README·발표에 쓰는 값)
const int MLP_EPOCHS = 20;
const double MLP_LR = 0.05, MLP_MOMENTUM = 0.9, MLP_L2 = 1e-4;
const int MLP_BATCH = 64;

// ── 1) 최종 모델 3개 학습 ──
void trainFinal() {
    Dataset baseTrain = loadCsv("data/generated/base_train.csv"), baseVal = loadCsv("data/generated/base_val.csv");
    Dataset timTrain = loadCsv("data/generated/timing_train.csv"), timVal = loadCsv("data/generated/timing_val.csv");
    cout << "학습 " << baseTrain.X.size() << "프레임, 검증 " << baseVal.X.size() << "프레임\n";

    ofstream loss("results/train_loss.csv");
    loss << "model,epoch,train_loss,val_loss\n" << fixed << setprecision(5);
    vector<string> entries;

    // 소프트맥스 회귀 2개: 기본 특징 18개 / + 시간 구간 특징 26개
    struct Spec { string name, featureSet; Dataset *train, *val; };
    for (Spec s : {Spec{"softmax_base", "base", &baseTrain, &baseVal}, Spec{"softmax_timing", "timing", &timTrain, &timVal}}) {
        SoftmaxRegression m((int)s.train->X[0].size(), 3);
        const int EPOCHS = 600;
        m.fit(s.train->X, s.train->y, EPOCHS, 1.0, 1e-4, [&](int epoch) {
            if (epoch % 20 == 0 || epoch == EPOCHS - 1)
                loss << s.name << "," << epoch + 1 << "," << crossEntropy(m, *s.train) << "," << crossEntropy(m, *s.val) << "\n";
        });
        double vl = crossEntropy(m, *s.val);
        cout << "[" << s.name << "] 특징 " << m.D << "개, 600 epoch, 검증 비용 " << setprecision(4) << vl << "\n";
        entries.push_back("\"" + s.name + "\":{\"featureSet\":\"" + s.featureSet + "\",\"valLoss\":" + to_string(vl) + ",\"model\":" + toJson(m) + "}");
    }

    // MLP: 시간 구간 특징 없이 기본 특징만 → 은닉층이 "언제 누를지"를 스스로 배우는지 확인
    MLP mlp({(int)baseTrain.X[0].size(), 32, 32, 3}, 1);
    mlp.fit(baseTrain.X, baseTrain.y, MLP_EPOCHS, MLP_LR, MLP_MOMENTUM, MLP_BATCH, MLP_L2, 1, [&](int epoch) {
        loss << "mlp," << epoch + 1 << "," << crossEntropy(mlp, baseTrain) << "," << crossEntropy(mlp, baseVal) << "\n";
    });
    double vl = crossEntropy(mlp, baseVal);
    cout << "[mlp] 18→32→32→3, " << MLP_EPOCHS << " epoch, 검증 비용 " << setprecision(4) << vl << "\n";
    entries.push_back("\"mlp\":{\"featureSet\":\"base\",\"valLoss\":" + to_string(vl) + ",\"model\":" + toJson(mlp) + "}");

    ofstream out("results/model_weights.json");
    out << "{";
    for (size_t i = 0; i < entries.size(); i++) out << (i ? ",\n" : "\n") << entries[i];
    out << "\n}\n";
    cout << "저장: results/model_weights.json, results/train_loss.csv\n";
}

// ── 2) MLP 구조 실험 ──
void trainSweep() {
    Dataset train = loadCsv("data/generated/base_train.csv"), val = loadCsv("data/generated/base_val.csv");
    const int D = (int)train.X[0].size();
    vector<string> entries;
    for (int layers : {1, 2}) {
        for (int hidden : {8, 16, 32, 64}) {
            for (int seed : {1, 2, 3}) {
                vector<int> sizes = {D};
                for (int l = 0; l < layers; l++) sizes.push_back(hidden);
                sizes.push_back(3);
                MLP m(sizes, seed);
                m.fit(train.X, train.y, MLP_EPOCHS, MLP_LR, MLP_MOMENTUM, MLP_BATCH, MLP_L2, seed);
                double vl = crossEntropy(m, val);
                cout << "은닉층 " << layers << "개 × " << setw(2) << hidden << ", 시드 " << seed << ": 검증 비용 " << setprecision(4) << vl << "\n";
                entries.push_back("{\"layers\":" + to_string(layers) + ",\"hidden\":" + to_string(hidden) + ",\"seed\":" + to_string(seed) +
                                  ",\"valLoss\":" + to_string(vl) + ",\"model\":" + toJson(m) + "}");
            }
        }
    }
    ofstream out("results/mlp_sweep_weights.json");
    out << "[";
    for (size_t i = 0; i < entries.size(); i++) out << (i ? ",\n" : "\n") << entries[i];
    out << "\n]\n";
    cout << "저장: results/mlp_sweep_weights.json (검증 맵 평가는 node src/tools/mlp_sweep.js)\n";
}

// ── 3) 역전파 검증: 수치 미분과 비교 ──
// 가중치 w를 ±ε 바꿔 본 비용 차이 (J(w+ε) − J(w−ε)) / 2ε 와 역전파로 구한 ∂J/∂w 가 같아야 한다.
int gradCheck() {
    SeededRandom rng(42);
    vector<double> x(5);
    for (double& v : x) v = rng.uniform();
    const int label = 2;
    MLP m({5, 4, 3, 3}, 7);
    auto J = [&](const MLP& model) { return -log(model.forward(x)[label]); };

    vector<vector<vector<double>>> gW;
    vector<vector<double>> gb;
    for (int l = 0; l < m.numLayers(); l++) {
        gW.push_back(vector<vector<double>>(m.W[l].size(), vector<double>(m.W[l][0].size(), 0.0)));
        gb.push_back(vector<double>(m.b[l].size(), 0.0));
    }
    m.backprop(x, label, gW, gb);

    const double EPS = 1e-5;
    double maxRel = 0;
    int count = 0;
    for (int l = 0; l < m.numLayers(); l++) {
        for (size_t j = 0; j < m.W[l].size(); j++) {
            for (size_t i = 0; i < m.W[l][j].size(); i++) {
                MLP plus = m, minus = m;
                plus.W[l][j][i] += EPS;
                minus.W[l][j][i] -= EPS;
                double numeric = (J(plus) - J(minus)) / (2 * EPS);
                double rel = fabs(gW[l][j][i] - numeric) / max(1e-8, fabs(gW[l][j][i]) + fabs(numeric));
                maxRel = max(maxRel, rel);
                count++;
            }
        }
    }
    cout << "가중치 " << count << "개 비교: 역전파 vs 수치 미분 최대 상대 오차 " << scientific << setprecision(2) << maxRel << "\n";
    cout << (maxRel < 1e-5 ? "통과: 역전파 기울기가 수치 미분과 일치\n" : "실패: 역전파 확인 필요\n");
    return maxRel < 1e-5 ? 0 : 1;
}

int main(int argc, char** argv) {
    string mode = argc > 1 ? argv[1] : "train";
    if (mode == "gradcheck") return gradCheck();
    if (mode == "sweep") { trainSweep(); return 0; }
    trainFinal();
    return 0;
}
