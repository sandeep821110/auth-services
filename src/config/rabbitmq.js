import amqp from "amqplib";
import { configDotenv } from "dotenv";
import logger from "../utils/logger.js";

configDotenv();

let channel;
let connection;

async function connectRabbit() {
  if (!process.env.RABBIT_URL) {
    logger.warn("RABBIT_URL not set - running without RabbitMQ (email queue disabled)");
    channel = null;
    connection = null;
    return;
  }
  try {
    const rabbitUrl = process.env.RABBIT_URL || "amqp://localhost:5672";

    connection = await amqp.connect(rabbitUrl);

    connection.on("error", (error) => {
      logger.error("RabbitMQ connection error:", error);
    });

    connection.on("close", () => {
      logger.warn("RabbitMQ connection closed");
    });

    channel = await connection.createChannel();

    await channel.assertQueue("email_queue", { durable: true });

    logger.info("RabbitMQ Connected Successfully");

  } catch (error) {
    logger.warn("Failed to connect to RabbitMQ:", error.message);
    throw error;
  }
}

function getChannel() {
  if (!channel) {
    throw new Error("RabbitMQ channel not initialized");
  }
  return channel;
}

function getConnection() {
  return connection;
}

export { connectRabbit, getChannel, getConnection };