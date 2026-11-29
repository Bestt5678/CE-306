const jwt = require("jsonwebtoken");
const User = require("../models/User");

const JWT_SECRET = process.env.JWT_SECRET || "dev-secret-change-me";

function signToken(user) {
  return jwt.sign({ id: String(user._id), name: user.name, role: user.role }, JWT_SECRET, { expiresIn: "7d" });
}

function readToken(req) {
  const header = req.headers.authorization || "";
  return header.startsWith("Bearer ") ? header.slice(7) : null;
}

// ต้อง login (ตรวจ JWT จาก header Authorization: Bearer <token>)
function requireAuth(req, res, next) {
  const token = readToken(req);
  if (!token) return res.status(401).json({ message: "กรุณาเข้าสู่ระบบ" });
  try {
    req.user = jwt.verify(token, JWT_SECRET);
    next();
  } catch {
    return res.status(401).json({ message: "Token ไม่ถูกต้องหรือหมดอายุ" });
  }
}

// login หรือไม่ก็ได้
function optionalAuth(req, res, next) {
  const token = readToken(req);
  if (token) {
    try {
      req.user = jwt.verify(token, JWT_SECRET);
    } catch {
      /* ถือว่าไม่ได้ login */
    }
  }
  next();
}

function requireAdmin(req, res, next) {
  if (req.user?.role !== "admin") return res.status(403).json({ message: "เฉพาะแอดมินเท่านั้น" });
  next();
}

// ต้องไม่ถูกระงับ (เช็คจากฐานข้อมูล เพราะแอดมินระงับได้ตลอดเวลา)
async function requireActive(req, res, next) {
  const user = await User.findById(req.user.id);
  if (!user) return res.status(401).json({ message: "ไม่พบผู้ใช้" });
  if (user.suspended) return res.status(403).json({ message: "บัญชีของคุณถูกระงับโดยแอดมิน" });
  req.currentUser = user;
  next();
}

module.exports = { signToken, requireAuth, optionalAuth, requireAdmin, requireActive };
