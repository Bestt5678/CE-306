const mongoose = require("mongoose");

// ให้คะแนนเพื่อนร่วมปาร์ตี้หลังเล่นจบ
const ratingSchema = new mongoose.Schema(
  {
    party: { type: mongoose.Schema.Types.ObjectId, ref: "Party", required: true },
    from: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    to: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    score: { type: Number, required: true, min: 1, max: 5 },
    tags: { type: [String], default: [] }, // เช่น "เล่นเก่ง", "สุภาพ"
    comment: { type: String, trim: true, maxlength: 300, default: "" },
  },
  { timestamps: true }
);

// ให้คะแนนคนเดิมในปาร์ตี้เดิมได้ครั้งเดียว
ratingSchema.index({ party: 1, from: 1, to: 1 }, { unique: true });

module.exports = mongoose.model("Rating", ratingSchema);
module.exports.TAGS = ["เล่นเก่ง", "สุภาพ", "ตรงเวลา", "สื่อสารดี", "สายฮา", "ช่วยสอน"];
