const express = require("express");
const mongoose = require("mongoose");
const Party = require("../models/Party");
const Game = require("../models/Game");
const User = require("../models/User");
const JoinRequest = require("../models/JoinRequest");
const Message = require("../models/Message");
const Rating = require("../models/Rating");
const { requireAuth, optionalAuth, requireActive } = require("../middleware/auth");
const { reputationOf } = require("../lib/reputation");

const router = express.Router();
const PUBLIC_USER = "name role gameProfiles createdAt"; // ไม่ดึงอีเมล, Discord, passwordHash
const MAX_OPEN_PARTIES = 3; // เปิดปาร์ตี้พร้อมกันได้ไม่เกิน 3 ปาร์ตี้ต่อคน
const MAX_START_DAYS = 14;

async function systemMessage(partyId, text) {
  await Message.create({ party: partyId, kind: "system", text });
}

// ตรวจข้อมูลปาร์ตี้ (ใช้ตอนสร้างและแก้ไข)
function parseParty(body, game, { currentMembers = 1 } = {}) {
  const title = String(body.title || "").trim();
  if (!title) return { error: "กรุณาใส่หัวข้อปาร์ตี้" };
  const size = Number(body.size);
  const minSize = game.minPartySize || 2;
  if (!Number.isInteger(size) || size < minSize || size > game.maxPartySize) {
    return { error: `${game.name} ปาร์ตี้ต้องมี ${minSize}-${game.maxPartySize} คน` };
  }
  if (size < currentMembers) return { error: `ตอนนี้มีสมาชิก ${currentMembers} คนแล้ว ลดจำนวนต่ำกว่านี้ไม่ได้` };

  const rankOf = (v) => (v === null || v === undefined || v === "" ? null : Number(v));
  const minRank = rankOf(body.minRank);
  const maxRank = rankOf(body.maxRank);
  for (const r of [minRank, maxRank]) {
    if (r !== null && !(Number.isInteger(r) && r >= 0 && r < game.ranks.length)) return { error: "แรงค์ไม่ถูกต้อง" };
  }
  if (minRank !== null && maxRank !== null && minRank > maxRank) return { error: "แรงค์ต่ำสุดต้องไม่สูงกว่าแรงค์สูงสุด" };

  const rolesNeeded = [...new Set(Array.isArray(body.rolesNeeded) ? body.rolesNeeded : [])];
  if (rolesNeeded.some((r) => !game.roles.includes(r))) return { error: "ตำแหน่งไม่ถูกต้อง" };

  let startAt = null;
  if (body.startAt) {
    startAt = new Date(body.startAt);
    if (isNaN(startAt)) return { error: "เวลาเริ่มไม่ถูกต้อง" };
    if (startAt.getTime() < Date.now() - 5 * 60 * 1000) return { error: "เวลาเริ่มต้องเป็นเวลาในอนาคต" };
    if (startAt.getTime() > Date.now() + MAX_START_DAYS * 86400000) return { error: `นัดล่วงหน้าได้ไม่เกิน ${MAX_START_DAYS} วัน` };
  }
  return {
    data: {
      title: title.slice(0, 80),
      description: String(body.description || "").trim().slice(0, 1000),
      minRank,
      maxRank,
      rolesNeeded,
      size,
      startAt,
      voice: Boolean(body.voice),
    },
  };
}

// แปลงปาร์ตี้เป็น JSON พร้อมสถานะและชื่อแรงค์
function toJSON(p) {
  return { ...p.toObject(), status: p.status(), memberCount: p.members.length };
}

// ---------- หน้ารวมปาร์ตี้ ----------
router.get("/", async (req, res) => {
  const filter = { closed: false, createdAt: { $gt: new Date(Date.now() - 15 * 86400000) } };
  filter.game = { $in: await Game.find({ active: true }).distinct("_id") };
  if (mongoose.isValidObjectId(req.query.game)) filter.game = req.query.game;
  if (req.query.role) filter.rolesNeeded = String(req.query.role);
  if (req.query.rank !== undefined && req.query.rank !== "") {
    const rank = Number(req.query.rank);
    filter.$and = [
      { $or: [{ minRank: null }, { minRank: { $lte: rank } }] },
      { $or: [{ maxRank: null }, { maxRank: { $gte: rank } }] },
    ];
  }
  filter.owner = { $nin: await User.find({ suspended: true }).distinct("_id") };

  const parties = await Party.find(filter).populate("game").populate("owner", PUBLIC_USER).limit(300);
  const showFull = req.query.showFull === "1";
  const now = Date.now();
  let result = parties.filter((p) => p.status() === "open" || (showFull && p.status() === "full"));
  if (req.query.when === "now") result = result.filter((p) => !p.startAt || p.startAt.getTime() <= now + 60 * 60 * 1000);
  if (req.query.when === "later") result = result.filter((p) => p.startAt && p.startAt.getTime() > now + 60 * 60 * 1000);

  // เรียง: ใกล้เวลาเริ่มก่อน (เล่นตอนนี้ = เวลาโพสต์) หรือ ล่าสุด
  const startOf = (p) => (p.startAt || p.createdAt).getTime();
  result.sort(req.query.sort === "newest" ? (a, b) => b.createdAt - a.createdAt : (a, b) => startOf(a) - startOf(b));
  result = result.slice(0, 100);

  const rep = await reputationOf(result.map((p) => p.owner._id));
  res.json(result.map((p) => ({ ...toJSON(p), owner: { ...p.owner.toPublic(), ...rep[String(p.owner._id)] } })));
});

// ปาร์ตี้ของฉัน: ที่สร้าง, ที่เข้าร่วม, คำขอที่ส่งไป
router.get("/mine", requireAuth, async (req, res) => {
  const [hosting, joined, requests] = await Promise.all([
    Party.find({ owner: req.user.id }).sort({ createdAt: -1 }).limit(50).populate("game", "name ranks"),
    Party.find({ "members.user": req.user.id, owner: { $ne: req.user.id } }).sort({ createdAt: -1 }).limit(50).populate("game", "name ranks"),
    JoinRequest.find({ user: req.user.id }).sort({ createdAt: -1 }).limit(50)
      .populate({ path: "party", select: "title game owner size members closed startAt createdAt", populate: { path: "game", select: "name" } }),
  ]);
  const pendingCounts = await JoinRequest.aggregate([
    { $match: { party: { $in: hosting.map((p) => p._id) }, status: "pending" } },
    { $group: { _id: "$party", n: { $sum: 1 } } },
  ]);
  const pendingMap = Object.fromEntries(pendingCounts.map((c) => [String(c._id), c.n]));
  res.json({
    hosting: hosting.map((p) => ({ ...toJSON(p), pendingRequests: pendingMap[String(p._id)] || 0 })),
    joined: joined.map(toJSON),
    requests: requests.filter((r) => r.party).map((r) => ({ ...r.toObject(), party: { ...r.party.toObject(), status: r.party.status() } })),
  });
});

async function loadParty(req, res, next) {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ message: "ไม่พบปาร์ตี้" });
  req.party = await Party.findById(req.params.id).populate("game");
  if (!req.party) return res.status(404).json({ message: "ไม่พบปาร์ตี้" });
  next();
}

const requireOwner = (req, res, next) =>
  req.party.isOwner(req.user.id) ? next() : res.status(403).json({ message: "เฉพาะหัวปาร์ตี้" });
const requireMember = (req, res, next) =>
  req.party.isMember(req.user.id) ? next() : res.status(403).json({ message: "เฉพาะสมาชิกในปาร์ตี้" });

// รายละเอียดปาร์ตี้ (สมาชิกเห็น Discord ของกันและกัน · หัวปาร์ตี้เห็นคำขอเข้าร่วม)
router.get("/:id", optionalAuth, loadParty, async (req, res) => {
  const me = req.user?.id;
  const isMember = Boolean(me && req.party.isMember(me));
  const isOwner = Boolean(me && req.party.isOwner(me));
  await req.party.populate("owner", PUBLIC_USER);
  await req.party.populate("members.user", PUBLIC_USER + (isMember ? " discord" : ""));

  const requests = isOwner
    ? await JoinRequest.find({ party: req.party._id, status: "pending" }).sort({ createdAt: 1 }).populate("user", PUBLIC_USER)
    : [];
  const rep = await reputationOf([...req.party.members.map((m) => m.user._id), ...requests.map((r) => r.user._id)]);
  const myRequest = me && !isMember ? await JoinRequest.findOne({ party: req.party._id, user: me }).sort({ createdAt: -1 }) : null;
  const myRatings = isMember ? await Rating.find({ party: req.party._id, from: me }).distinct("to") : [];

  const withRep = (u) => ({ ...u.toPublic(), ...(isMember && u.discord ? { discord: u.discord } : {}), ...rep[String(u._id)] });
  res.json({
    ...toJSON(req.party),
    owner: req.party.owner.toPublic(),
    members: req.party.members.map((m) => ({ role: m.role, joinedAt: m.joinedAt, user: withRep(m.user) })),
    isMember,
    isOwner,
    canRate: isMember && (req.party.startAt || req.party.createdAt).getTime() <= Date.now(),
    myRatings: myRatings.map(String),
    myRequest,
    requests: requests.map((r) => ({ ...r.toObject(), user: withRep(r.user) })),
  });
});

router.post("/", requireAuth, requireActive, async (req, res) => {
  const b = req.body || {};
  if (!mongoose.isValidObjectId(b.game)) return res.status(400).json({ message: "กรุณาเลือกเกม" });
  const game = await Game.findOne({ _id: b.game, active: true });
  if (!game) return res.status(400).json({ message: "ไม่พบเกมนี้" });
  const { data, error } = parseParty(b, game);
  if (error) return res.status(400).json({ message: error });
  const myRole = String(b.myRole || "");
  if (myRole && !game.roles.includes(myRole)) return res.status(400).json({ message: "ตำแหน่งของคุณไม่ถูกต้อง" });

  const mine = await Party.find({ owner: req.user.id, closed: false });
  if (mine.filter((p) => ["open", "full"].includes(p.status())).length >= MAX_OPEN_PARTIES) {
    return res.status(429).json({ message: `เปิดปาร์ตี้พร้อมกันได้ไม่เกิน ${MAX_OPEN_PARTIES} ปาร์ตี้ ปิดปาร์ตี้เก่าก่อน` });
  }
  const party = await Party.create({ ...data, game: game._id, owner: req.user.id, members: [{ user: req.user.id, role: myRole }] });
  await systemMessage(party._id, `${req.user.name} สร้างปาร์ตี้`);
  res.status(201).json(toJSON(party));
});

router.put("/:id", requireAuth, requireActive, loadParty, requireOwner, async (req, res) => {
  if (req.party.closed) return res.status(400).json({ message: "ปาร์ตี้นี้ปิดแล้ว" });
  const { data, error } = parseParty(req.body || {}, req.party.game, { currentMembers: req.party.members.length });
  if (error) return res.status(400).json({ message: error });
  Object.assign(req.party, data);
  await req.party.save();
  res.json(toJSON(req.party));
});

router.post("/:id/close", requireAuth, loadParty, requireOwner, async (req, res) => {
  req.party.closed = true;
  await req.party.save();
  await JoinRequest.updateMany({ party: req.party._id, status: "pending" }, { status: "rejected" });
  await systemMessage(req.party._id, "หัวปาร์ตี้ปิดปาร์ตี้แล้ว");
  res.json(toJSON(req.party));
});

// ---------- ขอเข้าร่วม ----------
router.post("/:id/requests", requireAuth, requireActive, loadParty, async (req, res) => {
  const party = req.party;
  if (party.isMember(req.user.id)) return res.status(400).json({ message: "คุณอยู่ในปาร์ตี้นี้แล้ว" });
  if (party.status() !== "open") return res.status(400).json({ message: "ปาร์ตี้นี้ไม่รับคนแล้ว" });

  const role = String(req.body?.role || "");
  if (role && !party.game.roles.includes(role)) return res.status(400).json({ message: "ตำแหน่งไม่ถูกต้อง" });

  // ถ้าปาร์ตี้กำหนดแรงค์ ต้องตั้งแรงค์ในโปรไฟล์ และอยู่ในช่วงที่กำหนด
  if (party.minRank !== null || party.maxRank !== null) {
    const rank = req.currentUser.profileFor(party.game._id)?.rank;
    if (rank === null || rank === undefined) {
      return res.status(400).json({ message: `ปาร์ตี้นี้กำหนดแรงค์ กรุณาตั้งแรงค์ ${party.game.name} ในโปรไฟล์ก่อน` });
    }
    if ((party.minRank !== null && rank < party.minRank) || (party.maxRank !== null && rank > party.maxRank)) {
      return res.status(400).json({ message: "แรงค์ของคุณไม่อยู่ในช่วงที่ปาร์ตี้นี้ต้องการ" });
    }
  }
  try {
    const request = await JoinRequest.create({
      party: party._id,
      user: req.user.id,
      role,
      message: String(req.body?.message || "").trim().slice(0, 300),
    });
    res.status(201).json(request);
  } catch (err) {
    if (err.code === 11000) return res.status(409).json({ message: "คุณส่งคำขอไปแล้ว รอหัวปาร์ตี้ตอบรับ" });
    throw err;
  }
});

router.delete("/:id/requests/mine", requireAuth, loadParty, async (req, res) => {
  const r = await JoinRequest.findOneAndUpdate({ party: req.party._id, user: req.user.id, status: "pending" }, { status: "cancelled" }, { new: true });
  if (!r) return res.status(404).json({ message: "ไม่มีคำขอที่รออยู่" });
  res.json(r);
});

router.post("/:id/leave", requireAuth, loadParty, requireMember, async (req, res) => {
  if (req.party.isOwner(req.user.id)) return res.status(400).json({ message: "หัวปาร์ตี้ออกไม่ได้ ใช้ปิดปาร์ตี้แทน" });
  await Party.updateOne({ _id: req.party._id }, { $pull: { members: { user: req.user.id } } });
  await systemMessage(req.party._id, `${req.user.name} ออกจากปาร์ตี้`);
  res.json({ message: "ออกจากปาร์ตี้แล้ว" });
});

router.post("/:id/kick/:userId", requireAuth, loadParty, requireOwner, async (req, res) => {
  if (req.params.userId === req.user.id) return res.status(400).json({ message: "เตะตัวเองไม่ได้" });
  if (!req.party.isMember(req.params.userId)) return res.status(404).json({ message: "ไม่พบสมาชิกคนนี้" });
  const kicked = await User.findById(req.params.userId).select("name");
  await Party.updateOne({ _id: req.party._id }, { $pull: { members: { user: req.params.userId } } });
  await systemMessage(req.party._id, `${kicked?.name || "สมาชิก"} ถูกเชิญออกจากปาร์ตี้`);
  res.json({ message: "เชิญออกแล้ว" });
});

// ---------- แชท ----------
router.get("/:id/messages", requireAuth, loadParty, requireMember, async (req, res) => {
  const filter = { party: req.party._id };
  if (req.query.after && !isNaN(new Date(req.query.after))) filter.createdAt = { $gt: new Date(req.query.after) };
  const messages = await Message.find(filter).sort({ createdAt: 1 }).limit(300).populate("sender", "name");
  res.json(messages);
});

router.post("/:id/messages", requireAuth, requireActive, loadParty, requireMember, async (req, res) => {
  const text = String(req.body?.text || "").trim();
  if (!text) return res.status(400).json({ message: "พิมพ์ข้อความก่อนส่ง" });
  if (text.length > 500) return res.status(400).json({ message: "ข้อความยาวได้ไม่เกิน 500 ตัวอักษร" });
  const message = await Message.create({ party: req.party._id, sender: req.user.id, text });
  res.status(201).json(await message.populate("sender", "name"));
});

// ---------- ให้คะแนนเพื่อนร่วมทีม ----------
router.post("/:id/ratings", requireAuth, loadParty, requireMember, async (req, res) => {
  const { to, score, tags, comment } = req.body || {};
  if ((req.party.startAt || req.party.createdAt).getTime() > Date.now()) {
    return res.status(400).json({ message: "ให้คะแนนได้หลังถึงเวลาเริ่มเล่น" });
  }
  if (!mongoose.isValidObjectId(to) || !req.party.isMember(to)) return res.status(400).json({ message: "ให้คะแนนได้เฉพาะสมาชิกในปาร์ตี้" });
  if (String(to) === req.user.id) return res.status(400).json({ message: "ให้คะแนนตัวเองไม่ได้" });
  const s = Number(score);
  if (!Number.isInteger(s) || s < 1 || s > 5) return res.status(400).json({ message: "ให้คะแนน 1-5 ดาว" });
  try {
    const rating = await Rating.create({
      party: req.party._id,
      from: req.user.id,
      to,
      score: s,
      tags: (Array.isArray(tags) ? tags : []).filter((t) => Rating.TAGS.includes(t)),
      comment: String(comment || "").trim().slice(0, 300),
    });
    res.status(201).json(rating);
  } catch (err) {
    if (err.code === 11000) return res.status(409).json({ message: "คุณให้คะแนนคนนี้ในปาร์ตี้นี้ไปแล้ว" });
    throw err;
  }
});

module.exports = router;
module.exports.systemMessage = systemMessage;
