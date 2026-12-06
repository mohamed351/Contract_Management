/** 400 with per-field messages: { error: { message, details: { field: message } } } */
export class ValidationError extends Error {
  status = 400 as const;
  constructor(public details: Record<string, string>, message = "Please correct the highlighted fields") {
    super(message);
  }
}

export class CrudError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export function isUniqueViolation(e: unknown) {
  return (e as { code?: string })?.code === "P2002";
}
