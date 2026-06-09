import amqp from "amqplib";
import { configDotenv } from "dotenv";
import nodemailer from "nodemailer";
import logger from "../utils/logger.js";

function parseUserAgent(ua) {
  if (!ua || ua === "Unknown") return { browser: "Unknown", os: "Unknown" };

  let browser = "Unknown";
  let os = "Unknown";

  if (ua.includes("Chrome") && !ua.includes("Edg")) browser = "Chrome";
  else if (ua.includes("Firefox") && !ua.includes("Seamonkey")) browser = "Firefox";
  else if (ua.includes("Safari") && !ua.includes("Chrome")) browser = "Safari";
  else if (ua.includes("Edg")) browser = "Edge";
  else if (ua.includes("OPR") || ua.includes("Opera")) browser = "Opera";
  else if (ua.includes("MSIE") || ua.includes("Trident")) browser = "Internet Explorer";

  if (ua.includes("Windows NT 10")) os = "Windows 10";
  else if (ua.includes("Windows NT 11")) os = "Windows 11";
  else if (ua.includes("Windows NT 6.3")) os = "Windows 8.1";
  else if (ua.includes("Windows NT 6.1")) os = "Windows 7";
  else if (ua.includes("Windows")) os = "Windows";
  else if (ua.includes("Mac OS X")) os = "macOS";
  else if (ua.includes("Linux") && !ua.includes("Android")) os = "Linux";
  else if (ua.includes("Android")) os = "Android";
  else if (ua.includes("like Mac OS X")) os = "iOS";
  else if (ua.includes("CrOS")) os = "ChromeOS";

  return { browser, os };
}

async function getGeoLocation(ip) {
  if (!ip || ip === "Unknown" || ip === "127.0.0.1" || ip === "::1" || ip.startsWith("192.168.") || ip.startsWith("10.") || ip.startsWith("172.")) {
    return null;
  }
  try {
    const res = await fetch(`http://ip-api.com/json/${ip}?fields=status,country,city,regionName,isp`);
    const data = await res.json();
    if (data.status === "success") {
      return {
        country: data.country,
        city: data.city,
        region: data.regionName,
        isp: data.isp,
      };
    }
    return null;
  } catch {
    return null;
  }
}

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
              subject: "Your OTP Code - ChooseMood",
              html: `
                <div style="max-width: 520px; margin: 0 auto; font-family: 'Segoe UI', Roboto, Arial, sans-serif; background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); border-radius: 20px; padding: 2px;">
                  <div style="background: #ffffff; border-radius: 18px; padding: 40px 36px;">
                    <div style="text-align: center; margin-bottom: 28px;">
                      <div style="display: inline-flex; align-items: center; justify-content: center; width: 64px; height: 64px; background: linear-gradient(135deg, #667eea, #764ba2); border-radius: 50%; margin-bottom: 14px;">
                        <span style="font-size: 30px; line-height: 1;">&#127881;</span>
                      </div>
                      <h1 style="margin: 0; font-size: 24px; font-weight: 700; color: #1a1a2e;">Welcome to ChooseMood!</h1>
                      <p style="margin: 6px 0 0; color: #6b7280; font-size: 15px;">You're just one step away from exploring amazing products</p>
                    </div>

                    <p style="font-size: 15px; color: #374151; margin: 0 0 20px; line-height: 1.6;">Use the verification code below to complete your sign-in and start discovering products curated just for you.</p>

                    <div style="background: #f8fafc; border: 1px solid #e5e7eb; border-radius: 14px; padding: 28px 24px; text-align: center; margin-bottom: 20px;">
                      <p style="margin: 0 0 16px; font-size: 13px; color: #6b7280; text-transform: uppercase; letter-spacing: 1px; font-weight: 600;">Verification Code</p>
                      <div style="display: inline-block; background: #ffffff; border: 2px dashed #667eea; border-radius: 12px; padding: 16px 32px; margin-bottom: 8px;">
                        <span style="font-size: 42px; letter-spacing: 14px; font-weight: 800; color: #1a1a2e; font-family: 'SF Mono', 'Fira Code', 'Courier New', monospace;">${data.otp}</span>
                      </div>
                      <p style="margin: 14px 0 0; font-size: 14px; color: #991b1b;">
                        &#9200; This code expires in <strong>5 minutes</strong>
                      </p>
                    </div>

                    <div style="text-align: center; margin-bottom: 24px;">
                      <p style="margin: 0; font-size: 14px; color: #374151;">Not expecting this email?</p>
                      <p style="margin: 4px 0 0; font-size: 13px; color: #6b7280;">You can safely ignore it. Someone may have entered your email by accident.</p>
                    </div>

                    <div style="text-align: center; padding-top: 20px; border-top: 1px solid #e5e7eb;">
                      <p style="margin: 0 0 4px; font-size: 13px; color: #6b7280;">Happy shopping at <strong>ChooseMood</strong></p>
                      <p style="margin: 0; font-size: 12px; color: #9ca3af;">&copy; ${new Date().getFullYear()} ChooseMood. All rights reserved.</p>
                    </div>
                  </div>
                </div>
              `,
              text: `WELCOME TO CHOOSEMOOD!\n\nYou're just one step away from exploring amazing products.\n\nYour verification code is:\n\n${data.otp}\n\nThis code expires in 5 minutes.\n\nIf you did not request this, please ignore this email.`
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
                <div style="max-width: 560px; margin: 0 auto; font-family: 'Segoe UI', Roboto, Arial, sans-serif; background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); border-radius: 20px; padding: 2px;">
                  <div style="background: #ffffff; border-radius: 18px; padding: 40px 36px;">
                    <div style="text-align: center; margin-bottom: 28px;">
                      <div style="display: inline-flex; align-items: center; justify-content: center; width: 64px; height: 64px; background: linear-gradient(135deg, #667eea, #764ba2); border-radius: 50%; margin-bottom: 14px;">
                        <span style="font-size: 30px; line-height: 1;">&#127881;</span>
                      </div>
                      <h1 style="margin: 0; font-size: 24px; font-weight: 700; color: #1a1a2e;">Welcome to ChooseMood!</h1>
                      <p style="margin: 6px 0 0; color: #6b7280; font-size: 15px;">Your account has been created successfully</p>
                    </div>

                    <p style="font-size: 15px; color: #374151; margin: 0 0 8px;">Hello <strong>${name}</strong>,</p>
                    <p style="font-size: 15px; color: #374151; margin: 0 0 24px; line-height: 1.6;">We're thrilled to have you join our community! Start exploring our curated collection and find products that match your mood.</p>

                    <div style="background: #f8fafc; border: 1px solid #e5e7eb; border-radius: 12px; padding: 20px; margin-bottom: 24px;">
                      <table style="width: 100%; border-collapse: collapse;">
                        <tr>
                          <td style="padding: 8px 12px; width: 100px; font-size: 13px; font-weight: 600; color: #6b7280;">Email</td>
                          <td style="padding: 8px 12px; font-size: 14px; color: #111827;">${data.email}</td>
                        </tr>
                        <tr>
                          <td style="padding: 8px 12px; font-size: 13px; font-weight: 600; color: #6b7280;">Registered</td>
                          <td style="padding: 8px 12px; font-size: 14px; color: #111827;">${new Date().toLocaleString()}</td>
                        </tr>
                      </table>
                    </div>

                    <div style="text-align: center; margin-bottom: 24px;">
                      <p style="margin: 0 0 4px; font-size: 15px; color: #374151; font-weight: 600;">Happy Shopping!</p>
                      <p style="margin: 0; font-size: 13px; color: #6b7280;">Browse our latest collections and find your perfect style.</p>
                    </div>

                    <div style="background: #fef2f2; border: 1px solid #fecaca; border-radius: 10px; padding: 14px 18px; margin-bottom: 8px;">
                      <p style="margin: 0; font-size: 13px; color: #991b1b; line-height: 1.5;">If you did not create this account, please contact our support team immediately.</p>
                    </div>

                    <div style="text-align: center; padding-top: 20px; border-top: 1px solid #e5e7eb;">
                      <p style="margin: 0; font-size: 12px; color: #9ca3af;">&copy; ${new Date().getFullYear()} ChooseMood. All rights reserved.</p>
                    </div>
                  </div>
                </div>
              `,
              text: `WELCOME TO CHOOSEMOOD!\n\nHello ${name},\n\nYour account has been created successfully.\n\nEmail: ${data.email}\nRegistered: ${new Date().toLocaleString()}\n\nWe're thrilled to have you join our community!\n\nIf you did not create this account, please contact our support team immediately.`
            });
            break;
          }

          case "login-notification": {
            const name = data.name || "User";
            const device = parseUserAgent(data.userAgent);
            logger.info(`Login notification - IP: ${data.ip}, User-Agent: ${data.userAgent}`);
            const location = await getGeoLocation(data.ip);
            const timeStr = new Date().toLocaleString();
            const locationStr = location
              ? `${location.city}, ${location.region}, ${location.country}`
              : "Unknown";
            const deviceStr = `${device.browser} on ${device.os}`;

            const mapUrl = location
              ? `https://www.google.com/maps?q=${encodeURIComponent(locationStr)}`
              : null;

            await transporter.sendMail({
              from,
              to: data.email,
              subject: data.ip
                ? `New Sign-In from ${deviceStr}`
                : "New Sign-In to Your ChooseMood Account",
              html: `
                <div style="max-width: 560px; margin: 0 auto; font-family: 'Segoe UI', Roboto, Arial, sans-serif; background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); border-radius: 16px; padding: 2px;">
                  <div style="background: #ffffff; border-radius: 14px; padding: 40px 36px;">
                    <div style="text-align: center; margin-bottom: 28px;">
                      <div style="display: inline-block; width: 56px; height: 56px; background: linear-gradient(135deg, #667eea, #764ba2); border-radius: 50%; line-height: 56px; font-size: 28px; color: #fff; margin-bottom: 12px;">&#128274;</div>
                      <h1 style="margin: 0; font-size: 22px; font-weight: 700; color: #1a1a2e;">Account Sign-In</h1>
                      <p style="margin: 6px 0 0; color: #6b7280; font-size: 14px;">New sign-in detected on your account</p>
                    </div>

                    <p style="font-size: 15px; color: #374151; margin: 0 0 20px;">Hello <strong>${name}</strong>,</p>
                    <p style="font-size: 15px; color: #374151; margin: 0 0 24px; line-height: 1.5;">We noticed a new sign-in to your ChooseMood account. Here are the details:</p>

                    <div style="background: #f8fafc; border: 1px solid #e5e7eb; border-radius: 12px; padding: 20px; margin-bottom: 24px;">
                      <table style="width: 100%; border-collapse: collapse;">
                        <tr>
                          <td style="padding: 8px 12px; width: 90px; font-size: 13px; font-weight: 600; color: #6b7280; vertical-align: top;">Email</td>
                          <td style="padding: 8px 12px; font-size: 14px; color: #111827;">${data.email}</td>
                        </tr>
                        <tr>
                          <td style="padding: 8px 12px; font-size: 13px; font-weight: 600; color: #6b7280; vertical-align: top;">Time</td>
                          <td style="padding: 8px 12px; font-size: 14px; color: #111827;">${timeStr}</td>
                        </tr>
                        <tr>
                          <td style="padding: 8px 12px; font-size: 13px; font-weight: 600; color: #6b7280; vertical-align: top;">Device</td>
                          <td style="padding: 8px 12px; font-size: 14px; color: #111827;">${deviceStr}</td>
                        </tr>
                        <tr>
                          <td style="padding: 8px 12px; font-size: 13px; font-weight: 600; color: #6b7280; vertical-align: top;">IP Address</td>
                          <td style="padding: 8px 12px; font-size: 14px; color: #111827; font-family: 'SF Mono', 'Fira Code', monospace;">${data.ip || "Unknown"}</td>
                        </tr>
                        <tr>
                          <td style="padding: 8px 12px; font-size: 13px; font-weight: 600; color: #6b7280; vertical-align: top;">Location</td>
                          <td style="padding: 8px 12px; font-size: 14px; color: #111827;">${locationStr}${mapUrl ? ` &mdash; <a href="${mapUrl}" style="color: #667eea; text-decoration: underline; font-size: 13px;">View Map</a>` : ""}</td>
                        </tr>
                        ${location?.isp ? `
                        <tr>
                          <td style="padding: 8px 12px; font-size: 13px; font-weight: 600; color: #6b7280; vertical-align: top;">ISP</td>
                          <td style="padding: 8px 12px; font-size: 14px; color: #111827;">${location.isp}</td>
                        </tr>
                        ` : ""}
                      </table>
                    </div>

                    <div style="background: #fef2f2; border: 1px solid #fecaca; border-radius: 10px; padding: 14px 18px; margin-bottom: 24px;">
                      <p style="margin: 0; font-size: 13px; color: #991b1b; line-height: 1.5;">Didn't recognize this activity? Please <strong>change your password</strong> immediately and contact our support team.</p>
                    </div>

                    <div style="text-align: center; margin-top: 24px; padding-top: 20px; border-top: 1px solid #e5e7eb;">
                      <p style="margin: 0 0 16px; font-size: 13px; color: #6b7280;">If this was you, no further action is needed.</p>
                      <p style="margin: 0; font-size: 12px; color: #9ca3af;">&copy; ${new Date().getFullYear()} ChooseMood. All rights reserved.</p>
                    </div>
                  </div>
                </div>
              `,
              text: `ACCOUNT SIGN-IN NOTIFICATION\n\nHello ${name},\n\nWe detected a new sign-in to your ChooseMood account.\n\nEmail: ${data.email}\nTime: ${timeStr}\nDevice: ${deviceStr}\nIP Address: ${data.ip || "Unknown"}\nLocation: ${locationStr}${location?.isp ? `\nISP: ${location.isp}` : ""}\n\nIf this was you, no further action is needed.\nIf you did not sign in, please change your password and contact support immediately.`
            });
            break;
          }

          case "order-confirmation": {
            const { name, order } = data;
            const orderName = name || "Valued Customer";
            const orderNum = order?.orderNumber || (order?._id ? String(order._id).slice(-8).toUpperCase() : "N/A");
            const orderDate = order?.createdAt ? new Date(order.createdAt).toLocaleString() : new Date().toLocaleString();
            const payStatus = (order?.paymentStatus || "").toLowerCase();
            const isPaid = payStatus === "paid" || payStatus === "paID" || payStatus === "completed";
            const itemsHtml = (order?.items || []).map((item, i) => `
              <tr${i % 2 === 0 ? ' style="background: #fafbfc;"' : ''}>
                <td style="padding: 10px 12px; border-bottom: 1px solid #e5e7eb; font-size: 14px; color: #1a1a2e;">${item.name || "Item"}</td>
                <td style="padding: 10px 12px; border-bottom: 1px solid #e5e7eb; text-align: center; font-size: 14px; color: #374151;">${item.quantity || 1}</td>
                <td style="padding: 10px 12px; border-bottom: 1px solid #e5e7eb; text-align: right; font-size: 14px; color: #374151;">₹${(item.price || 0).toFixed(2)}</td>
                <td style="padding: 10px 12px; border-bottom: 1px solid #e5e7eb; text-align: right; font-size: 14px; color: #1a1a2e; font-weight: 600;">₹${((item.price || 0) * (item.quantity || 1)).toFixed(2)}</td>
              </tr>
            `).join("");

            await transporter.sendMail({
              from,
              to: data.email,
              subject: `Order Confirmed - ${orderNum}`,
              html: `
                <div style="max-width: 560px; margin: 0 auto; font-family: 'Segoe UI', Roboto, Arial, sans-serif; background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); border-radius: 20px; padding: 2px;">
                  <div style="background: #ffffff; border-radius: 18px; padding: 40px 36px; position: relative; overflow: hidden;">
                    <!-- Celebration Confetti Dots -->
                    <div style="position: absolute; top: 0; left: 0; width: 100%; height: 100%; pointer-events: none; overflow: hidden;">
                      <span style="position: absolute; top: 8%; left: 8%; width: 8px; height: 8px; background: #667eea; border-radius: 50%; opacity: 0.3;"></span>
                      <span style="position: absolute; top: 12%; right: 15%; width: 6px; height: 6px; background: #764ba2; border-radius: 50%; opacity: 0.3;"></span>
                      <span style="position: absolute; top: 20%; left: 50%; width: 10px; height: 10px; background: #fbbf24; border-radius: 50%; opacity: 0.25;"></span>
                      <span style="position: absolute; bottom: 20%; left: 10%; width: 7px; height: 7px; background: #10b981; border-radius: 50%; opacity: 0.25;"></span>
                      <span style="position: absolute; bottom: 15%; right: 10%; width: 9px; height: 9px; background: #f472b6; border-radius: 50%; opacity: 0.25;"></span>
                    </div>

                    <!-- Success Icon with Animated Ring -->
                    <div style="text-align: center; margin-bottom: 24px;">
                      <div style="display: inline-flex; align-items: center; justify-content: center; width: 72px; height: 72px; background: linear-gradient(135deg, #10b981, #059669); border-radius: 50%; margin-bottom: 16px; box-shadow: 0 4px 20px rgba(16,185,129,0.3);">
                        <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="#ffffff" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
                          <polyline points="20 6 9 17 4 12"></polyline>
                        </svg>
                      </div>
                      <h1 style="margin: 0; font-size: 26px; font-weight: 800; color: #1a1a2e;">Order Confirmed! &#127881;</h1>
                      <p style="margin: 8px 0 0; color: #6b7280; font-size: 15px;">Thank you for your purchase, <strong style="color: #1a1a2e;">${orderName}</strong></p>
                    </div>

                    <!-- Order Number Banner -->
                    <div style="background: linear-gradient(135deg, #667eea, #764ba2); border-radius: 12px; padding: 20px 24px; margin-bottom: 28px; text-align: center;">
                      <p style="margin: 0 0 4px; font-size: 12px; color: rgba(255,255,255,0.75); text-transform: uppercase; letter-spacing: 1.5px; font-weight: 600;">Order Number</p>
                      <p style="margin: 0; font-size: 24px; color: #ffffff; font-weight: 800; letter-spacing: 1px;">${orderNum}</p>
                    </div>

                    <!-- Order Info -->
                    <div style="background: #f8fafc; border: 1px solid #e5e7eb; border-radius: 12px; padding: 16px 20px; margin-bottom: 28px;">
                      <table style="width: 100%; border-collapse: collapse;">
                        <tr>
                          <td style="padding: 6px 8px; font-size: 13px; font-weight: 600; color: #6b7280; width: 1px; white-space: nowrap;">Order Date</td>
                          <td style="padding: 6px 8px; font-size: 14px; color: #111827;">${orderDate}</td>
                        </tr>
                        <tr>
                          <td style="padding: 6px 8px; font-size: 13px; font-weight: 600; color: #6b7280;">Payment</td>
                          <td style="padding: 6px 8px; font-size: 14px; color: #111827;">${order?.paymentMethod || "N/A"} <span style="display: inline-block; background: ${isPaid ? "#d1fae5" : "#fef3c7"}; color: ${isPaid ? "#065f46" : "#92400e"}; font-size: 11px; font-weight: 700; padding: 2px 8px; border-radius: 6px; margin-left: 6px; text-transform: uppercase;">${isPaid ? "Paid" : (order?.paymentStatus || "Pending")}</span></td>
                        </tr>
                      </table>
                    </div>

                    <!-- Order Items -->
                    <h2 style="margin: 0 0 16px; font-size: 18px; font-weight: 700; color: #1a1a2e;">Order Items</h2>
                    <table style="width: 100%; border-collapse: collapse; border-radius: 10px; overflow: hidden; border: 1px solid #e5e7eb;">
                      <thead>
                        <tr style="background: #f3f4f6;">
                          <th style="padding: 10px 12px; text-align: left; font-size: 12px; font-weight: 700; color: #6b7280; text-transform: uppercase; letter-spacing: 0.5px;">Item</th>
                          <th style="padding: 10px 12px; text-align: center; font-size: 12px; font-weight: 700; color: #6b7280; text-transform: uppercase; letter-spacing: 0.5px;">Qty</th>
                          <th style="padding: 10px 12px; text-align: right; font-size: 12px; font-weight: 700; color: #6b7280; text-transform: uppercase; letter-spacing: 0.5px;">Price</th>
                          <th style="padding: 10px 12px; text-align: right; font-size: 12px; font-weight: 700; color: #6b7280; text-transform: uppercase; letter-spacing: 0.5px;">Total</th>
                        </tr>
                      </thead>
                      <tbody>
                        ${itemsHtml}
                      </tbody>
                    </table>

                    <!-- Total -->
                    <div style="margin-top: 16px; padding: 16px 20px; background: #f8fafc; border: 1px solid #e5e7eb; border-radius: 12px;">
                      <div style="display: flex; justify-content: space-between; align-items: center;">
                        <span style="font-size: 16px; font-weight: 700; color: #1a1a2e;">Total Amount</span>
                        <span style="font-size: 24px; font-weight: 800; color: #667eea;">₹${(order?.totalAmount || 0).toFixed(2)}</span>
                      </div>
                    </div>

                    <!-- Shipping Address -->
                    ${order?.shippingAddress ? `
                      <div style="margin-top: 28px;">
                        <h2 style="margin: 0 0 12px; font-size: 18px; font-weight: 700; color: #1a1a2e;">Shipping Address</h2>
                        <div style="background: #f8fafc; border: 1px solid #e5e7eb; border-radius: 12px; padding: 16px 20px;">
                          <p style="margin: 0 0 4px; font-size: 15px; font-weight: 600; color: #1a1a2e;">${order.shippingAddress.fullName || ""}</p>
                          <p style="margin: 4px 0; font-size: 14px; color: #374151; line-height: 1.5;">${order.shippingAddress.addressLine1 || ""}${order.shippingAddress.addressLine2 ? ", " + order.shippingAddress.addressLine2 : ""}</p>
                          <p style="margin: 4px 0; font-size: 14px; color: #374151;">${order.shippingAddress.city || ""}, ${order.shippingAddress.state || ""} - ${order.shippingAddress.pincode || ""}</p>
                          <p style="margin: 4px 0 0; font-size: 14px; color: #374151;">&#128222; ${order.shippingAddress.phone || ""}</p>
                        </div>
                      </div>
                    ` : ""}

                    <!-- Footer -->
                    <div style="text-align: center; margin-top: 28px; padding-top: 20px; border-top: 1px solid #e5e7eb;">
                      <p style="margin: 0 0 4px; font-size: 14px; color: #374151;">We'll notify you once your order is shipped. &#128666;</p>
                      <p style="margin: 0 0 16px; font-size: 13px; color: #6b7280;">Questions? Contact our support team &mdash; we're here to help!</p>
                      <p style="margin: 0; font-size: 12px; color: #9ca3af;">&copy; ${new Date().getFullYear()} ChooseMood. All rights reserved.</p>
                    </div>
                  </div>
                </div>
              `,
              text: `ORDER CONFIRMED - ${orderNum}\n\nThank you for your purchase, ${orderName}!\n\nOrder Number: ${orderNum}\nOrder Date: ${orderDate}\nPayment Method: ${order?.paymentMethod || "N/A"}\nPayment Status: ${order?.paymentStatus || "N/A"}\n\n--- ORDER ITEMS ---\n${(order?.items || []).map(item => `${item.name || "Item"} x${item.quantity || 1} - ₹${((item.price || 0) * (item.quantity || 1)).toFixed(2)}`).join("\n")}\n\nTotal Amount: ₹${(order?.totalAmount || 0).toFixed(2)}\n\n${order?.shippingAddress ? `Shipping To:\n${order.shippingAddress.fullName || ""}\n${order.shippingAddress.addressLine1 || ""}${order.shippingAddress.addressLine2 ? ", " + order.shippingAddress.addressLine2 : ""}\n${order.shippingAddress.city || ""}, ${order.shippingAddress.state || ""} - ${order.shippingAddress.pincode || ""}\nPhone: ${order.shippingAddress.phone || ""}\n\n` : ""}We'll notify you once your order is shipped.\n\nIf you have any questions, please contact our support team.`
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