import redis from "../config/redis.js";
import logger from "../utils/logger.js";
import User from "../models/user.model.js";

export async function listSessions(userId) {
  try {
    const userTokensKey = `user_tokens:${userId}`;
    let jtis = await redis.sMembers(userTokensKey);
    jtis = [...new Set(jtis)];

    if (!jtis.length) return [];

    const pipeline = redis.multi();
    jtis.forEach((jti) => {
      pipeline.get(`refresh:${jti}`);
    });
    const results = await pipeline.exec();

    const sessions = [];
    for (let i = 0; i < jtis.length; i++) {
      const data = results[i];
      if (!data) continue;

      const parts = data.split(":");
      const fingerprint = parts.slice(1).join(":");
      const ttl = await redis.ttl(`refresh:${jtis[i]}`);

      sessions.push({
        jti: jtis[i],
        fingerprint,
        expiresIn: ttl,
        isCurrent: false,
      });
    }

    return sessions;
  } catch (error) {
    logger.error("Error listing sessions:", error);
    throw error;
  }
}

export async function revokeSession(userId, jti) {
  try {
    const key = `refresh:${jti}`;
    const data = await redis.get(key);
    if (!data) return false;

    const storedUserId = data.split(":")[0];
    if (storedUserId !== String(userId)) return false;

    await redis.del(key);
    const userTokensKey = `user_tokens:${userId}`;
    await redis.sRem(userTokensKey, jti);
    return true;
  } catch (error) {
    logger.error("Error revoking session:", error);
    throw error;
  }
}

export async function revokeAllSessions(userId, excludeJti = null) {
  try {
    const userTokensKey = `user_tokens:${userId}`;
    const jtis = await redis.sMembers(userTokensKey);

    for (const jti of jtis) {
      if (excludeJti && jti === excludeJti) continue;
      await redis.del(`refresh:${jti}`);
    }

    if (excludeJti) {
      const newSet = jtis.filter((jti) => jti === excludeJti);
      if (newSet.length) {
        await redis.del(userTokensKey);
        await redis.sAdd(userTokensKey, excludeJti);
        return jtis.length - 1;
      }
    }

    await redis.del(userTokensKey);
    return jtis.length;
  } catch (error) {
    logger.error("Error revoking all sessions:", error);
    throw error;
  }
}

export async function revokeUserAndBumpVersion(userId) {
  try {
    await revokeAllSessions(userId);
    await User.findByIdAndUpdate(userId, { $inc: { tokenVersion: 1 } });
    logger.info(`All sessions revoked and tokenVersion bumped for user ${userId}`);
  } catch (error) {
    logger.error("Error revoking all user tokens:", error);
    throw error;
  }
}

export default {
  listSessions,
  revokeSession,
  revokeAllSessions,
  revokeUserAndBumpVersion,
};
