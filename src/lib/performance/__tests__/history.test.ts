import test from "node:test";
import assert from "node:assert/strict";
import { measure, parseBars, type Bar } from "../history";

const at = (s: string) => Date.parse(s);
/** Weekday sessions opening 14:30 UTC, priced 100, 99, 98... from Mon 2026-08-03. */
function weekdays(count: number, price: (i: number) => number): Bar[] {
  const bars: Bar[] = [];
  for (let t = at("2026-08-03T14:30:00Z"); bars.length < count; t += 86_400_000) {
    if (![0, 6].includes(new Date(t).getUTCDay())) bars.push({ t, c: price(bars.length) });
  }
  return bars;
}
const stock = weekdays(30, i => 100 - i);
const spy = weekdays(30, i => 200 + i);

test("a thesis posted during trading starts from the next session's close", () => {
  const m = measure(stock, spy, new Date("2026-08-03T16:00:00Z"))!;
  assert.equal(m.entryAt.toISOString(), "2026-08-04T14:30:00.000Z");
  assert.equal(m.entryPrice, 99);
});

test("a thesis posted before the open starts from that day's close", () => {
  assert.equal(measure(stock, spy, new Date("2026-08-03T12:00:00Z"))!.entryPrice, 100);
});

test("one day after a Friday entry is Monday, not the same close", () => {
  const m = measure(stock, spy, new Date("2026-08-07T12:00:00Z"))!;
  assert.equal(m.entryPrice, 96);
  assert.equal(m.prices[1], 95);
});

test("S&P 500 return covers the same dates", () => {
  const m = measure(stock, spy, new Date("2026-08-03T12:00:00Z"))!;
  assert.equal(m.prices[1], 99);
  assert.equal(m.spyReturns[1], 0.5);
});

test("results that haven't happened yet are null", () => {
  const m = measure(stock.slice(0, 3), spy.slice(0, 3), new Date("2026-08-03T12:00:00Z"))!;
  assert.equal(m.prices[1], 99);
  assert.equal(m.prices[5], null);
  assert.equal(m.spyReturns[30], null);
});

test("no measurement if trading stopped, or before the first session", () => {
  assert.equal(measure(stock, spy, new Date("2026-12-01T12:00:00Z")), null);
  assert.equal(measure(stock, spy, new Date("2026-06-01T12:00:00Z")), null);
  assert.equal(measure([], spy, new Date("2026-08-03T12:00:00Z")), null);
});

test("the session in progress and empty closes are ignored", () => {
  const start = at("2026-08-05T14:30:00Z") / 1000;
  const json = { chart: { result: [{
    meta: { instrumentType: "EQUITY", currentTradingPeriod: { regular: { start } } },
    timestamp: [start - 2 * 86_400, start - 86_400, start + 3_600],
    indicators: { quote: [{ close: [10, null, 12] }] },
  }] } };
  assert.deepEqual(parseBars(json, new Date("2026-08-05T15:30:00Z")).map(b => b.c), [10]);
  assert.deepEqual(parseBars({}, new Date()), []);
});
