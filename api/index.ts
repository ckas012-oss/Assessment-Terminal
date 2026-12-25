/*
 * Copyright (c) 2026 Paolo Angelo D. Samson. All rights reserved.
 */

import type { IncomingMessage, ServerResponse } from "http";
import { createApiApp } from "../server/apiApp.js";

const { app } = createApiApp();

/**
 * Vercel Serverless Function entrypoint for all /api/* endpoints.
 * Normalizes rewritten Vercel URLs so Express routes under /api/* always match cleanly.
 */
export default function handler(req: IncomingMessage, res: ServerResponse) {
  try {
    const rawUrl = req.url || "/api/health";
    const parsed = new URL(rawUrl, "http://localhost");

    if (parsed.pathname === "/api/index" || parsed.pathname === "/api") {
      const forwardedPath = parsed.searchParams.get("__path");
      if (forwardedPath !== null) {
        parsed.searchParams.delete("__path");
        const cleanSubpath = forwardedPath.replace(/^\/+/, "");
        const qs = parsed.searchParams.toString();
        req.url = `/api/${cleanSubpath}${qs ? `?${qs}` : ""}`;
      } else {
        const headerPath =
          (req.headers["x-vercel-original-path"] as string | undefined) ||
          (req.headers["x-forwarded-uri"] as string | undefined) ||
          "";
        if (headerPath.startsWith("/api/")) {
          const qs = parsed.searchParams.toString();
          req.url = `${headerPath}${qs ? `?${qs}` : ""}`;
        }
      }
    } else if (!parsed.pathname.startsWith("/api")) {
      const qs = parsed.searchParams.toString();
      req.url = `/api${parsed.pathname.startsWith("/") ? "" : "/"}${parsed.pathname}${qs ? `?${qs}` : ""}`;
    }

    return app(req as Parameters<typeof app>[0], res as Parameters<typeof app>[1]);
  } catch (err) {
    console.error("[Vercel API Handler] Fatal error:", err);
    if (!res.headersSent) {
      res.statusCode = 500;
      res.setHeader("Content-Type", "application/json");
      res.end(
        JSON.stringify({
          error: err instanceof Error ? err.message : "Serverless API execution error.",
        })
      );
    }
  }
}
