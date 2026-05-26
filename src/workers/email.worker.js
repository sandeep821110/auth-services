import amqp from "amqplib";
import { configDotenv } from "dotenv";
import nodemailer from "nodemailer";
import logger from "../utils/logger.js";

configDotenv();

let connection;
let channel;

async function startWorker() {
  try {
    // Validate environment variables
    const email = process.env.EMAIL_USER || process.env.EMAIL;
    const emailPass = process.env.EMAIL_PASS;
    
    if (!process.env.RABBIT_URL) {
      logger.warn("RABBIT_URL not set - email worker disabled");
      logger.info("Email worker idling - configure RABBIT_URL to enable");
      await new Promise(() => {});
      return;
    }
    
    if (!email || !emailPass) {
      logger.warn("EMAIL/EMAIL_PASS not configured - email worker disabled");
      logger.info("Email worker idling - configure EMAIL and EMAIL_PASS to enable");
      await new Promise(() => {});
      return;
    }

    // Connect to RabbitMQ
    connection = await amqp.connect(process.env.RABBIT_URL);
    channel = await connection.createChannel();

    await channel.assertQueue("email_queue", { durable: true });

    logger.info("Email Worker started successfully");

    // Configure email transporter
    const from = process.env.EMAIL_FROM || email;

    const transporter = nodemailer.createTransport({
      service: "gmail",
      auth: {
        user: email,
        pass: emailPass
      }
    });

    // Test email connection
    await transporter.verify();
    logger.info("Email service verified");

    // Consume messages
    channel.consume("email_queue", async (msg) => {
      try {
        if (!msg) return;

        const data = JSON.parse(msg.content.toString());

        if (!data.email) {
          logger.warn("Invalid message data received - missing email");
          channel.ack(msg);
          return;
        }

        const type = data.type || "otp";

        switch (type) {
          case "otp": {
            if (!data.otp) {
              logger.warn("OTP message missing otp field");
              channel.ack(msg);
              return;
            }
            await transporter.sendMail({
              from,
              to: data.email,
              subject: "Your OTP Code",
              html: `
                <h2>Welcome to Our Service</h2>
                <p>Your One-Time Password (OTP) is:</p>
                <h1 style="color: #007bff; font-size: 36px; letter-spacing: 5px;">${data.otp}</h1>
                <p>This code will expire in 5 minutes.</p>
                <p style="color: #666; font-size: 12px;">If you did not request this code, please ignore this email.</p>
              `,
              text: `Your OTP is ${data.otp}. This code will expire in 5 minutes.`
            });
            break;
          }

          case "signup-notification": {
            const name = data.name || "User";
            await transporter.sendMail({
              from,
              to: data.email,
              subject: "Welcome to ChooseMood - Account Created Successfully",
              html: `
                <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
                  <h2 style="color: #4a90d9;">Welcome to ChooseMood, ${name}!</h2>
                  <p>Your account has been created successfully.</p>
                  <p>We're thrilled to have you join our community. Start exploring our curated collection and find products that match your mood.</p>
                  <div style="margin: 20px 0; padding: 15px; background-color: #f5f5f5; border-radius: 5px;">
                    <p style="margin: 0;"><strong>Email:</strong> ${data.email}</p>
                    <p style="margin: 5px 0 0 0;"><strong>Registered:</strong> ${new Date().toLocaleString()}</p>
                  </div>
                  <p>Happy shopping!</p>
                  <p style="color: #666; font-size: 12px;">If you did not create this account, please contact our support team immediately.</p>
                </div>
              `,
              text: `Welcome to ChooseMood, ${name}!\n\nYour account has been created successfully.\n\nEmail: ${data.email}\nRegistered: ${new Date().toLocaleString()}\n\nHappy shopping!`
            });
            break;
          }

          case "login-notification": {
            const name = data.name || "User";
            await transporter.sendMail({
              from,
              to: data.email,
              subject: "New Sign-In to Your ChooseMood Account",
              html: `
                <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
                  <h2 style="color: #4a90d9;">Account Sign-In Notification</h2>
                  <p>Hello ${name},</p>
                  <p>We detected a new sign-in to your ChooseMood account.</p>
                  <div style="margin: 20px 0; padding: 15px; background-color: #f5f5f5; border-radius: 5px;">
                    <p style="margin: 0;"><strong>Email:</strong> ${data.email}</p>
                    <p style="margin: 5px 0 0 0;"><strong>Time:</strong> ${new Date().toLocaleString()}</p>
                  </div>
                  <p>If this was you, no further action is needed.</p>
                  <p style="color: #666; font-size: 12px;">If you did not sign in to your account, please change your password and contact support immediately.</p>
                </div>
              `,
              text: `Account Sign-In Notification\n\nHello ${name},\n\nWe detected a new sign-in to your ChooseMood account.\n\nEmail: ${data.email}\nTime: ${new Date().toLocaleString()}\n\nIf this was you, no further action is needed.`
            });
            break;
          }

          case "order-confirmation": {
            const { name, order } = data;
            const orderName = name || "Valued Customer";
            const itemsHtml = (order?.items || []).map(item => `
              <tr>
                <td style="padding: 8px; border-bottom: 1px solid #ddd;">${item.name || "Item"}</td>
                <td style="padding: 8px; border-bottom: 1px solid #ddd; text-align: center;">${item.quantity || 1}</td>
                <td style="padding: 8px; border-bottom: 1px solid #ddd; text-align: right;">₹${(item.price || 0).toFixed(2)}</td>
                <td style="padding: 8px; border-bottom: 1px solid #ddd; text-align: right;">₹${((item.price || 0) * (item.quantity || 1)).toFixed(2)}</td>
              </tr>
            `).join("");

            await transporter.sendMail({
              from,
              to: data.email,
              html: `
                <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
                  <h2 style="color: #4a90d9;">Thank You for Your Order, ${orderName}!</h2>
                  <p>Your order has been placed successfully.</p>
                  <div style="margin: 20px 0; padding: 15px; background-color: #f5f5f5; border-radius: 5px;">
                    <p style="margin: 0;"><strong>Order ID:</strong> #${order?._id ? String(order._id).slice(-8).toUpperCase() : "N/A"}</p>
                    <p style="margin: 5px 0 0 0;"><strong>Order Date:</strong> ${order?.createdAt ? new Date(order.createdAt).toLocaleString() : new Date().toLocaleString()}</p>
                    <p style="margin: 5px 0 0 0;"><strong>Payment Method:</strong> ${order?.paymentMethod || "N/A"}</p>
                    <p style="margin: 5px 0 0 0;"><strong>Payment Status:</strong> ${order?.paymentStatus || "N/A"}</p>
                  </div>

                  <h3>Order Items</h3>
                  <table style="width: 100%; border-collapse: collapse;">
                    <thead>
                      <tr style="background-color: #f5f5f5;">
                        <th style="padding: 8px; text-align: left; border-bottom: 2px solid #ddd;">Item</th>
                        <th style="padding: 8px; text-align: center; border-bottom: 2px solid #ddd;">Qty</th>
                        <th style="padding: 8px; text-align: right; border-bottom: 2px solid #ddd;">Price</th>
                        <th style="padding: 8px; text-align: right; border-bottom: 2px solid #ddd;">Total</th>
                      </tr>
                    </thead>
                    <tbody>
                      ${itemsHtml}
                    </tbody>
                    <tfoot>
                      <tr>
                        <td colspan="3" style="padding: 8px; text-align: right; font-weight: bold;">Total Amount:</td>
                        <td style="padding: 8px; text-align: right; font-weight: bold; color: #4a90d9;">₹${(order?.totalAmount || 0).toFixed(2)}</td>
                      </tr>
                    </tfoot>
                  </table>

                  ${order?.shippingAddress ? `
                    <h3>Shipping Address</h3>
                    <div style="margin: 10px 0; padding: 15px; background-color: #f9f9f9; border-radius: 5px;">
                      <p style="margin: 0;"><strong>${order.shippingAddress.fullName || ""}</strong></p>
                      <p style="margin: 5px 0 0 0;">${order.shippingAddress.addressLine1 || ""}${order.shippingAddress.addressLine2 ? ", " + order.shippingAddress.addressLine2 : ""}</p>
                      <p style="margin: 5px 0 0 0;">${order.shippingAddress.city || ""}, ${order.shippingAddress.state || ""} - ${order.shippingAddress.pincode || ""}</p>
                      <p style="margin: 5px 0 0 0;">Phone: ${order.shippingAddress.phone || ""}</p>
                    </div>
                  ` : ""}

                  <p>We will notify you once your order is shipped.</p>
                  <p style="color: #666; font-size: 12px;">If you have any questions, please contact our support team.</p>
                </div>
              `,
              text: `Thank You for Your Order, ${orderName}!\n\nOrder ID: #${order?._id ? String(order._id).slice(-8).toUpperCase() : "N/A"}\nOrder Date: ${order?.createdAt ? new Date(order.createdAt).toLocaleString() : new Date().toLocaleString()}\nPayment Method: ${order?.paymentMethod || "N/A"}\nPayment Status: ${order?.paymentStatus || "N/A"}\n\nTotal Amount: ₹${(order?.totalAmount || 0).toFixed(2)}\n\nWe will notify you once your order is shipped.`
            });
            break;
          }

          default: {
            logger.warn(`Unknown email type: ${type}`);
            channel.ack(msg);
            return;
          }
        }

        logger.info(`Email sent successfully to: ${data.email} (type: ${type})`);
        channel.ack(msg);

      } catch (error) {
        logger.error("Error processing message:", error);
        channel.nack(msg, false, true); // Requeue message
      }
    }, { noAck: false });

    // Graceful shutdown
    process.on("SIGTERM", () => {
      logger.info("SIGTERM received: closing worker");
      gracefulShutdown();
    });

    process.on("SIGINT", () => {
      logger.info("SIGINT received: closing worker");
      gracefulShutdown();
    });

  } catch (error) {
    logger.error("Failed to start email worker:", error);
    process.exit(1);
  }
}

async function gracefulShutdown() {
  try {
    if (channel) {
      await channel.close();
      logger.info("Channel closed");
    }
    if (connection) {
      await connection.close();
      logger.info("Connection closed");
    }
    process.exit(0);
  } catch (error) {
    logger.error("Error during shutdown:", error);
    process.exit(1);
  }
}

// Start worker
startWorker();