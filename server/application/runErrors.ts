// Only use fixed, application-authored messages here. Remote errors may contain mail or secrets.
export class RunError extends Error {}

export function errorDetail(error: unknown): string {
  if (error instanceof RunError) return error.message;
  if (error && typeof error === "object") {
    if ("status" in error && typeof error.status === "number" && Number.isInteger(error.status)
        && error.status >= 400 && error.status <= 599) {
      const reasons: Record<number, string> = {
        400: "invalid request", 401: "authentication failed", 403: "access denied",
        404: "not found", 422: "invalid input", 429: "rate limit exceeded",
      };
      return "HTTP " + error.status + (reasons[error.status] ? " (" + reasons[error.status] + ")" : "");
    }
    if ("authenticationFailed" in error && error.authenticationFailed) return "Authentication failed";
    if ("code" in error && typeof error.code === "string" &&
        ["ENOTFOUND", "ECONNREFUSED", "ETIMEDOUT", "ECONNRESET", "EAI_AGAIN", "ERR_SQLITE_ERROR"].includes(error.code))
      return error.code;
  }
  if (error instanceof TypeError) return "Unexpected TypeError";
  if (error instanceof RangeError) return "Unexpected RangeError";
  if (error instanceof SyntaxError) return "Unexpected SyntaxError";
  if (error instanceof ReferenceError) return "Unexpected ReferenceError";
  return "Unexpected error";
}
