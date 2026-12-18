import type { IncomingMessage, ServerResponse } from "http";
import { createApiApp } from "../server/apiApp";

const { app } = createApiApp();

/**
 * Vercel Serverless Function entrypoint for all /api/* endpoints.
 * Normalizes rewritten Vercel URLs so Express routes under /api/* always match cleanly.
 */
export default function handler(req: IncomingMessage, res: ServerResponse) {
  const rawUrl = req.url || "/api/health";
  try {
    const parsed = new URL(rawUrl, "http://localhost");
    if (parsed.pathname === "/api/index" || parsed.pathname === "/api") {
      const forwardedPath = parsed.searchParams.get("__path");
      if (forwardedPath !== null) {
        parsed.searchParams.delete("__path");
        const cleanSubpath = forwardedPath.replace(/^\/+/, "");
        const qs = parsed.searchParams.toString();
        req.url = `/api/${cleanSubpath}${qs ? `?${qs}` : ""}`;
      }
    } else if (!parsed.pathname.startsWith("/api")) {
      const qs = parsed.searchParams.toString();
      req.url = `/api${parsed.pathname.startsWith("/") ? "" : "/"}${parsed.pathname}${qs ? `?${qs}` : ""}`;
    }
  } catch {
    // Keep original req.url if URL parsing fails
  }

  return app(req as Parameters<typeof app>[0], res as Parameters<typeof app>[1]);
}
