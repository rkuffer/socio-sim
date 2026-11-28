"""
Step 0 — aggregate toy model of a "commons-friendly" tax policy.

One representative adult, quarterly time step. Three sectors (households,
State, commons) plus a social-capital stock. Monetary values in EUR per adult
per quarter, time in hours per adult per quarter.

Every equation is tagged with its epistemic status:
  [ACC]  accounting identity — true by construction
  [CAL]  could be calibrated on real data, value here is a placeholder
  [HYP]  behavioural hypothesis — the player's belief, not a measurement

Known simplifications: balanced State budget (no debt), no household saving,
no firms sector (all output is household income), leisure is not valued in
the extended indicator, no heterogeneity (so no distributive effects yet).

Usage:  python3 commons_sim.py [output.png]
"""
from __future__ import annotations

import sys
from dataclasses import dataclass, replace

import numpy as np


@dataclass(frozen=True)
class Params:
    # --- economy [CAL] ---
    wage: float = 30.0            # output per hour worked (EUR/h)
    work_hours_0: float = 400.0   # baseline work hours per quarter
    tax_rate: float = 0.45        # statutory rate on income
    compliance_0: float = 0.95    # share of due tax actually paid at S = 1
    gift_rate_0: float = 0.002    # in-kind gifts to commons, share of income

    # --- commons [CAL] ---
    contrib_hours_0: float = 6.0  # baseline volunteer hours per quarter
    hour_value: float = 15.0      # reference value of a contributed hour (EUR)
    depreciation: float = 0.03    # commons stock decay per quarter
    service_rate: float = 0.05    # services yielded per EUR of stock, per quarter

    # --- policy (the player's levers) ---
    credit_rate: float = 0.0      # tax credit as a share of contributed value
    policy_start: int = 8         # quarter at which the credit kicks in

    # --- behaviour [HYP] ---
    incentive_response: float = 3.0   # eta: extra hours per unit of relative reward
    crowding_out: float = 0.6         # eps: erosion of intrinsic motivation by the credit
    extrinsic_cohesion: float = 0.6   # chi: cohesion yield of a paid hour vs a free one
    from_work_share: float = 0.3      # phi: share of extra hours taken from work
    gift_response: float = 1.5        # response of in-kind gifts to the credit
    cohesion_elasticity: float = 0.5  # theta: social capital vs effective hours
    motivation_elasticity: float = 0.5  # gamma: intrinsic motivation vs social capital
    compliance_elasticity: float = 0.1  # mu: tax compliance vs social capital
    tau_motivation: float = 12.0      # quarters for motivation to adjust
    tau_cohesion: float = 20.0        # quarters for social capital to adjust


def simulate(p: Params, quarters: int = 120) -> dict[str, np.ndarray]:
    """Run the model and return every series, one value per quarter."""
    names = ("credit hours_intrinsic hours_extrinsic hours_contrib hours_work "
             "output tax credit_paid gifts public_services consumption "
             "commons_stock commons_services social_capital motivation "
             "extended_income deadweight").split()
    out = {n: np.zeros(quarters) for n in names}

    # Stocks, initialised at the no-policy steady state.
    gifts_0 = p.gift_rate_0 * p.wage * p.work_hours_0
    commons = (p.hour_value * p.contrib_hours_0 + gifts_0) / p.depreciation
    social = 1.0       # social capital index
    motivation = 1.0   # intrinsic motivation index

    net_wage = p.wage * (1 - p.tax_rate)

    for t in range(quarters):
        b = p.credit_rate if t >= p.policy_start else 0.0

        # --- behaviour ---
        h_intr = p.contrib_hours_0 * motivation                                   # [HYP]
        h_extr = p.incentive_response * p.contrib_hours_0 * b * p.hour_value / net_wage  # [HYP]
        h_c = h_intr + h_extr
        h_w = p.work_hours_0 - p.from_work_share * (h_c - p.contrib_hours_0)      # [HYP]

        # --- money flows ---
        y = p.wage * h_w                                                          # [CAL]
        compliance = min(1.0, p.compliance_0 * social ** p.compliance_elasticity)  # [HYP]
        tax = p.tax_rate * compliance * y                                         # [ACC]
        gifts = p.gift_rate_0 * y * (1 + p.gift_response * b)                     # [HYP]
        credit_paid = b * (p.hour_value * h_c + gifts)                            # [ACC]
        public = tax - credit_paid                 # balanced budget              # [ACC]
        consumption = y - tax + credit_paid - gifts  # no saving                  # [ACC]

        # Accounting check: every euro produced is used exactly once.
        assert abs(y - (consumption + gifts + public)) < 1e-6, "flows do not balance"

        services = p.service_rate * commons                                       # [CAL]

        for name, value in (
            ("credit", b), ("hours_intrinsic", h_intr), ("hours_extrinsic", h_extr),
            ("hours_contrib", h_c), ("hours_work", h_w), ("output", y), ("tax", tax),
            ("credit_paid", credit_paid), ("gifts", gifts), ("public_services", public),
            ("consumption", consumption), ("commons_stock", commons),
            ("commons_services", services), ("social_capital", social),
            ("motivation", motivation),
            ("extended_income", consumption + public + services),
            # Share of the credit paid for hours that would have been given anyway.
            ("deadweight", h_intr / h_c if b > 0 else 0.0),
        ):
            out[name][t] = value

        # --- stock updates (Euler, dt = 1 quarter) ---
        commons += p.hour_value * h_c + gifts - p.depreciation * commons          # [ACC]
        effective_hours = h_intr + p.extrinsic_cohesion * h_extr                  # [HYP]
        social_target = (effective_hours / p.contrib_hours_0) ** p.cohesion_elasticity  # [HYP]
        motivation_target = (social ** p.motivation_elasticity
                             * max(0.0, 1 - p.crowding_out * b))                  # [HYP]
        # All stocks move from the same start-of-quarter state (simultaneous Euler).
        social += (social_target - social) / p.tau_cohesion
        motivation += (motivation_target - motivation) / p.tau_motivation

    return out


SCENARIOS = {
    "Sans politique": Params(),
    "Crédit 50 %, éviction faible": Params(credit_rate=0.5, crowding_out=0.2,
                                           extrinsic_cohesion=0.8),
    "Crédit 50 %, éviction forte": Params(credit_rate=0.5, crowding_out=1.4,
                                          extrinsic_cohesion=0.2),
}


def sweep(base: Params, n: int = 41, quarters: int = 120):
    """Final social capital over a grid of the two shakiest hypotheses."""
    eps = np.linspace(0.0, 2.0, n)
    chi = np.linspace(0.0, 1.0, n)
    grid = np.empty((n, n))
    for i, c in enumerate(chi):
        for j, e in enumerate(eps):
            run = simulate(replace(base, crowding_out=e, extrinsic_cohesion=c), quarters)
            grid[i, j] = run["social_capital"][-1]
    return eps, chi, grid


def plot(path: str) -> None:
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    from matplotlib.colors import LinearSegmentedColormap, TwoSlopeNorm

    ink, muted, grid_c = "#191919", "#666666", "#e6e6e6"
    colors = ["#666666", "#257de0", "#f47230"]
    plt.rcParams.update({
        "font.size": 10, "axes.edgecolor": grid_c, "axes.labelcolor": muted,
        "xtick.color": muted, "ytick.color": muted, "text.color": ink,
        "axes.spines.top": False, "axes.spines.right": False,
        "axes.grid": True, "grid.color": grid_c, "grid.linewidth": 0.6,
        "axes.titlesize": 11, "axes.titleweight": "bold", "axes.titlelocation": "left",
    })

    runs = {name: simulate(p) for name, p in SCENARIOS.items()}
    years = np.arange(120) / 4

    panels = [
        ("hours_contrib", "Heures données au commun", "h / adulte / trimestre"),
        ("social_capital", "Capital social", "indice, 1 = départ"),
        ("public_services", "Services publics financés", "€ / adulte / trimestre"),
        ("extended_income", "Revenu élargi (conso + public + commun)", "€ / adulte / trimestre"),
        ("commons_stock", "Stock du commun", "€ / adulte"),
    ]
    fig, axes = plt.subplots(2, 3, figsize=(15, 8.2))
    for ax, (key, title, unit) in zip(axes.flat, panels):
        for (name, run), color in zip(runs.items(), colors):
            ax.plot(years, run[key], color=color, linewidth=2, label=name,
                    linestyle="--" if color == "#666666" else "-")
        ax.axvline(2, color=muted, linewidth=0.8, linestyle=":")
        ax.set_title(title)
        ax.set_ylabel(unit)
        ax.set_xlabel("années")
    axes[0, 0].annotate("début du crédit", xy=(2, axes[0, 0].get_ylim()[1]),
                        xytext=(4, -4), textcoords="offset points",
                        va="top", fontsize=8, color=muted)

    # Sensitivity map: where does the policy backfire on cohesion?
    ax = axes[1, 2]
    eps, chi, grid = sweep(Params(credit_rate=0.5))
    cmap = LinearSegmentedColormap.from_list("div", ["#f47230", "#ececec", "#257de0"])
    span = max(grid.max() - 1, 1 - grid.min())
    mesh = ax.pcolormesh(eps, chi, grid, cmap=cmap, shading="auto",
                         norm=TwoSlopeNorm(1.0, 1 - span, 1 + span))
    ax.contour(eps, chi, grid, levels=[1.0], colors=[ink], linewidths=1.5)
    for name, p, color in [(n, p, c) for (n, p), c in zip(SCENARIOS.items(), colors)][1:]:
        ax.plot(p.crowding_out, p.extrinsic_cohesion, "o", markersize=9,
                markerfacecolor=color, markeredgecolor="white", markeredgewidth=2)
    ax.grid(False)
    ax.set_title("Capital social après 30 ans (crédit 50 %)")
    ax.set_xlabel("éviction de la motivation intrinsèque (ε)")
    ax.set_ylabel("cohésion produite par une heure incitée (χ)")
    ax.text(0.03, 0.95, "renforce", transform=ax.transAxes, va="top", fontsize=9)
    ax.text(0.97, 0.05, "abîme", transform=ax.transAxes, ha="right", fontsize=9)
    fig.colorbar(mesh, ax=ax, label="indice, 1 = départ")

    handles, labels = axes[0, 0].get_legend_handles_labels()
    fig.legend(handles, labels, loc="upper center", ncol=3, frameon=False,
               bbox_to_anchor=(0.5, 0.955))
    fig.suptitle("Bonification fiscale des contributions aux communs — modèle jouet",
                 fontsize=14, fontweight="bold", x=0.5, y=0.995)
    fig.tight_layout(rect=(0, 0, 1, 0.93))
    fig.savefig(path, dpi=140, facecolor="white")


def report() -> None:
    cols = ["hours_contrib", "social_capital", "public_services",
            "extended_income", "deadweight"]
    print(f"{'after 30 years':32s}" + "".join(f"{c:>18s}" for c in cols))
    for name, p in SCENARIOS.items():
        run = simulate(p)
        print(f"{name:32s}" + "".join(f"{run[c][-1]:18.2f}" for c in cols))


if __name__ == "__main__":
    report()
    plot(sys.argv[1] if len(sys.argv) > 1 else "commons_sim.png")
