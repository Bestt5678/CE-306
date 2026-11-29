const express = require("express");
const mongoose = require("mongoose");
const Game = require("../models/Game");
const { requireAuth, optionalAuth, requireAdmin } = require("../middleware/auth");

const router = express.Router();

// รับได้ทั้ง array และข้อความคั่นด้วยจุลภาค
const list = (v) =>
  [...new Set((Array.isArray(v) ? v : String(v ?? "").split(",")).map((s) => String(s).trim()).filter(Boolean))];

router.get("/", optionalAuth, async (req, res) => {
  const all = req.query.all === "1" && req.user?.role === "admin";
  res.json(await Game.find(all ? {} : { active: true }).sort({ name: 1 }));
});

const admin = [requireAuth, requireAdmin];

function parseGame(body, partial = false) {
  const data = {};
  if (!partial || body.name !== undefined) {
    if (!String(body.name || "").trim()) return { error: "กรุณาใส่ชื่อเกม" };
    data.name = String(body.name).trim();
  }
  for (const key of ["ranks", "roles"]) if (!partial || body[key] !== undefined) data[key] = list(body[key]);
  for (const [key, def] of [["minPartySize", 2], ["maxPartySize", 5]]) {
    if (!partial || body[key] !== undefined) {
      const n = Number(body[key] ?? def);
      if (!Number.isInteger(n) || n < 2 || n > 50) return { error: "จำนวนคนต่อปาร์ตี้ต้องเป็นตัวเลข 2-50" };
      data[key] = n;
    }
  }
  if (body.active !== undefined) data.active = Boolean(body.active);
  return { data };
}

router.post("/", admin, async (req, res) => {
  const { data, error } = parseGame(req.body || {});
  if (error) return res.status(400).json({ message: error });
  if (data.minPartySize > data.maxPartySize) return res.status(400).json({ message: "จำนวนคนต่ำสุดต้องไม่มากกว่าสูงสุด" });
  if (await Game.exists({ name: data.name })) return res.status(409).json({ message: "มีเกมนี้อยู่แล้ว" });
  res.status(201).json(await Game.create(data));
});

router.put("/:id", admin, async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ message: "ไม่พบเกม" });
  const { data, error } = parseGame(req.body || {}, true);
  if (error) return res.status(400).json({ message: error });
  const current = await Game.findById(req.params.id);
  if (!current) return res.status(404).json({ message: "ไม่พบเกม" });
  if ((data.minPartySize ?? current.minPartySize) > (data.maxPartySize ?? current.maxPartySize)) {
    return res.status(400).json({ message: "จำนวนคนต่ำสุดต้องไม่มากกว่าสูงสุด" });
  }
  const game = await Game.findByIdAndUpdate(req.params.id, data, { new: true });
  res.json(game);
});

module.exports = router;
