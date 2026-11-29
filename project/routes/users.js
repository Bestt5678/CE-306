const express = require("express");
const mongoose = require("mongoose");
const User = require("../models/User");
const Game = require("../models/Game");
const Party = require("../models/Party");
const Rating = require("../models/Rating");
const { requireAuth } = require("../middleware/auth");
const { reputationOf } = require("../lib/reputation");

const router = express.Router();

// แก้ข้อมูลส่วนตัว
router.put("/me", requireAuth, async (req, res) => {
  const user = await User.findById(req.user.id);
  if (!user) return res.status(404).json({ message: "ไม่พบผู้ใช้" });
  const b = req.body || {};
  if (b.name !== undefined) {
    const name = String(b.name).trim();
    if (!name || name.length > 40) return res.status(400).json({ message: "ชื่อที่แสดงต้องมี 1-40 ตัวอักษร" });
    user.name = name;
  }
  for (const [key, max] of [["bio", 300], ["discord", 50], ["playTime", 100]]) {
    if (b[key] !== undefined) user[key] = String(b[key]).trim().slice(0, max);
  }
  await user.save();
  res.json(user.toSelf());
});

// ตั้งโปรไฟล์เกม (แทนที่ทั้งชุด): [{ game, ign, rank, roles }]
router.put("/me/games", requireAuth, async (req, res) => {
  const input = Array.isArray(req.body?.gameProfiles) ? req.body.gameProfiles : null;
  if (!input) return res.status(400).json({ message: "ข้อมูลไม่ถูกต้อง" });
  const ids = input.map((p) => p.game).filter((id) => mongoose.isValidObjectId(id));
  const games = new Map((await Game.find({ _id: { $in: ids } })).map((g) => [String(g._id), g]));

  const profiles = [];
  for (const p of input) {
    const game = games.get(String(p.game));
    if (!game) return res.status(400).json({ message: "ไม่พบเกมที่เลือก" });
    if (profiles.some((x) => String(x.game) === String(game._id))) return res.status(400).json({ message: `เลือกเกม ${game.name} ซ้ำ` });
    const rank = p.rank === null || p.rank === undefined || p.rank === "" ? null : Number(p.rank);
    if (rank !== null && !(Number.isInteger(rank) && rank >= 0 && rank < game.ranks.length)) {
      return res.status(400).json({ message: `แรงค์ของ ${game.name} ไม่ถูกต้อง` });
    }
    const roles = (Array.isArray(p.roles) ? p.roles : []).filter((r) => game.roles.includes(r));
    profiles.push({ game: game._id, ign: String(p.ign || "").trim().slice(0, 40), rank, roles });
  }
  const user = await User.findByIdAndUpdate(req.user.id, { gameProfiles: profiles }, { new: true });
  res.json(user.toSelf());
});

// โปรไฟล์สาธารณะ
router.get("/:id", async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ message: "ไม่พบผู้ใช้" });
  const user = await User.findById(req.params.id).populate("gameProfiles.game", "name ranks");
  if (!user) return res.status(404).json({ message: "ไม่พบผู้ใช้" });
  const [rep, ratings, hosting, history] = await Promise.all([
    reputationOf([user._id]),
    Rating.find({ to: user._id, comment: { $ne: "" } }).sort({ createdAt: -1 }).limit(20).populate("from", "name"),
    Party.find({ owner: user._id, closed: false }).sort({ createdAt: -1 }).limit(20).populate("game", "name ranks"),
    // ประวัติปาร์ตี้: ทุกปาร์ตี้ที่เป็นสมาชิก (members รวมเจ้าของด้วย) ใหม่สุดก่อน
    Party.find({ "members.user": user._id }).sort({ createdAt: -1 }).limit(30).populate("game", "name"),
  ]);
  res.json({
    user: { ...user.toPublic(), suspended: user.suspended },
    ...rep[String(user._id)],
    ratings,
    hosting: hosting.filter((p) => p.status() === "open" || p.status() === "full").map((p) => ({ ...p.toObject(), status: p.status() })),
    history: history.map((p) => ({
      _id: p._id,
      title: p.title,
      game: p.game ? { name: p.game.name } : null,
      startAt: p.startAt,
      createdAt: p.createdAt,
      size: p.size,
      memberCount: p.members.length,
      status: p.status(),
      isHost: p.isOwner(user._id),
    })),
  });
});

module.exports = router;
