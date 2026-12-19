import { useEffect, useState } from "react";
import type { AppStatusResult, ScheduleStatusResult } from "../../../contracts/ipc.generated.ts";
import { safetyRows, summaryRows, taskRows, type SummaryRow, type TaskRow } from "./setupModel.ts";

// Set-up steps 5 and 6 (issue #26): scheduled-task health and the final
// summary. Read-only throughout — nothing here creates, edits or removes a
// scheduled task, enables sending, or touches the safety locks. Data loads
// when the screen opens or when Refresh is pressed; there is no polling and
// no timer, and unmounting leaves no listeners behind. Deliberately not the
// shared Query helper: that also reloads on window focus, and this screen's
// spec is load on open / Refresh only.

interface Loaded {
  status: AppStatusResult;
  schedule: ScheduleStatusResult;
}

function Rows({ rows }: { rows: Array<TaskRow | SummaryRow> }) {
  return <>
    {rows.map(row => <div className="row" key={row.id}>
      <b>{row.title}</b>
      <span>{row.detail}</span>
      <span className={row.tone}>{row.state}</span>
    </div>)}
  </>;
}

export default function Setup() {
  const [state, setState] = useState<{ value: Loaded } | "error" | "loading">("loading");
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    let active = true;
    setState("loading");
    Promise.all([window.polyspan.status(), window.polyspan.scheduleStatus()]).then(
      ([status, schedule]) => { if (active) setState({ value: { status, schedule } }); },
      () => { if (active) setState("error"); },
    );
    return () => { active = false; };
  }, [revision]);

  if (state === "loading") return <p role="status">Loading set-up…</p>;
  if (state === "error") return <section role="alert">
    <h2>Couldn’t load set-up</h2>
    <p>Check that Python is available and the database is set up.</p>
    <button onClick={() => setRevision(n => n + 1)}>Try again</button>
  </section>;

  const { status, schedule } = state.value;
  return <>
    <button className="refresh" onClick={() => setRevision(n => n + 1)}>Refresh</button>
    <section aria-labelledby="setup-tasks">
      <h2 id="setup-tasks">Step 5: Scheduled tasks</h2>
      {schedule.available && !schedule.tasks.length
        ? <p>No scheduled tasks were reported.</p>
        : <Rows rows={taskRows(schedule)} />}
      <p>These tasks keep running when the app is closed. Polyspan does not
        change them from here — this is a read-only view.</p>
    </section>
    <section aria-labelledby="setup-summary">
      <h2 id="setup-summary">Step 6: Summary</h2>
      <p>{status.ready
        ? "Everything on the Status screen is passing."
        : "A few things still need attention — the same checks as the Status screen:"}</p>
      {status.checks.length
        ? <Rows rows={summaryRows(status)} />
        : <p>No checks available.</p>}
    </section>
    <section aria-labelledby="setup-safety">
      <h2 id="setup-safety">Safety locks</h2>
      <Rows rows={safetyRows(status)} />
      <p>Sending is off until you change the settings file yourself.</p>
      <code>{status.env_file}</code>
    </section>
  </>;
}
