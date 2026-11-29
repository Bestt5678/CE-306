const mongoose = require("mongoose");

// คำขอเข้าร่วมปาร์ตี้
const joinRequestSchema = new mongoose.Schema(
  {
    party: { type: mongoose.Schema.Types.ObjectId, ref: "Party", required: true, index: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    role: { type: String, default: "" },
    message: { type: String, trim: true, maxlength: 300, default: "" },
    status: { type: String, enum: ["pending", "accepted", "rejected", "cancelled"], default: "pending" },
  },
  { timestamps: true }
);

// มีคำขอที่รออยู่ได้ครั้งละ 1 คำขอต่อปาร์ตี้
joinRequestSchema.index({ party: 1, user: 1 }, { unique: true, partialFilterExpression: { status: "pending" } });

module.exports = mongoose.model("JoinRequest", joinRequestSchema);
