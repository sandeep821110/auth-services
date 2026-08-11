import crypto from "crypto";
import RefreshToken from "../models/refreshToken.model.js";
import logger from "../utils/logger.js";
import { MAX_CONCURRENT_SESSIONS } from "../utils/tokenConfig.js";

export function hashToken(token) {
  return crypto.createHash("sha256").update(token).digest("hex");
}

export async function storeRefreshToken({
  token,
  jti,
  userId,
  sessionId,
  expiresAt,
  userAgent,
  ip,
}) {
  try {
    const tokenHash = hashToken(token);

    const doc = await RefreshToken.create({
      tokenHash,
      jti,
      user: userId,
      sessionId,
      expiresAt,
      userAgent,
      ip,
    });

    try {
      const active = await RefreshToken.find({
        user: userId,
        revoked: false,
      }).sort({ createdAt: 1 });
      if (active.length > MAX_CONCURRENT_SESSIONS) {
        const stale = active
          .slice(0, active.length - MAX_CONCURRENT_SESSIONS)
          .map((d) => d._id);
        if (stale.length) {
          // Mark stale sessions revoked; the periodic cleanup deletes them
          // from the database within 5 minutes (theft-detection window).
          await RefreshToken.updateMany(
            { _id: { $in: stale } },
            { $set: { revoked: true, revokedAt: new Date() } }
          );
          logger.warn(
            `Evicted ${stale.length} stale session(s) for user ${userId} (limit: ${MAX_CONCURRENT_SESSIONS})`
          );
        }
      }
    } catch (err) {
      logger.error("Error enforcing concurrent session limit:", err);
    }

    logger.info(`Refresh token stored for user ${userId}`);
    return doc;
  } catch (error) {
    logger.error("Error storing refresh token:", error);
    throw error;
  }
}

export async function verifyAndRotate({ jti, userId, tokenHash }) {
  try {
    const doc = await RefreshToken.findOne({ jti });
    if (!doc) return { valid: false, reason: "not_found" };

    if (String(doc.user) !== String(userId)) {
      return { valid: false, reason: "user_mismatch" };
    }

    if (doc.revoked) {
      // Old/revoked token no longer works. Keep the document for the 5-minute
      // theft-detection window; the periodic cleanup auto-deletes it.
      return { valid: false, reason: "revoked" };
    }

    if (doc.expiresAt && new Date(doc.expiresAt).getTime() <= Date.now()) {
      // Session no longer works. The expiresAt TTL index auto-deletes it.
      return { valid: false, reason: "expired" };
    }

    if (doc.tokenHash !== tokenHash) {
      return { valid: false, reason: "hash_mismatch" };
    }

    doc.lastUsedAt = new Date();
    doc.revoked = true;
    doc.revokedAt = new Date();
    await doc.save();

    // Old token has been rotated out — keep it revoked for the 5-minute
    // theft-detection window; the periodic cleanup auto-deletes it.

    return { valid: true, sessionId: doc.sessionId };
  } catch (error) {
    logger.error("Error verifying refresh token:", error);
    return { valid: false, reason: "error" };
  }
}

export default {
  hashToken,
  storeRefreshToken,
  verifyAndRotate,
};
