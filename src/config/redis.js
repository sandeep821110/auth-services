import { createClient } from "redis";
import { configDotenv } from "dotenv";
import logger from "../utils/logger.js";

class MemoryRedis {
  constructor() {
    this.store = new Map();
    this.status = "ready";
    this.isOpen = true;
  }
  on() {}
  async connect() { this.status = "ready"; return this; }
  disconnect() { this.status = "end"; }
  quit() {}
  async ping() { return "PONG"; }
  async get(key) {
    const entry = this.store.get(key);
    if (!entry) return null;
    if (entry.exp && entry.exp <= Date.now()) { this.store.delete(key); return null; }
    return entry.value;
  }
  async set(key, value, mode, ttl) {
    let exp = null;
    if (String(mode).toUpperCase() === "EX") exp = Date.now() + Number(ttl) * 1000;
    this.store.set(key, { value, exp });
    return "OK";
  }
  async setEx(key, ttl, value) { this.store.set(key, { value, exp: Date.now() + Number(ttl) * 1000 }); return "OK"; }
  async setex(key, ttl, value) { return this.setEx(key, ttl, value); }
  async del(...keys) { let n = 0; for (const k of keys.flat()) if (this.store.delete(k)) n++; return n; }
  async incr(key) { const v = Number((await this.get(key)) || 0) + 1; await this.set(key, String(v)); return v; }
  async expire(key, ttl) { const e = this.store.get(key); if (!e) return 0; e.exp = Date.now() + Number(ttl) * 1000; return 1; }
  async ttl(key) { const e = this.store.get(key); if (!e) return -2; if (!e.exp) return -1; return Math.max(0, Math.floor((e.exp - Date.now()) / 1000)); }
  async keys(pattern) {
    const rx = new RegExp("^" + String(pattern).split("*").map(s => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join(".*") + "$");
    return [...this.store.keys()].filter(k => rx.test(k));
  }
  async flushdb() { this.store.clear(); return "OK"; }
  async flushDb() { return this.flushdb(); }
  async mget() { return []; }
  async smembers() { return []; }
  async sadd() { return 0; }
  async exists(key) { return this.store.has(key) ? 1 : 0; }
}

configDotenv();

if (!process.env.REDIS_URL) {
  logger.warn("REDIS_URL not set, using default");
}

const client = process.env.REDIS_URL
  ? createClient({ url: process.env.REDIS_URL })
  : new MemoryRedis();

if (process.env.REDIS_URL) {
  client.on("error", (error) => {
    logger.error("Redis client error:", error);
  });
  client.on("connect", () => {
    logger.info("Redis Connected Successfully");
  });
  client.on("ready", () => {
    logger.info("Redis ready to accept commands");
  });
  client.on("reconnecting", () => {
    logger.warn("Redis reconnecting...");
  });
  client.connect().catch((error) => logger.error("Redis connection failed:", error.message));
} else {
  logger.warn("REDIS_URL not set - running with in-memory cache fallback");
}

export default client;