jest.mock("../../models/refreshToken.model.js", () => {
  const mock = {
    create: jest.fn(),
    findOne: jest.fn(),
    find: jest.fn(),
    deleteMany: jest.fn(),
    deleteOne: jest.fn().mockResolvedValue({ deletedCount: 1 }),
    updateMany: jest.fn().mockResolvedValue({ modifiedCount: 1 }),
  };
  return { __esModule: true, default: mock };
});

import RefreshToken from "../../models/refreshToken.model.js";
import refreshService from "../refresh.service.js";
import { MAX_CONCURRENT_SESSIONS } from "../../utils/tokenConfig.js";

const baseToken = "header.payload.signature";

describe("Refresh Token Service", () => {
  afterEach(() => {
    jest.clearAllMocks();
  });

  describe("hashToken", () => {
    it("should produce a stable sha256 hex digest", () => {
      const hash = refreshService.hashToken(baseToken);
      expect(hash).toMatch(/^[0-9a-f]{64}$/);
      expect(refreshService.hashToken(baseToken)).toBe(hash);
      expect(refreshService.hashToken(baseToken + "x")).not.toBe(hash);
    });

    it("should not contain the raw token", () => {
      const hash = refreshService.hashToken(baseToken);
      expect(hash).not.toContain(baseToken);
    });
  });

  describe("storeRefreshToken", () => {
    const params = {
      token: baseToken,
      jti: "jti-1",
      userId: "507f1f77bcf86cd799439011",
      sessionId: "session-1",
      expiresAt: new Date(),
      userAgent: "TestAgent",
      ip: "1.2.3.4",
    };

    it("should store only the hashed token with metadata", async () => {
      RefreshToken.create.mockResolvedValue({ _id: "doc-1" });
      RefreshToken.find.mockReturnValue({
        sort: jest.fn().mockResolvedValue([]),
      });

      const doc = await refreshService.storeRefreshToken(params);

      expect(doc).toBeTruthy();
      const created = RefreshToken.create.mock.calls[0][0];
      expect(created.tokenHash).toBe(refreshService.hashToken(baseToken));
      expect(created.tokenHash).not.toBe(baseToken);
      expect(created.jti).toBe("jti-1");
      expect(created.sessionId).toBe("session-1");
      expect(created.userAgent).toBe("TestAgent");
      expect(created.ip).toBe("1.2.3.4");
    });

    it("should evict (revoke) oldest sessions beyond MAX_CONCURRENT_SESSIONS", async () => {
      RefreshToken.create.mockResolvedValue({ _id: "new-doc" });
      const active = Array.from({ length: 12 }, (_, i) => ({
        _id: `doc-${i}`,
        createdAt: new Date(i),
      }));
      RefreshToken.find.mockReturnValue({
        sort: jest.fn().mockResolvedValue(active),
      });

      await refreshService.storeRefreshToken(params);

      const staleCount = active.length - MAX_CONCURRENT_SESSIONS;
      const expectedIds = active.slice(0, staleCount).map((d) => d._id);
      expect(RefreshToken.updateMany).toHaveBeenCalledWith(
        { _id: { $in: expectedIds } },
        { $set: { revoked: true, revokedAt: expect.any(Date) } }
      );
      expect(RefreshToken.deleteMany).not.toHaveBeenCalled();
    });
  });

  describe("verifyAndRotate", () => {
    const base = {
      jti: "jti-1",
      user: "507f1f77bcf86cd799439011",
      sessionId: "session-1",
      tokenHash: refreshService.hashToken(baseToken),
      revoked: false,
      expiresAt: new Date(Date.now() + 100000),
      save: jest.fn(),
    };

    it("should rotate a valid token, return the sessionId, and keep the old session revoked for cleanup", async () => {
      const doc = { ...base, _id: "doc-rotate-id" };
      RefreshToken.findOne.mockResolvedValue(doc);

      const result = await refreshService.verifyAndRotate({
        jti: "jti-1",
        userId: base.user,
        tokenHash: base.tokenHash,
      });

      expect(result.valid).toBe(true);
      expect(result.sessionId).toBe("session-1");
      expect(doc.revoked).toBe(true);
      expect(doc.revokedAt).toEqual(expect.any(Date));
      expect(doc.lastUsedAt).toEqual(expect.any(Date));
      expect(doc.save).toHaveBeenCalled();
      expect(RefreshToken.deleteOne).not.toHaveBeenCalled();
    });

    it("should return revoked for a replayed token (theft signal) and keep it for cleanup", async () => {
      const revokedDoc = { ...base, _id: "doc-revoked-id", revoked: true };
      RefreshToken.findOne.mockResolvedValue(revokedDoc);

      const result = await refreshService.verifyAndRotate({
        jti: "jti-1",
        userId: base.user,
        tokenHash: base.tokenHash,
      });

      expect(result).toEqual({ valid: false, reason: "revoked" });
      expect(base.save).not.toHaveBeenCalled();
      expect(RefreshToken.deleteOne).not.toHaveBeenCalled();
    });

    it("should return hash_mismatch for a forged token", async () => {
      RefreshToken.findOne.mockResolvedValue({ ...base });

      const result = await refreshService.verifyAndRotate({
        jti: "jti-1",
        userId: base.user,
        tokenHash: "0000000000000000000000000000000000000000000000000000000000000000",
      });

      expect(result).toEqual({ valid: false, reason: "hash_mismatch" });
    });

    it("should return user_mismatch when token belongs to another user", async () => {
      RefreshToken.findOne.mockResolvedValue({
        ...base,
        user: "507f1f77bcf86cd799439999",
      });

      const result = await refreshService.verifyAndRotate({
        jti: "jti-1",
        userId: base.user,
        tokenHash: base.tokenHash,
      });

      expect(result).toEqual({ valid: false, reason: "user_mismatch" });
    });

    it("should return expired for an expired token and let the TTL index clean it up", async () => {
      const expiredDoc = {
        ...base,
        _id: "expired-doc-id",
        expiresAt: new Date(Date.now() - 1000),
      };
      RefreshToken.findOne.mockResolvedValue(expiredDoc);

      const result = await refreshService.verifyAndRotate({
        jti: "jti-1",
        userId: base.user,
        tokenHash: base.tokenHash,
      });

      expect(result).toEqual({ valid: false, reason: "expired" });
      expect(RefreshToken.deleteOne).not.toHaveBeenCalled();
    });

    it("should return not_found when no record exists", async () => {
      RefreshToken.findOne.mockResolvedValue(null);

      const result = await refreshService.verifyAndRotate({
        jti: "jti-1",
        userId: base.user,
        tokenHash: base.tokenHash,
      });

      expect(result).toEqual({ valid: false, reason: "not_found" });
    });
  });
});
