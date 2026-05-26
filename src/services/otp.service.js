import redis from "../config/redis.js";
import logger from "../utils/logger.js";

const OTP_TTL_SECONDS = 300;
const MAX_VERIFY_ATTEMPTS = 5;

export const generateOTP = async (email) => {
  try {
    const otp = Math.floor(100000 + Math.random() * 900000).toString();
    await redis.setEx(`otp:${email}`, OTP_TTL_SECONDS, otp);
    logger.info(`OTP generated for email: ${email}`);
    return otp;
  } catch (error) {
    logger.error("Error generating OTP:", error);
    throw error;
  }
};

export const verifyOTP = async (email, otp) => {
  try {
    const savedOTP = await redis.get(`otp:${email}`);

    if (!savedOTP) {
      logger.warn(`OTP not found or expired for email: ${email}`);
      return false;
    }

    if (savedOTP !== otp) {
      logger.warn(`Invalid OTP attempt for email: ${email}`);

      const attemptsKey = `otp_attempts:${email}`;
      const attempts = await redis.incr(attemptsKey);
      if (attempts === 1) {
        await redis.expire(attemptsKey, OTP_TTL_SECONDS);
      }
      if (attempts >= MAX_VERIFY_ATTEMPTS) {
        await redis.del(`otp:${email}`);
        logger.warn(`OTP brute force detected for email: ${email}. OTP deleted.`);
      }

      return false;
    }

    await redis.del(`otp:${email}`);
    await redis.del(`otp_attempts:${email}`);

    logger.info(`OTP verified successfully for email: ${email}`);
    return true;
  } catch (error) {
    logger.error("Error verifying OTP:", error);
    throw error;
  }
};

export const getRemainingOTPTTL = async (email) => {
  try {
    return await redis.ttl(`otp:${email}`);
  } catch (error) {
    logger.error("Error getting OTP TTL:", error);
    return 0;
  }
};

export default { generateOTP, verifyOTP, getRemainingOTPTTL };
