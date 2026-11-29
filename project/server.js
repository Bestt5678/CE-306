const path = require("path");
const express = require("express");
const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const User = require("./models/User");
const Game = require("./models/Game");

// ใช้ Express 5: error ที่เกิดใน async handler จะถูกส่งไปที่ error middleware ด้านล่างอัตโนมัติ
const app = express();
app.use(express.json({ limit: "100kb" }));
app.use(express.static(path.join(__dirname, "public")));

app.use("/api/auth", require("./routes/auth"));
app.use("/api/games", require("./routes/games"));
app.use("/api/users", require("./routes/users"));
app.use("/api/parties", require("./routes/parties"));
app.use("/api/requests", require("./routes/requests"));
app.use("/api/admin", require("./routes/admin"));
app.get("/api/rating-tags", (req, res) => res.json(require("./models/Rating").TAGS));

app.use("/api", (req, res) => res.status(404).json({ message: "ไม่พบ endpoint นี้" }));

app.use((err, req, res, next) => {
  if (err.type === "entity.parse.failed") return res.status(400).json({ message: "JSON ไม่ถูกต้อง" });
  if (err.name === "ValidationError" || err.name === "CastError") {
    return res.status(400).json({ message: "ข้อมูลไม่ถูกต้อง: " + err.message });
  }
  console.error(err);
  res.status(500).json({ message: "เกิดข้อผิดพลาดในเซิร์ฟเวอร์" });
});

// สร้าง/อัปเดตบัญชีแอดมินจาก ADMIN_EMAIL / ADMIN_PASSWORD
async function ensureAdmin() {
  const { ADMIN_EMAIL, ADMIN_PASSWORD, ADMIN_NAME = "Admin" } = process.env;
  if (!ADMIN_EMAIL || !ADMIN_PASSWORD) return;
  const email = ADMIN_EMAIL.toLowerCase().trim();
  const existing = await User.findOne({ email });
  if (!existing) {
    await User.create({ name: ADMIN_NAME, email, passwordHash: await bcrypt.hash(ADMIN_PASSWORD, 10), role: "admin" });
    console.log(`Created admin account: ${email}`);
    return;
  }
  const update = {};
  if (existing.role !== "admin") update.role = "admin";
  if (!(await bcrypt.compare(ADMIN_PASSWORD, existing.passwordHash))) update.passwordHash = await bcrypt.hash(ADMIN_PASSWORD, 10);
  if (Object.keys(update).length) await existing.updateOne(update);
}

// เกมเริ่มต้น: ตอนเปิดเซิร์ฟเวอร์ เกมไหนยังไม่มี (เทียบจากชื่อ) จะเพิ่มให้ · เกมที่มีอยู่แล้วไม่แตะ (แอดมินแก้ได้)
const DEFAULT_GAMES = [
  {
    name: "Aion2",
    ranks: [],
    roles: ["Gladiator", "Templar", "Assassin", "Ranger", "Sorcerer", "Spiritmaster", "Cleric", "Chanter"],
    minPartySize: 5, // ปาร์ตี้ 5-10 คน
    maxPartySize: 10,
  },
  {
    name: "Valorant",
    ranks: ["Iron", "Bronze", "Silver", "Gold", "Platinum", "Diamond", "Ascendant", "Immortal", "Radiant"],
    roles: ["Duelist", "Initiator", "Controller", "Sentinel"],
    maxPartySize: 5,
  },
  {
    name: "HoN",
    ranks: ["Bronze", "Silver", "Gold", "Diamond", "Legendary", "Immortal"],
    roles: ["Carry", "Mid", "Offlane", "Support", "Jungle"],
    maxPartySize: 5,
  },
  { name: "Roblox", ranks: [], roles: [], maxPartySize: 10 },
  // เกมตัวอย่าง (ชื่อสมมติ)
  {
    name: "Arena of Legends",
    ranks: ["Bronze", "Silver", "Gold", "Platinum", "Diamond", "Master"],
    roles: ["Tank", "Fighter", "Mage", "Marksman", "Support", "Jungle"],
    maxPartySize: 5,
  },
  { name: "Strike Squad", ranks: ["Iron", "Bronze", "Silver", "Gold", "Elite", "Legend"], roles: ["Entry", "Sniper", "Support", "IGL"], maxPartySize: 5 },
  { name: "Monster Hunt Online", ranks: ["HR 1-50", "HR 51-100", "HR 100+"], roles: ["Damage", "Healer", "Tank"], maxPartySize: 4 },
  { name: "Block Builders", ranks: [], roles: ["Builder", "Explorer", "Farmer"], maxPartySize: 10 },
];

async function seedGames() {
  if (process.env.SEED_GAMES === "false") return;
  const existing = new Set(await Game.find().distinct("name"));
  // แก้ค่า Aion2 ในฐานข้อมูลเดิมที่เคยใส่ไว้ (4 คน หรือ 5/10) ให้เป็น 5-10 คน · ไม่แตะถ้าแอดมินแก้เองไปแล้ว
  // ใช้ collection ตรงๆ เพราะต้องลบฟิลด์ partySizes ที่ไม่อยู่ใน schema แล้ว
  await Game.collection.updateOne(
    { name: "Aion2", minPartySize: { $exists: false }, $or: [{ maxPartySize: 4 }, { partySizes: [5, 10] }] },
    { $set: { minPartySize: 5, maxPartySize: 10 }, $unset: { partySizes: "" } }
  );
  const missing = DEFAULT_GAMES.filter((g) => !existing.has(g.name));
  if (!missing.length) return;
  await Game.create(missing);
  console.log("Added games: " + missing.map((g) => g.name).join(", "));
}

async function start(uri, port) {
  await mongoose.connect(uri);
  await Promise.all(mongoose.modelNames().map((n) => mongoose.model(n).syncIndexes()));
  await ensureAdmin();
  await seedGames();
  return new Promise((resolve) => {
    const server = app.listen(port, () => {
      console.log(`PartyUp running at http://localhost:${port}`);
      resolve(server);
    });
  });
}

if (require.main === module) {
  start(process.env.MONGO_URI || "mongodb://localhost:27017/partyup", process.env.PORT || 3000)
    .then(() => process.argv.includes("--seed") && require("./lib/demo-seed").seedDemo())
    .catch((err) => {
    console.error("Failed to start:", err.message);
    process.exit(1);
  });
}

module.exports = { app, start };
