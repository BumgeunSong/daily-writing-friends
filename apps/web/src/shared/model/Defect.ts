export class Defect extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'Defect';
  }
}

export function isDefect(error: unknown): error is Defect {
  return error instanceof Defect;
}
