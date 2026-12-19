import { test } from "node:test";
import assert from "node:assert/strict";
import type { AppStatusResult, ScheduleStatusResult } from "../../../contracts/ipc.generated.ts";
import { safetyRows, summaryRows, taskRows } from "../src/setupModel.ts";

const schedule = (over: Partial<ScheduleStatusResult>): ScheduleStatusResult => ({
  available: true, reason: null,
  tasks: [
    { id: "refresh", name: "Polyspan Refresh", found: true, last_run: "19/12/2026 09:15", last_result: 0 },
    { id: "tracker", name: "Polyspan Tracker", found: true, last_run: "19/12/2026 09:16", last_result: 0 },
  ],
  ...over,
});

const status = (over: Partial<AppStatusResult> = {}): AppStatusResult => ({
  ready: false, busy: false, env_file: "C:\\Polyspan\\.env",
  checks: [
    { id: "database", ok: true, message: "Database is ready." },
    { id: "google_client", ok: false, message: "Google client file is missing." },
    { id: "google_sign_in", ok: true, message: "Signed in." },
    { id: "tracking", ok: true, message: "Tracking is ready." },
  ],
  safety: { dry_run: true, sending_enabled: false },
  ...over,
});

test("found tasks show last run and a clean result in words", () => {
  const rows = taskRows(schedule({}));
  assert.deepEqual(rows.map(r => [r.title, r.state, r.tone]), [
    ["15-minute refresh", "Found", "good"],
    ["Tracking server", "Found", "good"],
  ]);
  assert.match(rows[0].detail, /Last run: 19\/12\/2026 09:15/);
  assert.match(rows[0].detail, /finished without errors/);
});

test("a missing task is plainly not found, not an error state", () => {
  const rows = taskRows(schedule({
    tasks: [
      { id: "refresh", name: "Polyspan Refresh", found: false, last_run: null, last_result: null },
      { id: "tracker", name: "Polyspan Tracker", found: true, last_run: null, last_result: null },
    ],
  }));
  assert.equal(rows[0].state, "Not found");
  assert.equal(rows[0].tone, "attention");
  assert.match(rows[0].detail, /never run/);
  assert.equal(rows[1].state, "Found");
  assert.match(rows[1].detail, /not run yet/);
  assert.match(rows[1].detail, /not recorded/);
});

test("a failed last run is named, with its code, not just coloured", () => {
  const rows = taskRows(schedule({
    tasks: [
      { id: "refresh", name: "Polyspan Refresh", found: true, last_run: "19/12/2026 09:15", last_result: 1 },
      { id: "tracker", name: "Polyspan Tracker", found: true, last_run: "19/12/2026 09:16", last_result: 0 },
    ],
  }));
  assert.equal(rows[0].state, "Failed last run");
  assert.match(rows[0].detail, /failed \(code 1\)/);
  assert.equal(rows[1].state, "Found");
});

test("unavailable schedule shows a plain not-available state for both tasks", () => {
  for (const reason of ["not_windows", "schtasks_missing"] as const) {
    const rows = taskRows(schedule({ available: false, reason, tasks: [] }));
    assert.equal(rows.length, 2);
    assert.ok(rows.every(r => r.state === "Not available" && r.tone === "attention"));
    assert.ok(rows.every(r => /Not available/.test(r.detail)));
  }
});

test("unavailable with no reason still reads plainly, not blank", () => {
  const rows = taskRows(schedule({ available: false, reason: null, tasks: [] }));
  assert.equal(rows.length, 2);
  assert.ok(rows.every(r => r.state === "Not available" && r.tone === "attention"));
  assert.ok(rows.every(r => r.detail === "Not available on this machine."));
});

test("summary mirrors the Status checks, messages and wording", () => {
  const rows = summaryRows(status());
  assert.deepEqual(rows.map(r => [r.title, r.state]), [
    ["Database", "Passed"], ["Google client", "Review"],
    ["Google sign-in", "Passed"], ["Tracking", "Passed"],
  ]);
  assert.equal(rows[1].detail, "Google client file is missing.");
});

test("safety card is read-only words: locks on/off, sending stays off", () => {
  const rows = safetyRows(status());
  assert.deepEqual(rows.map(r => [r.title, r.state]), [
    ["Dry run", "On"], ["Email sending", "Off"],
  ]);
  assert.match(rows[1].detail, /no toggle here/);

  const flipped = safetyRows(status({ safety: { dry_run: false, sending_enabled: true } }));
  assert.deepEqual(flipped.map(r => [r.state, r.tone]), [
    ["Off", "attention"], ["On", "attention"],
  ]);
});
