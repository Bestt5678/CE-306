// ตัวช่วยที่ใช้ร่วมกันทุกหน้า: token, เรียก API, เมนูบน, จัดรูปแบบข้อมูล
const Auth = {
  get token() {
    return localStorage.getItem("token");
  },
  get user() {
    try {
      return JSON.parse(localStorage.getItem("user"));
    } catch {
      return null;
    }
  },
  save({ token, user }) {
    localStorage.setItem("token", token);
    localStorage.setItem("user", JSON.stringify(user));
  },
  update(user) {
    localStorage.setItem("user", JSON.stringify(user));
  },
  logout() {
    localStorage.removeItem("token");
    localStorage.removeItem("user");
    location.href = "/parties.html";
  },
  require() {
    if (!this.token) {
      location.href = "/login.html?next=" + encodeURIComponent(location.pathname + location.search);
      throw new Error("redirect");
    }
  },
};

function nextPage() {
  const next = new URLSearchParams(location.search).get("next");
  return next && next.startsWith("/") && !next.startsWith("//") ? next : "/parties.html";
}

async function api(method, path, body) {
  const headers = { "Content-Type": "application/json" };
  if (Auth.token) headers.Authorization = "Bearer " + Auth.token;
  const res = await fetch("/api" + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && Auth.token) {
    Auth.logout();
    throw new Error(data.message);
  }
  if (!res.ok) {
    const err = new Error(data.message || "เกิดข้อผิดพลาด");
    err.status = res.status;
    throw err;
  }
  return data;
}

function escapeHtml(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

function showError(el, msg) {
  el.textContent = msg || "";
  el.hidden = !msg;
}

const fmtDate = (d) => new Date(d).toLocaleDateString("th-TH", { day: "numeric", month: "short", year: "2-digit" });
const fmtTime = (d) => new Date(d).toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit" });
const fmtDateTime = (d) => new Date(d).toLocaleString("th-TH", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

// "เล่นตอนนี้" หรือ วัน/เวลานัด
function whenLabel(p) {
  if (!p.startAt || new Date(p.startAt) <= new Date()) return `<span class="when-now">🟢 เล่นตอนนี้</span>`;
  const mins = Math.round((new Date(p.startAt) - Date.now()) / 60000);
  const rel = mins < 60 ? `อีก ${mins} นาที` : mins < 24 * 60 ? `อีก ${Math.round(mins / 60)} ชม.` : "";
  return `🕒 ${fmtDateTime(p.startAt)}${rel ? ` <span class="muted">(${rel})</span>` : ""}`;
}

function rankRange(game, min, max) {
  if (!game?.ranks?.length || (min === null && max === null)) return "ทุกแรงค์";
  if (min !== null && max !== null) return min === max ? game.ranks[min] : `${game.ranks[min]} – ${game.ranks[max]}`;
  return min !== null ? `${game.ranks[min]} ขึ้นไป` : `ไม่เกิน ${game.ranks[max]}`;
}

function slots(count, size) {
  return `<span class="slots">${Array.from({ length: size }, (_, i) => `<span class="slot ${i < count ? "filled" : ""}"></span>`).join("")}
    <b style="margin-left:6px">${count}/${size}</b></span>`;
}

function stars(rating, count) {
  if (rating === null || rating === undefined) return `<span class="muted">ยังไม่มีคะแนน</span>`;
  return `<span class="stars">★ ${rating.toFixed(1)}</span>${count !== undefined ? ` <span class="muted">(${count})</span>` : ""}`;
}

const initials = (name) => escapeHtml([...String(name).trim()].slice(0, 2).join("").toUpperCase());

const STATUS_LABEL = { open: "รับคนอยู่", full: "ครบแล้ว", closed: "ปิดแล้ว", expired: "หมดเวลา", pending: "รอตอบรับ", accepted: "ได้เข้าร่วม", rejected: "ไม่ได้รับ", cancelled: "ยกเลิกแล้ว" };
const statusChip = (s) => `<span class="chip chip-${s}">${STATUS_LABEL[s] || s}</span>`;

let _games = null;
async function getGames() {
  _games ||= await api("GET", "/games");
  return _games;
}

// เมนูด้านบน + จำนวนคำขอเข้าร่วมที่รอตอบ
function renderNav(active) {
  const header = document.getElementById("topbar");
  if (!header) return;
  const u = Auth.user;
  const link = (href, key, label) => `<a href="${href}" class="${active === key ? "active" : ""}">${label}</a>`;
  header.innerHTML = `<div class="topbar-inner">
    <a class="logo" href="/parties.html">🎮 Party<span>Up</span></a>
    <nav class="nav-links">
      ${link("/parties.html", "parties", "หาปาร์ตี้")}
      ${u ? link("/create.html", "create", "+ สร้างปาร์ตี้") : ""}
      ${u ? link("/my-parties.html", "mine", `ปาร์ตี้ของฉัน<span id="nav-pending"></span>`) : ""}
      ${u?.role === "admin" ? link("/admin.html", "admin", "🛡 แอดมิน") : ""}
    </nav>
    <div class="nav-user">
      <button class="btn btn-ghost btn-sm theme-btn" id="theme-btn" type="button"></button>
      ${u
        ? `<a href="/profile.html?id=${u._id}">👤 ${escapeHtml(u.name)}</a>
           <button class="btn btn-ghost btn-sm" id="logout-btn">ออกจากระบบ</button>`
        : `<a class="btn btn-ghost btn-sm" href="/login.html?next=${encodeURIComponent(location.pathname + location.search)}">เข้าสู่ระบบ</a>
           <a class="btn btn-sm" href="/register.html">สมัครสมาชิก</a>`}
    </div></div>`;
  document.getElementById("logout-btn")?.addEventListener("click", () => Auth.logout());

  // ปุ่มสลับธีม: แสดงไอคอนของธีมที่จะเปลี่ยนไป
  const themeBtn = document.getElementById("theme-btn");
  const paintThemeBtn = () => {
    const light = currentTheme() === "light";
    themeBtn.textContent = light ? "🌙" : "☀️";
    themeBtn.title = themeBtn.ariaLabel = light ? "เปลี่ยนเป็นธีมมืด" : "เปลี่ยนเป็นธีมสว่าง";
  };
  paintThemeBtn();
  themeBtn.onclick = () => {
    toggleTheme();
    paintThemeBtn();
  };

  if (u) {
    api("GET", "/parties/mine")
      .then((m) => {
        const n = m.hosting.reduce((s, p) => s + (p.pendingRequests || 0), 0);
        if (n) document.getElementById("nav-pending").innerHTML = `<span class="badge-count">${n}</span>`;
      })
      .catch(() => {});
  }
}

// การ์ดปาร์ตี้ (หน้ารวม / โปรไฟล์)
function partyCard(p) {
  return `<a class="party-card" href="/party.html?id=${p._id}">
    <div class="spread"><span class="game">🎮 ${escapeHtml(p.game.name)}</span>${p.status !== "open" ? statusChip(p.status) : ""}</div>
    <h3>${escapeHtml(p.title)}</h3>
    <div class="row">
      <span class="chip chip-rank">🏅 ${escapeHtml(rankRange(p.game, p.minRank, p.maxRank))}</span>
      ${p.rolesNeeded.map((r) => `<span class="chip chip-role">${escapeHtml(r)}</span>`).join("")}
      ${p.voice ? `<span class="chip">🎙 เปิดไมค์</span>` : ""}
    </div>
    <div class="small">${whenLabel(p)}</div>
    <div class="spread">${slots(p.memberCount, p.size)}</div>
    ${p.owner?.name ? `<div class="foot spread"><span>👑 ${escapeHtml(p.owner.name)}</span><span>${stars(p.owner.rating, p.owner.ratingCount)}</span></div>` : ""}
  </a>`;
}
