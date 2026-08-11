import dotenv from "dotenv";
import app from "./src/app.js";
import connectDB, { waitForMongoConnection } from "./src/config/mongodb.js";
import { connectRabbit } from "./src/config/rabbitmq.js";
import { cleanupSessions } from "./src/services/session.service.js";
import logger from "./src/utils/logger.js";
import https from "https";
import fs from "fs";
import path from "path";

dotenv.config();

const PORT = process.env.PORT || 5000;

let server;

if (process.env.NODE_ENV !== "production") {
  const keyPath = path.join(process.cwd(), "localhost-key.pem");
  const certPath = path.join(process.cwd(), "localhost.pem");
  if (fs.existsSync(keyPath) && fs.existsSync(certPath)) {
    server = https.createServer(
      { key: fs.readFileSync(keyPath), cert: fs.readFileSync(certPath) },
      app
    );
  }
}

async function start() {
  try {
    logger.info("Initializing Auth Service...");
    
    // Process-level error handlers: log then exit so the supervisor can restart
    process.on("unhandledRejection", (reason) => {
      logger.error("Unhandled promise rejection:", reason);
    });
    process.on("uncaughtException", (error) => {
      logger.error("Uncaught exception:", error);
      process.exit(1);
    });

    // Connect to MongoDB with retry
    logger.info("Connecting to MongoDB...");
    await connectDB();

    if (!process.env.JWT_ACCESS_SECRET || !process.env.JWT_REFRESH_SECRET) {
      throw new Error(
        "JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must be set. Refusing to start."
      );
    }
    
    // Wait for MongoDB to be ready (useful for slow connections)
    const mongoReady = await waitForMongoConnection(20000);
    if (mongoReady) {
      logger.info("MongoDB connection ready");
    } else {
      logger.warn("MongoDB connection pending - buffering queries");
    }

    // Connect to RabbitMQ (optional in development)
    try {
      logger.info("Connecting to RabbitMQ...");
      await connectRabbit();
      logger.info("RabbitMQ connected successfully");
    } catch (error) {
      if (process.env.NODE_ENV === "production") {
        logger.error("RabbitMQ connection required in production");
        throw error;
      }
      logger.warn("RabbitMQ not available - email queue functionality disabled");
    }

    // Auto-delete expired/invalid sessions from the database periodically
    const cleanupIntervalMinutes =
      parseInt(process.env.SESSION_CLEANUP_INTERVAL_MINUTES, 10) || 1;
    const revokedCleanupAgeMinutes =
      parseInt(process.env.SESSION_REVOKED_CLEANUP_AGE_MINUTES, 10) || 5;
    const runSessionCleanup = async () => {
      try {
        const deleted = await cleanupSessions({
          maxRevokedAgeMs: revokedCleanupAgeMinutes * 60 * 1000,
        });
        if (deleted > 0) {
          logger.info(`Session cleanup removed ${deleted} session(s)`);
        }
      } catch (err) {
        logger.error("Session cleanup job failed:", err);
      }
    };
    runSessionCleanup();
    const cleanupTimer = setInterval(
      runSessionCleanup,
      cleanupIntervalMinutes * 60 * 1000
    );
    cleanupTimer.unref();
    logger.info(
      `Session auto-cleanup scheduled every ${cleanupIntervalMinutes} min`
    );

    // Start server
    if (!server) {
      server = app.listen(PORT, () => {
        logger.info(`✓ Auth Service running on port ${PORT}`);
        logger.info(`✓ Environment: ${process.env.NODE_ENV}`);
        logger.info(`✓ API ready at http://localhost:${PORT}`);
      });
    } else {
      server.listen(PORT, () => {
        logger.info(`✓ Auth Service running on https://localhost:${PORT}`);
        logger.info(`✓ Environment: ${process.env.NODE_ENV}`);
      });
    }

    // Graceful shutdown
    process.on("SIGTERM", () => {
      logger.info("SIGTERM signal received: closing HTTP server");
      server.close(() => {
        logger.info("HTTP server closed");
        process.exit(0);
      });
    });

    process.on("SIGINT", () => {
      logger.info("SIGINT signal received: closing HTTP server");
      server.close(() => {
        logger.info("HTTP server closed");
        process.exit(0);
      });
    });

  } catch (error) {
    logger.error("Failed to start server:", error);
    process.exit(1);
  }
}

start();