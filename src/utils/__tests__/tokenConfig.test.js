jest.mock("dotenv", () => ({
  configDotenv: jest.fn(),
}));

describe("tokenConfig", () => {
  const ORIGINAL_ENV = { ...process.env };

  beforeEach(() => {
    delete process.env.JWT_ACCESS_EXPIRES;
    delete process.env.JWT_REFRESH_EXPIRES;
    delete process.env.JWT_ACCESS_GRACE_SECONDS;
    delete process.env.MAX_CONCURRENT_SESSIONS;
    delete process.env.REFRESH_TOKEN_TTL_SECONDS;
    jest.resetModules();
  });

  afterEach(() => {
    process.env = { ...ORIGINAL_ENV };
  });

  describe("parseDuration", () => {
    let parseDuration;

    beforeEach(async () => {
      parseDuration = (await import("../tokenConfig.js")).parseDuration;
    });

    it("should parse seconds", () => {
      expect(parseDuration("30s")).toBe(30000);
    });

    it("should parse minutes", () => {
      expect(parseDuration("15m")).toBe(15 * 60 * 1000);
    });

    it("should parse hours", () => {
      expect(parseDuration("1h")).toBe(60 * 60 * 1000);
    });

    it("should parse days", () => {
      expect(parseDuration("7d")).toBe(7 * 24 * 60 * 60 * 1000);
    });

    it("should return null for invalid format", () => {
      expect(parseDuration("abc")).toBeNull();
      expect(parseDuration("")).toBeNull();
      expect(parseDuration(null)).toBeNull();
      expect(parseDuration(undefined)).toBeNull();
    });

    it("should return number as-is", () => {
      expect(parseDuration(3600000)).toBe(3600000);
      expect(parseDuration(0)).toBe(0);
    });

    it("should handle whitespace", () => {
      expect(parseDuration("1 h")).toBe(60 * 60 * 1000);
      expect(parseDuration("30  m")).toBe(30 * 60 * 1000);
    });
  });

  describe("environment defaults", () => {
    it("should use defaults when env vars not set", async () => {
      const config = await import("../tokenConfig.js");
      expect(config.ACCESS_TOKEN_EXPIRES).toBe("15m");
      expect(config.REFRESH_TOKEN_EXPIRES).toBe("30d");
      expect(config.ACCESS_TOKEN_EXPIRES_MS).toBe(15 * 60 * 1000);
      expect(config.REFRESH_TOKEN_EXPIRES_MS).toBe(30 * 24 * 60 * 60 * 1000);
    });

    it("should read from env vars", async () => {
      process.env.JWT_ACCESS_EXPIRES = "1h";
      process.env.JWT_REFRESH_EXPIRES = "30d";
      process.env.JWT_ACCESS_GRACE_SECONDS = "60";
      process.env.MAX_CONCURRENT_SESSIONS = "5";

      const config = await import("../tokenConfig.js");
      expect(config.ACCESS_TOKEN_EXPIRES).toBe("1h");
      expect(config.REFRESH_TOKEN_EXPIRES).toBe("30d");
      expect(config.ACCESS_TOKEN_EXPIRES_MS).toBe(60 * 60 * 1000);
      expect(config.REFRESH_TOKEN_EXPIRES_MS).toBe(30 * 24 * 60 * 60 * 1000);
      expect(config.JWT_ACCESS_GRACE).toBe(60);
      expect(config.MAX_CONCURRENT_SESSIONS).toBe(5);
    });
  });

  describe("REFRESH_TOKEN_TTL_SECONDS", () => {
    it("should derive from REFRESH_TOKEN_EXPIRES by default", async () => {
      process.env.JWT_REFRESH_EXPIRES = "7d";

      const config = await import("../tokenConfig.js");
      expect(config.REFRESH_TOKEN_TTL_SECONDS).toBe(7 * 24 * 3600);
    });

    it("should use explicit override", async () => {
      process.env.REFRESH_TOKEN_TTL_SECONDS = "3600";

      const config = await import("../tokenConfig.js");
      expect(config.REFRESH_TOKEN_TTL_SECONDS).toBe(3600);
    });
  });
});
