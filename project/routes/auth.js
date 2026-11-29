const express = require("express");
const bcrypt = require("bcryptjs");
const User = require("../models/User");
const { requireAuth, signToken } = require("../middleware/auth");

const router = express.Router();
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

router.post("/register", async (req, res) => {
  const { name, email, password } = req.body || {};
  if (!String(name || "").trim() || !email || !password) {
    return res.status(400).json({ message: "กรุณากรอก ชื่อที่แสดง, อีเมล และรหัสผ่าน" });
  }
  if (String(name).trim().length > 40) return res.status(400).json({ message: "ชื่อที่แสดงยาวได้ไม่เกิน 40 ตัวอักษร" });
  if (!EMAIL_RE.test(email)) return res.status(400).json({ message: "รูปแบบอีเมลไม่ถูกต้อง" });
  if (String(password).length < 6) return res.status(400).json({ message: "รหัสผ่านต้องมีอย่างน้อย 6 ตัวอักษร" });
  if (await User.exists({ email: String(email).toLowerCase().trim() })) {
    return res.status(409).json({ message: "อีเมลนี้ถูกใช้แล้ว" });
  }
  const user = await User.create({ name, email, passwordHash: await bcrypt.hash(String(password), 10) });
  res.status(201).json({ token: signToken(user), user: user.toSelf() });
});

router.post("/login", async (req, res) => {
  const { email, password } = req.body || {};
  if (!email || !password) return res.status(400).json({ message: "กรุณากรอกอีเมลและรหัสผ่าน" });
  const user = await User.findOne({ email: String(email).toLowerCase().trim() });
  if (!user || !(await bcrypt.compare(String(password), user.passwordHash))) {
    return res.status(401).json({ message: "อีเมลหรือรหัสผ่านไม่ถูกต้อง" });
  }
  res.json({ token: signToken(user), user: user.toSelf() });
});

router.get("/me", requireAuth, async (req, res) => {
  const user = await User.findById(req.user.id);
  if (!user) return res.status(404).json({ message: "ไม่พบผู้ใช้" });
  res.json(user.toSelf());
});

module.exports = router;
