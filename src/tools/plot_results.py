"""
plot_results.py — results/ 의 CSV를 그래프(PNG)로 그린다.

실행: python src/tools/plot_results.py      (필요: pip install matplotlib)
먼저 node 스크립트들(rng_check.js, train_models.js, evaluate.js)을 실행해 CSV를 만들어 둔다.
그래프 글자는 어느 컴퓨터에서나 깨지지 않도록 영어로 쓴다.
"""
import csv
import os

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt

RESULTS = os.path.join(os.path.dirname(__file__), "..", "..", "results")
LABELS = {
    "random": "Random AI",
    "softmax_base": "Softmax\n(base features)",
    "softmax_timing": "Softmax\n(+timing bins)",
    "mlp": "MLP",
}


def read_csv(name):
    path = os.path.join(RESULTS, name)
    if not os.path.exists(path):
        return None
    with open(path, newline="", encoding="utf-8") as f:
        return list(csv.DictReader(f))


def save(fig, name):
    fig.tight_layout()
    fig.savefig(os.path.join(RESULTS, name), dpi=150)
    plt.close(fig)
    print("saved", name)


def plot_model_comparison():
    rows = read_csv("model_comparison.csv")
    if not rows:
        return
    names = [LABELS.get(r["model"], "Me (human,\nmy own maps)" if r["model"] == "me" else r["model"]) for r in rows]
    means = [float(r["mean_s"]) for r in rows]
    cis = [float(r["ci95_s"]) for r in rows]
    colors = ["#9aa0a8" if r["model"] == "random" else "#e07a5f" if r["model"] == "me" else "#2f6fdf" for r in rows]
    fig, ax = plt.subplots(figsize=(7, 4))
    bars = ax.bar(names, means, yerr=cis, capsize=5, color=colors)
    for b, m, c in zip(bars, means, cis):
        ax.text(b.get_x() + b.get_width() / 2, m + c + 0.3, f"{m:.1f}s", ha="center", va="bottom")
    ax.set_ylabel("Mean survival time [s]")
    ax.set_ylim(0, max(m + c for m, c in zip(means, cis)) * 1.15)
    ax.set_title("Survival on 100 unseen test maps (error bar: 95% CI)")
    save(fig, "model_survival_bar.png")


def plot_train_loss():
    rows = read_csv("train_loss.csv")
    if not rows:
        return
    fig, ax = plt.subplots(figsize=(7, 4))
    for model in dict.fromkeys(r["model"] for r in rows):
        rs = [r for r in rows if r["model"] == model]
        ep = [int(r["epoch"]) for r in rs]
        label = LABELS.get(model, model).replace("\n", " ")
        line, = ax.plot(ep, [float(r["train_loss"]) for r in rs], label=f"{label} train")
        ax.plot(ep, [float(r["val_loss"]) for r in rs], "--", color=line.get_color(), label=f"{label} validation")
    ax.set_xlabel("Epoch")
    ax.set_ylabel("Cross-entropy loss")
    ax.set_yscale("log")
    ax.set_title("Training curve (gradient descent)")
    ax.legend(fontsize=8)
    save(fig, "train_loss_curve.png")


def plot_tau():
    rows = read_csv("tau_selection.csv")
    if not rows:
        return
    fig, ax = plt.subplots(figsize=(7, 4))
    for model in dict.fromkeys(r["model"] for r in rows):
        rs = [r for r in rows if r["model"] == model]
        ax.plot([float(r["tau"]) for r in rs], [float(r["validation_mean_survival_s"]) for r in rs], "o-",
                label=LABELS.get(model, model).replace("\n", " "))
    ax.set_xscale("log")
    ax.set_xlabel("Press threshold tau (probability)")
    ax.set_ylabel("Mean survival on validation maps [s]")
    ax.set_title("Choosing the press threshold")
    ax.legend()
    save(fig, "tau_selection.png")


def plot_rng():
    rows = read_csv("rng_exponential_hist.csv")
    if rows:
        t = [float(r["t_center"]) for r in rows]
        fig, ax = plt.subplots(figsize=(7, 4))
        ax.bar(t, [float(r["measured_density"]) for r in rows], width=0.1, alpha=0.6, label="Measured (N=100,000)")
        ax.plot(t, [float(r["theory_density"]) for r in rows], "r-", label="Theory  a*exp(-a*t)")
        ax.set_xlabel("Gap t [s]")
        ax.set_ylabel("Probability density")
        ax.set_title("Exponential obstacle gaps: measured vs theory")
        ax.legend()
        save(fig, "rng_exponential_hist.png")
    rows = read_csv("rng_gap_by_time.csv")
    if rows:
        t = [float(r["time_bin_start_s"]) + 5 for r in rows]
        fig, ax = plt.subplots(figsize=(7, 4))
        ax.plot(t, [float(r["measured_mean_gap_s"]) for r in rows], "o", label="Measured")
        ax.plot(t, [float(r["theory_mean_gap_s"]) for r in rows], "-", label="Theory  minGap + 1/alpha(t)")
        ax.set_xlabel("Game time [s]")
        ax.set_ylabel("Mean gap between obstacles [s]")
        ax.set_title("Obstacles get denser over time")
        ax.legend()
        save(fig, "rng_gap_by_time.png")


if __name__ == "__main__":
    plot_model_comparison()
    plot_train_loss()
    plot_tau()
    plot_rng()
