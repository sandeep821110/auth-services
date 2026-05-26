import rateLimit from "express-rate-limit";
import { configDotenv } from "dotenv";
configDotenv();

export const globalLimiter = rateLimit({
  windowMs: parseInt(process.env.RATE_LIMIT_WINDOW_MS || "900000"),
  max: parseInt(process.env.RATE_LIMIT_MAX || "100"),
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    error: "Too many requests. Please try again later.",
    code: "RATE_LIMIT",
  },
});

export const otpLimiter = rateLimit({
  windowMs: parseInt(process.env.OTP_RATE_LIMIT_WINDOW_MS || "60000"),
  max: parseInt(process.env.OTP_RATE_LIMIT_MAX || "3"),
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => req.body?.email || req.ip,
  message: {
    success: false,
    error: "Too many OTP requests. Please wait before trying again.",
    code: "OTP_RATE_LIMIT",
  },
});

export const verifyOtpLimiter = rateLimit({
  windowMs: parseInt(process.env.VERIFY_OTP_RATE_LIMIT_WINDOW_MS || "300000"),
  max: parseInt(process.env.VERIFY_OTP_RATE_LIMIT_MAX || "10"),
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => req.body?.email || req.ip,
  message: {
    success: false,
    error: "Too many verification attempts. Please request a new OTP.",
    code: "VERIFY_RATE_LIMIT",
  },
});

export const refreshTokenLimiter = rateLimit({
  windowMs: parseInt(process.env.REFRESH_RATE_LIMIT_WINDOW_MS || "900000"),
  max: parseInt(process.env.REFRESH_RATE_LIMIT_MAX || "20"),
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    error: "Too many token refresh attempts. Please login again.",
    code: "REFRESH_RATE_LIMIT",
  },
});

export default { globalLimiter, otpLimiter, verifyOtpLimiter, refreshTokenLimiter };
