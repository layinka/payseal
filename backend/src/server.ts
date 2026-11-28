import Fastify from "fastify";
import cookie from "@fastify/cookie";
import cors from "@fastify/cors";
import helmet from "@fastify/helmet";
import swagger from "@fastify/swagger";
import scalarApiReference from "@scalar/fastify-api-reference";
import { createBullBoard } from "@bull-board/api";
import { BullMQAdapter } from "@bull-board/api/bullMQAdapter";
import { FastifyAdapter } from "@bull-board/fastify";
import {
  serializerCompiler,
  validatorCompiler,
  jsonSchemaTransform,
} from "fastify-type-provider-zod";
import { env } from "./config.js";
import { sqlClient } from "./db/index.js";
import { emailQueue, schedulerQueue, startQueueWorkers } from "./queues/index.js";
import { registerApiRoutes } from "./routes/api.js";

async function buildServer() {
  const app = Fastify({
    logger: {
      level: "info",
    },
  });

  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);

  await app.register(helmet, {
    contentSecurityPolicy: false, // Allows Scalar UI & Bull Board assets cleanly
  });

  await app.register(cors, {
    origin: [env.appBaseUrl, "http://localhost:5173", "http://127.0.0.1:5173"],
    credentials: true,
  });

  await app.register(cookie, {
    secret: env.sessionSecret,
  });

  // Auto OpenAPI 3.1 Specification via Zod schemas
  await app.register(swagger, {
    openapi: {
      openapi: "3.1.0",
      info: {
        title: "PaySeal Zero-Knowledge Invoicing & Payroll API",
        description:
          "Node 24 + Fastify 5 + Drizzle ORM + PostgreSQL + BullMQ + Handlebars + Resend SMTP backend for PaySeal on QoreChain.",
        version: "1.0.0",
      },
      servers: [{ url: `http://localhost:${env.port}` }],
    },
    transform: jsonSchemaTransform,
  });

  // Scalar Interactive OpenAPI UI at /docs
  await app.register(scalarApiReference, {
    routePrefix: "/docs",
    configuration: {
      theme: "kepler",
      darkMode: true,
    },
  });

  // Bull Board Queue Dashboard at /admin/queues
  const serverAdapter = new FastifyAdapter();
  createBullBoard({
    queues: [new BullMQAdapter(emailQueue), new BullMQAdapter(schedulerQueue)],
    serverAdapter,
  });
  serverAdapter.setBasePath("/admin/queues");
  await app.register(serverAdapter.registerPlugin(), {
    prefix: "/admin/queues",
  });

  app.get("/health", async () => {
    return {
      status: "ok",
      service: "payseal-backend",
      docsUrl: `http://localhost:${env.port}/docs`,
      queuesUiUrl: `http://localhost:${env.port}/admin/queues`,
      timestamp: new Date().toISOString(),
    };
  });

  await registerApiRoutes(app);
  return app;
}

async function main() {
  const app = await buildServer();

  const workers = startQueueWorkers();

  await app.listen({ port: env.port, host: env.host });
  app.log.info(`PaySeal API listening on http://localhost:${env.port}`);
  app.log.info(`Scalar OpenAPI Docs:    http://localhost:${env.port}/docs`);
  app.log.info(`BullMQ Queue Dashboard: http://localhost:${env.port}/admin/queues`);

  const shutdown = async () => {
    await workers.emailWorker.close();
    await workers.schedulerWorker.close();
    await app.close();
    await sqlClient.end();
    process.exit(0);
  };

  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
