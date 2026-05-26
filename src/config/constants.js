// Production configuration constants
export const CONFIG = {
  // Security
  SECURITY: {
    OTP_EXPIRY_SECONDS: 300, // 5 minutes
    TOKEN_EXPIRY_SECONDS: 86400, // 24 hours
    OTP_LENGTH: 6,
  },

  
  // Validation
  VALIDATION: {
    EMAIL_REGEX: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
    OTP_REGEX: /^\d{6}$/,
    MAX_EMAIL_LENGTH: 254,
    MAX_RETRIES: 3,
  },

  // RabbitMQ
  RABBITMQ: {
    QUEUE_NAME: "email_queue",
    QUEUE_OPTIONS: {
      durable: true,
    },
    MESSAGE_OPTIONS: {
      persistent: true,
    },
  },

  // Redis
  REDIS: {
    OTP_PREFIX: "otp:",
    TOKEN_PREFIX: "auth:",
    DEFAULT_PORT: 6379,
    DEFAULT_HOST: "localhost",
  },

  // Logging
  LOGGING: {
    LOG_DIR: "logs",
    APP_LOG_FILE: "app.log",
    ERROR_LOG_FILE: "error.log",
  },

  // API
  API: {
    DEFAULT_PORT: 3000,
    REQUEST_TIMEOUT: 30000, // 30 seconds
    MAX_JSON_SIZE: "10kb",
  },

  // Email
  EMAIL: {
    SERVICE: "gmail",
    SUBJECT_OTP: "Your OTP Code",
    SUBJECT_WELCOME: "Welcome to Our Service",
    SUBJECT_LOGIN: "New Sign-In to Your ChooseMood Account",
    SUBJECT_SIGNUP: "Welcome to ChooseMood - Account Created Successfully",
    SUBJECT_ORDER_CONFIRMATION: "Order Confirmed",
  },

  // MongoDB
  MONGODB: {
    OPTIONS: {
      retryWrites: true,
      w: "majority",
      serverSelectionTimeoutMS: 5000,
      connectTimeoutMS: 10000,
    },
  },
};

export default CONFIG;
