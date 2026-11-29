// ข้อมูลตัวอย่างสำหรับเดโม: ผู้ใช้ 12 คน + ปาร์ตี้เกมละ 5 ปาร์ตี้ (พร้อมสมาชิก แชท คำขอ และคะแนน)
// รันซ้ำได้: ลบข้อมูลตัวอย่างชุดเดิม (เฉพาะของผู้ใช้ @demo.partyup.local) แล้วสร้างใหม่ เวลาเล่นจะได้เป็นปัจจุบันเสมอ
const bcrypt = require("bcryptjs");
const User = require("../models/User");
const Game = require("../models/Game");
const Party = require("../models/Party");
const JoinRequest = require("../models/JoinRequest");
const Message = require("../models/Message");
const Rating = require("../models/Rating");

const DEMO_DOMAIN = "@demo.partyup.local";
const DEMO_PASSWORD = process.env.DEMO_PASSWORD || "demo1234";
const PARTIES_PER_GAME = 5;

const DEMO_USERS = [
  ["NongFah", "สาย Support ใจเย็น ชอบช่วยเพื่อน", "ทุกวันหลัง 2 ทุ่ม"],
  ["ThunderMid", "เล่นมิดเป็นหลัก ชอบไต่แรงค์", "ศุกร์-อาทิตย์ ทั้งวัน"],
  ["BankTheTank", "แทงค์ให้ ขอแค่อย่าทิ้งกัน", "หลังเลิกเรียน 5 โมงเย็น"],
  ["Ploy_Heal", "ฮีลเลอร์ประจำตี้ เปิดไมค์ได้", "ทุกคืน 3 ทุ่ม-เที่ยงคืน"],
  ["Pond.exe", "เล่นชิลๆ ฮาๆ ไม่ซีเรียส", "เสาร์-อาทิตย์"],
  ["Ice_Sniper", "ชอบเกมยิง เอมพอได้", "ดึกๆ หลัง 4 ทุ่ม"],
  ["Mook2K", "มือใหม่ อยากหาเพื่อนสอน", "ช่วงเย็น"],
  ["Jirayu", "IGL / คุมเกมได้ ชอบวางแผน", "ทุกวัน 2 ทุ่ม"],
  ["Fern.gg", "สายฟาร์ม เก็บของ ทำเควสต์", "กลางวันวันหยุด"],
  ["NutGaming", "สตรีมเมอร์มือสมัครเล่น", "ทุกคืน"],
  ["Beam", "เล่นได้ทุกตำแหน่ง", "หลัง 1 ทุ่ม"],
  ["KaoKao", "นักเรียน ม.6 เล่นหลังทำการบ้าน", "3 ทุ่ม-5 ทุ่ม"],
];

// หัวข้อและรายละเอียดของแต่ละเกม (เกมที่ไม่มีในรายการใช้ชุด generic)
const TEMPLATES = {
  Aion2: [
    ["ลงดันเจี้ยนรายวัน หาฮีลเลอร์ 1 ตำแหน่ง", "ลงวนเก็บของรายวัน ประมาณ 1 ชั่วโมง ขอคนมีเวลาจนจบ", ["Cleric", "Chanter"]],
    ["เรดบอสคืนนี้ 3 ทุ่ม ขาด Templar", "เคยลงมาแล้วหลายรอบ อธิบายแพทเทิร์นให้ได้ ขอเปิดไมค์ฟัง", ["Templar"]],
    ["ฟาร์มของ + ทำเควสต์ไปด้วยกัน", "เล่นชิลๆ คุยเล่นไปด้วย ไม่รีบ"],
    ["หาสมาชิกเลเจี้ยนเล่นด้วยกันระยะยาว", "เลเจี้ยนคนไทย ออนทุกคืน มีกลุ่ม Discord"],
    ["ตี้ PvP ไต่อันดับ หาสายบู๊", "ขอคนเข้าใจคลาสตัวเอง สื่อสารได้"],
  ],
  Valorant: [
    ["ไต่แรงค์ Gold-Plat ขาด Controller", "เล่นจริงจังแต่ไม่ด่ากัน แพ้ก็คุยกันว่าพลาดตรงไหน", ["Controller"], ["Gold", "Platinum"]],
    ["Unrated ชิลๆ ไม่ซีเรียส 😆", "เล่นขำๆ ก่อนนอน ใครว่างมาเลย"],
    ["5 stack คืนนี้ หา Sentinel ใจเย็น", "มีคอลกัน ขอคนเปิดไมค์ คุยรู้เรื่อง", ["Sentinel"]],
    ["วอร์มเอม + Deathmatch ด้วยกัน", "อุ่นมือก่อนลงแรงค์ ประมาณ 30 นาที"],
    ["หาทีมลงทัวร์มหาลัย", "ซ้อมสัปดาห์ละ 2-3 วัน ต้องการคนจริงจัง มี IGL แล้ว"],
  ],
  HoN: [
    ["Ranked หา Support สายวอร์ด", "ขอคนดูมินิแมพ วางวอร์ดเป็น", ["Support"]],
    ["เล่น Mid Wars ฮาๆ หลังเลิกงาน", "ไม่ซีเรียส เล่นขำๆ"],
    ["ทีมเก่ากลับมาเล่น หาคนเติม 2 คน", "เคยเล่นด้วยกันตั้งแต่สมัยก่อน กลับมารวมตัวใหม่"],
    ["สอนมือใหม่ ไม่ด่า ใจเย็น", "มือใหม่มาได้เลย สอนตั้งแต่ซื้อของยันวางแผน", null, ["Bronze", "Silver"]],
    ["ไต่แรงค์ Diamond+ จริงจัง", "ขอคนแรงค์ใกล้กัน เล่นตามคอล", null, ["Diamond", "Immortal"]],
  ],
  Roblox: [
    ["เล่นเกมผีด้วยกัน 👻 ใครกล้ามา", "เล่นเกมสยองขวัญหลายเกม เปิดไมค์จะสนุกกว่า"],
    ["แข่ง Obby ใครถึงก่อนชนะ", "เล่นหลายแมพ แพ้เลี้ยงน้ำ 555"],
    ["สร้างบ้านในเกมด้วยกัน", "ชอบแต่งบ้าน ช่วยกันสร้างเมืองเล็กๆ"],
    ["ตี้ทำเควสต์เกมเลี้ยงสัตว์", "แลกของกันได้ ช่วยกันฟาร์ม"],
    ["หาเพื่อนใหม่เล่นเกมปาร์ตี้", "เล่นมินิเกมรวมๆ อายุเท่าไหร่ก็มาได้"],
  ],
};
const GENERIC = [
  ["หาเพื่อนเล่นด้วยกันคืนนี้", "เล่นชิลๆ ไม่ซีเรียส คุยสนุก"],
  ["ไต่แรงค์ด้วยกัน ขอคนจริงจัง", "อยากขึ้นแรงค์ ขอคนสื่อสารได้"],
  ["สอนมือใหม่ ใจเย็นมาก", "ไม่เก่งก็มาได้ ค่อยๆ เรียนรู้ด้วยกัน"],
  ["ตี้ประจำทุกคืน หาสมาชิกเพิ่ม", "ออนทุกคืน มีกลุ่ม Discord"],
  ["เล่นขำๆ ก่อนนอน", "ประมาณชั่วโมงเดียว ใครว่างแวะมา"],
];
const CHAT = [
  ["สวัสดีทุกคน 👋", "หวัดดีครับ", "เข้าเกมกี่โมงดี", "สัก 3 ทุ่มได้ไหม", "โอเคได้ๆ"],
  ["ขอบคุณที่รับเข้าตี้นะ", "ยินดีครับ แอด Discord ไว้นะ", "แอดแล้ว 👍"],
  ["มีใครเปิดไมค์ได้บ้าง", "ได้ครับ", "เดี๋ยวขอกินข้าวก่อน 10 นาที"],
];
const COMMENTS = ["เล่นด้วยสนุกมาก", "ใจเย็น สื่อสารดี", "ตรงเวลา ไม่เท", "เก่งมาก แบกทีม", "สุภาพ ไม่ด่าใคร", "ช่วยสอนเยอะเลย"];

// สุ่มแบบกำหนด seed ได้ ผลลัพธ์จะเหมือนเดิมทุกครั้ง
function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

async function seedDemo({ log = console.log } = {}) {
  const rand = rng(20261129);
  const pick = (arr) => arr[Math.floor(rand() * arr.length)];
  const int = (min, max) => min + Math.floor(rand() * (max - min + 1));
  const shuffle = (arr) => arr.map((v) => [rand(), v]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);

  const games = await Game.find({ active: true }).sort({ name: 1 });
  if (!games.length) throw new Error("ยังไม่มีเกมในระบบ");

  // ---------- ล้างข้อมูลตัวอย่างชุดเดิม ----------
  const oldUsers = await User.find({ email: { $regex: DEMO_DOMAIN.replace(/\./g, "\\.") + "$" } }).distinct("_id");
  if (oldUsers.length) {
    const oldParties = await Party.find({ owner: { $in: oldUsers } }).distinct("_id");
    await Promise.all([
      Message.deleteMany({ party: { $in: oldParties } }),
      JoinRequest.deleteMany({ $or: [{ party: { $in: oldParties } }, { user: { $in: oldUsers } }] }),
      Rating.deleteMany({ $or: [{ party: { $in: oldParties } }, { from: { $in: oldUsers } }] }),
      Party.deleteMany({ _id: { $in: oldParties } }),
    ]);
    await Party.updateMany({}, { $pull: { members: { user: { $in: oldUsers } } } }); // ออกจากปาร์ตี้ของคนจริง
    await User.deleteMany({ _id: { $in: oldUsers } });
  }

  // ---------- ผู้ใช้ตัวอย่าง + โปรไฟล์เกมทุกเกม ----------
  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 10);
  const users = await User.create(
    DEMO_USERS.map(([name, bio, playTime], i) => ({
      name,
      email: `${name.toLowerCase().replace(/[^a-z0-9]/g, "")}${DEMO_DOMAIN}`,
      passwordHash,
      bio,
      playTime,
      discord: `${name.toLowerCase().replace(/[^a-z0-9_]/g, "")}#${1001 + i}`,
      gameProfiles: games.map((g) => ({
        game: g._id,
        ign: `${name.replace(/[^A-Za-z0-9]/g, "")}${int(1, 99)}`,
        rank: g.ranks.length ? int(0, g.ranks.length - 1) : null,
        roles: g.roles.length ? shuffle(g.roles).slice(0, int(1, 2)) : [],
      })),
    }))
  );
  const rankOf = (u, g) => u.gameProfiles.find((p) => String(p.game) === String(g._id))?.rank ?? null;
  const roleOf = (u, g) => u.gameProfiles.find((p) => String(p.game) === String(g._id))?.roles[0] || "";

  // ---------- ปาร์ตี้ เกมละ 5 ----------
  let partyCount = 0;
  let requestCount = 0;
  let ratingCount = 0;
  for (const g of games) {
    const templates = TEMPLATES[g.name] || GENERIC;
    const minSize = g.minPartySize || 2;
    for (let i = 0; i < PARTIES_PER_GAME; i++) {
      const [title, description, fixedRoles, fixedRanks] = templates[i % templates.length];
      let owner = users[(partyCount * 5 + i) % users.length];
      const size = int(minSize, g.maxPartySize);

      // ช่วงแรงค์: ตามหัวข้อ (เช่น Diamond+) หรือรอบๆ แรงค์ของหัวปาร์ตี้ (บางปาร์ตี้ไม่จำกัด)
      let minRank = null;
      let maxRank = null;
      if (fixedRanks && fixedRanks.every((r) => g.ranks.includes(r))) {
        [minRank, maxRank] = fixedRanks.map((r) => g.ranks.indexOf(r));
        // เลือกหัวปาร์ตี้ที่แรงค์อยู่ในช่วง และปรับแรงค์ให้ถ้าไม่มีใครอยู่ในช่วงเลย
        const inRange = users.find((u) => rankOf(u, g) >= minRank && rankOf(u, g) <= maxRank);
        if (inRange) owner = inRange;
        else {
          owner.gameProfiles.find((p) => String(p.game) === String(g._id)).rank = minRank;
          await owner.save();
        }
      }
      const ownerRank = rankOf(owner, g);
      if (minRank === null && g.ranks.length && ownerRank !== null && rand() < 0.7) {
        minRank = Math.max(0, ownerRank - int(0, 2));
        maxRank = Math.min(g.ranks.length - 1, ownerRank + int(0, 2));
      }
      const fits = (u) => {
        const r = rankOf(u, g);
        return (minRank === null || (r !== null && r >= minRank)) && (maxRank === null || (r !== null && r <= maxRank));
      };

      // ครึ่งหนึ่งเล่นตอนนี้ อีกครึ่งนัดล่วงหน้า 1-48 ชม.
      const startAt = i % 2 === 0 ? null : new Date(Date.now() + int(1, 48) * 3600000);
      const rolesNeeded = fixedRoles?.length
        ? fixedRoles.filter((r) => g.roles.includes(r))
        : g.roles.length ? shuffle(g.roles).slice(0, int(1, Math.min(3, g.roles.length))) : [];

      // สมาชิก: ปาร์ตี้สุดท้ายของแต่ละเกมให้เต็ม ที่เหลือเติมบางส่วน (ยังว่างอย่างน้อย 1 ที่)
      const candidates = shuffle(users.filter((u) => u !== owner && fits(u)));
      const memberTarget = i === PARTIES_PER_GAME - 1 ? size - 1 : int(0, Math.max(0, size - 2));
      const joined = candidates.slice(0, memberTarget);
      const createdAt = new Date(Date.now() - int(5, 120) * 60000);

      const party = await Party.create({
        owner: owner._id,
        game: g._id,
        title,
        description,
        minRank,
        maxRank,
        rolesNeeded,
        size,
        startAt,
        voice: rand() < 0.5,
        members: [
          { user: owner._id, role: roleOf(owner, g), joinedAt: createdAt },
          ...joined.map((u) => ({ user: u._id, role: pick(rolesNeeded.length ? rolesNeeded : [roleOf(u, g)]), joinedAt: createdAt })),
        ],
        createdAt,
      });
      partyCount++;

      // แชท: ข้อความระบบ + บทสนทนาสั้นๆ ระหว่างสมาชิก
      const people = [owner, ...joined];
      const msgs = [{ party: party._id, kind: "system", text: `${owner.name} สร้างปาร์ตี้`, createdAt }];
      joined.forEach((u, k) => msgs.push({ party: party._id, kind: "system", text: `${u.name} เข้าร่วมปาร์ตี้ 🎉`, createdAt: new Date(createdAt.getTime() + (k + 1) * 60000) }));
      if (joined.length) {
        pick(CHAT).forEach((text, k) =>
          msgs.push({ party: party._id, sender: people[k % people.length]._id, text, createdAt: new Date(createdAt.getTime() + (joined.length + k + 1) * 60000) })
        );
      }
      if (party.members.length >= party.size) msgs.push({ party: party._id, kind: "system", text: "ปาร์ตี้ครบแล้ว ✅", createdAt: new Date() });
      await Message.insertMany(msgs);

      // คำขอที่รอตอบ (ปาร์ตี้ที่ยังไม่เต็ม)
      if (party.members.length < party.size) {
        const waiting = candidates.slice(memberTarget, memberTarget + int(0, 2));
        for (const u of waiting) {
          await JoinRequest.create({ party: party._id, user: u._id, role: pick(rolesNeeded.length ? rolesNeeded : [""]), message: pick(["สนใจครับ", "ขอเข้าด้วยคน 🙏", "เล่นได้ถึงเที่ยงคืน", "เปิดไมค์ได้ครับ"]) });
          requestCount++;
        }
      }

      // คะแนน: ปาร์ตี้ที่ "เล่นตอนนี้" ให้คะแนนกันบ้าง
      if (!startAt) {
        for (const from of people) {
          for (const to of people) {
            if (from === to || rand() < 0.5) continue;
            await Rating.create({
              party: party._id,
              from: from._id,
              to: to._id,
              score: pick([5, 5, 5, 4, 4, 3]),
              tags: shuffle(Rating.TAGS).slice(0, int(0, 2)),
              comment: rand() < 0.6 ? pick(COMMENTS) : "",
            });
            ratingCount++;
          }
        }
      }
    }
  }

  log(`Demo data: ${users.length} users, ${partyCount} parties (${PARTIES_PER_GAME} per game × ${games.length} games), ${requestCount} pending requests, ${ratingCount} ratings`);
  return { users: users.length, parties: partyCount, requests: requestCount, ratings: ratingCount };
}

module.exports = { seedDemo, DEMO_DOMAIN, PARTIES_PER_GAME };
