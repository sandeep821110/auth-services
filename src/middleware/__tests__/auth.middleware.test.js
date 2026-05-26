import authMiddleware from "../auth.middleware.js";

jest.mock("../../services/jwt.service.js", () => ({
  __esModule: true,
  default: {
    verifyAccessToken: jest.fn(),
  },
  verifyAccessToken: jest.fn(),
}));

jest.mock("../../models/user.model.js", () => ({
  __esModule: true,
  default: {
    findById: jest.fn(() => ({
      select: jest.fn().mockResolvedValue(null),
    })),
  },
}));

import jwtService from "../../services/jwt.service.js";
import User from "../../models/user.model.js";

const mockUser = {
  _id: { toString: () => "507f1f77bcf86cd799439011" },
  email: "test@example.com",
  role: "user",
  name: "Test User",
  status: "active",
  tokenVersion: 0,
};

function createMockReqRes(token, cookies = {}) {
  const req = {
    cookies: { authToken: token, ...cookies },
    headers: {},
  };
  const res = {
    status: jest.fn().mockReturnThis(),
    json: jest.fn().mockReturnThis(),
  };
  const next = jest.fn();
  return { req, res, next };
}

describe("Auth Middleware", () => {
  afterEach(() => {
    jest.clearAllMocks();
  });

  describe("authenticate", () => {
    beforeEach(() => {
      User.findById.mockClear();
      User.findById.mockImplementation(() => ({
        select: jest.fn().mockResolvedValue(null),
      }));
    });

    it("should pass with a valid token", async () => {
      jwtService.verifyAccessToken.mockReturnValue({
        id: mockUser._id.toString(),
        email: mockUser.email,
        role: mockUser.role,
        tokenVersion: 0,
      });
      User.findById.mockImplementation(() => ({
        select: jest.fn().mockResolvedValue(mockUser),
      }));

      const { req, res, next } = createMockReqRes("valid-token");
      await authMiddleware.authenticate(req, res, next);

      expect(next).toHaveBeenCalled();
      expect(req.user).toBeDefined();
      expect(req.user.id).toBe(mockUser._id.toString());
    });

    it("should reject missing token", async () => {
      const { req, res, next } = createMockReqRes(null);
      await authMiddleware.authenticate(req, res, next);

      expect(next).not.toHaveBeenCalled();
      expect(res.status).toHaveBeenCalledWith(401);
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({ code: "NO_TOKEN" })
      );
    });

    it("should reject invalid token", async () => {
      jwtService.verifyAccessToken.mockReturnValue(null);

      const { req, res, next } = createMockReqRes("invalid-token");
      await authMiddleware.authenticate(req, res, next);

      expect(next).not.toHaveBeenCalled();
      expect(res.status).toHaveBeenCalledWith(401);
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({ code: "INVALID_TOKEN" })
      );
    });

    it("should reject revoked token (tokenVersion mismatch)", async () => {
      jwtService.verifyAccessToken.mockReturnValue({
        id: mockUser._id.toString(),
        email: mockUser.email,
        role: mockUser.role,
        tokenVersion: 0,
      });
      User.findById.mockImplementation(() => ({
        select: jest.fn().mockResolvedValue({ ...mockUser, tokenVersion: 2, status: "active" }),
      }));

      const { req, res, next } = createMockReqRes("valid-token");
      await authMiddleware.authenticate(req, res, next);

      expect(next).not.toHaveBeenCalled();
      expect(res.status).toHaveBeenCalledWith(401);
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({ code: "TOKEN_REVOKED" })
      );
    });

    it("should reject inactive user", async () => {
      jwtService.verifyAccessToken.mockReturnValue({
        id: mockUser._id.toString(),
        email: mockUser.email,
        role: mockUser.role,
        tokenVersion: 0,
      });
      User.findById.mockImplementation(() => ({
        select: jest.fn().mockResolvedValue({ ...mockUser, status: "suspended" }),
      }));

      const { req, res, next } = createMockReqRes("valid-token");
      await authMiddleware.authenticate(req, res, next);

      expect(next).not.toHaveBeenCalled();
      expect(res.status).toHaveBeenCalledWith(403);
    });

    it("should extract token from Authorization header", async () => {
      jwtService.verifyAccessToken.mockReturnValue({
        id: mockUser._id.toString(),
        email: mockUser.email,
        role: mockUser.role,
        tokenVersion: 0,
      });
      User.findById.mockImplementation(() => ({
        select: jest.fn().mockResolvedValue(mockUser),
      }));

      const req = {
        cookies: {},
        headers: { authorization: "Bearer header-token" },
      };
      const res = {
        status: jest.fn().mockReturnThis(),
        json: jest.fn().mockReturnThis(),
      };
      const next = jest.fn();

      await authMiddleware.authenticate(req, res, next);

      expect(jwtService.verifyAccessToken).toHaveBeenCalledWith("header-token");
      expect(next).toHaveBeenCalled();
    });

    it("should handle missing user in database", async () => {
      jwtService.verifyAccessToken.mockReturnValue({
        id: "nonexistent-id",
        email: "ghost@example.com",
        role: "user",
        tokenVersion: 0,
      });
      User.findById.mockImplementation(() => ({
        select: jest.fn().mockResolvedValue(null),
      }));

      const { req, res, next } = createMockReqRes("valid-token");
      await authMiddleware.authenticate(req, res, next);

      expect(next).not.toHaveBeenCalled();
      expect(res.status).toHaveBeenCalledWith(401);
    });
  });
});
