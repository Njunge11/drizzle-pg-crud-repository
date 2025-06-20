export abstract class BaseError extends Error {
  readonly isOperational: boolean = true;
  constructor(
    msg: string,
    public code?: string
  ) {
    super(msg);
    Object.setPrototypeOf(this, new.target.prototype);
    this.name = new.target.name;
  }
}

export class ValidationError extends BaseError {}
export class ConstraintError extends BaseError {}
export class NotFoundError extends BaseError {}
export class UnknownDbError extends BaseError {
  isOperational = false;
}
