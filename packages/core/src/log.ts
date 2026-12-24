// How either Worker writes a log line. Nothing taken from a request or an error
// goes in: paths hold the capability (R-0003 §1.4), and an error's name, message,
// stack or cause may repeat one. ./log-guard enforces it at run time.
import { writeRecord, type ErrorClass, type LogEvent, type ModelCallFigures, type TurnOutcome } from "./log-guard";

export function logEvent(event: LogEvent, status: number, errorClass?: ErrorClass): void {
  writeRecord({ event, status, errorClass });
}

/** Numbers about one call to a model (T-0263): never a word of the request or of the answer. */
export function logModelCall(figures: ModelCallFigures): void {
  writeRecord({ event: "model_call", ...figures });
}

export function logAssistantTurn(outcome: TurnOutcome): void {
  writeRecord({ event: "assistant_turn", outcome });
}
