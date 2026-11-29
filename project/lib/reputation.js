// คะแนนเฉลี่ยจากเพื่อนร่วมทีม + จำนวนปาร์ตี้ที่เคยเล่น ของผู้ใช้หลายคนพร้อมกัน
const mongoose = require("mongoose");
const Rating = require("../models/Rating");
const Party = require("../models/Party");

async function reputationOf(userIds) {
  const ids = [...new Set(userIds.map(String))].map((id) => new mongoose.Types.ObjectId(id));
  const [ratings, tags, parties] = await Promise.all([
    Rating.aggregate([{ $match: { to: { $in: ids } } }, { $group: { _id: "$to", avg: { $avg: "$score" }, count: { $sum: 1 } } }]),
    Rating.aggregate([
      { $match: { to: { $in: ids } } },
      { $unwind: "$tags" },
      { $group: { _id: { to: "$to", tag: "$tags" }, n: { $sum: 1 } } },
      { $sort: { n: -1 } },
    ]),
    Party.aggregate([{ $unwind: "$members" }, { $match: { "members.user": { $in: ids } } }, { $group: { _id: "$members.user", n: { $sum: 1 } } }]),
  ]);
  const map = {};
  for (const id of ids) map[String(id)] = { rating: null, ratingCount: 0, partyCount: 0, topTags: [] };
  for (const r of ratings) Object.assign(map[String(r._id)], { rating: Math.round(r.avg * 10) / 10, ratingCount: r.count });
  for (const t of tags) {
    const m = map[String(t._id.to)];
    if (m.topTags.length < 3) m.topTags.push({ tag: t._id.tag, count: t.n });
  }
  for (const p of parties) map[String(p._id)].partyCount = p.n;
  return map;
}

module.exports = { reputationOf };
