/* search in the component atlas */
document.addEventListener("DOMContentLoaded", () => {
  const q = document.getElementById("at-q"), all = [...document.querySelectorAll("details.at")], b = document.getElementById("at-all"); if (!q) return;
  q.addEventListener("input", () => { const w = q.value.toLowerCase().split(/\s+/).filter(Boolean); all.forEach((d) => (d.hidden = !w.every((x) => d.dataset.s.includes(x)))); document.querySelectorAll(".atlas h2").forEach((h) => { let e = h.nextElementSibling, n = 0; while (e && e.tagName === "DETAILS") { n += !e.hidden; e = e.nextElementSibling; } h.hidden = !n; }); });
  b.addEventListener("click", () => { const o = !all.every((d) => d.open); all.forEach((d) => (d.open = o)); b.textContent = o ? "Close all" : "Open all"; });
  const go = () => { const d = document.getElementById(decodeURIComponent(location.hash.slice(1))); if (d && d.tagName === "DETAILS") { d.open = true; d.scrollIntoView(); } }; window.addEventListener("hashchange", go); go();
});
