import RefreshToken from "../models/refreshToken.model.js";
import User from "../models/user.model.js";
import logger from "../utils/logger.js";

const nowSeconds = (date) =>
  date ? Math.max(0, Math.floor((new Date(date).getTime() - Date.now()) / 1000)) : 0;

export async function listSessions(userId, currentJti = null) {
  try {
    if (currentJti) {
      // Auto-delete old sessions from the database, keeping only the current one
      const result = await RefreshToken.deleteMany({
        user: userId,
        jti: { $ne: currentJti },
      });
      if (result.deletedCount > 0) {
        logger.info(
          `Auto-deleted ${result.deletedCount} old session(s) for user ${userId}`
        );
      }
    } else {
      // No current session context — clean up invalid (revoked/expired) ones
      const result = await RefreshToken.deleteMany({
        user: userId,
        $or: [{ revoked: true }, { expiresAt: { $lte: new Date() } }],
      });
      if (result.deletedCount > 0) {
        logger.info(
          `Auto-deleted ${result.deletedCount} invalid session(s) for user ${userId}`
        );
      }
    }

    const docs = await RefreshToken.find({ user: userId })
      .sort({ createdAt: -1 })
      .lean();

    return docs.map((d) => ({
      jti: d.jti,
      sessionId: d.sessionId,
      userAgent: d.userAgent,
      ip: d.ip,
      createdAt: d.createdAt,
      expiresAt: d.expiresAt,
      lastUsedAt: d.lastUsedAt,
      revoked: d.revoked,
      revokedAt: d.revokedAt,
      expiresIn: nowSeconds(d.expiresAt),
      isCurrent: d.jti === currentJti,
    }));
  } catch (error) {
    logger.error("Error listing sessions:", error);
    throw error;
  }
}

export async function revokeSession(userId, jti) {
  try {
    const doc = await RefreshToken.findOneAndUpdate(
      { jti, user: userId, revoked: false },
      { revoked: true, revokedAt: new Date() },
      { new: true }
    );
    return !!doc;
  } catch (error) {
    logger.error("Error revoking session:", error);
    throw error;
  }
}

export async function revokeSessionBySessionId(userId, sessionId) {
  try {
    const result = await RefreshToken.updateMany(
      { user: userId, sessionId, revoked: false },
      { $set: { revoked: true, revokedAt: new Date() } }
    );
    return result.modifiedCount ?? result.n ?? 0;
  } catch (error) {
    logger.error("Error revoking session by sessionId:", error);
    throw error;
  }
}

export async function revokeAllSessions(userId, excludeJti = null) {
  try {
    const filter = { user: userId, revoked: false };
    if (excludeJti) filter.jti = { $ne: excludeJti };

    const result = await RefreshToken.updateMany(filter, {
      $set: { revoked: true, revokedAt: new Date() },
    });
    return result.modifiedCount ?? result.n ?? 0;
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

/**
 * Auto-deletes sessions that no longer work:
 *  - expired sessions (expiresAt <= now)
 *  - sessions revoked more than `maxRevokedAgeMs` ago (optional, keeps recent
 *    revoked docs for token-theft detection)
 * @param {object} [opts]
 * @param {number} [opts.maxRevokedAgeMs] - delete revoked sessions older than this.
 * @returns {Promise<number>} Number of sessions deleted.
 */
export async function cleanupSessions({ maxRevokedAgeMs = 0 } = {}) {
  try {
    const now = new Date();
    const filters = [{ expiresAt: { $lte: now } }];
    if (maxRevokedAgeMs > 0) {
      filters.push({
        revoked: true,
        revokedAt: { $lte: new Date(now.getTime() - maxRevokedAgeMs) },
      });
    }

    const result = await RefreshToken.deleteMany({ $or: filters });
    if (result.deletedCount > 0) {
      logger.info(`Auto-deleted ${result.deletedCount} expired/invalid session(s)`);
    }
    return result.deletedCount ?? 0;
  } catch (error) {
    logger.error("Error cleaning up sessions:", error);
    throw error;
  }
}

/**
 * Deletes a single session document by its jti (used when a session is found
 * to be expired/invalid at the moment it is used).
 * @returns {Promise<boolean>} True if a document was deleted.
 */
export async function deleteSessionByJti(jti) {
  try {
    const result = await RefreshToken.deleteOne({ jti });
    if (result.deletedCount > 0) {
      logger.info(`Deleted invalid session ${jti}`);
    }
    return result.deletedCount > 0;
  } catch (error) {
    logger.error("Error deleting session:", error);
    throw error;
  }
}

export default {
  listSessions,
  revokeSession,
  revokeSessionBySessionId,
  revokeAllSessions,
  revokeUserAndBumpVersion,
  cleanupSessions,
  deleteSessionByJti,
};
