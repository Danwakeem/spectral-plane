export type ErrorCode =
  | "invalid_request"
  | "too_large"
  | "not_found"
  | "version_conflict"
  | "precondition_failed"
  | "precondition_required";

export interface ErrorBody {
  error: { code: ErrorCode; message: string; current_version?: number };
}

export class CapabilityError extends Error {
  readonly code: ErrorCode;
  readonly currentVersion: number | undefined;

  constructor(code: ErrorCode, message: string, currentVersion?: number) {
    super(message);
    this.name = "CapabilityError";
    this.code = code;
    this.currentVersion = currentVersion;
  }

  toBody(): ErrorBody {
    const error: ErrorBody["error"] = { code: this.code, message: this.message };
    if (this.currentVersion !== undefined) error.current_version = this.currentVersion;
    return { error };
  }
}

export function invalid(message: string): CapabilityError {
  return new CapabilityError("invalid_request", message);
}

export function notFound(message = "not found"): CapabilityError {
  return new CapabilityError("not_found", message);
}
