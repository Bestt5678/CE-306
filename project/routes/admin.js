const express = require("express");
const mongoose = require("mongoose");
const User = require("../models/User");
const Party = require("../models/Party");
const Rating = require("../models/Rating");
const JoinRequest = require("../models/JoinRequest");
const { requireAuth, requireAdmin } = require("../middleware/auth");
const { systemMessage } = require("./parties");

const router = express.Router();
router.use(requireAuth, requireAdmin);

router.get("/stats", async (req, res) => {
  const parties = await Party.find({ closed: false, createdAt: { $gt: new Date(Date.now() - 15 * 86400000) } });
  const [users, totalParties, ratings, accepted] = await Promise.all([
    User.countDocuments(),
    Party.countDocuments(),
    Rating.countDocuments(),
    JoinRequest.countDocuments({ status: "accepted" }),
  ]);
  res.json({ users, totalParties, openParties: parties.filter((p) => p.status() === "open").length, ratings, matches: accepted });
});

router.get("/users", async (req, res) => {
  const q = String(req.query.q || "").trim().slice(0, 50).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const filter = q ? { $or: [{ name: new RegExp(q, "i") }, { email: new RegExp(q, "i") }] } : {};
  const users = await User.find(filter).sort({ createdAt: -1 }).limit(100);
  res.json(users.map((u) => u.toSelf()));
});

router.post("/users/:id/:action", async (req, res) => {
  if (!["suspend", "unsuspend"].includes(req.params.action)) return res.status(404).json({ message: "ไม่รู้จักคำสั่งนี้" });
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ message: "ไม่พบผู้ใช้" });
  const user = await User.findById(req.params.id);
  if (!user) return res.status(404).json({ message: "ไม่พบผู้ใช้" });
  if (user.role === "admin") return res.status(400).json({ message: "ระงับบัญชีแอดมินไม่ได้" });
  user.suspended = req.params.action === "suspend";
  await user.save();
  res.json(user.toSelf());
});

// ปิดปาร์ตี้ที่ไม่เหมาะสม
router.post("/parties/:id/close", async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ message: "ไม่พบปาร์ตี้" });
  const party = await Party.findByIdAndUpdate(req.params.id, { closed: true }, { new: true });
  if (!party) return res.status(404).json({ message: "ไม่พบปาร์ตี้" });
  await JoinRequest.updateMany({ party: party._id, status: "pending" }, { status: "rejected" });
  await systemMessage(party._id, "แอดมินปิดปาร์ตี้นี้");
  res.json({ _id: party._id, closed: true });
});

module.exports = router;
