import User from "../models/user.model.js";
import jwtService from "../services/jwt.service.js";
import otpService from "../services/otp.service.js";
import refreshService from "../services/refresh.service.js";
import sessionService from "../services/session.service.js";
import queueService from "../services/queue.service.js";
import { sendDirectEmail } from "../services/email.service.js";
import logger from "../utils/logger.js";
import { isMongoDBConnected } from "../config/mongodb.js";
import emailValidator from "../utils/email.validator.js";
import { randomUUID } from "crypto";
import {
  ACCESS_TOKEN_EXPIRES_MS,
  REFRESH_TOKEN_EXPIRES_MS,
  COOKIE_SECURE,
  COOKIE_SAME_SITE,
  COOKIE_DOMAIN,
} from "../utils/tokenConfig.js";

const validateEmail = (email) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
const OTP_TIMEOUT = 300;

const isProduction = () => process.env.NODE_ENV === "production";

const baseCookieOptions = {
  httpOnly: true,
  secure: COOKIE_SECURE,
  sameSite: COOKIE_SAME_SITE,
  path: "/",
  ...(COOKIE_DOMAIN ? { domain: COOKIE_DOMAIN } : {}),
};

const authCookieOptions = {
  ...baseCookieOptions,
  maxAge: ACCESS_TOKEN_EXPIRES_MS,
};

const refreshCookieOptions = {
  ...baseCookieOptions,
  maxAge: REFRESH_TOKEN_EXPIRES_MS,
};

const setAuthCookies = (res, accessToken, refreshToken) => {
  res.cookie("authToken", accessToken, authCookieOptions);
  res.cookie("refreshToken", refreshToken, refreshCookieOptions);
};

const clearAuthCookies = (res) => {
  res.clearCookie("authToken", { ...authCookieOptions, maxAge: 0 });
  res.clearCookie("refreshToken", { ...refreshCookieOptions, maxAge: 0 });
};

const auditLog = (event, details = {}) => {
  logger.info(`AUDIT:${event}`, details);
};

const issueTokens = async (user, req, res, sessionId) => {
  if (user.role === "admin" && user.status === "pending") {
    throw new Error("Admin account is pending approval");
  }

  const accessToken = jwtService.signAccessToken({
    id: user._id,
    email: user.email,
    role: user.role,
    adminLevel: user.adminLevel || "superadmin",
    permissions: user.permissions || [],
    routes: user.routes || [],
    status: user.status || "active",
    tokenVersion: user.tokenVersion,
  });

  const refreshTokenJti = randomUUID();
  const refreshSessionId = sessionId || randomUUID();
  const refreshToken = jwtService.signRefreshToken({
    id: user._id,
    jti: refreshTokenJti,
    sessionId: refreshSessionId,
    tokenVersion: user.tokenVersion,
  });

  await refreshService.storeRefreshToken({
    token: refreshToken,
    jti: refreshTokenJti,
    userId: user._id,
    sessionId: refreshSessionId,
    expiresAt: new Date(Date.now() + REFRESH_TOKEN_EXPIRES_MS),
    userAgent: req.headers["user-agent"] || "Unknown",
    ip: req.ip || req.connection?.remoteAddress || "Unknown",
  });

  setAuthCookies(res, accessToken, refreshToken);

  return { accessToken, refreshToken, sessionId: refreshSessionId };
};

const sendOTP = async (req, res) => {
  try {
    if (!isMongoDBConnected()) {
      return res.status(503).json({
        error: "Service temporarily unavailable",
        code: "SERVICE_UNAVAILABLE",
      });
    }

    const { email } = req.body;

    if (!email || typeof email !== "string") {
      return res
        .status(400)
        .json({ error: "Email is required", code: "INVALID_EMAIL" });
    }

    const trimmedEmail = email.trim().toLowerCase();

    if (!validateEmail(trimmedEmail)) {
      return res
        .status(400)
        .json({ error: "Invalid email format", code: "INVALID_FORMAT" });
    }

    if (emailValidator.isDisposable(trimmedEmail)) {
      return res.status(400).json({
        error: "Disposable email addresses are not allowed",
        code: "DISPOSABLE_EMAIL",
      });
    }

    if (trimmedEmail.length > 254) {
      return res
        .status(400)
        .json({ error: "Email is too long", code: "EMAIL_TOO_LONG" });
    }

    let user = await User.findOne({ email: trimmedEmail });

    if (!user) {
      user = await User.create({
        email: trimmedEmail,
        role: "user",
        status: "active",
      });
      logger.info(`New user created: ${trimmedEmail}`);
    } else {
      if (user.status !== "active") {
        return res.status(403).json({
          error: `Account is ${user.status}. Contact support.`,
          code: "ACCOUNT_INACTIVE",
        });
      }
      if (user.otpAttempts >= 5) {
        auditLog("OTP_LIMIT_EXCEEDED", { email: trimmedEmail });
        return res.status(429).json({
          error: "Too many OTP requests. Please try again later.",
          code: "TOO_MANY_REQUESTS",
        });
      }
    }

    const otp = await otpService.generateOTP(trimmedEmail);
    const isAdmin = user.role === "admin";

    user.otpAttempts = (user.otpAttempts || 0) + 1;
    user.lastOTPAt = new Date();
    await user.save();

    const queued = await queueService.sendEmailQueue({
      email: trimmedEmail,
      otp,
      type: isAdmin ? "otp-admin" : "otp",
    });

    if (!queued) {
      logger.warn(`Email queue failed for: ${trimmedEmail}, trying direct email`);
      const sent = await sendDirectEmail({ email: trimmedEmail, otp, type: isAdmin ? "otp-admin" : "otp" });
      if (sent) {
        logger.info(`Direct email sent to: ${trimmedEmail}`);
        return res.status(200).json({
          message: "OTP sent successfully",
          expiresIn: OTP_TIMEOUT,
        });
      }
      logger.warn(`Direct email also failed for: ${trimmedEmail}`);
      return res.status(200).json({
        message: "OTP generated but email service unavailable",
        otp_for_testing: !isProduction() ? otp : undefined,
      });
    }

    logger.info(`OTP sent to: ${trimmedEmail}`);
    auditLog("OTP_SENT", { email: trimmedEmail });

    res.status(200).json({
      message: "OTP sent successfully",
      expiresIn: OTP_TIMEOUT,
    });
  } catch (err) {
    logger.error("Error in sendOTP:", err);

    if (err.name === "MongoServerError" && err.code === 11000) {
      return res
        .status(409)
        .json({ error: "Email already in use", code: "EMAIL_CONFLICT" });
    }
    if (err.name === "ValidationError") {
      return res
        .status(400)
        .json({ error: err.message, code: "VALIDATION_ERROR" });
    }

    res
      .status(500)
      .json({ error: "Failed to send OTP", code: "SERVER_ERROR" });
  }
};

const resendOTP = async (req, res) => {
  try {
    if (!isMongoDBConnected()) {
      return res
        .status(503)
        .json({
          error: "Service temporarily unavailable",
          code: "SERVICE_UNAVAILABLE",
        });
    }

    const { email } = req.body;

    if (!email || typeof email !== "string") {
      return res
        .status(400)
        .json({ error: "Email is required", code: "INVALID_EMAIL" });
    }

    const trimmedEmail = email.trim().toLowerCase();

    if (!validateEmail(trimmedEmail)) {
      return res
        .status(400)
        .json({ error: "Invalid email format", code: "INVALID_FORMAT" });
    }

    if (emailValidator.isDisposable(trimmedEmail)) {
      return res.status(400).json({
        error: "Disposable email addresses are not allowed",
        code: "DISPOSABLE_EMAIL",
      });
    }

    let user = await User.findOne({ email: trimmedEmail });

    if (!user) {
      user = await User.create({
        email: trimmedEmail,
        role: "user",
        status: "active",
      });
    }

    if (user.status !== "active") {
      return res.status(403).json({
        error: `Account is ${user.status}. Contact support.`,
        code: "ACCOUNT_INACTIVE",
      });
    }

    const now = Date.now();
    if (user.lastOTPAt && now - new Date(user.lastOTPAt).getTime() < 60 * 1000) {
      return res
        .status(429)
        .json({
          error: "Please wait before requesting another OTP",
          code: "TOO_MANY_REQUESTS",
        });
    }

    if (user.otpAttempts >= 10) {
      auditLog("RESEND_OTP_LIMIT", { email: trimmedEmail });
      return res
        .status(429)
        .json({
          error: "Too many OTP requests. Please try again later.",
          code: "TOO_MANY_REQUESTS",
        });
    }

    const otp = await otpService.generateOTP(trimmedEmail);
    user.otpAttempts = (user.otpAttempts || 0) + 1;
    user.lastOTPAt = new Date();
    await user.save();

    const isAdmin = user.role === "admin";
    const queued = await queueService.sendEmailQueue({
      email: trimmedEmail,
      otp,
      type: isAdmin ? "otp-admin" : "otp",
    });

    if (!queued) {
      logger.warn(`Resend: email queue failed for: ${trimmedEmail}, trying direct email`);
      const sent = await sendDirectEmail({ email: trimmedEmail, otp, type: isAdmin ? "otp-admin" : "otp" });
      if (sent) {
        logger.info(`Direct email resent to: ${trimmedEmail}`);
        return res.status(200).json({
          message: "OTP resent successfully",
          expiresIn: OTP_TIMEOUT,
        });
      }
      return res.status(200).json({
        message: "OTP generated but email service unavailable",
        otp_for_testing: !isProduction() ? otp : undefined,
      });
    }

    auditLog("OTP_RESENT", { email: trimmedEmail });
    return res
      .status(200)
      .json({ message: "OTP resent successfully", expiresIn: OTP_TIMEOUT });
  } catch (err) {
    logger.error("Error in resendOTP:", err);
    if (err.name === "ValidationError") {
      return res
        .status(400)
        .json({ error: err.message, code: "VALIDATION_ERROR" });
    }
    return res
      .status(500)
      .json({ error: "Failed to resend OTP", code: "SERVER_ERROR" });
  }
};

const verifyOTP = async (req, res) => {
  try {
    const { email, otp } = req.body;

    if (!email || typeof email !== "string") {
      return res
        .status(400)
        .json({ error: "Email is required", code: "INVALID_EMAIL" });
    }

    if (!otp || typeof otp !== "string") {
      return res
        .status(400)
        .json({ error: "OTP is required", code: "INVALID_OTP" });
    }

    const trimmedEmail = email.trim().toLowerCase();
    const trimmedOTP = otp.trim();

    if (!validateEmail(trimmedEmail)) {
      return res
        .status(400)
        .json({ error: "Invalid email format", code: "INVALID_FORMAT" });
    }

    if (!/^\d{6}$/.test(trimmedOTP)) {
      return res
        .status(400)
        .json({ error: "OTP must be 6 digits", code: "INVALID_FORMAT" });
    }

    const valid = await otpService.verifyOTP(trimmedEmail, trimmedOTP);

    if (!valid) {
      auditLog("OTP_VERIFY_FAILED", { email: trimmedEmail });
      return res
        .status(401)
        .json({ error: "Invalid or expired OTP", code: "INVALID_OTP" });
    }

    let user = await User.findOne({ email: trimmedEmail });

    if (!user) {
      return res
        .status(404)
        .json({ error: "User not found", code: "USER_NOT_FOUND" });
    }

    if (user.status !== "active") {
      return res.status(403).json({
        error: `Account is ${user.status}. Contact support.`,
        code: "ACCOUNT_INACTIVE",
      });
    }

    const isNewVerification = !user.verified;

    user.verified = true;
    user.verifiedAt = new Date();
    user.otpAttempts = 0;
    user.lastLoginAt = new Date();
    user.lastLoginIP = req.ip || req.connection?.remoteAddress;
    user.authMethod = "otp";
    await user.save({ validateModifiedOnly: true });

    const notificationType = isNewVerification
      ? "signup-notification"
      : "login-notification";
    queueService
      .sendEmailQueue({
        type: notificationType,
        email: user.email,
        name: user.name || "User",
        ip: req.ip || req.connection?.remoteAddress,
        userAgent: req.headers["user-agent"] || "Unknown",
      })
      .catch((err) => logger.error("Failed to queue auth notification", err));

    const tokens = await issueTokens(user, req, res);

    auditLog("OTP_VERIFIED", { email: trimmedEmail, userId: user._id });

    res.status(200).json({
      message: "OTP verified successfully",
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
        adminLevel: user.adminLevel,
        routes: user.routes || [],
        authMethod: user.authMethod,
        avatar: user.avatar,
      },
      ...tokens,
    });
  } catch (err) {
    logger.error("Error in verifyOTP:", err);

    if (err.name === "ValidationError") {
      return res
        .status(400)
        .json({ error: err.message, code: "VALIDATION_ERROR" });
    }

    res
      .status(500)
      .json({ error: "Failed to verify OTP", code: "SERVER_ERROR" });
  }
};

const signup = async (req, res) => {
  try {
    if (!isMongoDBConnected()) {
      return res
        .status(503)
        .json({
          error: "Service temporarily unavailable",
          code: "SERVICE_UNAVAILABLE",
        });
    }

    const { name, email } = req.body;

    if (name !== undefined && (typeof name !== "string" || name.trim().length < 2)) {
      return res
        .status(400)
        .json({
          error: "Name must be at least 2 characters",
          code: "INVALID_NAME",
        });
    }

    if (!email || typeof email !== "string") {
      return res
        .status(400)
        .json({ error: "Email is required", code: "INVALID_EMAIL" });
    }

    const trimmedEmail = email.trim().toLowerCase();

    if (!validateEmail(trimmedEmail)) {
      return res
        .status(400)
        .json({ error: "Invalid email format", code: "INVALID_FORMAT" });
    }

    if (emailValidator.isDisposable(trimmedEmail)) {
      return res.status(400).json({
        error: "Disposable email addresses are not allowed",
        code: "DISPOSABLE_EMAIL",
      });
    }

    if (trimmedEmail.length > 254) {
      return res
        .status(400)
        .json({ error: "Email is too long", code: "EMAIL_TOO_LONG" });
    }

    let user = await User.findOne({ email: trimmedEmail });

    if (user) {
      if (user.status !== "active") {
        return res.status(403).json({
          error: `Account is ${user.status}. Contact support.`,
          code: "ACCOUNT_INACTIVE",
        });
      }
      logger.info(`Signup rejected: email already registered (${trimmedEmail})`);
      return res.status(409).json({
        error: "An account with this email already exists. Please login.",
        code: "EMAIL_ALREADY_REGISTERED",
      });
    }

    user = await User.create({
      ...(typeof name === "string" && name.trim() ? { name: name.trim() } : {}),
      email: trimmedEmail,
      role: "user",
      status: "active",
    });
    logger.info(`New user created (signup): ${trimmedEmail}`);

    const isAdmin = user.role === "admin";
    const otp = await otpService.generateOTP(trimmedEmail);
    const queued = await queueService.sendEmailQueue({
      email: trimmedEmail,
      otp,
    });

    if (!queued) {
      logger.warn(`Signup: email queue failed for: ${trimmedEmail}, trying direct email`);
      const sent = await sendDirectEmail({ email: trimmedEmail, otp, type: isAdmin ? "otp-admin" : "otp" });
      if (sent) {
        logger.info(`Signup: direct email sent to: ${trimmedEmail}`);
        return res.status(200).json({
          message: "OTP sent successfully",
          expiresIn: OTP_TIMEOUT,
        });
      }
      return res.status(200).json({
        message: "OTP generated but email service unavailable",
        otp_for_testing: !isProduction() ? otp : undefined,
      });
    }

    auditLog("SIGNUP_OTP_SENT", { email: trimmedEmail });
    res.status(200).json({
      message: "Signup OTP sent successfully. Please verify with OTP.",
      expiresIn: OTP_TIMEOUT,
    });
  } catch (err) {
    logger.error("Error in signup:", err);

    if (err.name === "MongoServerError" && err.code === 11000) {
      return res
        .status(409)
        .json({ error: "Email already in use", code: "EMAIL_CONFLICT" });
    }
    if (err.name === "ValidationError") {
      return res
        .status(400)
        .json({ error: err.message, code: "VALIDATION_ERROR" });
    }

    res.status(500).json({ error: "Failed to signup", code: "SERVER_ERROR" });
  }
};

const login = async (req, res) => {
  try {
    if (!isMongoDBConnected()) {
      return res
        .status(503)
        .json({
          error: "Service temporarily unavailable",
          code: "SERVICE_UNAVAILABLE",
        });
    }

    const { email } = req.body;

    if (!email || typeof email !== "string") {
      return res
        .status(400)
        .json({ error: "Email is required", code: "INVALID_EMAIL" });
    }

    const trimmedEmail = email.trim().toLowerCase();

    if (!validateEmail(trimmedEmail)) {
      return res
        .status(400)
        .json({ error: "Invalid email format", code: "INVALID_FORMAT" });
    }

    if (emailValidator.isDisposable(trimmedEmail)) {
      return res.status(400).json({
        error: "Disposable email addresses are not allowed",
        code: "DISPOSABLE_EMAIL",
      });
    }

    let user = await User.findOne({ email: trimmedEmail });

    if (!user) {
      return res
        .status(404)
        .json({
          error: "Email not found. Please signup first.",
          code: "USER_NOT_FOUND",
        });
    }

    if (user.status !== "active") {
      return res.status(403).json({
        error: `Account is ${user.status}. Contact support.`,
        code: "ACCOUNT_INACTIVE",
      });
    }

    const now = Date.now();
    if (
      user.lastOTPAt &&
      now - new Date(user.lastOTPAt).getTime() < 60 * 1000
    ) {
      return res
        .status(429)
        .json({
          error: "Please wait before requesting another OTP",
          code: "TOO_MANY_REQUESTS",
        });
    }

    if (user.otpAttempts >= 10) {
      auditLog("LOGIN_OTP_LIMIT", { email: trimmedEmail });
      return res
        .status(429)
        .json({
          error: "Too many OTP requests. Please try again later.",
          code: "TOO_MANY_REQUESTS",
        });
    }

    const isAdmin = user.role === "admin";
    const otp = await otpService.generateOTP(trimmedEmail);
    user.otpAttempts = (user.otpAttempts || 0) + 1;
    user.lastOTPAt = new Date();
    await user.save();

    const queued = await queueService.sendEmailQueue({
      email: trimmedEmail,
      otp,
    });

    if (!queued) {
      logger.warn(`Login: email queue failed for: ${trimmedEmail}, trying direct email`);
      const sent = await sendDirectEmail({ email: trimmedEmail, otp, type: isAdmin ? "otp-admin" : "otp" });
      if (sent) {
        logger.info(`Login: direct email sent to: ${trimmedEmail}`);
        return res.status(200).json({
          message: "OTP sent successfully",
          expiresIn: OTP_TIMEOUT,
        });
      }
      return res.status(200).json({
        message: "OTP generated but email service unavailable",
        otp_for_testing: !isProduction() ? otp : undefined,
      });
    }

    auditLog("LOGIN_OTP_SENT", { email: trimmedEmail });
    return res.status(200).json({
      message: "Login OTP sent successfully. Please verify with OTP.",
      expiresIn: OTP_TIMEOUT,
    });
  } catch (err) {
    logger.error("Error in login:", err);
    if (err.name === "ValidationError") {
      return res
        .status(400)
        .json({ error: err.message, code: "VALIDATION_ERROR" });
    }
    res.status(500).json({ error: "Failed to login", code: "SERVER_ERROR" });
  }
};

const refreshToken = async (req, res) => {
  const tokenFromCookie = req.cookies.refreshToken || req.body.refreshToken;

  if (!tokenFromCookie) {
    return res
      .status(401)
      .json({ error: "Refresh token not found", code: "NO_REFRESH_TOKEN" });
  }

  try {
    const decoded = jwtService.verifyRefreshToken(tokenFromCookie);
    if (!decoded || !decoded.jti) {
      clearAuthCookies(res);
      return res
        .status(403)
        .json({
          error: "Invalid or expired refresh token",
          code: "INVALID_REFRESH_TOKEN",
        });
    }

    const tokenHash = refreshService.hashToken(tokenFromCookie);
    const result = await refreshService.verifyAndRotate({
      jti: decoded.jti,
      userId: decoded.id,
      tokenHash,
    });

    if (!result.valid) {
      logger.warn(
        `Refresh token reuse detected for user ${decoded.id}. reason: ${result.reason}`
      );
      if (
        result.reason === "revoked" ||
        result.reason === "hash_mismatch" ||
        result.reason === "not_found"
      ) {
        await sessionService.revokeSessionBySessionId(
          decoded.id,
          decoded.sessionId
        );
        auditLog("TOKEN_THEFT_DETECTED", {
          userId: decoded.id,
          reason: result.reason,
        });
      }
      clearAuthCookies(res);
      return res
        .status(403)
        .json({
          error: "Refresh token invalid or already used",
          code: "TOKEN_REUSE",
        });
    }

    const user = await User.findById(decoded.id);
    if (!user || user.status !== "active") {
      clearAuthCookies(res);
      return res
        .status(403)
        .json({ error: "User not found or inactive", code: "USER_INACTIVE" });
    }

    if (
      decoded.tokenVersion !== undefined &&
      user.tokenVersion !== undefined
    ) {
      if (decoded.tokenVersion !== user.tokenVersion) {
        clearAuthCookies(res);
        await sessionService.revokeAllSessions(user._id);
        return res
          .status(403)
          .json({
            error: "Session expired. Please login again.",
            code: "TOKEN_REVOKED",
          });
      }
    }

    const tokens = await issueTokens(user, req, res);

    auditLog("TOKEN_REFRESHED", { userId: user._id, email: user.email });

    return res.status(200).json({
      message: "Access token refreshed successfully",
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
        adminLevel: user.adminLevel,
        routes: user.routes || [],
      },
      ...tokens,
    });
  } catch (err) {
    logger.error("Error in refreshToken:", err);
    clearAuthCookies(res);
    return res
      .status(500)
      .json({ error: "Failed to refresh token", code: "SERVER_ERROR" });
  }
};

const getProfile = async (req, res) => {
  try {
    const userId = req.user.id;
    const user = await User.findById(userId).select(
      "-otpAttempts -lastOTPAt -__v"
    );

    if (!user) {
      return res
        .status(404)
        .json({ error: "User not found", code: "USER_NOT_FOUND" });
    }

    res.status(200).json({ user });
  } catch (err) {
    logger.error("Error in getProfile:", err);
    res
      .status(500)
      .json({ error: "Failed to retrieve profile", code: "SERVER_ERROR" });
  }
};

const logout = async (req, res) => {
  try {
    const tokenFromCookie = req.cookies.refreshToken;
    if (tokenFromCookie) {
      const decoded = jwtService.verifyRefreshToken(tokenFromCookie);
      if (decoded && decoded.jti) {
        await sessionService.revokeSession(decoded.id, decoded.jti);
        logger.info(`Refresh token revoked for user: ${decoded.id}`);
      }
    }

    clearAuthCookies(res);
    auditLog("LOGOUT", { userId: req.user?.id });

    res
      .status(200)
      .json({ message: "Logged out successfully", code: "LOGOUT_SUCCESS" });
  } catch (err) {
    logger.error("Error in logout:", err);
    res
      .status(500)
      .json({ error: "Failed to logout", code: "SERVER_ERROR" });
  }
};

const listSessions = async (req, res) => {
  try {
    const userId = req.user.id;
    const currentJti = req.cookies.refreshToken
      ? jwtService.decodeToken(req.cookies.refreshToken)?.jti
      : null;

    const sessions = await sessionService.listSessions(userId, currentJti);

    res.status(200).json({ sessions, count: sessions.length });
  } catch (err) {
    logger.error("Error listing sessions:", err);
    res
      .status(500)
      .json({ error: "Failed to list sessions", code: "SERVER_ERROR" });
  }
};

const revokeSessionById = async (req, res) => {
  try {
    const { jti } = req.params;
    const userId = req.user.id;

    const currentJti = req.cookies.refreshToken
      ? jwtService.decodeToken(req.cookies.refreshToken)?.jti
      : null;

    if (jti === currentJti) {
      clearAuthCookies(res);
    }

    const revoked = await sessionService.revokeSession(userId, jti);
    if (!revoked) {
      return res
        .status(404)
        .json({ error: "Session not found", code: "SESSION_NOT_FOUND" });
    }

    auditLog("SESSION_REVOKED", { userId, jti });
    res
      .status(200)
      .json({ message: "Session revoked successfully", code: "SESSION_REVOKED" });
  } catch (err) {
    logger.error("Error revoking session:", err);
    res
      .status(500)
      .json({ error: "Failed to revoke session", code: "SERVER_ERROR" });
  }
};

const revokeAllSessions = async (req, res) => {
  try {
    const userId = req.user.id;
    const currentJti = req.cookies.refreshToken
      ? jwtService.decodeToken(req.cookies.refreshToken)?.jti
      : null;

    const count = await sessionService.revokeAllSessions(userId, currentJti);
    clearAuthCookies(res);

    auditLog("ALL_SESSIONS_REVOKED", { userId, count });
    res.status(200).json({
      message: "All other sessions revoked",
      code: "ALL_SESSIONS_REVOKED",
      count,
    });
  } catch (err) {
    logger.error("Error revoking all sessions:", err);
    res
      .status(500)
      .json({ error: "Failed to revoke sessions", code: "SERVER_ERROR" });
  }
};

const completeProfile = async (req, res) => {
  try {
    const userId = req.user.id;
    const { name, phone, gender, dateOfBirth } = req.body;

    const updateData = {};
    if (name !== undefined) {
      if (typeof name !== "string" || name.trim().length < 2) {
        return res.status(400).json({
          error: "Name must be at least 2 characters",
          code: "INVALID_NAME",
        });
      }
      updateData.name = name.trim();
    }
    if (phone !== undefined) {
      const phoneStr = String(phone).replace(/\D/g, "");
      if (phoneStr.length < 10) {
        return res.status(400).json({
          error: "Phone must be at least 10 digits",
          code: "INVALID_PHONE",
        });
      }
      updateData.phone = phoneStr;
    }
    if (gender !== undefined) {
      if (!["male", "female", "other"].includes(gender)) {
        return res.status(400).json({
          error: "Gender must be male, female, or other",
          code: "INVALID_GENDER",
        });
      }
      updateData.gender = gender;
    }
    if (dateOfBirth !== undefined) {
      const dob = new Date(dateOfBirth);
      if (isNaN(dob.getTime())) {
        return res.status(400).json({
          error: "Invalid date of birth",
          code: "INVALID_DATE",
        });
      }
      updateData.dateOfBirth = dob;
    }

    const user = await User.findByIdAndUpdate(userId, updateData, {
      new: true,
      runValidators: true,
    }).select("-otpAttempts -lastOTPAt -__v");

    if (!user) {
      return res.status(404).json({
        error: "User not found",
        code: "USER_NOT_FOUND",
      });
    }

    auditLog("PROFILE_COMPLETED", { userId });

    res.status(200).json({
      message: "Profile completed successfully",
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        phone: user.phone,
        gender: user.gender,
        dateOfBirth: user.dateOfBirth,
        role: user.role,
        authMethod: user.authMethod,
        avatar: user.avatar,
      },
    });
  } catch (err) {
    logger.error("Error in completeProfile:", err);
    if (err.name === "ValidationError") {
      return res
        .status(400)
        .json({ error: err.message, code: "VALIDATION_ERROR" });
    }
    res
      .status(500)
      .json({ error: "Failed to complete profile", code: "SERVER_ERROR" });
  }
};

const setupAdmin = async (req, res) => {
  try {
    if (!isMongoDBConnected()) {
      return res
        .status(503)
        .json({ error: "Service unavailable", code: "SERVICE_UNAVAILABLE" });
    }

    const { name, email, secretKey, adminLevel } = req.body;

    if (!email || !validateEmail(email)) {
      return res
        .status(400)
        .json({ error: "Valid email is required", code: "INVALID_EMAIL" });
    }

    const permittedLevels = ["superadmin", "manager", "support"];
    const level = adminLevel && permittedLevels.includes(adminLevel) ? adminLevel : "superadmin";

    const trimmedEmail = email.trim().toLowerCase();
    const existingAdminCount = await User.countDocuments({ role: "admin", status: "active" });
    const isFirstAdmin = existingAdminCount === 0;

    const expectedKey = process.env.ADMIN_SETUP_SECRET;
    if (expectedKey) {
      if (secretKey !== expectedKey) {
        return res
          .status(403)
          .json({ error: "Invalid setup key", code: "FORBIDDEN" });
      }
    } else if (!isFirstAdmin) {
      return res.status(403).json({
        error: "Admin setup key not configured. Set ADMIN_SETUP_SECRET to create additional admins.",
        code: "SETUP_KEY_NOT_CONFIGURED",
      });
    }

    let user = await User.findOne({ email: trimmedEmail });

    if (user) {
      user.role = "admin";
      user.adminLevel = level;
      user.name = name?.trim() || user.name;
      user.tokenVersion = (user.tokenVersion || 0) + 1;
      if (!isFirstAdmin && user.status === "active") {
        user.status = "pending";
        user.approvedBy = null;
        user.approvedAt = null;
      }
      await user.save();
      logger.info(`Existing user promoted to admin: ${trimmedEmail} (level: ${level})`);
    } else {
      user = await User.create({
        name: name?.trim() || "Admin",
        email: trimmedEmail,
        role: "admin",
        adminLevel: level,
        verified: true,
        verifiedAt: new Date(),
        status: isFirstAdmin ? "active" : "pending",
      });
      logger.info(`Admin user created: ${trimmedEmail} (level: ${level}, status: ${user.status})`);
    }

    if (isFirstAdmin) {
    const tokens = await issueTokens(user, req, res);

      auditLog("ADMIN_SETUP", { email: trimmedEmail, adminLevel: level });

      return res.status(201).json({
        message: "Admin setup complete",
        user: {
          id: user._id,
          name: user.name,
          email: user.email,
          role: user.role,
          adminLevel: user.adminLevel,
          status: user.status,
        },
        ...tokens,
      });
    }

    auditLog("ADMIN_SETUP_PENDING", { email: trimmedEmail, adminLevel: level });

    res.status(201).json({
      message: "Admin created and pending approval. A superadmin must approve this account before access is granted.",
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
        adminLevel: user.adminLevel,
        status: user.status,
      },
    });
  } catch (err) {
    logger.error("Error in setupAdmin:", err);
    res
      .status(500)
      .json({ error: "Failed to setup admin", code: "SERVER_ERROR" });
  }
};

export {
  sendOTP,
  resendOTP,
  verifyOTP,
  signup,
  login,
  refreshToken,
  getProfile,
  logout,
  listSessions,
  revokeSessionById,
  revokeAllSessions,
  completeProfile,
  setupAdmin,
};

export default {
  sendOTP,
  resendOTP,
  verifyOTP,
  signup,
  login,
  refreshToken,
  getProfile,
  logout,
  listSessions,
  revokeSessionById,
  revokeAllSessions,
  completeProfile,
  setupAdmin,
};
