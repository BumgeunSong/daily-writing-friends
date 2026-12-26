export class EnvironmentFailure extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'EnvironmentFailure';
  }
}

export function isEnvironmentFailure(error: unknown): error is EnvironmentFailure {
  return error instanceof EnvironmentFailure;
}
