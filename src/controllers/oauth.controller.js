import jwtService from "../services/jwt.service.js";
import refreshService from "../services/refresh.service.js";
import sessionService from "../services/session.service.js";
import logger from "../utils/logger.js";
import { randomUUID } from "crypto";

const isProduction = () => process.env.NODE_ENV === "production";
const isSecure = () => isProduction() || process.env.NODE_ENV === "staging" || !!process.env.HTTPS;

const authCookieOptions = {
  httpOnly: true,
  secure: isSecure(),
  sameSite: isSecure() ? "none" : "lax",
  path: "/",
  maxAge: 60 * 60 * 1000,
};

const refreshCookieOptions = {
  httpOnly: true,
  secure: isSecure(),
  sameSite: isSecure() ? "none" : "lax",
  path: "/",
  maxAge: 7 * 24 * 60 * 60 * 1000,
};

export const googleCallback = async (req, res) => {
  try {
    if (!req.user) {
      return res.status(401).json({ error: "Authentication failed", code: "AUTH_FAILED" });
    }

    const user = req.user;

    const accessToken = jwtService.signAccessToken({
      id: user._id,
      email: user.email,
      role: user.role,
      adminLevel: user.adminLevel || "superadmin",
      permissions: user.permissions || [],
      tokenVersion: user.tokenVersion,
    });

    const refreshTokenJti = randomUUID();
    const refreshToken = jwtService.signRefreshToken({
      id: user._id,
      jti: refreshTokenJti,
      tokenVersion: user.tokenVersion,
    });

    const fingerprint = refreshService.createFingerprint(req);
    await refreshService.storeRefreshToken(refreshTokenJti, user._id, fingerprint);

    res.cookie("authToken", accessToken, authCookieOptions);
    res.cookie("refreshToken", refreshToken, refreshCookieOptions);

    const redirectUrl = process.env.OAUTH_SUCCESS_REDIRECT || `${process.env.CORS_ORIGIN?.split(",")[0] || "http://localhost:5173"}/auth/callback`;
    const separator = redirectUrl.includes("?") ? "&" : "?";
    return res.redirect(`${redirectUrl}${separator}accessToken=${accessToken}&refreshToken=${refreshToken}`);
  } catch (error) {
    logger.error("Google callback error:", error);
    const errorUrl = process.env.OAUTH_FAILURE_REDIRECT || `${process.env.CORS_ORIGIN?.split(",")[0] || "http://localhost:5173"}/auth/login`;
    return res.redirect(`${errorUrl}?error=oauth_failed`);
  }
};

export const linkGoogle = async (req, res) => {
  res.redirect("/api/auth/google");
};

export default { googleCallback, linkGoogle };
