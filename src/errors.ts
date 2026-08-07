export enum ExitCode {
  General = 1,
  Usage = 2,
  State = 3,
  Git = 4,
  Validation = 5,
  Security = 6,
  Bundle = 7,
}

export class RelayError extends Error {
  constructor(message: string, readonly exitCode: ExitCode = ExitCode.General) {
    super(message);
    this.name = 'RelayError';
  }
}

export function asError(error: unknown): Error {
  return error instanceof Error ? error : new Error(String(error));
}
