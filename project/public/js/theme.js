// ธีมมืด/สว่าง: โหลดใน <head> ก่อนหน้าเว็บแสดงผล เพื่อไม่ให้จอกะพริบ
// ครั้งแรกใช้ตามธีมของเครื่อง หลังจากผู้ใช้กดสลับ จะจำค่าไว้ใน localStorage
(function () {
  const saved = localStorage.getItem("theme");
  const prefersLight = window.matchMedia && window.matchMedia("(prefers-color-scheme: light)").matches;
  document.documentElement.dataset.theme = saved || (prefersLight ? "light" : "dark");
  localStorage.removeItem("palette"); // ล้างค่าชุดสีเก่า (เลิกใช้แล้ว)
})();

function currentTheme() {
  return document.documentElement.dataset.theme === "light" ? "light" : "dark";
}

function toggleTheme() {
  const next = currentTheme() === "light" ? "dark" : "light";
  document.documentElement.dataset.theme = next;
  localStorage.setItem("theme", next);
  return next;
}
