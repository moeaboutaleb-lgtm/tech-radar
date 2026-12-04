import assert from "node:assert/strict";
import test from "node:test";
import {
  combineProviders,
  cursorReading,
  parseAnthropicCosts,
  parseCursorPage,
  parseOpenAiCosts,
} from "./spend";
import { spendWindow } from "./window";

test("the spend window is thirty Pacific days ending on the given day", () => {
  const window = spendWindow(new Date("2026-12-03T20:00:00Z"));
  assert.equal(window.days.length, 30);
  assert.equal(window.days[0], "2026-11-04");
  assert.equal(window.days[29], "2026-12-03");
  assert.ok(window.end.getTime() > window.start.getTime());
});

test("cursor charges sum without inventing a seat", () => {
  const reading = cursorReading({
    days: ["2026-12-02", "2026-12-03"],
    truncated: false,
    events: [
      {
        at: "2026-12-02T20:00:00Z",
        chargedCents: 150.4,
        chargeable: true,
        headless: true,
      },
      {
        at: "2026-12-03T18:00:00Z",
        chargedCents: 0,
        chargeable: false,
        headless: false,
      },
    ],
  });
  assert.equal(reading.cents, 150);
  assert.equal(reading.partial, false);
  assert.equal(reading.parts[0]?.name, "Charged usage");
  assert.equal(reading.parts[2]?.cents, 150);
  assert.ok(reading.days?.every((cents) => cents >= 0));

  const epoch = cursorReading({
    days: ["2026-12-03"],
    truncated: false,
    events: [
      {
        at: String(Date.parse("2026-12-03T18:00:00Z")),
        chargedCents: 10,
        chargeable: true,
        headless: false,
      },
    ],
  });
  assert.equal(epoch.cents, 10);
});

test("a truncated cursor feed is marked partial", () => {
  const reading = cursorReading({
    days: ["2026-12-03"],
    truncated: true,
    events: [],
  });
  assert.equal(reading.partial, true);
  assert.match(reading.note, /Partial/);
});

test("cursor page parser reads charged cents and ignores nothing required", () => {
  const parsed = parseCursorPage({
    usageEvents: [
      {
        timestamp: "1750979225854",
        chargedCents: 21.36,
        isChargeable: true,
        isHeadless: false,
        userEmail: "person@example.com",
      },
    ],
    pagination: { hasNextPage: false },
  });
  assert.equal(parsed?.events[0]?.chargedCents, 21.36);
  assert.equal(parsed?.hasNext, false);
  assert.equal(JSON.stringify(parsed).includes("person@example.com"), false);
});

test("openai costs are dollars and anthropic amounts are cents", () => {
  const openai = parseOpenAiCosts({
    data: [
      {
        start_time: Math.floor(Date.parse("2026-12-03T08:00:00Z") / 1000),
        results: [{ amount: { value: 1.5, currency: "usd" } }],
      },
    ],
  });
  assert.equal(openai?.["2026-12-03"], 150);

  const anthropic = parseAnthropicCosts({
    data: [
      {
        starting_at: "2026-12-03T08:00:00Z",
        results: [{ amount: "123.45" }],
      },
    ],
  });
  assert.equal(anthropic?.["2026-12-03"], 123.45);
});

test("api providers that did not report are left out of the total", () => {
  const reading = combineProviders(
    [
      {
        name: "OpenAI",
        report: {
          state: "reported",
          centsByDay: { "2026-12-03": 250 },
          note: "Organization costs",
        },
      },
      {
        name: "Voyage",
        report: { state: "unavailable", note: "Voyage has no usage API." },
      },
    ],
    ["2026-12-02", "2026-12-03"],
  );
  assert.equal(reading.cents, 250);
  assert.equal(reading.partial, true);
  assert.equal(reading.days?.[0], 0);
  assert.equal(reading.days?.[1], 250);
  assert.equal(reading.parts[1]?.cents, null);
});

test("with no provider bill the api figure is blank", () => {
  const reading = combineProviders(
    [{ name: "Voyage", report: { state: "unavailable", note: "No usage API." } }],
    ["2026-12-03"],
  );
  assert.equal(reading.cents, null);
  assert.equal(reading.days, null);
});
