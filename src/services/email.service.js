import nodemailer from "nodemailer";
import logger from "../utils/logger.js";

let transporter = null;

const getTransporter = () => {
  if (transporter) return transporter;

  const emailUser = process.env.EMAIL_USER || process.env.EMAIL;
  const emailPass = process.env.EMAIL_PASS;

  if (!emailUser || !emailPass) {
    logger.warn("EMAIL_USER or EMAIL_PASS not configured — direct email unavailable");
    return null;
  }

  transporter = nodemailer.createTransport({
    service: "gmail",
    auth: {
      user: emailUser,
      pass: emailPass,
    },
  });

  return transporter;
};

export const sendDirectEmail = async ({ email, otp, type = "otp" }) => {
  try {
    const t = getTransporter();
    if (!t) {
      logger.warn("Cannot send direct email: transporter not configured");
      return false;
    }

    const from = process.env.EMAIL_FROM || process.env.EMAIL_USER || process.env.EMAIL;

    const isOtpAdmin = type === "admin" || type === "otp-admin";
    const title = isOtpAdmin ? "ChooseMood Admin" : "ChooseMood";
    const subtitle = isOtpAdmin ? "Administrator Verification" : "Verification Code";

    await t.sendMail({
      from,
      to: email,
      subject: isOtpAdmin ? `Admin OTP - ${title}` : `Your OTP Code - ${title}`,
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 480px; margin: 0 auto;">
          <div style="background: linear-gradient(135deg, #1e3a5f 0%, #2d6a9f 100%); padding: 24px; border-radius: 12px 12px 0 0; text-align: center;">
            <h1 style="color: white; margin: 8px 0; font-size: 24px;">${title}</h1>
            <p style="color: rgba(255,255,255,0.8); margin: 0; font-size: 14px;">${subtitle}</p>
          </div>
          <div style="background: #ffffff; padding: 32px; border-radius: 0 0 12px 12px; box-shadow: 0 4px 6px rgba(0,0,0,0.1);">
            <p style="color: #333; font-size: 16px; margin-bottom: 20px;">Use the following OTP to complete your sign-in:</p>
            <div style="text-align: center; padding: 20px; border: 2px dashed #2d6a9f; border-radius: 8px; margin: 20px 0;">
              <span style="font-size: 42px; letter-spacing: 14px; font-weight: bold; color: #1e3a5f; font-family: monospace;">${otp}</span>
            </div>
            <p style="color: #e53e3e; font-size: 14px; text-align: center;">This code expires in <strong>5 minutes</strong></p>
            <hr style="border: none; border-top: 1px solid #e2e8f0; margin: 24px 0;" />
            <p style="color: #718096; font-size: 12px; text-align: center;">&copy; ${new Date().getFullYear()} ${title}. All rights reserved.</p>
          </div>
        </div>
      `,
      text: `${title} - OTP Verification\n\nYour OTP code is: ${otp}\n\nThis code expires in 5 minutes.\n\n© ${new Date().getFullYear()} ${title}.`,
    });

    logger.info(`Direct admin email sent to: ${email}`);
    return true;
  } catch (error) {
    logger.error("Direct admin email send error:", error);
    return false;
  }
};
