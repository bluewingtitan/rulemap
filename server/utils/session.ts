import { createHash } from "node:crypto";
import type { H3Event } from "h3";

export const digest = (token: string) => createHash("sha256").update(token).digest("hex");
export const sessionId = (event: H3Event) => digest(getCookie(event, "rulemap") ?? "");
