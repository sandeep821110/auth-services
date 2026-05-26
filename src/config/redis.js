import { createClient } from "redis";
import { configDotenv } from "dotenv";
import logger from "../utils/logger.js";

configDotenv();

if (!process.env.REDIS_URL) {
  logger.warn("REDIS_URL not set, using default");
}

const client = createClient({
  url: process.env.REDIS_URL || "redis://localhost:6379"
});

client.on("error", (error) => {
  logger.error("Redis client error:", error);
});

client.on("connect", () => {
  logger.info("Redis Connected Successfully");
});

client.on("ready", () => {
  logger.info("Redis ready to accept commands");
});

client.on("reconnecting", () => {
  logger.warn("Redis reconnecting...");
});

client.connect();

export default client;