import path from "node:path";
import { createApp } from "./server/src/app";
import { env, isProd } from "./server/src/lib/env";
import { prisma } from "./server/src/lib/prisma";

/**
 * Process bootstrap. The Express app itself is built by `createApp()` — this
 * file only owns the things a test never wants: the Vite dev middleware, the
 * production static handler, the port binding and graceful shutdown.
 */
async function startServer() {
  const app = createApp();

  if (isProd) {
    const express = (await import("express")).default;
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    // SPA fallback: any non-API path renders the client shell, which then
    // routes client-side. /api/* already 404s as JSON before reaching here.
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  } else {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  }

  const server = app.listen(env.PORT, "0.0.0.0", () => {
    // eslint-disable-next-line no-console
    console.log(`[KhtaarCar] Server running on http://localhost:${env.PORT} (${env.NODE_ENV})`);
  });

  /**
   * Drain in-flight requests before exiting. Without this, a rolling deploy
   * can kill the process mid-booking and leave a payment half-recorded.
   */
  async function shutdown(signal: string) {
    // eslint-disable-next-line no-console
    console.log(`[KhtaarCar] ${signal} received, shutting down…`);
    server.close(async () => {
      await prisma.$disconnect();
      process.exit(0);
    });
    // Don't hang forever if a socket refuses to close.
    setTimeout(() => process.exit(1), 10_000).unref();
  }

  process.on("SIGTERM", () => void shutdown("SIGTERM"));
  process.on("SIGINT", () => void shutdown("SIGINT"));
}

startServer().catch((err) => {
  // eslint-disable-next-line no-console
  console.error("Failed to start server:", err);
  process.exit(1);
});
