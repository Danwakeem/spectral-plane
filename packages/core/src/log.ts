// How either Worker writes a log line. Nothing taken from a request or an error
// goes in: paths hold the capability (R-0003 §1.4), and an error's name, message,
// stack or cause may repeat one. ./log-guard enforces it at run time.
import { writeRecord, type ErrorClass, type FlagFailure, type FlagKey, type LogEvent } from "./log-guard";

export type { FlagFailure, FlagKey };

export function logEvent(event: LogEvent, status: number, errorClass?: ErrorClass): void {
  writeRecord({ event, status, errorClass });
}

export function logFlagFailure(flag: FlagKey, reason: FlagFailure): void {
  writeRecord({ event: "flag", flag, reason });
}
