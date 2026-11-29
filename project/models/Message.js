const mongoose = require("mongoose");

// แชทในปาร์ตี้ (เห็นเฉพาะสมาชิก)
const messageSchema = new mongoose.Schema(
  {
    party: { type: mongoose.Schema.Types.ObjectId, ref: "Party", required: true, index: true },
    sender: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null }, // null = ข้อความระบบ
    kind: { type: String, enum: ["text", "system"], default: "text" },
    text: { type: String, required: true, maxlength: 500 },
  },
  { timestamps: true }
);

module.exports = mongoose.model("Message", messageSchema);
