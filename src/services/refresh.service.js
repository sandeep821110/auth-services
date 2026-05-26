import redis from "../config/redis.js";
import logger from "../utils/logger.js";
import crypto from "crypto";
import { REFRESH_TOKEN_TTL_SECONDS, MAX_CONCURRENT_SESSIONS } from "../utils/tokenConfig.js";

export function createFingerprint(req) {
  const components = [
    req.ip || req.connection?.remoteAddress || "unknown",
    req.headers["user-agent"] || "unknown",
    req.headers["accept-language"] || "unknown",
    req.headers["sec-ch-ua"] || "unknown",
  ];
  return crypto.createHash("sha256").update(components.join("|")).digest("hex");
}

export async function storeRefreshToken(jti, userId, fingerprint) {
  try {
    const key = `refresh:${jti}`;
    await redis.set(key, `${userId}:${fingerprint}`, { EX: REFRESH_TOKEN_TTL_SECONDS });

    const userTokensKey = `user_tokens:${userId}`;
    await redis.sAdd(userTokensKey, jti);
    await redis.expire(userTokensKey, REFRESH_TOKEN_TTL_SECONDS);

    const sessionCount = await redis.sCard(userTokensKey);
    if (sessionCount > MAX_CONCURRENT_SESSIONS) {
      const oldestJti = await redis.sPop(userTokensKey);
      if (oldestJti) {
        await redis.del(`refresh:${oldestJti}`);
        logger.warn(`Evicted oldest session for user ${userId} (limit: ${MAX_CONCURRENT_SESSIONS})`);
      }
    }

    logger.info(`Refresh token stored for user ${userId}`);
    return true;
  } catch (error) {
    logger.error("Error storing refresh token:", error);
    throw error;
  }
}

export async function verifyAndConsumeRefreshToken(jti, userId, fingerprint) {
  try {
    const key = `refresh:${jti}`;
    const data = await redis.get(key);

    if (!data) return { valid: false, reason: "not_found" };

    const parts = data.split(":");
    const storedUserId = parts[0];
    const storedFingerprint = parts.slice(1).join(":");

    if (storedUserId !== String(userId)) {
      await redis.del(key);
      return { valid: false, reason: "user_mismatch" };
    }

    if (storedFingerprint !== fingerprint) {
      await redis.del(key);
      return { valid: false, reason: "fingerprint_mismatch" };
    }

    const result = await redis.del(key);
    if (result === 0) return { valid: false, reason: "not_found" };

    const userTokensKey = `user_tokens:${userId}`;
    await redis.sRem(userTokensKey, jti);

    return { valid: true };
  } catch (error) {
    logger.error("Error consuming refresh token:", error);
    return { valid: false, reason: "error" };
  }
}

export async function revokeRefreshToken(jti) {
  try {
    const key = `refresh:${jti}`;
    const data = await redis.get(key);
    if (data) {
      const userId = data.split(":")[0];
      const userTokensKey = `user_tokens:${userId}`;
      await redis.sRem(userTokensKey, jti);
    }
    return redis.del(key);
  } catch (error) {
    logger.error("Error revoking refresh token:", error);
    throw error;
  }
}

export async function revokeAllUserTokens(userId) {
  try {
    const userTokensKey = `user_tokens:${userId}`;
    const jtis = await redis.sMembers(userTokensKey);

    if (jtis.length > 0) {
      const keys = jtis.map((jti) => `refresh:${jti}`);
      await redis.del(keys);
      logger.info(`Revoked ${jtis.length} tokens for user ${userId}`);
    }

    await redis.del(userTokensKey);
    return jtis.length;
  } catch (error) {
    logger.error("Error revoking all user tokens:", error);
    throw error;
  }
}

export default {
  createFingerprint,
  storeRefreshToken,
  verifyAndConsumeRefreshToken,
  revokeRefreshToken,
  revokeAllUserTokens,
};
