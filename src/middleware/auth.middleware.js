import jwtService from "../services/jwt.service.js";
import User from "../models/user.model.js";
import logger from "../utils/logger.js";
import { configDotenv } from "dotenv";
configDotenv();
async function authenticate(req, res, next) {
  try {
    let token = req.cookies?.authToken;
    const auth = req.headers.authorization;
    if (auth && auth.startsWith("Bearer ")) {
      token = auth.split(" ")[1];
    }

    if (!token) {
      return res.status(401).json({
        success: false,
        message: "Authentication required",
        code: "NO_TOKEN",
      });
    }

    const payload = jwtService.verifyAccessToken(token);
    if (!payload) {
      return res.status(401).json({
        success: false,
        message: "Invalid or expired access token",
        code: "INVALID_TOKEN",
      });
    }

    const userId = payload.id || payload.userId;
    if (!userId) {
      return res.status(401).json({
        success: false,
        message: "Invalid token payload",
        code: "INVALID_TOKEN_PAYLOAD",
      });
    }
    const user = await User.findById(userId).select("-__v");
    if (!user) {
      return res.status(401).json({
        success: false,
        message: "User not found",
        code: "USER_NOT_FOUND",
      });
    }

    const userStatus = user.status || 'active'
    if (userStatus !== "active") {
      logger.warn(`Blocked request from ${userStatus} user: ${user.email}`);
      return res.status(403).json({
        success: false,
        message: `Account is ${userStatus}. Contact support.`,
        code: `ACCOUNT_${userStatus.toUpperCase()}`,
      });
    }

    if (payload.tokenVersion !== undefined && user.tokenVersion !== undefined) {
      if (payload.tokenVersion !== user.tokenVersion) {
        return res.status(401).json({
          success: false,
          message: "Session expired. Please login again.",
          code: "TOKEN_REVOKED",
        });
      }
    }

    req.user = {
      id: user._id.toString(),
      email: user.email,
      role: user.role,
      name: user.name,
      adminLevel: user.adminLevel || "superadmin",
      permissions: user.permissions || [],
    };

    next();
  } catch (err) {
    logger.error("Auth middleware error:", err);
    return res.status(500).json({
      success: false,
      message: "Authentication error",
      code: "AUTH_ERROR",
    });
  }
}

export default { authenticate };
