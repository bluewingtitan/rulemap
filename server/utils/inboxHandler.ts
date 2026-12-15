import type { H3Event } from "h3";
import { InboxError } from "../application/inboxes";

export function inboxHandler<T>(action: (event: H3Event, owner: number) => T) {
  return defineEventHandler(async event => {
    setResponseHeader(event, "Cache-Control", "private, no-store");
    const { user } = event.context.accounts.state(sessionId(event));
    if (!user) throw createError({ statusCode: 401, message: "Please sign in." });
    if (event.method !== "GET" && getHeader(event, "sec-fetch-site") === "cross-site")
      throw createError({ statusCode: 403 });
    try {
      return await action(event, user.id);
    } catch (error) {
      if (error instanceof InboxError)
        throw createError({ statusCode: error.status, message: error.message });
      throw error;
    }
  });
}

export async function inboxBody(event: H3Event) {
  if (getHeader(event, "content-type")?.split(";")[0] !== "application/json")
    throw createError({ statusCode: 415 });
  const body = await readBody(event);
  if (!body || typeof body !== "object" || Array.isArray(body))
    throw createError({ statusCode: 400 });
  return body;
}
