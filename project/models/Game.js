const mongoose = require("mongoose");

// เกมที่ให้หาปาร์ตี้ได้ (แอดมินจัดการ)
const gameSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, unique: true },
    ranks: { type: [String], default: [] }, // เรียงจากต่ำไปสูง เช่น ["Bronze", "Silver", "Gold"]
    roles: { type: [String], default: [] }, // ตำแหน่งในทีม เช่น ["Tank", "Support", "DPS"]
    minPartySize: { type: Number, default: 2, min: 2, max: 50 }, // จำนวนคนต่ำสุดต่อปาร์ตี้
    maxPartySize: { type: Number, default: 5, min: 2, max: 50 }, // จำนวนคนสูงสุดต่อปาร์ตี้
    active: { type: Boolean, default: true },
  },
  { timestamps: true }
);

module.exports = mongoose.model("Game", gameSchema);
