import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import logger from "./logger.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

let disposableDomains = [];

const customDisposableDomains = [
  "exahut.com",
  "sharebot.net",
  "tempmail.com",
  "10minutemail.com",
  "guerrillamail.com",
  "mailinator.com",
  "trashmail.com",
  "yopmail.com"
];

try {
  const disposablePath = path.join(__dirname, "../../node_modules", "disposable-email-domains", "index.json");
  const data = fs.readFileSync(disposablePath, "utf8");
  disposableDomains = JSON.parse(data);
  logger.info(`Loaded ${disposableDomains.length} disposable domains from package`);
} catch (err) {
  logger.warn("Could not load disposable domains list: " + err.message);
  disposableDomains = [];
}

disposableDomains = [...new Set([...disposableDomains, ...customDisposableDomains])];
logger.info(`Total disposable domains: ${disposableDomains.length}`);

const extractDomain = (email) => {
  if (!email || typeof email !== "string") return null;
  const parts = email.split("@");
  return parts.length === 2 ? parts[1].toLowerCase() : null;
};

export const isDisposable = (email) => {
  const domain = extractDomain(email);
  if (!domain) {
    return false;
  }
  const isDisposableEmail = Array.isArray(disposableDomains) && disposableDomains.includes(domain);
  return isDisposableEmail;
};

export default { isDisposable };
