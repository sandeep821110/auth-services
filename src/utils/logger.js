import fs from "fs";
import path from "path";

const logsDir = path.join(process.cwd(), "logs");
if (!fs.existsSync(logsDir)) {
  fs.mkdirSync(logsDir, { recursive: true });
}

const logFile = path.join(logsDir, "app.log");
const errorLogFile = path.join(logsDir, "error.log");

const formatLog = (level, message, data = "") => {
  const timestamp = new Date().toISOString();
  return `[${timestamp}] [${level}] ${message} ${data}\n`;
};

const logger = {
  info: (message, data) => {
    const logMessage = formatLog("INFO", message, data ? JSON.stringify(data) : "");
    console.log(logMessage.trim());
    fs.appendFileSync(logFile, logMessage);
  },

  error: (message, error) => {
    const errorMessage = error instanceof Error ? error.stack : JSON.stringify(error);
    const logMessage = formatLog("ERROR", message, errorMessage);
    console.error(logMessage.trim());
    fs.appendFileSync(errorLogFile, logMessage);
  },

  warn: (message, data) => {
    const logMessage = formatLog("WARN", message, data ? JSON.stringify(data) : "");
    console.warn(logMessage.trim());
    fs.appendFileSync(logFile, logMessage);
  },

  debug: (message, data) => {
    if (process.env.NODE_ENV === "development") {
      const logMessage = formatLog("DEBUG", message, data ? JSON.stringify(data) : "");
      console.log(logMessage.trim());
      fs.appendFileSync(logFile, logMessage);
    }
  }
};

export default logger;
