const mongoose = require("mongoose");

const memberSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    role: { type: String, default: "" }, // ตำแหน่งในปาร์ตี้นี้
    joinedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

// โพสต์หาปาร์ตี้ (members รวมเจ้าของด้วย)
const partySchema = new mongoose.Schema(
  {
    owner: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    game: { type: mongoose.Schema.Types.ObjectId, ref: "Game", required: true, index: true },
    title: { type: String, required: true, trim: true, maxlength: 80 },
    description: { type: String, trim: true, maxlength: 1000, default: "" },
    minRank: { type: Number, default: null }, // index ใน Game.ranks
    maxRank: { type: Number, default: null },
    rolesNeeded: { type: [String], default: [] },
    size: { type: Number, required: true, min: 2, max: 50 }, // จำนวนคนทั้งหมดรวมเจ้าของ
    startAt: { type: Date, default: null }, // null = เล่นตอนนี้
    voice: { type: Boolean, default: false }, // ต้องเปิดไมค์
    members: { type: [memberSchema], default: [] },
    closed: { type: Boolean, default: false }, // เจ้าของปิดเอง
  },
  { timestamps: true }
);

const EXPIRE_AFTER_MS = 6 * 60 * 60 * 1000; // หมดอายุ 6 ชม. หลังเวลาเริ่ม

// สถานะ: open = รับคนอยู่, full = ครบแล้ว, closed = เจ้าของปิด, expired = เลยเวลาแล้ว
partySchema.methods.status = function () {
  if (this.closed) return "closed";
  const start = (this.startAt || this.createdAt).getTime();
  if (Date.now() > start + EXPIRE_AFTER_MS) return "expired";
  if (this.members.length >= this.size) return "full";
  return "open";
};

partySchema.methods.isMember = function (userId) {
  return this.members.some((m) => String(m.user._id || m.user) === String(userId));
};

partySchema.methods.isOwner = function (userId) {
  return String(this.owner._id || this.owner) === String(userId);
};

partySchema.statics.EXPIRE_AFTER_MS = EXPIRE_AFTER_MS;

module.exports = mongoose.model("Party", partySchema);
