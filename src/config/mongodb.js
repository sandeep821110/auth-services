import mongoose from "mongoose";
import { configDotenv } from "dotenv";
import logger from "../utils/logger.js";

configDotenv();

let isConnected = false;

const connectDB = async () => {
  try {
    const mongoUri = process.env.MONGO_URI || "mongodb://localhost:27017/auth-db";

    const options = {
      retryWrites: true,
      w: "majority",
      serverSelectionTimeoutMS: 15000,  // Increased to 15 seconds
      connectTimeoutMS: 15000,          // Increased to 15 seconds
      socketTimeoutMS: 25000,           // Added socket timeout
      maxPoolSize: 10,
      minPoolSize: 2,
      family: 4                          // Use IPv4 explicitly
    };

    await mongoose.connect(mongoUri, options);
    isConnected = true;

    logger.info("MongoDB Connected Successfully");

    try {
      const { default: RefreshToken } = await import("../models/refreshToken.model.js");
      await RefreshToken.syncIndexes();
      logger.info("RefreshToken indexes ensured (TTL auto-delete active)");
    } catch (indexError) {
      logger.warn("Failed to ensure RefreshToken indexes:", indexError.message);
    }

    mongoose.connection.on("disconnected", () => {
      isConnected = false;
      logger.warn("MongoDB disconnected");
    });

    mongoose.connection.on("reconnected", () => {
      isConnected = true;
      logger.info("MongoDB reconnected");
    });

    mongoose.connection.on("error", (error) => {
      isConnected = false;
      logger.error("MongoDB connection error:", error);
    });

  } catch (error) {
    isConnected = false;
    logger.error("Failed to connect to MongoDB:", error.message);
    
    // In production, this is fatal
    if (process.env.NODE_ENV === "production") {
      throw error;
    } else {
      logger.warn("MongoDB not available - operations will buffer or fail gracefully");
      // Don't throw - allow app to start in development mode
    }
  }
};

/**
 * Check if MongoDB is connected
 * @returns {boolean} Connection status
 */
export const isMongoDBConnected = () => {
  return isConnected && mongoose.connection.readyState === 1;
};

/**
 * Wait for MongoDB connection with timeout
 * @param {number} timeout - Timeout in milliseconds
 * @returns {Promise<boolean>} Connection successful
 */
export const waitForMongoConnection = async (timeout = 20000) => {
  const startTime = Date.now();
  
  while (Date.now() - startTime < timeout) {
    if (isMongoDBConnected()) {
      return true;
    }
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  
  return false;
};

export default connectDB;
