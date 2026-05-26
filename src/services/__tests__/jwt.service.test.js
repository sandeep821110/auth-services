import jwt from "jsonwebtoken";

const ORIGINAL_ENV = { ...process.env };

beforeEach(() => {
  delete process.env.JWT_ACCESS_EXPIRES;
  delete process.env.JWT_REFRESH_EXPIRES;
  delete process.env.JWT_ACCESS_GRACE_SECONDS;
  delete process.env.JWT_ACCESS_SECRET;
  delete process.env.JWT_REFRESH_SECRET;
  process.env.JWT_ACCESS_SECRET = "test-access-secret-min-32-chars-long!!";
  process.env.JWT_REFRESH_SECRET = "test-refresh-secret-min-32-chars-long!";
  process.env.JWT_ACCESS_EXPIRES = "15m";
  process.env.JWT_REFRESH_EXPIRES = "7d";
  jest.resetModules();
});

afterEach(() => {
  process.env = { ...ORIGINAL_ENV };
});

describe("JWT Service", () => {
  let jwtService;

  beforeEach(async () => {
    jwtService = (await import("../../services/jwt.service.js")).default;
  });

  const mockPayload = {
    id: "507f1f77bcf86cd799439011",
    email: "test@example.com",
    role: "user",
    tokenVersion: 1,
  };

  describe("signAccessToken", () => {
    it("should sign an access token with correct payload", () => {
      const token = jwtService.signAccessToken(mockPayload);
      expect(typeof token).toBe("string");

      const decoded = jwt.verify(token, process.env.JWT_ACCESS_SECRET);
      expect(decoded.id).toBe(mockPayload.id);
      expect(decoded.email).toBe(mockPayload.email);
      expect(decoded.role).toBe(mockPayload.role);
      expect(decoded.tokenVersion).toBe(mockPayload.tokenVersion);
    });

    it("should set default tokenVersion to 0", () => {
      const token = jwtService.signAccessToken({
        id: mockPayload.id,
        email: mockPayload.email,
        role: mockPayload.role,
      });
      const decoded = jwt.verify(token, process.env.JWT_ACCESS_SECRET);
      expect(decoded.tokenVersion).toBe(0);
    });
  });

  describe("verifyAccessToken", () => {
    it("should verify a valid token", () => {
      const token = jwtService.signAccessToken(mockPayload);
      const decoded = jwtService.verifyAccessToken(token);
      expect(decoded).not.toBeNull();
      expect(decoded.id).toBe(mockPayload.id);
    });

    it("should return null for expired token", () => {
      const payload = {
        id: mockPayload.id,
        email: mockPayload.email,
        role: mockPayload.role,
        tokenVersion: 0,
        exp: Math.floor(Date.now() / 1000) - 60,
      };
      const token = jwt.sign(payload, process.env.JWT_ACCESS_SECRET);
      const expired = jwtService.verifyAccessToken(token);
      expect(expired).toBeNull();
    });

    it("should return null for tampered token", () => {
      const token = jwtService.signAccessToken(mockPayload);
      const tampered = token.slice(0, -5) + "XXXXX";
      const decoded = jwtService.verifyAccessToken(tampered);
      expect(decoded).toBeNull();
    });

    it("should return null for malformed token", () => {
      const decoded = jwtService.verifyAccessToken("not-a-token");
      expect(decoded).toBeNull();
    });
  });

  describe("signRefreshToken", () => {
    it("should sign a refresh token with jti and tokenVersion", () => {
      const payload = {
        id: mockPayload.id,
        jti: "unique-jti-123",
        tokenVersion: 2,
      };
      const token = jwtService.signRefreshToken(payload);
      expect(typeof token).toBe("string");

      const decoded = jwt.verify(token, process.env.JWT_REFRESH_SECRET);
      expect(decoded.id).toBe(payload.id);
      expect(decoded.jti).toBe(payload.jti);
      expect(decoded.tokenVersion).toBe(payload.tokenVersion);
    });

    it("should not include email in refresh token", () => {
      const payload = {
        id: mockPayload.id,
        jti: "unique-jti-456",
        tokenVersion: 0,
      };
      const token = jwtService.signRefreshToken(payload);
      const decoded = jwt.verify(token, process.env.JWT_REFRESH_SECRET);
      expect(decoded.email).toBeUndefined();
    });
  });

  describe("verifyRefreshToken", () => {
    it("should verify a valid refresh token", () => {
      const payload = { id: mockPayload.id, jti: "unique-jti", tokenVersion: 0 };
      const token = jwtService.signRefreshToken(payload);
      const decoded = jwtService.verifyRefreshToken(token);
      expect(decoded).not.toBeNull();
      expect(decoded.jti).toBe("unique-jti");
    });

    it("should return null for expired refresh token", () => {
      const payload = {
        id: mockPayload.id,
        jti: "unique-jti",
        tokenVersion: 0,
        exp: Math.floor(Date.now() / 1000) - 60,
      };
      const token = jwt.sign(payload, process.env.JWT_REFRESH_SECRET);
      const decoded = jwtService.verifyRefreshToken(token);
      expect(decoded).toBeNull();
    });

    it("should not verify access token with refresh secret", () => {
      const token = jwtService.signAccessToken(mockPayload);
      const decoded = jwtService.verifyRefreshToken(token);
      expect(decoded).toBeNull();
    });
  });

  describe("decodeToken", () => {
    it("should decode without verification", () => {
      const token = jwtService.signAccessToken(mockPayload);
      const decoded = jwtService.decodeToken(token);
      expect(decoded.id).toBe(mockPayload.id);
      expect(decoded.iat).toBeDefined();
      expect(decoded.exp).toBeDefined();
    });

    it("should return null for garbage input", () => {
      const result = jwtService.decodeToken("garbage");
      expect(result).toBeNull();
    });
  });

  describe("token rotation compatibility", () => {
    it("should produce tokens with different jti claims", () => {
      const payload = { id: mockPayload.id, tokenVersion: 0 };
      const token1 = jwtService.signRefreshToken({ ...payload, jti: "jti-1" });
      const token2 = jwtService.signRefreshToken({ ...payload, jti: "jti-2" });

      const d1 = jwt.verify(token1, process.env.JWT_REFRESH_SECRET);
      const d2 = jwt.verify(token2, process.env.JWT_REFRESH_SECRET);
      expect(d1.jti).not.toBe(d2.jti);
    });
  });
});
