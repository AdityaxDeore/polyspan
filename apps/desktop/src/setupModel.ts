import type { AppStatusResult, ScheduleStatusResult } from "../../../contracts/ipc.generated.ts";

// Pure presentation logic for Set-up steps 5 and 6 (issue #26), kept out of
// the component so every state can be unit-tested with faked preload data.
// No business logic lives here: the sidecar decides what is true, this only
// turns its answers into plain words. State is never shown by colour alone,
// so every row carries a text state as well as a tone for styling.

export type Tone = "good" | "attention";

export interface TaskRow {
  id: "refresh" | "tracker";
  title: string;
  detail: string;
  state: string;
  tone: Tone;
}

export interface SummaryRow {
  id: string;
  title: string;
  detail: string;
  state: string;
  tone: Tone;
}

const taskTitles: Record<TaskRow["id"], string> = {
  refresh: "15-minute refresh",
  tracker: "Tracking server",
};

const unavailableText: Partial<
  Record<NonNullable<ScheduleStatusResult["reason"]>, string>
> = {
  not_windows: "Not available on this machine — scheduled tasks are a Windows feature.",
  schtasks_missing: "Not available — Windows Task Scheduler could not be found on this machine.",
};

function lastRunText(task: ScheduleStatusResult["tasks"][number]): string {
  if (!task.found) return "Not set up yet, so it has never run.";
  const ran = task.last_run ? `Last run: ${task.last_run}.` : "It has not run yet.";
  if (task.last_result === null) return `${ran} Last result: not recorded.`;
  return task.last_result === 0
    ? `${ran} Last result: finished without errors.`
    : `${ran} Last result: failed (code ${task.last_result}).`;
}

export function taskRows(schedule: ScheduleStatusResult): TaskRow[] {
  if (!schedule.available) {
    const detail =
      (schedule.reason && unavailableText[schedule.reason]) ||
      "Not available on this machine.";
    return (Object.keys(taskTitles) as TaskRow["id"][]).map(id => ({
      id, title: taskTitles[id], detail, state: "Not available", tone: "attention" as Tone,
    }));
  }
  return schedule.tasks.map(task => {
    const failed = task.found && task.last_result !== null && task.last_result !== 0;
    return {
      id: task.id,
      title: taskTitles[task.id],
      detail: lastRunText(task),
      state: !task.found ? "Not found" : failed ? "Failed last run" : "Found",
      tone: task.found && !failed ? "good" as Tone : "attention" as Tone,
    };
  });
}

const checkTitles: Record<AppStatusResult["checks"][number]["id"], string> = {
  database: "Database",
  google_client: "Google client",
  google_sign_in: "Google sign-in",
  tracking: "Tracking",
};

// The summary checklist mirrors the Status screen exactly: same checks, same
// messages, same Passed/Review wording, so the two screens cannot disagree.
export function summaryRows(status: AppStatusResult): SummaryRow[] {
  return status.checks.map(check => ({
    id: check.id,
    title: checkTitles[check.id],
    detail: check.message,
    state: check.ok ? "Passed" : "Review",
    tone: check.ok ? "good" as Tone : "attention" as Tone,
  }));
}

export function safetyRows(status: AppStatusResult): SummaryRow[] {
  return [
    {
      id: "dry_run", title: "Dry run",
      detail: "When on, Polyspan prepares everything but sends nothing.",
      state: status.safety.dry_run ? "On" : "Off",
      tone: status.safety.dry_run ? "good" : "attention",
    },
    {
      id: "sending", title: "Email sending",
      detail: "Only the settings file can change this — there is no toggle here.",
      state: status.safety.sending_enabled ? "On" : "Off",
      tone: status.safety.sending_enabled ? "attention" : "good",
    },
  ];
}
