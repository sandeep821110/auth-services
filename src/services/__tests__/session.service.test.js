jest.mock("../../models/refreshToken.model.js", () => {
  const mock = {
    find: jest.fn(),
    findOneAndUpdate: jest.fn(),
    updateMany: jest.fn(),
    deleteMany: jest.fn().mockResolvedValue({ deletedCount: 0 }),
    deleteOne: jest.fn().mockResolvedValue({ deletedCount: 0 }),
  };
  return { __esModule: true, default: mock };
});

jest.mock("../../models/user.model.js", () => ({
  __esModule: true,
  default: {
    findByIdAndUpdate: jest.fn(),
  },
}));

import RefreshToken from "../../models/refreshToken.model.js";
import User from "../../models/user.model.js";
import sessionService from "../session.service.js";

const mockUserId = "507f1f77bcf86cd799439011";
const mockJti1 = "test-jti-1";
const mockJti2 = "test-jti-2";

describe("Session Service", () => {
  afterEach(() => {
    jest.clearAllMocks();
  });

  describe("listSessions", () => {
    it("should return empty array when no sessions exist", async () => {
      RefreshToken.find.mockReturnValue({
        sort: jest.fn().mockReturnValue({
          lean: jest.fn().mockResolvedValue([]),
        }),
      });

      const sessions = await sessionService.listSessions(mockUserId);
      expect(sessions).toEqual([]);
      expect(RefreshToken.find).toHaveBeenCalledWith({ user: mockUserId });
    });

    it("should map session fields from the model", async () => {
      const expiresAt = new Date(Date.now() + 3600000);
      RefreshToken.find.mockReturnValue({
        sort: jest.fn().mockReturnValue({
          lean: jest.fn().mockResolvedValue([
            {
              jti: mockJti1,
              sessionId: "session-1",
              userAgent: "TestAgent",
              ip: "1.2.3.4",
              createdAt: new Date(),
              expiresAt,
              lastUsedAt: null,
              revoked: false,
              revokedAt: null,
            },
          ]),
        }),
      });

      const sessions = await sessionService.listSessions(mockUserId);
      expect(sessions.length).toBe(1);
      expect(sessions[0].jti).toBe(mockJti1);
      expect(sessions[0].sessionId).toBe("session-1");
      expect(sessions[0].userAgent).toBe("TestAgent");
      expect(sessions[0].ip).toBe("1.2.3.4");
      expect(sessions[0].expiresIn).toBeGreaterThanOrEqual(3599);
      expect(sessions[0].revoked).toBe(false);
      expect(sessions[0].isCurrent).toBe(false);
    });

    it("should auto-delete old sessions, keeping only the current one", async () => {
      RefreshToken.deleteMany.mockResolvedValue({ deletedCount: 7 });
      RefreshToken.find.mockReturnValue({
        sort: jest.fn().mockReturnValue({
          lean: jest.fn().mockResolvedValue([
            {
              jti: mockJti1,
              sessionId: "session-current",
              userAgent: "CurrentAgent",
              ip: "1.2.3.4",
              createdAt: new Date(),
              expiresAt: new Date(Date.now() + 3600000),
              lastUsedAt: null,
              revoked: false,
              revokedAt: null,
            },
          ]),
        }),
      });

      const sessions = await sessionService.listSessions(mockUserId, mockJti1);

      expect(RefreshToken.deleteMany).toHaveBeenCalledWith({
        user: mockUserId,
        jti: { $ne: mockJti1 },
      });
      expect(sessions.length).toBe(1);
      expect(sessions[0].jti).toBe(mockJti1);
      expect(sessions[0].isCurrent).toBe(true);
    });

    it("should auto-delete invalid (revoked/expired) sessions without a current jti", async () => {
      RefreshToken.deleteMany.mockResolvedValue({ deletedCount: 3 });
      RefreshToken.find.mockReturnValue({
        sort: jest.fn().mockReturnValue({
          lean: jest.fn().mockResolvedValue([]),
        }),
      });

      const sessions = await sessionService.listSessions(mockUserId);

      expect(RefreshToken.deleteMany).toHaveBeenCalledWith({
        user: mockUserId,
        $or: [{ revoked: true }, { expiresAt: { $lte: expect.any(Date) } }],
      });
      expect(sessions).toEqual([]);
    });
  });

  describe("revokeSession", () => {
    it("should revoke a session by jti", async () => {
      RefreshToken.findOneAndUpdate.mockResolvedValue({ jti: mockJti1 });

      const result = await sessionService.revokeSession(mockUserId, mockJti1);
      expect(result).toBe(true);
      expect(RefreshToken.findOneAndUpdate).toHaveBeenCalledWith(
        { jti: mockJti1, user: mockUserId, revoked: false },
        { revoked: true, revokedAt: expect.any(Date) },
        { new: true }
      );
    });

    it("should return false if session not found", async () => {
      RefreshToken.findOneAndUpdate.mockResolvedValue(null);

      const result = await sessionService.revokeSession(mockUserId, mockJti1);
      expect(result).toBe(false);
    });
  });

  describe("revokeSessionBySessionId", () => {
    it("should revoke all tokens for a session", async () => {
      RefreshToken.updateMany.mockResolvedValue({ modifiedCount: 2 });

      const count = await sessionService.revokeSessionBySessionId(
        mockUserId,
        "session-1"
      );
      expect(count).toBe(2);
      expect(RefreshToken.updateMany).toHaveBeenCalledWith(
        { user: mockUserId, sessionId: "session-1", revoked: false },
        { $set: { revoked: true, revokedAt: expect.any(Date) } }
      );
    });
  });

  describe("revokeAllSessions", () => {
    it("should revoke all sessions and return count", async () => {
      RefreshToken.updateMany.mockResolvedValue({ modifiedCount: 2 });

      const count = await sessionService.revokeAllSessions(mockUserId);
      expect(count).toBe(2);
      expect(RefreshToken.updateMany).toHaveBeenCalledWith(
        { user: mockUserId, revoked: false },
        { $set: { revoked: true, revokedAt: expect.any(Date) } }
      );
    });

    it("should exclude current session when excludeJti provided", async () => {
      RefreshToken.updateMany.mockResolvedValue({ modifiedCount: 1 });

      const count = await sessionService.revokeAllSessions(mockUserId, mockJti1);
      expect(count).toBe(1);
      expect(RefreshToken.updateMany).toHaveBeenCalledWith(
        { user: mockUserId, revoked: false, jti: { $ne: mockJti1 } },
        { $set: { revoked: true, revokedAt: expect.any(Date) } }
      );
    });
  });

  describe("revokeUserAndBumpVersion", () => {
    it("should revoke all sessions and increment tokenVersion", async () => {
      RefreshToken.updateMany.mockResolvedValue({ modifiedCount: 1 });
      User.findByIdAndUpdate.mockResolvedValue({});

      await sessionService.revokeUserAndBumpVersion(mockUserId);
      expect(RefreshToken.updateMany).toHaveBeenCalled();
      expect(User.findByIdAndUpdate).toHaveBeenCalledWith(mockUserId, {
        $inc: { tokenVersion: 1 },
      });
    });
  });

  describe("cleanupSessions", () => {
    it("should delete expired sessions", async () => {
      RefreshToken.deleteMany.mockResolvedValue({ deletedCount: 3 });

      const deleted = await sessionService.cleanupSessions();
      expect(deleted).toBe(3);
      const filter = RefreshToken.deleteMany.mock.calls[0][0];
      expect(filter.$or[0]).toEqual({ expiresAt: { $lte: expect.any(Date) } });
    });

    it("should also delete stale revoked sessions when maxRevokedAgeMs is set", async () => {
      RefreshToken.deleteMany.mockResolvedValue({ deletedCount: 2 });

      const deleted = await sessionService.cleanupSessions({
        maxRevokedAgeMs: 24 * 60 * 60 * 1000,
      });
      expect(deleted).toBe(2);
      const filter = RefreshToken.deleteMany.mock.calls[0][0];
      expect(filter.$or[1].revoked).toBe(true);
      expect(filter.$or[1].revokedAt).toEqual({ $lte: expect.any(Date) });
    });

    it("should not include revoked filter without maxRevokedAgeMs", async () => {
      await sessionService.cleanupSessions();
      const filter = RefreshToken.deleteMany.mock.calls[0][0];
      expect(filter.$or.length).toBe(1);
    });
  });

  describe("deleteSessionByJti", () => {
    it("should delete a session by jti and return true", async () => {
      RefreshToken.deleteOne.mockResolvedValue({ deletedCount: 1 });

      const deleted = await sessionService.deleteSessionByJti(mockJti1);
      expect(deleted).toBe(true);
      expect(RefreshToken.deleteOne).toHaveBeenCalledWith({ jti: mockJti1 });
    });

    it("should return false when nothing was deleted", async () => {
      RefreshToken.deleteOne.mockResolvedValue({ deletedCount: 0 });

      const deleted = await sessionService.deleteSessionByJti(mockJti1);
      expect(deleted).toBe(false);
    });
  });
});
