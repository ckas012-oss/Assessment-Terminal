/*
 * Copyright (c) 2026 Paolo Angelo D. Samson. All rights reserved.
 */

import "dotenv/config";
import http from "http";
import express from "express";
import path from "path";
import { WebSocketServer, WebSocket } from "ws";
import { createServer as createViteServer } from "vite";
import type { LiveProctorSession } from "./src/types.js";
import { createApiApp, matchesInstructorScope } from "./server/apiApp.js";

async function startServer() {
  const PORT = Number(process.env.PORT) || 3000;

  const instructorClients = new Map<WebSocket, { instructorId?: string }>();
  const cadetSocketToSession = new Map<WebSocket, string>();
  const sessionToCadetSocket = new Map<string, WebSocket>();

  function safeWsSend(ws: WebSocket | undefined, payload: unknown) {
    if (ws && ws.readyState === WebSocket.OPEN) {
      try {
        ws.send(JSON.stringify(payload));
      } catch (err) {
        console.warn("[Proctoring WS] Failed to send message:", err);
      }
    }
  }

  function broadcastToInstructors(event: Record<string, unknown>, scopeInstructorId?: string) {
    for (const [ws, meta] of instructorClients.entries()) {
      if (matchesInstructorScope(scopeInstructorId, meta.instructorId)) {
        safeWsSend(ws, event);
      }
    }
  }

  function sendToCadet(sessionId: string, event: Record<string, unknown>) {
    const cadetWs = sessionToCadetSocket.get(sessionId);
    safeWsSend(cadetWs, event);
  }

  const { app, handleProctorEvent, getScopedSnapshot, liveSessions } = createApiApp({
    broadcastToInstructors,
    sendToCadet,
  });

  // Vite middleware for development vs static serve for production
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  const httpServer = http.createServer(app);
  const wss = new WebSocketServer({ server: httpServer, path: "/ws/proctoring" });

  wss.on("connection", (ws: WebSocket) => {
    ws.on("message", (raw) => {
      try {
        const msg = JSON.parse(raw.toString());
        if (msg.type === "ping") {
          safeWsSend(ws, { type: "pong", timestamp: Date.now() });
          return;
        }
        if (msg.type === "instructor:subscribe") {
          const instructorId = msg.payload?.instructorId
            ? String(msg.payload.instructorId)
            : undefined;
          instructorClients.set(ws, { instructorId });
          safeWsSend(ws, {
            type: "monitor:init",
            payload: getScopedSnapshot(instructorId),
          });
          return;
        }

        // Fill in sessionId from socket map if omitted in payload
        const boundSessionId = cadetSocketToSession.get(ws);
        if (boundSessionId && msg.payload && !msg.payload.sessionId) {
          msg.payload.sessionId = boundSessionId;
        }

        handleProctorEvent(msg, (sessionId) => {
          cadetSocketToSession.set(ws, sessionId);
          sessionToCadetSocket.set(sessionId, ws);
        });
      } catch (err) {
        console.warn("[Proctoring WS] Malformed message:", err);
      }
    });

    ws.on("close", () => {
      instructorClients.delete(ws);
      const sessionId = cadetSocketToSession.get(ws);
      if (sessionId) {
        cadetSocketToSession.delete(ws);
        if (sessionToCadetSocket.get(sessionId) === ws) {
          sessionToCadetSocket.delete(sessionId);
        }
        const session = liveSessions.get(sessionId);
        if (session && (session.status === "active" || session.status === "flagged")) {
          const updated: LiveProctorSession = {
            ...session,
            status: "disconnected",
            lastHeartbeatAt: new Date().toISOString(),
          };
          liveSessions.set(sessionId, updated);
          broadcastToInstructors({ type: "session:upserted", payload: updated }, updated.instructorId);
        }
      }
    });
  });

  httpServer.listen(PORT, "0.0.0.0", () => {
    console.log(
      `Educational Assessment System running on http://0.0.0.0:${PORT} (WebSocket proctoring at /ws/proctoring)`
    );
  });
}

startServer();
