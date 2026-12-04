"use client";

import { useMemo, useState } from "react";
import type { DeskSpend, SpendReading } from "@/lib/spend";
import { formatMoney } from "@/lib/money";
import { formatDayLabel } from "@/lib/window";

function figure(reading: SpendReading): string {
  return reading.cents == null ? "—" : formatMoney(reading.cents);
}

export function SpendDesk({ spend }: { spend: DeskSpend }) {
  const [range, setRange] = useState<7 | 14 | 30>(30);
  const [index, setIndex] = useState(spend.dayLabels.length - 1);

  const view = useMemo(() => {
    const start = Math.max(0, spend.dayLabels.length - range);
    const labels = spend.dayLabels.slice(start);
    const cursor = spend.cursor.days?.slice(start) ?? null;
    const api = spend.api.days?.slice(start) ?? null;
    return { labels, cursor, api };
  }, [spend, range]);

  const focus = Math.min(Math.max(index - (spend.dayLabels.length - view.labels.length), 0), Math.max(view.labels.length - 1, 0));
  const day = view.labels[focus] ?? spend.to;
  const label = formatDayLabel(day);
  const cursorCents = view.cursor?.[focus];
  const apiCents = view.api?.[focus];
  const windowCursor = view.cursor?.reduce((total, cents) => total + cents, 0);
  const windowApi = view.api?.reduce((total, cents) => total + cents, 0);

  return (
    <section id="spend" className="band">
      <div className="wrap">
        <div className="sec-head shift">
          <div>
            <p className="kicker">
              02 <em>Two readings</em>
            </p>
            <h2>Spending</h2>
            <p className="dek">
              {formatDayLabel(spend.from).day} through {formatDayLabel(spend.to).day}. Cursor
              is the product. API models are OpenAI, Voyage, and the others. These readings
              are not added together.
            </p>
          </div>
        </div>

        <div className="readings">
          <Reading
            id="cursor"
            kicker="Cursor"
            title="The product"
            reading={spend.cursor}
            fine="Thirty days of what Cursor billed. No model names belong here."
          />
          <Reading
            id="models"
            kicker="API models"
            title="The wire"
            reading={spend.api}
            fine="A separate thirty days. A provider with no bill is left blank, not counted as zero."
            drop
          />
        </div>

        <div className="chart-block">
          <div className="chart-bar">
            <div className="readout" id="readout">
              <p className="day">
                {label.day} <span>{label.weekday}</span>
              </p>
              <p>
                <i className="swatch cursor" aria-hidden="true" /> Cursor{" "}
                <strong className="num">
                  {cursorCents == null ? "—" : formatMoney(cursorCents)}
                </strong>
              </p>
              <p>
                <i className="swatch api" aria-hidden="true" /> API models{" "}
                <strong className="num">
                  {apiCents == null ? "—" : formatMoney(apiCents)}
                </strong>
              </p>
            </div>
            <div className="choices" role="group" aria-label="Chart range">
              {([30, 14, 7] as const).map((value) => (
                <button
                  key={value}
                  type="button"
                  className="choice"
                  aria-pressed={range === value}
                  onClick={() => {
                    setRange(value);
                    setIndex(spend.dayLabels.length - 1);
                  }}
                >
                  {value} days
                </button>
              ))}
            </div>
          </div>
          <p className="window">
            In view · {formatDayLabel(view.labels[0] ?? spend.from).day} – {label.day}
            {" · "}
            Cursor {windowCursor == null ? "—" : formatMoney(windowCursor)}
            {" · "}
            API models {windowApi == null ? "—" : formatMoney(windowApi)}
            {spend.api.partial ? " · partial" : ""}
          </p>
          <Chart
            labels={view.labels}
            cursor={view.cursor}
            api={view.api}
            focus={focus}
            onFocus={(next) => setIndex(spend.dayLabels.length - view.labels.length + next)}
          />
          <p className="sr" aria-live="polite">
            {label.weekday} {label.day}. Cursor{" "}
            {cursorCents == null ? "not connected" : formatMoney(cursorCents)}. API models{" "}
            {apiCents == null ? "not connected" : formatMoney(apiCents)}.
          </p>
          <p className="fine chart-note">
            Hover, tap, or focus the chart and use the arrow keys. A blank series was not
            drawn. The lines are not stacked, and they are not a total.
          </p>
        </div>
      </div>
    </section>
  );
}

function Reading({
  id,
  kicker,
  title,
  reading,
  fine,
  drop = false,
}: {
  id: string;
  kicker: string;
  title: string;
  reading: SpendReading;
  fine: string;
  drop?: boolean;
}) {
  return (
    <article id={id} className={drop ? "block block-drop" : "block"}>
      <p className="kicker">
        {kicker}
        {reading.partial ? <em>Partial</em> : null}
      </p>
      <h3>{title}</h3>
      <p className="figure">{figure(reading)}</p>
      <p className="fine">
        {fine} {reading.note}
      </p>
      <div className="mix-list">
        {reading.parts.map((part) => (
          <div className="mix" key={part.name}>
            <div className="mix-top">
              <p className="mix-name">{part.name}</p>
              <p className="mix-usd">{part.cents == null ? "—" : formatMoney(part.cents)}</p>
            </div>
            <p className="mix-meta">{part.meta}</p>
          </div>
        ))}
      </div>
    </article>
  );
}

function Chart({
  labels,
  cursor,
  api,
  focus,
  onFocus,
}: {
  labels: string[];
  cursor: number[] | null;
  api: number[] | null;
  focus: number;
  onFocus: (index: number) => void;
}) {
  if (!cursor && !api) {
    return (
      <p className="fine chart-note">
        Neither reading returned a daily series, so the chart is empty.
      </p>
    );
  }
  const width = 760;
  const height = 300;
  const padX = 18;
  const top = 18;
  const bottom = 248;
  const values = [...(cursor ?? []), ...(api ?? [])];
  const max = Math.max(1, ...values);
  const xAt = (index: number) =>
    labels.length <= 1
      ? width / 2
      : padX + (index / (labels.length - 1)) * (width - padX * 2);
  const yAt = (cents: number) => bottom - (cents / max) * (bottom - top);
  const path = (series: number[]) =>
    series
      .map((cents, index) => `${index === 0 ? "M" : "L"}${xAt(index).toFixed(1)} ${yAt(cents).toFixed(1)}`)
      .join(" ");
  const x = xAt(focus);

  return (
    <div className="chart-frame is-on">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        tabIndex={0}
        role="img"
        aria-label="Cursor and API models as separate daily lines"
        onKeyDown={(event) => {
          if (event.key === "ArrowRight") onFocus(Math.min(labels.length - 1, focus + 1));
          if (event.key === "ArrowLeft") onFocus(Math.max(0, focus - 1));
        }}
      >
        <g>
          {[0, 0.5, 1].map((step) => {
            const y = yAt(max * step);
            return (
              <line key={step} className="grid-line" x1={padX} x2={width - padX} y1={y} y2={y} />
            );
          })}
        </g>
        {cursor ? <path className="series series-cursor" d={path(cursor)} /> : null}
        {api ? <path className="series series-api" d={path(api)} /> : null}
        <line className="cross" x1={x} x2={x} y1={top} y2={bottom} />
        {cursor ? (
          <circle className="focus-dot dot-cursor" r="5" cx={x} cy={yAt(cursor[focus] ?? 0)} />
        ) : null}
        {api ? (
          <circle className="focus-dot dot-api" r="5" cx={x} cy={yAt(api[focus] ?? 0)} />
        ) : null}
        {labels.map((day, index) => (
          <rect
            key={day}
            className="zone"
            x={xAt(index) - (width / labels.length) / 2}
            y={top}
            width={width / labels.length}
            height={bottom - top}
            onMouseEnter={() => onFocus(index)}
            onFocus={() => onFocus(index)}
          />
        ))}
      </svg>
    </div>
  );
}
