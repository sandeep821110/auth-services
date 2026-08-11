import jwt from "jsonwebtoken";
import logger from "../utils/logger.js";
import { ACCESS_TOKEN_EXPIRES, REFRESH_TOKEN_EXPIRES, JWT_ACCESS_GRACE } from "../utils/tokenConfig.js";

const ACCESS_SECRET = process.env.JWT_ACCESS_SECRET;
const REFRESH_SECRET = process.env.JWT_REFRESH_SECRET;

const VALID_ADMIN_LEVELS = ["superadmin", "manager", "support"];
const VALID_STATUSES = ["active", "inactive", "suspended", "pending"];

const getSecrets = () => {
  const access = process.env.JWT_ACCESS_SECRET;
  const refresh = process.env.JWT_REFRESH_SECRET;
  if (!access || !refresh) {
    throw new Error(
      "JWT secrets not defined. Set JWT_ACCESS_SECRET and JWT_REFRESH_SECRET."
    );
  }
  return { access, refresh };
};

export const signAccessToken = (payload) => {
  try {
    const { access } = getSecrets();
    const rawLevel = VALID_ADMIN_LEVELS.includes(payload.adminLevel)
      ? payload.adminLevel
      : null;
    const rawStatus = VALID_STATUSES.includes(payload.status)
      ? payload.status
      : null;
    const claims = {
      id: payload.id,
      email: payload.email,
      role: payload.role,
      permissions: payload.permissions || [],
      routes: payload.routes || [],
      tokenVersion: payload.tokenVersion || 0,
    };
    if (rawLevel) claims.adminLevel = rawLevel;
    if (rawStatus) claims.status = rawStatus;
    return jwt.sign(claims, access, { expiresIn: ACCESS_TOKEN_EXPIRES });
  } catch (error) {
    logger.error("Error signing access token:", error);
    throw error;
  }
};

export const verifyAccessToken = (token) => {
  try {
    const { access } = getSecrets();
    const decoded = jwt.verify(token, access, {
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
    const { refresh } = getSecrets();
    return jwt.sign(
      {
        id: payload.id,
        jti: payload.jti,
        sessionId: payload.sessionId,
        tokenVersion: payload.tokenVersion || 0,
      },
      refresh,
      { expiresIn: REFRESH_TOKEN_EXPIRES }
    );
  } catch (error) {
    logger.error("Error signing refresh token:", error);
    throw error;
  }
};

export const verifyRefreshToken = (token) => {
  try {
    const { refresh } = getSecrets();
    return jwt.verify(token, refresh, {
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
