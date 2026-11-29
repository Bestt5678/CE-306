// รันเซิร์ฟเวอร์โดยไม่ต้องติดตั้ง MongoDB เอง
// ใช้ mongodb-memory-server เก็บข้อมูลไว้ที่โฟลเดอร์ .mongo-data (ข้อมูลยังอยู่หลังปิด-เปิดใหม่)
// รัน: npm run dev
const fs = require("fs");
const path = require("path");
const { MongoMemoryServer } = require("mongodb-memory-server");

// บัญชีแอดมินสำหรับตอนพัฒนา (เปลี่ยนได้ด้วย environment variable)
process.env.ADMIN_EMAIL ??= "admin@partyup.local";
process.env.ADMIN_PASSWORD ??= "asdasdasd";

const { start } = require("./server");

(async () => {
  const dbPath = path.join(__dirname, ".mongo-data");
  fs.mkdirSync(dbPath, { recursive: true });
  const mongo = await MongoMemoryServer.create({ instance: { dbPath, storageEngine: "wiredTiger" } });
  await start(mongo.getUri("partyup"), process.env.PORT || 3000);
  // npm run seed → ใส่ข้อมูลตัวอย่าง (ผู้ใช้ + ปาร์ตี้เกมละ 5) แล้วเปิดเว็บต่อ
  if (process.argv.includes("--seed")) await require("./lib/demo-seed").seedDemo();

  const stop = async () => {
    await mongo.stop({ doCleanup: false });
    process.exit(0);
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
})().catch((err) => {
  console.error("Failed to start:", err.message);
  process.exit(1);
});
