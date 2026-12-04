// The only place either Worker writes a log line (scripts/deploy-guard enforces
// it). A line holds values from these closed sets and nothing else, so nothing
// taken from a request or an error can reach a log: paths hold the capability
// (R-0003 §1.4), and an error's name, message, stack or cause may repeat one.

const EVENTS = ["publish", "error"] as const;
/** Where a failure was caught. Chosen by the call site, never read from the error. */
const ERROR_CLASSES = ["api_request", "view_request", "view_resolve"] as const;

export type LogEvent = (typeof EVENTS)[number];
export type ErrorClass = (typeof ERROR_CLASSES)[number];

/** Values outside the sets are dropped, whatever their static type claimed. */
export function logEvent(event: LogEvent, status: number, errorClass?: ErrorClass): void {
  const line = JSON.stringify({
    event: EVENTS.find((known) => known === event),
    status: Number.isInteger(status) && status >= 100 && status <= 599 ? status : undefined,
    errorClass: ERROR_CLASSES.find((known) => known === errorClass),
  });
  if (event === "error") console.error(line);
  else console.log(line);
}
