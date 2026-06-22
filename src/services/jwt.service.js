import jwt from "jsonwebtoken";
import logger from "../utils/logger.js";
import { ACCESS_TOKEN_EXPIRES, REFRESH_TOKEN_EXPIRES, JWT_ACCESS_GRACE } from "../utils/tokenConfig.js";

const ACCESS_SECRET = process.env.JWT_ACCESS_SECRET;
const REFRESH_SECRET = process.env.JWT_REFRESH_SECRET;

if (!ACCESS_SECRET || !REFRESH_SECRET) {
  logger.error("JWT secrets not defined. Set JWT_ACCESS_SECRET and JWT_REFRESH_SECRET.");
  process.exit(1);
}

const VALID_ADMIN_LEVELS = ["superadmin", "manager", "support"];
const VALID_STATUSES = ["active", "inactive", "suspended", "pending"];

export const signAccessToken = (payload) => {
  try {
    const rawLevel = payload.adminLevel || "superadmin";
    const rawStatus = payload.status || "active";
    const claims = {
      id: payload.id,
      email: payload.email,
      role: payload.role,
      adminLevel: VALID_ADMIN_LEVELS.includes(rawLevel) ? rawLevel : "superadmin",
      permissions: payload.permissions || [],
      routes: payload.routes || [],
      status: VALID_STATUSES.includes(rawStatus) ? rawStatus : "active",
      tokenVersion: payload.tokenVersion || 0,
    };
    return jwt.sign(claims, ACCESS_SECRET, { expiresIn: ACCESS_TOKEN_EXPIRES });
  } catch (error) {
    logger.error("Error signing access token:", error);
    throw error;
  }
};

export const verifyAccessToken = (token) => {
  try {
    const decoded = jwt.verify(token, ACCESS_SECRET, {
      clockTolerance: JWT_ACCESS_GRACE,
    });
    return decoded;
  } catch (error) {
    if (error.name === "TokenExpiredError") {
      logger.warn(`Access token expired: ${error.message}`);
      return null;
    }
    logger.warn(`Access token verification failed: ${error.message}`);
    return null;
  }
};

export const signRefreshToken = (payload) => {
  try {
    return jwt.sign(
      { id: payload.id, jti: payload.jti, tokenVersion: payload.tokenVersion || 0 },
      REFRESH_SECRET,
      { expiresIn: REFRESH_TOKEN_EXPIRES }
    );
  } catch (error) {
    logger.error("Error signing refresh token:", error);
    throw error;
  }
};

export const verifyRefreshToken = (token) => {
  try {
    return jwt.verify(token, REFRESH_SECRET, {
      clockTolerance: JWT_ACCESS_GRACE,
    });
  } catch (error) {
    logger.warn(`Refresh token verification failed: ${error.message}`);
    return null;
  }
};

export const decodeToken = (token) => {
  try {
    return jwt.decode(token);
  } catch {
    return null;
  }
};

export default { signAccessToken, verifyAccessToken, signRefreshToken, verifyRefreshToken, decodeToken };
