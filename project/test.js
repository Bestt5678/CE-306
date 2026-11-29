// ทดสอบ API อัตโนมัติด้วย MongoDB ในหน่วยความจำ (ไม่ต้องติดตั้ง MongoDB)
// รัน: npm test
process.env.ADMIN_EMAIL = "admin@test.com";
process.env.ADMIN_PASSWORD = "adminpass";

const { MongoMemoryServer } = require("mongodb-memory-server");
const mongoose = require("mongoose");
const { start } = require("./server");
const Party = require("./models/Party");

const PORT = 3996;
const BASE = `http://localhost:${PORT}/api`;
let passed = 0;
let failed = 0;

async function call(method, p, body, token) {
  const headers = { "Content-Type": "application/json" };
  if (token) headers.Authorization = "Bearer " + token;
  const res = await fetch(BASE + p, { method, headers, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, data: await res.json().catch(() => null) };
}

function check(name, cond, detail) {
  if (cond) {
    passed++;
    console.log(`  PASS  ${name}`);
  } else {
    failed++;
    console.log(`  FAIL  ${name}`, detail !== undefined ? JSON.stringify(detail).slice(0, 400) : "");
  }
}

const register = async (name) => (await call("POST", "/auth/register", { name, email: `${name.toLowerCase()}@test.com`, password: "secret1" })).data;
const leak = (data) => /passwordHash|"email"/.test(JSON.stringify(data));

(async () => {
  const mongo = await MongoMemoryServer.create();
  const server = await start(mongo.getUri(), PORT);

  try {
    console.log("\n[Auth + Profile]");
    let r = await call("POST", "/auth/register", { name: "Host", email: "host@test.com", password: "secret1" });
    check("สมัครสมาชิก", r.status === 201 && r.data.token, r);
    const host = r.data;
    r = await call("POST", "/auth/register", { name: "X", email: "HOST@test.com", password: "secret1" });
    check("อีเมลซ้ำ → 409", r.status === 409, r);
    r = await call("POST", "/auth/login", { email: "host@test.com", password: "nope" });
    check("login รหัสผิด → 401", r.status === 401, r);
    const [alice, bob, carol, dave] = await Promise.all(["Alice", "Bob", "Carol", "Dave"].map(register));
    const admin = (await call("POST", "/auth/login", { email: "admin@test.com", password: "adminpass" })).data;
    check("แอดมินที่สร้างอัตโนมัติ login ได้", admin?.user?.role === "admin", admin);

    r = await call("GET", "/games");
    check("มีเกม 8 เกม (ตัวอย่าง 4 + Aion2, Valorant, HoN, Roblox)", r.data.length === 8 && ["Aion2", "Valorant", "HoN", "Roblox"].every((n) => r.data.some((g) => g.name === n)), r.data.map((g) => g.name));
    const game = r.data.find((g) => g.name === "Arena of Legends"); // ranks: Bronze..Master (0-5)

    r = await call("PUT", "/users/me", { bio: "เล่นทุกคืน", discord: "host#1234", playTime: "หลัง 2 ทุ่ม" }, host.token);
    check("แก้โปรไฟล์ + Discord", r.status === 200 && r.data.discord === "host#1234", r);
    r = await call("PUT", "/users/me/games", { gameProfiles: [{ game: game._id, ign: "HostIGN", rank: 99 }] }, host.token);
    check("แรงค์เกินช่วง → 400", r.status === 400, r);
    r = await call("PUT", "/users/me/games", { gameProfiles: [{ game: game._id, ign: "HostIGN", rank: 2, roles: ["Tank", "ไม่มีจริง"] }] }, host.token);
    check("ตั้งโปรไฟล์เกม (ตัดตำแหน่งที่ไม่มีในเกมทิ้ง)", r.status === 200 && r.data.gameProfiles[0].rank === 2 && r.data.gameProfiles[0].roles.join() === "Tank", r);
    await call("PUT", "/users/me/games", { gameProfiles: [{ game: game._id, ign: "AliceIGN", rank: 3 }] }, alice.token);
    await call("PUT", "/users/me/games", { gameProfiles: [{ game: game._id, ign: "BobIGN", rank: 0 }] }, bob.token);
    await call("PUT", "/users/me/games", { gameProfiles: [{ game: game._id, ign: "CarolIGN", rank: 2 }] }, carol.token);
    await call("PUT", "/users/me", { discord: "alice#5678" }, alice.token);

    r = await call("GET", `/users/${host.user._id}`);
    check("โปรไฟล์สาธารณะไม่มีอีเมลและ Discord", r.status === 200 && !leak(r.data) && !JSON.stringify(r.data).includes("host#1234"), r.data);

    console.log("\n[Create party]");
    const base = { game: game._id, title: "หาทีมไต่แรงค์ Gold", size: 3, minRank: 1, maxRank: 3, rolesNeeded: ["Support", "Mage"], voice: true, myRole: "Tank" };
    r = await call("POST", "/parties", base);
    check("สร้างปาร์ตี้โดยไม่ login → 401", r.status === 401, r);
    r = await call("POST", "/parties", { ...base, size: 9 }, host.token);
    check("จำนวนคนเกินที่เกมกำหนด → 400", r.status === 400, r);
    r = await call("POST", "/parties", { ...base, minRank: 4, maxRank: 1 }, host.token);
    check("แรงค์ต่ำสุดสูงกว่าแรงค์สูงสุด → 400", r.status === 400, r);
    r = await call("POST", "/parties", { ...base, rolesNeeded: ["Pilot"] }, host.token);
    check("ตำแหน่งที่ไม่มีในเกม → 400", r.status === 400, r);
    r = await call("POST", "/parties", { ...base, startAt: "2020-01-01T10:00:00Z" }, host.token);
    check("เวลาเริ่มในอดีต → 400", r.status === 400, r);
    r = await call("POST", "/parties", base, host.token);
    check("สร้างปาร์ตี้ (เจ้าของเป็นสมาชิกคนแรก)", r.status === 201 && r.data.memberCount === 1 && r.data.status === "open", r);
    const party = r.data;

    r = await call("GET", `/parties?game=${game._id}&rank=2&role=Support`);
    check("กรองตาม เกม + แรงค์ + ตำแหน่ง เจอ", r.data.length === 1 && r.data[0].owner.name === "Host" && !leak(r.data), r.data);
    r = await call("GET", `/parties?game=${game._id}&rank=5`);
    check("แรงค์นอกช่วงกรองแล้วไม่เจอ", r.data.length === 0, r.data);
    r = await call("GET", `/parties?when=later`);
    check("กรอง 'นัดล่วงหน้า' ไม่เจอปาร์ตี้ที่เล่นตอนนี้", r.data.length === 0, r.data);

    const aion = (await call("GET", "/games")).data.find((g) => g.name === "Aion2");
    for (const [size, ok] of [[4, false], [5, true], [7, true], [10, true], [11, false]]) {
      r = await call("POST", "/parties", { game: aion._id, title: `Aion2 ${size} คน`, size }, dave.token);
      check(`Aion2 ปาร์ตี้ ${size} คน → ${ok ? "ได้" : "400"} (ช่วง 5-10)`, ok ? r.status === 201 : r.status === 400 && r.data.message.includes("5-10"), r);
      if (ok) await call("POST", `/parties/${r.data._id}/close`, null, dave.token);
    }
    r = await call("POST", "/games", { name: "Size Test", minPartySize: 6, maxPartySize: 4 }, admin.token);
    check("แอดมินตั้งคนต่ำสุดมากกว่าสูงสุด → 400", r.status === 400, r);
    r = await call("POST", "/games", { name: "Size Test", minPartySize: 3, maxPartySize: 6 }, admin.token);
    check("แอดมินตั้งช่วง 3-6 คน", r.status === 201 && r.data.minPartySize === 3 && r.data.maxPartySize === 6, r);
    r = await call("PUT", `/games/${r.data._id}`, { minPartySize: 8 }, admin.token);
    check("แก้คนต่ำสุดให้เกินสูงสุดเดิม → 400", r.status === 400, r);

    console.log("\n[Join requests]");
    r = await call("POST", `/parties/${party._id}/requests`, { role: "Support" }, host.token);
    check("เจ้าของขอเข้าปาร์ตี้ตัวเอง → 400", r.status === 400, r);
    r = await call("POST", `/parties/${party._id}/requests`, { role: "Support" }, bob.token);
    check("แรงค์ต่ำกว่าที่กำหนด → 400", r.status === 400 && r.data.message.includes("แรงค์"), r);
    r = await call("POST", `/parties/${party._id}/requests`, { role: "Support" }, dave.token);
    check("ไม่ได้ตั้งแรงค์ในโปรไฟล์ → 400", r.status === 400 && r.data.message.includes("โปรไฟล์"), r);
    r = await call("POST", `/parties/${party._id}/requests`, { role: "Support", message: "เล่น Support ได้ครับ" }, alice.token);
    check("Alice ส่งคำขอ", r.status === 201 && r.data.status === "pending", r);
    const aliceReq = r.data;
    r = await call("POST", `/parties/${party._id}/requests`, { role: "Mage" }, alice.token);
    check("ส่งคำขอซ้ำ → 409", r.status === 409, r);
    r = await call("POST", `/parties/${party._id}/requests`, { role: "Mage" }, carol.token);
    const carolReq = r.data;

    r = await call("GET", `/parties/${party._id}`, null, host.token);
    check("หัวปาร์ตี้เห็นคำขอ 2 รายการ พร้อมแรงค์ผู้ขอ", r.data.isOwner && r.data.requests.length === 2 && r.data.requests[0].user.gameProfiles.length === 1 && !leak(r.data), r.data.requests);
    r = await call("GET", `/parties/${party._id}`, null, dave.token);
    check("คนนอกไม่เห็นคำขอและ Discord", r.data.requests.length === 0 && !JSON.stringify(r.data).includes("host#1234"), r.data);

    r = await call("POST", `/requests/${aliceReq._id}/accept`, null, alice.token);
    check("คนที่ไม่ใช่หัวปาร์ตี้ตอบรับไม่ได้ → 403", r.status === 403, r);
    r = await call("POST", `/requests/${aliceReq._id}/accept`, null, host.token);
    check("หัวปาร์ตี้รับ Alice", r.status === 200 && r.data.memberCount === 2, r);
    r = await call("POST", `/requests/${aliceReq._id}/accept`, null, host.token);
    check("รับคำขอเดิมซ้ำ → 409", r.status === 409, r);

    r = await call("GET", `/parties/${party._id}`, null, alice.token);
    check("สมาชิกเห็น Discord ของกันและกัน", r.data.isMember && JSON.stringify(r.data.members).includes("host#1234"), r.data.members);

    r = await call("POST", `/requests/${carolReq._id}/accept`, null, host.token);
    check("รับ Carol → ปาร์ตี้ครบ 3/3", r.status === 200 && r.data.memberCount === 3, r);
    r = await call("GET", `/parties/${party._id}`);
    check("สถานะเปลี่ยนเป็น full", r.data.status === "full", r.data.status);
    r = await call("POST", `/parties/${party._id}/requests`, {}, dave.token);
    check("ปาร์ตี้เต็มแล้วขอเข้าไม่ได้ → 400", r.status === 400, r);
    r = await call("GET", `/parties?game=${game._id}`);
    check("ปาร์ตี้ที่เต็มไม่แสดงในหน้ารวม (ค่าเริ่มต้น)", r.data.length === 0, r.data);

    console.log("\n[Capacity race]");
    const p2 = (await call("POST", "/parties", { game: game._id, title: "ทีม 2 คน", size: 2 }, host.token)).data;
    const reqs = await Promise.all([alice, bob, carol].map((u) => call("POST", `/parties/${p2._id}/requests`, {}, u.token)));
    const accepts = await Promise.all(reqs.map((x) => call("POST", `/requests/${x.data._id}/accept`, null, host.token)));
    const after = await Party.findById(p2._id);
    check("กดรับ 3 คนพร้อมกัน ปาร์ตี้ 2 คน → รับได้แค่ 1 คน ไม่เกิน", after.members.length === 2 && accepts.filter((a) => a.status === 200).length === 1, accepts.map((a) => a.status));

    console.log("\n[Chat]");
    r = await call("POST", `/parties/${party._id}/messages`, { text: "เข้าเกมกี่โมงดี" }, alice.token);
    check("สมาชิกส่งข้อความ", r.status === 201 && r.data.sender.name === "Alice", r);
    r = await call("GET", `/parties/${party._id}/messages`, null, dave.token);
    check("คนนอกอ่านแชทไม่ได้ → 403", r.status === 403, r);
    r = await call("GET", `/parties/${party._id}/messages`, null, host.token);
    check("แชทมีข้อความระบบ (สร้าง, เข้าร่วม, ครบ) + ข้อความ", r.data.some((m) => m.kind === "system" && m.text.includes("ครบ")) && r.data.some((m) => m.text === "เข้าเกมกี่โมงดี"), r.data);
    const lastAt = r.data[r.data.length - 1].createdAt;
    r = await call("GET", `/parties/${party._id}/messages?after=${encodeURIComponent(lastAt)}`, null, host.token);
    check("ดึงเฉพาะข้อความใหม่ (after)", r.data.length === 0, r.data);

    console.log("\n[Ratings]");
    r = await call("POST", `/parties/${party._id}/ratings`, { to: alice.user._id, score: 5, tags: ["เล่นเก่ง", "สุภาพ", "แท็กปลอม"], comment: "ซัพดีมาก" }, host.token);
    check("ให้คะแนนเพื่อนร่วมทีม (ตัดแท็กที่ไม่มีทิ้ง)", r.status === 201 && r.data.tags.length === 2, r);
    r = await call("POST", `/parties/${party._id}/ratings`, { to: alice.user._id, score: 1 }, host.token);
    check("ให้คะแนนคนเดิมซ้ำ → 409", r.status === 409, r);
    r = await call("POST", `/parties/${party._id}/ratings`, { to: host.user._id, score: 5 }, host.token);
    check("ให้คะแนนตัวเอง → 400", r.status === 400, r);
    r = await call("POST", `/parties/${party._id}/ratings`, { to: dave.user._id, score: 5 }, host.token);
    check("ให้คะแนนคนนอกปาร์ตี้ → 400", r.status === 400, r);
    r = await call("POST", `/parties/${party._id}/ratings`, { to: alice.user._id, score: 5 }, dave.token);
    check("คนนอกให้คะแนนไม่ได้ → 403", r.status === 403, r);
    await call("POST", `/parties/${party._id}/ratings`, { to: alice.user._id, score: 4, tags: ["เล่นเก่ง"] }, carol.token);
    r = await call("GET", `/users/${alice.user._id}`);
    check("โปรไฟล์ Alice: 4.5 ดาว 2 คะแนน แท็กเด่น 'เล่นเก่ง'", r.data.rating === 4.5 && r.data.ratingCount === 2 && r.data.topTags[0].tag === "เล่นเก่ง" && r.data.partyCount === 2, r.data);
    const aliceHist = r.data.history.find((h) => h._id === party._id);
    check("ประวัติปาร์ตี้ของ Alice มีปาร์ตี้นี้ ในฐานะสมาชิก", aliceHist && aliceHist.isHost === false && aliceHist.game.name === game.name, r.data.history);
    check("ประวัติปาร์ตี้ไม่ส่งรายชื่อสมาชิกหรือ Discord", r.data.history.every((h) => !("members" in h) && !JSON.stringify(h).includes("discord")), r.data.history);
    r = await call("GET", `/users/${host.user._id}`);
    check("ประวัติปาร์ตี้ของหัวปาร์ตี้ระบุว่าเป็นหัวปาร์ตี้", r.data.history.some((h) => h._id === party._id && h.isHost === true), r.data.history);

    const future = (await call("POST", "/parties", { game: game._id, title: "นัดพรุ่งนี้", size: 2, startAt: new Date(Date.now() + 86400000).toISOString() }, alice.token)).data;
    r = await call("GET", "/parties?when=later");
    check("กรอง 'นัดล่วงหน้า' เจอ", r.data.some((p) => p._id === future._id), r.data);
    r = await call("POST", `/parties/${future._id}/ratings`, { to: host.user._id, score: 5 }, alice.token);
    check("ยังไม่ถึงเวลาเล่น ให้คะแนนไม่ได้ → 400", r.status === 400, r);

    console.log("\n[Leave / Kick / Close / Expire]");
    r = await call("POST", `/parties/${party._id}/leave`, null, host.token);
    check("หัวปาร์ตี้ออกเองไม่ได้ → 400", r.status === 400, r);
    r = await call("POST", `/parties/${party._id}/leave`, null, carol.token);
    check("Carol ออกจากปาร์ตี้ → กลับเป็น open", r.status === 200 && (await call("GET", `/parties/${party._id}`)).data.status === "open", r);
    r = await call("POST", `/parties/${party._id}/kick/${alice.user._id}`, null, carol.token);
    check("คนที่ไม่ใช่หัวปาร์ตี้เตะไม่ได้ → 403", r.status === 403, r);
    r = await call("POST", `/parties/${party._id}/kick/${alice.user._id}`, null, host.token);
    check("หัวปาร์ตี้เชิญ Alice ออก", r.status === 200, r);
    r = await call("GET", `/parties/${party._id}/messages`, null, alice.token);
    check("คนที่ถูกเชิญออกอ่านแชทไม่ได้แล้ว", r.status === 403, r);
    r = await call("PUT", `/parties/${party._id}`, { ...base, size: 2, title: "แก้หัวข้อ" }, host.token);
    check("แก้ปาร์ตี้", r.status === 200 && r.data.title === "แก้หัวข้อ", r);
    r = await call("POST", "/parties", { game: game._id, title: "ปาร์ตี้ที่ 3", size: 2 }, host.token);
    r = await call("POST", "/parties", { game: game._id, title: "ปาร์ตี้ที่ 4", size: 2 }, host.token);
    check("เปิดปาร์ตี้พร้อมกันเกิน 3 → 429", r.status === 429, r);
    r = await call("POST", `/parties/${party._id}/close`, null, host.token);
    check("ปิดปาร์ตี้", r.status === 200 && r.data.status === "closed", r);

    await Party.updateOne({ _id: future._id }, { startAt: new Date(Date.now() - 7 * 3600000) });
    r = await call("GET", `/parties/${future._id}`);
    check("เลยเวลาเริ่ม 6 ชม. → expired", r.data.status === "expired", r.data.status);

    console.log("\n[Admin]");
    r = await call("POST", "/games", { name: "New Game", ranks: "A,B,C", roles: "X,Y", maxPartySize: 4 }, alice.token);
    check("ผู้ใช้ทั่วไปเพิ่มเกมไม่ได้ → 403", r.status === 403, r);
    r = await call("POST", "/games", { name: "New Game", ranks: "A,B,C", roles: "X,Y", maxPartySize: 4 }, admin.token);
    check("แอดมินเพิ่มเกม", r.status === 201 && r.data.ranks.length === 3 && !("modes" in r.data), r);
    r = await call("PUT", `/games/${r.data._id}`, { active: false }, admin.token);
    check("แอดมินปิดเกม → ไม่แสดงในรายการ", r.status === 200 && !(await call("GET", "/games")).data.some((g) => g.name === "New Game"), r);
    r = await call("POST", `/admin/users/${dave.user._id}/suspend`, null, admin.token);
    check("ระงับผู้ใช้", r.status === 200 && r.data.suspended, r);
    r = await call("POST", "/parties", { game: game._id, title: "x", size: 2 }, dave.token);
    check("ผู้ใช้ที่ถูกระงับสร้างปาร์ตี้ไม่ได้ → 403", r.status === 403, r);
    r = await call("POST", `/admin/parties/${p2._id}/close`, null, admin.token);
    check("แอดมินปิดปาร์ตี้", r.status === 200, r);
    r = await call("GET", "/admin/stats", null, admin.token);
    check("สถิติแอดมิน", r.status === 200 && r.data.users === 6 && r.data.ratings === 2, r.data);

    console.log("\n[Demo seed]");
    const { seedDemo, DEMO_DOMAIN, PARTIES_PER_GAME } = require("./lib/demo-seed");
    const Game = require("./models/Game");
    const User = require("./models/User");
    // ให้ Alice (ผู้ใช้จริง) อยู่ในปาร์ตี้ตัวอย่าง เพื่อเช็คว่ารัน seed ซ้ำแล้วไม่ลบผู้ใช้จริง
    await seedDemo({ log: () => {} });
    const demoParty = await Party.findOne({ title: /ดันเจี้ยน/ });
    await Party.updateOne({ _id: demoParty._id }, { $push: { members: { user: alice.user._id } } });
    const result = await seedDemo({ log: () => {} }); // รันซ้ำ
    const activeGames = await Game.find({ active: true });
    const demoUsers = await User.find({ email: new RegExp(DEMO_DOMAIN.replace(/\./g, "\\.") + "$") });
    const demoParties = await Party.find({ owner: { $in: demoUsers.map((u) => u._id) } }).populate("game");
    check("ผู้ใช้ตัวอย่าง 12 คน (รันซ้ำไม่เพิ่ม)", demoUsers.length === 12 && result.users === 12, demoUsers.length);
    check(`ปาร์ตี้ตัวอย่างเกมละ ${PARTIES_PER_GAME} ปาร์ตี้ ครบทุกเกม (รันซ้ำไม่เพิ่ม)`,
      activeGames.every((g) => demoParties.filter((p) => String(p.game._id) === String(g._id)).length === PARTIES_PER_GAME) &&
      demoParties.length === PARTIES_PER_GAME * activeGames.length, demoParties.length);
    check("ปาร์ตี้ตัวอย่างทุกปาร์ตี้ยังใช้งานได้ (open หรือ full)", demoParties.every((p) => ["open", "full"].includes(p.status())), demoParties.map((p) => p.status()));
    check("จำนวนคนอยู่ในช่วงของเกม และสมาชิกไม่เกินจำนวน", demoParties.every((p) => p.size >= (p.game.minPartySize || 2) && p.size <= p.game.maxPartySize && p.members.length <= p.size), null);
    check("ช่วงแรงค์และตำแหน่งถูกต้องตามเกม", demoParties.every((p) =>
      (p.minRank === null || p.minRank < p.game.ranks.length) && (p.maxRank === null || p.maxRank < p.game.ranks.length) &&
      (p.minRank === null || p.maxRank === null || p.minRank <= p.maxRank) && p.rolesNeeded.every((x) => p.game.roles.includes(x))), null);
    const aion2Sizes = demoParties.filter((p) => p.game.name === "Aion2").map((p) => p.size);
    check("ปาร์ตี้ Aion2 มี 5-10 คน", aion2Sizes.length === 5 && aion2Sizes.every((n) => n >= 5 && n <= 10), aion2Sizes);
    check("มีทั้งปาร์ตี้เล่นตอนนี้และนัดล่วงหน้า", demoParties.some((p) => !p.startAt) && demoParties.some((p) => p.startAt > new Date()), null);
    check("ผู้ใช้จริงไม่ถูกลบตอนรัน seed ซ้ำ", Boolean(await User.findById(alice.user._id)), null);
    r = await call("POST", "/auth/login", { email: demoUsers[0].email, password: "demo1234" });
    check("login ด้วยบัญชีตัวอย่างได้", r.status === 200, r);
    r = await call("GET", "/parties?game=" + activeGames.find((g) => g.name === "Valorant")._id);
    check("หน้ารวมแสดงปาร์ตี้ Valorant ที่ยังไม่เต็ม", r.data.length >= 1 && r.data.every((p) => p.status === "open"), r.data.length);
  } finally {
    server.close();
    await mongoose.disconnect();
    await mongo.stop();
  }

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
