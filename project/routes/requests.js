// หัวปาร์ตี้ตอบรับ / ปฏิเสธคำขอเข้าร่วม
const express = require("express");
const mongoose = require("mongoose");
const Party = require("../models/Party");
const JoinRequest = require("../models/JoinRequest");
const { requireAuth } = require("../middleware/auth");
const { systemMessage } = require("./parties");

const router = express.Router();
router.use(requireAuth);

async function loadRequest(req, res, next) {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ message: "ไม่พบคำขอ" });
  req.request = await JoinRequest.findById(req.params.id).populate("user", "name");
  if (!req.request) return res.status(404).json({ message: "ไม่พบคำขอ" });
  req.party = await Party.findById(req.request.party);
  if (!req.party || !req.party.isOwner(req.user.id)) return res.status(403).json({ message: "เฉพาะหัวปาร์ตี้" });
  if (req.request.status !== "pending") return res.status(409).json({ message: "คำขอนี้ถูกจัดการไปแล้ว" });
  next();
}

router.post("/:id/accept", loadRequest, async (req, res) => {
  if (req.party.status() !== "open") return res.status(409).json({ message: "ปาร์ตี้นี้ไม่รับคนแล้ว" });

  // เพิ่มสมาชิกแบบมีเงื่อนไข: ยังไม่ปิด, ยังไม่ใช่สมาชิก, และจำนวนคนยังไม่ครบ (กันรับพร้อมกันจนเกินจำนวน)
  const result = await Party.updateOne(
    {
      _id: req.party._id,
      closed: false,
      "members.user": { $ne: req.request.user._id },
      $expr: { $lt: [{ $size: "$members" }, "$size"] },
    },
    { $push: { members: { user: req.request.user._id, role: req.request.role } } }
  );
  if (!result.modifiedCount) return res.status(409).json({ message: "ปาร์ตี้เต็มแล้ว" });

  req.request.status = "accepted";
  await req.request.save();
  await systemMessage(req.party._id, `${req.request.user.name} เข้าร่วมปาร์ตี้${req.request.role ? ` (${req.request.role})` : ""} 🎉`);

  // ครบแล้ว → ปฏิเสธคำขอที่เหลืออัตโนมัติ
  const party = await Party.findById(req.party._id);
  if (party.members.length >= party.size) {
    await JoinRequest.updateMany({ party: party._id, status: "pending" }, { status: "rejected" });
    await systemMessage(party._id, "ปาร์ตี้ครบแล้ว ✅");
  }
  res.json({ request: req.request, memberCount: party.members.length, size: party.size });
});

router.post("/:id/reject", loadRequest, async (req, res) => {
  req.request.status = "rejected";
  await req.request.save();
  res.json(req.request);
});

module.exports = router;
