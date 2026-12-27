/** An expected failure with a message for the user. `fields` puts messages next to the matching inputs. */
export class ActionError extends Error {
  constructor(message: string, public fields?: Record<string, string>) { super(message); }
}
export class FieldError extends ActionError {
  constructor(field: string, message: string) { super(message, field ? { [field]: message } : undefined); }
}
