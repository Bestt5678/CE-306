renderNav();

const partyId = new URLSearchParams(location.search).get("id");
const $ = (x) => document.getElementById(x);
let party = null;
let tags = [];
let lastMessageAt = null;
let chatTimer = null;
let lastKey = "";

const err = (e) => showError($("error"), e.message);

async function load() {
  party = await api("GET", "/parties/" + partyId);
  // วาดใหม่เฉพาะเมื่อข้อมูลเปลี่ยน (กันฟอร์มที่กำลังพิมพ์หาย)
  const key = JSON.stringify([party.status, party.members.map((m) => m.user._id), party.requests.map((r) => r._id), party.myRequest?.status, party.myRatings, party.title, party.size]);
  if (key === lastKey) return;
  lastKey = key;
  render();
}

function render() {
  const p = party;
  const g = p.game;
  document.title = `${p.title} - PartyUp`;
  $("content").innerHTML = `
    <div class="detail" style="margin-top:12px">
      <div>
        <section class="panel" style="margin-top:0">
          <div class="spread"><span class="muted">🎮 ${escapeHtml(g.name)}</span>${statusChip(p.status)}</div>
          <h1 style="margin-top:6px">${escapeHtml(p.title)}</h1>
          <div class="row" style="margin:8px 0">
            <span class="chip chip-rank">🏅 ${escapeHtml(rankRange(g, p.minRank, p.maxRank))}</span>
            ${p.rolesNeeded.length ? `<span class="muted small">ต้องการ:</span>` + p.rolesNeeded.map((r) => `<span class="chip chip-role">${escapeHtml(r)}</span>`).join("") : ""}
            ${p.voice ? `<span class="chip">🎙 ต้องเปิดไมค์</span>` : ""}
          </div>
          <div>${whenLabel(p)}</div>
          ${p.description ? `<p style="white-space:pre-wrap">${escapeHtml(p.description)}</p>` : ""}
          <div style="margin-top:12px">${slots(p.memberCount, p.size)}</div>
          <div id="action" style="margin-top:16px"></div>
          <div class="error" id="action-error" hidden></div>
        </section>

        ${p.isOwner ? `<section class="panel"><h2>📥 คำขอเข้าร่วม (${p.requests.length})</h2>
          ${p.requests.length ? p.requests.map(requestHtml).join("") : `<div class="muted">ยังไม่มีคำขอ</div>`}</section>` : ""}

        ${p.isMember ? `<section class="panel chat"><h2>💬 แชทในปาร์ตี้</h2>
          <div class="chat-messages" id="messages"></div>
          <form class="chat-input" id="chat-form">
            <input id="chat-text" maxlength="500" placeholder="พิมพ์ข้อความ…" autocomplete="off" aria-label="ข้อความ" />
            <button class="btn" type="submit" id="chat-send">ส่ง</button>
          </form></section>` : ""}
      </div>

      <aside>
        <section class="panel" style="margin-top:0">
          <h2>👥 สมาชิก ${p.memberCount}/${p.size}</h2>
          ${p.members.map((m) => memberHtml(m)).join("")}
          ${p.isMember ? `<p class="muted small" style="margin-bottom:0">Discord แสดงให้เห็นเฉพาะคนในปาร์ตี้</p>` : ""}
        </section>
        ${p.canRate && p.members.length > 1 ? `<section class="panel"><h2>⭐ ให้คะแนนเพื่อนร่วมทีม</h2>
          <p class="muted small" style="margin-top:-6px">เล่นเสร็จแล้ว ให้คะแนนเพื่อช่วยคนอื่นหาเพื่อนที่ดี</p>
          ${p.members.filter((m) => m.user._id !== Auth.user?._id).map(rateHtml).join("")}</section>` : ""}
      </aside>
    </div>`;

  renderAction();
  bind();
  if (p.isMember) startChat();
}

function memberHtml(m) {
  const u = m.user;
  const isHost = u._id === party.owner._id;
  const prof = u.gameProfiles?.find((x) => x.game === party.game._id);
  const rank = prof?.rank !== null && prof?.rank !== undefined ? party.game.ranks[prof.rank] : null;
  return `<div class="member">
    <div class="row" style="flex-wrap:nowrap">
      <span class="avatar">${initials(u.name)}</span>
      <div>
        <a href="/profile.html?id=${u._id}"><b>${escapeHtml(u.name)}</b></a> ${isHost ? "👑" : ""}
        <div class="small muted">${prof?.ign ? `IGN: ${escapeHtml(prof.ign)} · ` : ""}${rank ? `🏅 ${escapeHtml(rank)}` : ""} ${m.role ? `<span class="chip chip-role">${escapeHtml(m.role)}</span>` : ""}</div>
        ${u.discord ? `<div class="small">💬 Discord: <b>${escapeHtml(u.discord)}</b></div>` : ""}
      </div>
    </div>
    <div style="text-align:right">
      <div class="small">${stars(u.rating, u.ratingCount)}</div>
      ${party.isOwner && !isHost && party.status !== "closed" ? `<button class="btn btn-ghost btn-sm" data-kick="${u._id}" data-name="${escapeHtml(u.name)}">เชิญออก</button>` : ""}
    </div>
  </div>`;
}

function requestHtml(r) {
  const prof = r.user.gameProfiles?.find((x) => x.game === party.game._id);
  const rank = prof?.rank !== null && prof?.rank !== undefined ? party.game.ranks[prof.rank] : "ไม่ระบุแรงค์";
  return `<div class="request">
    <div class="spread">
      <div><a href="/profile.html?id=${r.user._id}"><b>${escapeHtml(r.user.name)}</b></a>
        <span class="small muted">${prof?.ign ? `IGN ${escapeHtml(prof.ign)} · ` : ""}🏅 ${escapeHtml(rank)}</span>
        ${r.role ? `<span class="chip chip-role">${escapeHtml(r.role)}</span>` : ""}</div>
      <div class="small">${stars(r.user.rating, r.user.ratingCount)} <span class="muted">· เล่นมา ${r.user.partyCount} ปาร์ตี้</span></div>
    </div>
    ${r.message ? `<div style="margin-top:6px">“${escapeHtml(r.message)}”</div>` : ""}
    <div class="row" style="margin-top:8px">
      <button class="btn btn-success btn-sm" data-accept="${r._id}">✅ รับเข้าปาร์ตี้</button>
      <button class="btn btn-ghost btn-sm" data-reject="${r._id}">ปฏิเสธ</button>
    </div></div>`;
}

function rateHtml(m) {
  const done = party.myRatings.includes(m.user._id);
  if (done) return `<div class="member"><b>${escapeHtml(m.user.name)}</b><span class="muted small">✔ ให้คะแนนแล้ว</span></div>`;
  return `<form class="request" data-rate="${m.user._id}">
    <b>${escapeHtml(m.user.name)}</b>
    <select name="score" aria-label="คะแนน" style="margin-top:6px">${[5, 4, 3, 2, 1].map((n) => `<option value="${n}">${"★".repeat(n)}${"☆".repeat(5 - n)}</option>`).join("")}</select>
    <div class="pick" style="margin-top:8px">${tags.map((t) => `<label><input type="checkbox" name="tags" value="${escapeHtml(t)}" />${escapeHtml(t)}</label>`).join("")}</div>
    <input name="comment" maxlength="300" placeholder="ความเห็น (ไม่บังคับ)" style="margin-top:8px" />
    <button class="btn btn-sm" type="submit" style="margin-top:8px">ส่งคะแนน</button>
  </form>`;
}

function renderAction() {
  const box = $("action");
  const p = party;
  if (!Auth.token) {
    box.innerHTML = `<a class="btn" href="/login.html?next=${encodeURIComponent(location.pathname + location.search)}">เข้าสู่ระบบเพื่อขอเข้าปาร์ตี้</a>`;
    return;
  }
  if (p.isOwner) {
    box.innerHTML = p.status === "closed"
      ? `<span class="muted">ปาร์ตี้นี้ปิดแล้ว</span>`
      : `<div class="row"><a class="btn btn-ghost" href="/create.html?edit=${p._id}">✏️ แก้ไข</a><button class="btn btn-danger" id="close-btn">ปิดปาร์ตี้</button></div>`;
    return;
  }
  if (p.isMember) {
    box.innerHTML = `<div class="success">✅ คุณอยู่ในปาร์ตี้นี้แล้ว</div>
      ${p.status !== "closed" ? `<button class="btn btn-ghost btn-sm" id="leave-btn" style="margin-top:10px">ออกจากปาร์ตี้</button>` : ""}`;
    return;
  }
  if (p.myRequest?.status === "pending") {
    box.innerHTML = `<div class="row">${statusChip("pending")} <span class="muted">รอหัวปาร์ตี้ตอบรับ</span>
      <button class="btn btn-ghost btn-sm" id="cancel-btn">ยกเลิกคำขอ</button></div>`;
    return;
  }
  if (p.status !== "open") {
    box.innerHTML = `<span class="muted">ปาร์ตี้นี้ไม่รับคนแล้ว</span>`;
    return;
  }
  const roles = p.rolesNeeded.length ? p.rolesNeeded : p.game.roles;
  box.innerHTML = `<form id="join-form" class="request">
    ${p.myRequest?.status === "rejected" ? `<div class="muted small">คำขอครั้งก่อนไม่ได้รับ ส่งใหม่ได้</div>` : ""}
    <div class="grid2">
      ${roles.length ? `<div><label for="join-role">ตำแหน่งที่จะเล่น</label><select id="join-role"><option value="">ไม่ระบุ</option>${roles.map((r) => `<option>${escapeHtml(r)}</option>`).join("")}</select></div>` : ""}
      <div style="grid-column:${roles.length ? "auto" : "1 / -1"}"><label for="join-msg">ข้อความถึงหัวปาร์ตี้</label><input id="join-msg" maxlength="300" placeholder="เช่น เล่นได้ถึงเที่ยงคืน" /></div>
    </div>
    <button class="btn" type="submit" id="join-btn" style="margin-top:12px">🙋 ขอเข้าปาร์ตี้</button>
  </form>`;
}

function bind() {
  const act = (fn) => async () => {
    showError($("action-error"), "");
    try {
      await fn();
      lastKey = "";
      await load();
    } catch (e) {
      showError($("action-error") || $("error"), e.message);
    }
  };
  $("join-form")?.addEventListener("submit", (e) => {
    e.preventDefault();
    act(() => api("POST", `/parties/${partyId}/requests`, { role: $("join-role")?.value || "", message: $("join-msg").value }))();
  });
  if ($("cancel-btn")) $("cancel-btn").onclick = act(() => api("DELETE", `/parties/${partyId}/requests/mine`));
  if ($("leave-btn")) $("leave-btn").onclick = act(() => api("POST", `/parties/${partyId}/leave`));
  if ($("close-btn")) $("close-btn").onclick = () => confirm("ปิดปาร์ตี้นี้? คำขอที่รออยู่จะถูกปฏิเสธทั้งหมด") && act(() => api("POST", `/parties/${partyId}/close`))();
  document.querySelectorAll("[data-accept]").forEach((b) => (b.onclick = act(() => api("POST", `/requests/${b.dataset.accept}/accept`))));
  document.querySelectorAll("[data-reject]").forEach((b) => (b.onclick = act(() => api("POST", `/requests/${b.dataset.reject}/reject`))));
  document.querySelectorAll("[data-kick]").forEach((b) => (b.onclick = () =>
    confirm(`เชิญ ${b.dataset.name} ออกจากปาร์ตี้?`) && act(() => api("POST", `/parties/${partyId}/kick/${b.dataset.kick}`))()));
  document.querySelectorAll("[data-rate]").forEach((f) => (f.onsubmit = (e) => {
    e.preventDefault();
    act(() => api("POST", `/parties/${partyId}/ratings`, {
      to: f.dataset.rate,
      score: Number(f.score.value),
      tags: [...f.querySelectorAll("[name=tags]:checked")].map((x) => x.value),
      comment: f.comment.value,
    }))();
  }));
}

// ---------- แชท: ดึงเฉพาะข้อความใหม่ทุก 3 วินาที ----------
function startChat() {
  lastMessageAt = null;
  $("messages").innerHTML = "";
  clearInterval(chatTimer);
  pollChat();
  chatTimer = setInterval(pollChat, 3000);
  $("chat-form").onsubmit = async (e) => {
    e.preventDefault();
    const text = $("chat-text").value.trim();
    if (!text) return;
    $("chat-send").disabled = true;
    try {
      await api("POST", `/parties/${partyId}/messages`, { text });
      $("chat-text").value = "";
      await pollChat();
    } catch (e2) {
      err(e2);
    } finally {
      $("chat-send").disabled = false;
      $("chat-text").focus();
    }
  };
}

async function pollChat() {
  const box = $("messages");
  if (!box) return;
  const msgs = await api("GET", `/parties/${partyId}/messages` + (lastMessageAt ? `?after=${encodeURIComponent(lastMessageAt)}` : ""));
  if (!msgs.length) return;
  const atBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 60;
  box.insertAdjacentHTML("beforeend", msgs.map((m) => m.kind === "system"
    ? `<div class="msg system">— ${escapeHtml(m.text)} · ${fmtTime(m.createdAt)} —</div>`
    : `<div class="msg ${m.sender?._id === Auth.user?._id ? "mine" : ""}">
        ${m.sender?._id === Auth.user?._id ? "" : `<div class="who">${escapeHtml(m.sender?.name || "")}</div>`}${escapeHtml(m.text)}<time>${fmtTime(m.createdAt)}</time></div>`).join(""));
  lastMessageAt = msgs[msgs.length - 1].createdAt;
  if (atBottom || box.dataset.init !== "1") box.scrollTop = box.scrollHeight;
  box.dataset.init = "1";
  // มีคนเข้า/ออก → อัปเดตรายชื่อสมาชิก
  if (msgs.some((m) => m.kind === "system")) load().catch(() => {});
}

(async () => {
  tags = await api("GET", "/rating-tags");
  await load();
  setInterval(() => load().catch(() => {}), 5000);
})().catch((e) => {
  $("content").innerHTML = "";
  err(e);
});
