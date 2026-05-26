jest.mock("../../config/redis.js", () => ({
  __esModule: true,
  default: {
    sMembers: jest.fn(),
    multi: jest.fn(),
    get: jest.fn(),
    ttl: jest.fn(),
    del: jest.fn(),
    sRem: jest.fn(),
    sAdd: jest.fn(),
    sCard: jest.fn(),
    sPop: jest.fn(),
    expire: jest.fn(),
    set: jest.fn(),
  },
}));

jest.mock("../../models/user.model.js", () => ({
  __esModule: true,
  default: {
    findByIdAndUpdate: jest.fn(),
  },
}));

import redis from "../../config/redis.js";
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
      redis.sMembers.mockResolvedValue([]);

      const sessions = await sessionService.listSessions(mockUserId);
      expect(sessions).toEqual([]);
      expect(redis.sMembers).toHaveBeenCalledWith(`user_tokens:${mockUserId}`);
    });

    it("should return sessions with ttl info", async () => {
      redis.sMembers.mockResolvedValue([mockJti1, mockJti2]);
      redis.multi.mockReturnValue({
        get: jest.fn().mockReturnThis(),
        exec: jest.fn().mockResolvedValue([
          `${mockUserId}:fp123`,
          `${mockUserId}:fp456`,
        ]),
      });
      redis.ttl.mockResolvedValue(3600);

      const sessions = await sessionService.listSessions(mockUserId);
      expect(sessions.length).toBe(2);
      expect(sessions[0].jti).toBe(mockJti1);
      expect(sessions[1].jti).toBe(mockJti2);
      expect(sessions[0].isCurrent).toBe(false);
    });
  });

  describe("revokeSession", () => {
    it("should revoke a session by jti", async () => {
      redis.get.mockResolvedValue(`${mockUserId}:fp123`);
      redis.del.mockResolvedValue(1);
      redis.sRem.mockResolvedValue(1);

      const result = await sessionService.revokeSession(mockUserId, mockJti1);
      expect(result).toBe(true);
      expect(redis.del).toHaveBeenCalledWith(`refresh:${mockJti1}`);
      expect(redis.sRem).toHaveBeenCalledWith(
        `user_tokens:${mockUserId}`,
        mockJti1
      );
    });

    it("should return false if session not found", async () => {
      redis.get.mockResolvedValue(null);

      const result = await sessionService.revokeSession(mockUserId, mockJti1);
      expect(result).toBe(false);
      expect(redis.del).not.toHaveBeenCalled();
    });

    it("should return false if user id mismatch", async () => {
      redis.get.mockResolvedValue(`different-user:fp123`);

      const result = await sessionService.revokeSession(mockUserId, mockJti1);
      expect(result).toBe(false);
    });
  });

  describe("revokeAllSessions", () => {
    it("should revoke all sessions", async () => {
      redis.sMembers.mockResolvedValue([mockJti1, mockJti2]);
      redis.del.mockResolvedValue(1);

      const count = await sessionService.revokeAllSessions(mockUserId);
      expect(count).toBe(2);
      expect(redis.del).toHaveBeenCalledWith(`refresh:${mockJti1}`);
      expect(redis.del).toHaveBeenCalledWith(`refresh:${mockJti2}`);
    });

    it("should exclude current session when excludeJti provided", async () => {
      redis.sMembers.mockResolvedValue([mockJti1, mockJti2]);
      redis.del.mockResolvedValue(1);
      redis.sAdd.mockResolvedValue(1);

      const count = await sessionService.revokeAllSessions(mockUserId, mockJti1);
      expect(count).toBe(1);
      expect(redis.del).toHaveBeenCalledWith(`refresh:${mockJti2}`);
      expect(redis.del).not.toHaveBeenCalledWith(`refresh:${mockJti1}`);
    });
  });

  describe("revokeUserAndBumpVersion", () => {
    it("should revoke all sessions and increment tokenVersion", async () => {
      redis.sMembers.mockResolvedValue([mockJti1]);
      redis.del.mockResolvedValue(1);
      User.findByIdAndUpdate.mockResolvedValue({});

      await sessionService.revokeUserAndBumpVersion(mockUserId);
      expect(User.findByIdAndUpdate).toHaveBeenCalledWith(mockUserId, {
        $inc: { tokenVersion: 1 },
      });
    });
  });
});
