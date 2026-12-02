export type ErrorCode =
  | 'invalid_request'
  | 'too_large'
  | 'not_found'
  | 'version_conflict'
  | 'precondition_failed'
  | 'precondition_required';

export interface ErrorBody {
  error: { code: ErrorCode | 'internal_error'; message: string; current_version?: number };
}

export class ServiceError extends Error {
  readonly code: ErrorCode;
  readonly currentVersion: number | undefined;

  constructor(code: ErrorCode, message: string, currentVersion?: number) {
    super(message);
    this.name = 'ServiceError';
    this.code = code;
    this.currentVersion = currentVersion;
  }

  toBody(): ErrorBody {
    return {
      error: {
        code: this.code,
        message: this.message,
        ...(this.currentVersion === undefined ? {} : { current_version: this.currentVersion }),
      },
    };
  }
}
