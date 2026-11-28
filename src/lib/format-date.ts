/**
 * Date and number formatting that gives the same text on the server and in the browser.
 *
 * Calling toLocaleDateString() with no locale uses whatever locale and time zone the machine has, so the
 * server (UTC, en-US) and an Indian customer's browser render different text — React then reports a
 * hydration mismatch, and dates near midnight show the wrong day. Everything here is fixed to
 * India English and India time.
 */
const TIME_ZONE = "Asia/Kolkata";

const dateFmt = new Intl.DateTimeFormat("en-IN", { timeZone: TIME_ZONE, day: "numeric", month: "short", year: "numeric" });
const timeFmt = new Intl.DateTimeFormat("en-IN", { timeZone: TIME_ZONE, hour: "numeric", minute: "2-digit" });

type DateInput = Date | string | number | null | undefined;

function toDate(value: DateInput): Date | null {
  if (value === null || value === undefined || value === "") return null;
  const d = value instanceof Date ? value : new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** e.g. "28 Nov 2026" */
export function formatDate(value: DateInput): string {
  const d = toDate(value);
  return d ? dateFmt.format(d) : "";
}

/** e.g. "5:38 pm" */
export function formatTime(value: DateInput): string {
  const d = toDate(value);
  return d ? timeFmt.format(d) : "";
}

/** e.g. "28 Nov 2026, 5:38 pm" */
export function formatDateTime(value: DateInput): string {
  const d = toDate(value);
  return d ? `${dateFmt.format(d)}, ${timeFmt.format(d)}` : "";
}

/** Indian digit grouping, e.g. 1,00,000 */
export function formatNumber(value: number | null | undefined): string {
  return typeof value === "number" && Number.isFinite(value) ? value.toLocaleString("en-IN") : "0";
}
