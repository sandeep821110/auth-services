import dotenv from "dotenv";
import app from "./src/app.js";
import connectDB, { waitForMongoConnection } from "./src/config/mongodb.js";
import { connectRabbit } from "./src/config/rabbitmq.js";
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
    
    // Connect to MongoDB with retry
    logger.info("Connecting to MongoDB...");
    await connectDB();
    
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