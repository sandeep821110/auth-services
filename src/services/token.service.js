import jwt from "jsonwebtoken";
import { ACCESS_TOKEN_EXPIRES, REFRESH_TOKEN_EXPIRES } from "../utils/tokenConfig.js";

const ACCESS_SECRET = process.env.JWT_ACCESS_SECRET;
const REFRESH_SECRET = process.env.JWT_REFRESH_SECRET;

function signAccessToken(userId) {
  return jwt.sign({ sub: userId }, ACCESS_SECRET, { expiresIn: ACCESS_TOKEN_EXPIRES });
}

function signRefreshToken(userId, tokenVersion) {
  return jwt.sign({ sub: userId, tv: tokenVersion }, REFRESH_SECRET, { expiresIn: REFRESH_TOKEN_EXPIRES });
}

function verifyAccessToken(token) {
  return jwt.verify(token, ACCESS_SECRET);
}

function verifyRefreshToken(token) {
  return jwt.verify(token, REFRESH_SECRET);
}

export default {
  signAccessToken,
  signRefreshToken,
  verifyAccessToken,
  verifyRefreshToken,
};