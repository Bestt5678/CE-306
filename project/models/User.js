const mongoose = require("mongoose");

// โปรไฟล์ของผู้ใช้ในแต่ละเกม
const gameProfileSchema = new mongoose.Schema(
  {
    game: { type: mongoose.Schema.Types.ObjectId, ref: "Game", required: true },
    ign: { type: String, trim: true, maxlength: 40, default: "" }, // ชื่อในเกม
    rank: { type: Number, default: null }, // index ใน Game.ranks (null = ไม่ระบุ)
    roles: { type: [String], default: [] }, // ตำแหน่งที่เล่นได้
  },
  { _id: false }
);

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 40 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true },
    role: { type: String, enum: ["user", "admin"], default: "user" },
    suspended: { type: Boolean, default: false },
    bio: { type: String, trim: true, maxlength: 300, default: "" },
    discord: { type: String, trim: true, maxlength: 50, default: "" }, // แสดงเฉพาะเพื่อนในปาร์ตี้เดียวกัน
    playTime: { type: String, trim: true, maxlength: 100, default: "" }, // เช่น "หลัง 2 ทุ่ม"
    gameProfiles: { type: [gameProfileSchema], default: [] },
  },
  { timestamps: true }
);

// ข้อมูลที่คนอื่นเห็นได้ (ไม่มีอีเมลและ Discord)
userSchema.methods.toPublic = function () {
  return {
    _id: this._id,
    name: this.name,
    role: this.role,
    bio: this.bio,
    playTime: this.playTime,
    gameProfiles: this.gameProfiles,
    createdAt: this.createdAt,
  };
};

userSchema.methods.toSelf = function () {
  return { ...this.toPublic(), email: this.email, discord: this.discord, suspended: this.suspended };
};

userSchema.methods.profileFor = function (gameId) {
  return this.gameProfiles.find((p) => String(p.game._id || p.game) === String(gameId)) || null;
};

module.exports = mongoose.model("User", userSchema);
