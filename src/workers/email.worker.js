import amqp from "amqplib";
import { configDotenv } from "dotenv";
import nodemailer from "nodemailer";
import geoip from "geoip-lite";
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
    const geo = geoip.lookup(ip);
    if (geo) {
      return {
        country: geo.country,
        city: geo.city || "Unknown",
        region: geo.region || "Unknown",
        isp: null,
      };
    }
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

    // Configure email transporters
    const from = process.env.EMAIL_FROM || email;
    const customerEmail = process.env.CUSTOMER_EMAIL || process.env.EMAIL;
    const customerEmailPass = process.env.CUSTOMER_EMAIL_PASS || process.env.EMAIL_PASS;
    const customerFrom = process.env.CUSTOMER_EMAIL_FROM || process.env.EMAIL_FROM || customerEmail;

    const riderTransporter = nodemailer.createTransport({
      service: "gmail",
      auth: {
        user: email,
        pass: emailPass
      }
    });

    const customerTransporter = nodemailer.createTransport({
      service: "gmail",
      auth: {
        user: customerEmail,
        pass: customerEmailPass
      }
    });

    const riderTypes = new Set(["rider-otp", "out-for-delivery", "delivery-confirmed", "otp-delivery"]);
    const getEmailConfig = (type) => riderTypes.has(type)
      ? { transporter: riderTransporter, from }
      : { transporter: customerTransporter, from: customerFrom };

    // Test email connections
    await riderTransporter.verify();
    await customerTransporter.verify();
    logger.info("Email services verified");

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
            const { transporter, from: mailFrom } = getEmailConfig(type);
            await transporter.sendMail({
              from: mailFrom,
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

          case "rider-otp": {
            if (!data.otp) {
              logger.warn("Rider OTP message missing otp field");
              channel.ack(msg);
              return;
            }
            const { transporter, from: mailFrom } = getEmailConfig(type);
            await transporter.sendMail({
              from: mailFrom,
              to: data.email,
              subject: "Your Rider OTP Code - Rocket Rush Express",
              html: `
                <div style="max-width: 520px; margin: 0 auto; font-family: 'Segoe UI', Roboto, Arial, sans-serif; background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); border-radius: 20px; padding: 2px;">
                  <div style="background: #ffffff; border-radius: 18px; padding: 40px 36px;">
                    <div style="text-align: center; margin-bottom: 28px;">
                      <div style="display: inline-flex; align-items: center; justify-content: center; width: 64px; height: 64px; background: linear-gradient(135deg, #667eea, #764ba2); border-radius: 50%; margin-bottom: 14px;">
                        <span style="font-size: 30px; line-height: 1;">&#128690;</span>
                      </div>
                      <h1 style="margin: 0; font-size: 24px; font-weight: 700; color: #1a1a2e;">Rider Verification</h1>
                      <p style="margin: 6px 0 0; color: #6b7280; font-size: 15px;">Complete your rider sign-in to start delivering</p>
                    </div>
                    <p style="font-size: 15px; color: #374151; margin: 0 0 20px; line-height: 1.6;">Use the verification code below to complete your sign-in as a delivery rider.</p>
                    <div style="background: #f8fafc; border: 1px solid #e5e7eb; border-radius: 14px; padding: 28px 24px; text-align: center; margin-bottom: 20px;">
                      <p style="margin: 0 0 16px; font-size: 13px; color: #6b7280; text-transform: uppercase; letter-spacing: 1px; font-weight: 600;">Verification Code</p>
                      <div style="display: inline-block; background: #ffffff; border: 2px dashed #667eea; border-radius: 12px; padding: 16px 32px; margin-bottom: 8px;">
                        <span style="font-size: 42px; letter-spacing: 14px; font-weight: 800; color: #1a1a2e; font-family: monospace;">${data.otp}</span>
                      </div>
                      <p style="margin: 14px 0 0; font-size: 14px; color: #991b1b;">&#9200; This code expires in <strong>5 minutes</strong></p>
                    </div>
                    <div style="text-align: center; padding-top: 20px; border-top: 1px solid #e5e7eb;">
                      <p style="margin: 0 0 4px; font-size: 13px; color: #6b7280;">Team <strong>Rocket Rush Express</strong></p>
                      <p style="margin: 0; font-size: 12px; color: #9ca3af;">&copy; ${new Date().getFullYear()} Rocket Rush Express. All rights reserved.</p>
                    </div>
                  </div>
                </div>
              `,
              text: `Rider OTP Verification\n\nYour rider OTP code is: ${data.otp}\n\nThis code expires in 5 minutes.\n\n© ${new Date().getFullYear()} Rocket Rush Express.`
            });
            break;
          }

          case "otp-admin": {
            if (!data.otp) {
              logger.warn("OTP admin message missing otp field");
              channel.ack(msg);
              return;
            }
            const { transporter, from: mailFrom } = getEmailConfig(type);
            await transporter.sendMail({
              from: mailFrom,
              to: data.email,
              subject: "Admin OTP - ChooseMood Admin",
              html: `
                <div style="max-width: 520px; margin: 0 auto; font-family: 'Segoe UI', Roboto, Arial, sans-serif; background: linear-gradient(135deg, #1e3a5f 0%, #2d6a9f 100%); border-radius: 20px; padding: 2px;">
                  <div style="background: #ffffff; border-radius: 18px; padding: 40px 36px;">
                    <div style="text-align: center; margin-bottom: 28px;">
                      <h1 style="margin: 0; font-size: 24px; font-weight: 700; color: #1e3a5f;">ChooseMood Admin</h1>
                      <p style="margin: 6px 0 0; color: #6b7280; font-size: 15px;">Administrator Verification</p>
                    </div>

                    <p style="font-size: 15px; color: #374151; margin: 0 0 20px; line-height: 1.6;">Use the verification code below to complete your admin sign-in.</p>

                    <div style="background: #f8fafc; border: 1px solid #e5e7eb; border-radius: 14px; padding: 28px 24px; text-align: center; margin-bottom: 20px;">
                      <p style="margin: 0 0 16px; font-size: 13px; color: #6b7280; text-transform: uppercase; letter-spacing: 1px; font-weight: 600;">Admin Verification Code</p>
                      <div style="display: inline-block; background: #ffffff; border: 2px dashed #2d6a9f; border-radius: 12px; padding: 16px 32px; margin-bottom: 8px;">
                        <span style="font-size: 42px; letter-spacing: 14px; font-weight: 800; color: #1e3a5f; font-family: 'SF Mono', 'Fira Code', 'Courier New', monospace;">${data.otp}</span>
                      </div>
                      <p style="margin: 14px 0 0; font-size: 14px; color: #991b1b;">
                        &#9200; This code expires in <strong>5 minutes</strong>
                      </p>
                    </div>

                    <div style="text-align: center; padding-top: 20px; border-top: 1px solid #e5e7eb;">
                      <p style="margin: 0; font-size: 12px; color: #9ca3af;">&copy; ${new Date().getFullYear()} ChooseMood Admin. All rights reserved.</p>
                    </div>
                  </div>
                </div>
              `,
              text: `CHOOSEMOOD ADMIN - OTP VERIFICATION\n\nYour admin verification code is:\n\n${data.otp}\n\nThis code expires in 5 minutes.`
            });
            break;
          }

          case "signup-notification": {
            const name = data.name || "User";
            const { transporter, from: mailFrom } = getEmailConfig(type);
            await transporter.sendMail({
              from: mailFrom,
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

            const { transporter, from: mailFrom } = getEmailConfig(type);
            await transporter.sendMail({
              from: mailFrom,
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

            const { transporter, from: mailFrom } = getEmailConfig(type);
            await transporter.sendMail({
              from: mailFrom,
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

          case "otp-delivery": {
            if (!data.otp) {
              logger.warn("OTP delivery message missing otp field");
              channel.ack(msg);
              return;
            }
            const { transporter, from: mailFrom } = getEmailConfig(type);
            await transporter.sendMail({
              from: mailFrom,
              to: data.email,
              subject: "Your Delivery OTP - ChooseMood",
              html: `
                <div style="max-width: 520px; margin: 0 auto; font-family: 'Segoe UI', Roboto, Arial, sans-serif; background: linear-gradient(135deg, #10b981 0%, #059669 100%); border-radius: 20px; padding: 2px;">
                  <div style="background: #ffffff; border-radius: 18px; padding: 40px 36px;">
                    <div style="text-align: center; margin-bottom: 28px;">
                      <div style="display: inline-flex; align-items: center; justify-content: center; width: 64px; height: 64px; background: linear-gradient(135deg, #10b981, #059669); border-radius: 50%; margin-bottom: 14px;">
                        <span style="font-size: 30px; line-height: 1;">&#128666;</span>
                      </div>
                      <h1 style="margin: 0; font-size: 24px; font-weight: 700; color: #1a1a2e;">Your Order is On the Way!</h1>
                      <p style="margin: 6px 0 0; color: #6b7280; font-size: 15px;">A delivery partner is assigned to your order</p>
                    </div>

                    <p style="font-size: 15px; color: #374151; margin: 0 0 20px; line-height: 1.6;">Share this OTP with the delivery partner when they arrive to confirm your delivery.</p>

                    <div style="background: #f8fafc; border: 1px solid #e5e7eb; border-radius: 14px; padding: 28px 24px; text-align: center; margin-bottom: 20px;">
                      <p style="margin: 0 0 16px; font-size: 13px; color: #6b7280; text-transform: uppercase; letter-spacing: 1px; font-weight: 600;">Delivery OTP</p>
                      <div style="display: inline-block; background: #ffffff; border: 2px dashed #10b981; border-radius: 12px; padding: 16px 32px; margin-bottom: 8px;">
                        <span style="font-size: 42px; letter-spacing: 14px; font-weight: 800; color: #1a1a2e; font-family: 'SF Mono', 'Fira Code', 'Courier New', monospace;">${data.otp}</span>
                      </div>
                      <p style="margin: 14px 0 0; font-size: 14px; color: #991b1b;">
                        &#9200; This code expires in <strong>5 minutes</strong>
                      </p>
                    </div>

                    <div style="text-align: center; margin-bottom: 24px;">
                      <p style="margin: 0; font-size: 14px; color: #374151;">Do not share this OTP with anyone except the delivery partner.</p>
                    </div>

                    <div style="text-align: center; padding-top: 20px; border-top: 1px solid #e5e7eb;">
                      <p style="margin: 0; font-size: 12px; color: #9ca3af;">&copy; ${new Date().getFullYear()} ChooseMood. All rights reserved.</p>
                    </div>
                  </div>
                </div>
              `,
              text: `YOUR ORDER IS ON THE WAY!\n\nShare this OTP with your delivery partner when they arrive:\n\n${data.otp}\n\nThis code expires in 5 minutes.\n\nDo not share this OTP with anyone except the delivery partner.`
            });
            break;
          }

          case "delivery-confirmed": {
            const orderNum = data.orderNumber || data.orderId || "N/A";
            const customerName = data.customerName || "Valued Customer";
            const deliveredDate = data.deliveredAt ? new Date(data.deliveredAt).toLocaleString() : new Date().toLocaleString();
            const items = data.items || [];

            const { transporter, from: mailFrom } = getEmailConfig(type);
            await transporter.sendMail({
              from: mailFrom,
              to: data.email,
              subject: `Order Delivered - ${orderNum} - ChooseMood`,
              html: `
                <div style="max-width: 520px; margin: 0 auto; font-family: 'Segoe UI', Roboto, Arial, sans-serif; background: linear-gradient(135deg, #059669 0%, #047857 100%); border-radius: 20px; padding: 2px;">
                  <div style="background: #ffffff; border-radius: 18px; padding: 40px 36px;">
                    <div style="text-align: center; margin-bottom: 28px;">
                      <div style="display: inline-flex; align-items: center; justify-content: center; width: 64px; height: 64px; background: linear-gradient(135deg, #059669, #047857); border-radius: 50%; margin-bottom: 14px;">
                        <span style="font-size: 30px; line-height: 1;">&#9989;</span>
                      </div>
                      <h1 style="margin: 0; font-size: 24px; font-weight: 700; color: #1a1a2e;">Your Order Has Been Delivered!</h1>
                      <p style="margin: 6px 0 0; color: #6b7280; font-size: 15px;">Thank you for shopping with ChooseMood</p>
                    </div>

                    <div style="background: #f0fdf4; border: 1px solid #bbf7d0; border-radius: 14px; padding: 20px 24px; margin-bottom: 24px;">
                      <p style="margin: 0 0 8px; font-size: 14px; color: #374151;"><strong>Order Number:</strong> ${orderNum}</p>
                      <p style="margin: 0 0 8px; font-size: 14px; color: #374151;"><strong>Delivered On:</strong> ${deliveredDate}</p>
                      <p style="margin: 0; font-size: 14px; color: #374151;"><strong>Delivered To:</strong> ${customerName}</p>
                    </div>

                    ${items.length > 0 ? `
                      <div style="margin-bottom: 24px;">
                        <p style="font-size: 14px; font-weight: 600; color: #374151; margin: 0 0 12px;">Items Delivered:</p>
                        ${items.map(item => `
                          <div style="display: flex; justify-content: space-between; padding: 8px 0; border-bottom: 1px solid #f3f4f6; font-size: 14px;">
                            <span style="color: #374151;">${item.name || "Item"}${item.quantity ? ` x${item.quantity}` : ''}</span>
                            <span style="color: #059669; font-weight: 600;">₹${item.price || 0}</span>
                          </div>
                        `).join('')}
                        <div style="display: flex; justify-content: space-between; padding: 12px 0 0; font-size: 16px; font-weight: 700; color: #1a1a2e;">
                          <span>Total Paid</span>
                          <span>₹${data.totalAmount || 0}</span>
                        </div>
                      </div>
                    ` : ''}

                    <div style="text-align: center; margin-bottom: 24px; padding: 20px; background: #fefce8; border: 1px solid #fde68a; border-radius: 14px;">
                      <p style="margin: 0; font-size: 15px; color: #92400e; line-height: 1.6;">
                        We hope you love your purchase! If you have any questions, feel free to contact our support team. 
                        Your feedback helps us improve. &#128522;
                      </p>
                    </div>

                    <div style="text-align: center; padding-top: 20px; border-top: 1px solid #e5e7eb;">
                      <p style="margin: 0 0 4px; font-size: 13px; color: #6b7280;">Thank you for choosing <strong>ChooseMood</strong></p>
                      <p style="margin: 0; font-size: 12px; color: #9ca3af;">&copy; ${new Date().getFullYear()} ChooseMood. All rights reserved.</p>
                    </div>
                  </div>
                </div>
              `,
              text: `ORDER DELIVERED - ${orderNum}\n\nHi ${customerName},\n\nYour order has been delivered successfully!\n\nOrder Number: ${orderNum}\nDelivered On: ${deliveredDate}\n\n${items.length > 0 ? `Items:\n${items.map(item => `${item.name || "Item"} x${item.quantity || 1} - ₹${item.price || 0}`).join('\n')}\n\nTotal: ₹${data.totalAmount || 0}\n\n` : ''}Thank you for shopping with ChooseMood!\n\nIf you have any questions, please contact our support team.`
            });
            break;
          }

          case "out-for-delivery": {
            const orderNum = data.orderNumber || data.orderId || "N/A";
            const customerName = data.customerName || "Valued Customer";
            const items = data.items || [];
            const addressLines = [data.shippingAddress?.addressLine1, data.shippingAddress?.addressLine2, data.shippingAddress?.city, data.shippingAddress?.state, data.shippingAddress?.postalCode || data.shippingAddress?.pincode].filter(Boolean).join(", ") || "";
            const itemRows = items.slice(0, 8).map(item => `
              <tr>
                <td style="padding: 10px 0; border-bottom: 1px solid #f3f4f6; font-size: 14px; color: #374151;">${item.name || "Item"}${item.size ? ` <span style="color: #9ca3af; font-size: 12px;">(${item.size})</span>` : ''}</td>
                <td style="padding: 10px 0; border-bottom: 1px solid #f3f4f6; font-size: 14px; color: #6b7280; text-align: center;">${item.quantity || 1}</td>
                <td style="padding: 10px 0; border-bottom: 1px solid #f3f4f6; font-size: 14px; color: #059669; text-align: right; font-weight: 600;">₹${(item.price || 0).toLocaleString()}</td>
              </tr>
            `).join("");
            const vehicleEmoji = data.riderVehicle === "car" ? "🚗" : data.riderVehicle === "scooter" ? "🛵" : "🏍️";

            const { transporter, from: mailFrom } = getEmailConfig(type);
            await transporter.sendMail({
              from: mailFrom,
              to: data.email,
              subject: `🚚 Out for Delivery — ${orderNum}`,
              html: `
                <div style="max-width: 560px; margin: 0 auto; font-family: 'Segoe UI', Roboto, Arial, sans-serif; background: linear-gradient(135deg, #f59e0b 0%, #d97706 100%); border-radius: 20px; padding: 2px;">
                  <div style="background: #ffffff; border-radius: 18px; padding: 36px 32px;">
                    <div style="text-align: center; margin-bottom: 24px;">
                      <div style="display: inline-flex; align-items: center; justify-content: center; width: 72px; height: 72px; background: linear-gradient(135deg, #f59e0b, #d97706); border-radius: 50%; margin-bottom: 16px; box-shadow: 0 4px 20px rgba(245,158,11,0.3);">
                        <span style="font-size: 34px; line-height: 1;">📦</span>
                      </div>
                      <h1 style="margin: 0; font-size: 24px; font-weight: 800; color: #1a1a2e;">Your Order is Out for Delivery!</h1>
                      <p style="margin: 8px 0 0; color: #6b7280; font-size: 15px;">Your delivery partner is on the way</p>
                    </div>

                    <p style="margin: 0 0 20px; font-size: 15px; color: #374151; line-height: 1.6;">Hi <strong style="color: #1a1a2e;">${customerName}</strong>,</p>
                    <p style="margin: 0 0 24px; font-size: 15px; color: #6b7280; line-height: 1.6;">Great news! Your order has been picked up and is now on its way to your doorstep.</p>

                    <div style="background: #f9fafb; border: 1px solid #e5e7eb; border-radius: 14px; padding: 20px 24px; margin-bottom: 20px;">
                      <table style="width: 100%; border-collapse: collapse;">
                        <tr><td style="padding: 4px 0; font-size: 14px; color: #374151;"><strong>Order Number:</strong> ${orderNum}</td></tr>
                        ${data.trackingNumber ? `<tr><td style="padding: 4px 0; font-size: 14px; color: #374151;"><strong>Tracking ID:</strong> <span style="font-family: monospace; color: #667eea; font-weight: 600;">${data.trackingNumber}</span></td></tr>` : ''}
                        <tr><td style="padding: 4px 0; font-size: 14px; color: #374151;"><strong>Estimated Delivery:</strong> <span style="color: #059669;">Today</span></td></tr>
                      </table>
                    </div>

                    ${data.riderName ? `
                    <div style="background: linear-gradient(135deg, #eff6ff, #eef2ff); border: 1px solid #c7d2fe; border-radius: 14px; padding: 16px 20px; margin-bottom: 20px;">
                      <p style="margin: 0 0 6px; font-size: 13px; color: #6366f1; font-weight: 600; text-transform: uppercase; letter-spacing: 0.5px;">${vehicleEmoji} Your Delivery Partner</p>
                      <p style="margin: 0 0 2px; font-size: 15px; color: #1a1a2e; font-weight: 600;">${data.riderName}</p>
                      ${data.riderPhone ? `<p style="margin: 0; font-size: 14px; color: #6b7280;">📞 ${data.riderPhone}</p>` : ''}
                    </div>
                    ` : ''}

                    ${addressLines ? `
                    <div style="background: #fffbeb; border: 1px solid #fde68a; border-radius: 14px; padding: 16px 20px; margin-bottom: 20px;">
                      <p style="margin: 0 0 6px; font-size: 13px; color: #d97706; font-weight: 600; text-transform: uppercase; letter-spacing: 0.5px;">📍 Delivering To</p>
                      <p style="margin: 0; font-size: 14px; color: #374151; line-height: 1.5;">${addressLines}</p>
                    </div>
                    ` : ''}

                    ${items.length > 0 ? `
                    <table style="width: 100%; border-collapse: collapse; margin-bottom: 20px;">
                      <tr><td style="padding: 0 0 10px; font-size: 13px; color: #9ca3af; font-weight: 600; text-transform: uppercase; letter-spacing: 0.5px;">Items in Your Order</td></tr>
                    </table>
                    <table style="width: 100%; border-collapse: collapse;">
                      <thead><tr>
                        <th style="padding: 10px 0; border-bottom: 2px solid #e5e7eb; font-size: 12px; color: #9ca3af; text-transform: uppercase; letter-spacing: 0.5px; text-align: left;">Item</th>
                        <th style="padding: 10px 0; border-bottom: 2px solid #e5e7eb; font-size: 12px; color: #9ca3af; text-transform: uppercase; letter-spacing: 0.5px; text-align: center;">Qty</th>
                        <th style="padding: 10px 0; border-bottom: 2px solid #e5e7eb; font-size: 12px; color: #9ca3af; text-transform: uppercase; letter-spacing: 0.5px; text-align: right;">Price</th>
                      </tr></thead>
                      <tbody>
                        ${itemRows}
                        ${items.length > 8 ? `<tr><td colspan="3" style="padding: 12px 0; font-size: 13px; color: #9ca3af; text-align: center; font-style: italic;">+${items.length - 8} more item(s)</td></tr>` : ''}
                      </tbody>
                      <tfoot>
                        <tr><td colspan="2" style="padding: 14px 0 0; font-size: 15px; color: #1a1a2e; font-weight: 700;">Total</td>
                        <td style="padding: 14px 0 0; font-size: 16px; color: #059669; font-weight: 800; text-align: right;">₹${(data.totalAmount || items.reduce((s, i) => s + ((i.price || 0) * (i.quantity || 1)), 0)).toLocaleString()}</td></tr>
                      </tfoot>
                    </table>
                    ` : ''}

                    <div style="background: #f0fdf4; border: 1px solid #bbf7d0; border-radius: 14px; padding: 16px 20px; margin: 20px 0;">
                      <p style="margin: 0 0 8px; font-size: 13px; color: #16a34a; font-weight: 600; text-transform: uppercase; letter-spacing: 0.5px;">💡 Before Your Delivery Arrives</p>
                      <p style="margin: 0; font-size: 14px; color: #374151; line-height: 1.8;">• Keep your phone nearby — your delivery partner may call<br>• For delivery, you may need to share an OTP received via email<br>• Inspect your package before accepting delivery</p>
                    </div>

                    <div style="background: #fef2f2; border: 1px solid #fecaca; border-radius: 10px; padding: 14px 18px; text-align: center;">
                      <p style="margin: 0; font-size: 13px; color: #991b1b;">Need help? <a href="mailto:support@choosemood.com" style="color: #dc2626; font-weight: 600;">support@choosemood.com</a></p>
                    </div>

                    <div style="text-align: center; padding-top: 20px; border-top: 1px solid #e5e7eb; margin-top: 20px;">
                      <p style="margin: 0 0 4px; font-size: 12px; color: #9ca3af;">&copy; ${new Date().getFullYear()} ChooseMood. All rights reserved.</p>
                    </div>
                  </div>
                </div>
              `,
              text: `OUT FOR DELIVERY - ${orderNum}\n\nHi ${customerName},\n\nYour order is out for delivery and will arrive shortly.\n\nOrder Number: ${orderNum}${data.trackingNumber ? `\nTracking ID: ${data.trackingNumber}` : ''}\n\n${data.riderName ? `Delivery Partner: ${data.riderName}${data.riderPhone ? ` | ${data.riderPhone}` : ''}\n\n` : ''}${addressLines ? `Delivering To:\n${addressLines}\n\n` : ''}${items.length > 0 ? `Items:\n${items.map(item => `  ${item.name || "Item"} x${item.quantity || 1} — ₹${(item.price || 0).toLocaleString()}`).join('\n')}\n\nTotal: ₹${(data.totalAmount || items.reduce((s, i) => s + ((i.price || 0) * (i.quantity || 1)), 0)).toLocaleString()}\n\n` : ''}Please keep your phone handy. Your delivery partner may contact you.\n\nFor delivery, you may need to share an OTP received via SMS.\n\nInspect your package before accepting delivery.\n\nNeed help? Contact support@choosemood.com\n\nThank you for choosing ChooseMood!`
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