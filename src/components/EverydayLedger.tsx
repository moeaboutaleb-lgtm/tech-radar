"use client";

import { useState } from "react";
import { EVERYDAY_SAMPLE, everydayTotal } from "@/lib/everyday";
import { formatMoney } from "@/lib/money";

const FILTERS = ["All", "Dining & coffee", "EV & transit", "Books & gear", "Groceries", "Home & utilities"];

export function EverydayLedger() {
  const [category, setCategory] = useState("All");
  const total = everydayTotal();
  const entries = EVERYDAY_SAMPLE.entries.filter(
    (entry) => category === "All" || entry.category === category,
  );
  const largest = Math.max(...EVERYDAY_SAMPLE.categories.map((row) => row.cents));

  return (
    <section id="everyday" className="band">
      <div className="wrap">
        <div className="sec-head shift">
          <div>
            <p className="kicker">
              04 <em>Sample · no bank</em>
            </p>
            <h2>Everyday spending</h2>
            <p className="dek">{EVERYDAY_SAMPLE.note}</p>
          </div>
        </div>
        <div className="house">
          <div>
            <p className="fact-k">Sample outflow</p>
            <p className="figure">{formatMoney(total)}</p>
            <p className="pace">Sample only. {formatMoney(Math.round(total / 30))} a day across the sample month.</p>
            <div className="strip" aria-hidden="true">
              {EVERYDAY_SAMPLE.categories.map((row) => (
                <span key={row.name} style={{ flexGrow: row.cents }} />
              ))}
            </div>
            <div className="categories">
              {EVERYDAY_SAMPLE.categories.map((row) => (
                <div className="cat" key={row.name}>
                  <div className="cat-top">
                    <p>{row.name}</p>
                    <p className="num">{formatMoney(row.cents)}</p>
                  </div>
                  <div className="track">
                    <span style={{ width: `${(row.cents / largest) * 100}%` }} />
                  </div>
                </div>
              ))}
            </div>
          </div>
          <div className="ledger-col">
            <div className="ledger-bar">
              <p className="fact-k">Sample stream</p>
              <div className="choices" role="group" aria-label="Ledger category">
                {FILTERS.map((name) => (
                  <button
                    key={name}
                    type="button"
                    className="choice"
                    aria-pressed={category === name}
                    onClick={() => setCategory(name)}
                  >
                    {name === "Dining & coffee"
                      ? "Dining"
                      : name === "EV & transit"
                        ? "Transit"
                        : name === "Books & gear"
                          ? "Gear"
                          : name === "Home & utilities"
                            ? "Home"
                            : name}
                  </button>
                ))}
              </div>
            </div>
            <div>
              {entries.map((entry) => (
                <div className="entry" key={`${entry.label}-${entry.merchant}`}>
                  <p className="ledger-date">{entry.label}</p>
                  <div>
                    <p>{entry.merchant}</p>
                    <span className="entry-cat">{entry.category}</span>
                  </div>
                  <p className="entry-amt">{formatMoney(entry.cents)}</p>
                </div>
              ))}
            </div>
            <p className="fine">Sample merchants. No Plaid, no bank, no account.</p>
          </div>
        </div>
      </div>
    </section>
  );
}
