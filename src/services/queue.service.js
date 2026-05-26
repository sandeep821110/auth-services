import { getChannel, getConnection } from "../config/rabbitmq.js";
import logger from "../utils/logger.js";

export const sendEmailQueue = async (data) => {
  try {
    if (!data || !data.email) {
      throw new Error("Invalid queue data: email is required");
    }

    const connection = getConnection();
    if (!connection) {
      logger.warn("RabbitMQ not connected. Email queue disabled.");
      logger.warn(`Email not queued for: ${data.email}`);
      return false;
    }

    const channel = getChannel();

    const success = channel.sendToQueue(
      "email_queue",
      Buffer.from(JSON.stringify(data)),
      { persistent: true }
    );

    if (!success) {
      logger.warn("Queue buffer full, waiting...");
    }

    logger.info(`Email queued for: ${data.email}`);
    return success;

  } catch (error) {
    logger.error("Error sending to email queue:", error);
    return false;
  }
};

export default { sendEmailQueue };
