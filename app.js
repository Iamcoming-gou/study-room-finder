/* =========================================================
 * 自习室·空教室查询  —— 核心逻辑
 * 数据来自 data.js（CONFIG / SLOTS / CLASSROOMS / SCHEDULE）
 * =======================================================*/

// ---------- 本地存储 ----------
const store = {
  get fav() { try { return JSON.parse(localStorage.getItem("favRooms") || "[]"); } catch { return []; } },
  set fav(v) { localStorage.setItem("favRooms", JSON.stringify(v)); },
  get weekOffset() { return parseInt(localStorage.getItem("weekOffset") || "0", 10); },
  set weekOffset(v) { localStorage.setItem("weekOffset", String(v)); }
};

// ---------- 运行时状态 ----------
const state = {
  mode: "live",                 // live | demo
  view: "list",                 // list | map | fav
  demoWeekday: 1,
  demoSlot: 1,
  building: "",
  filters: { free: false, power: false, ac: false },
  expanded: new Set(),          // 展开了时间轴的教室 id
  mapBuilding: null,
  mapFloor: null,
  mapSelected: null
};

// ---------- 时间工具 ----------
function toMin(hhmm) { const [h, m] = hhmm.split(":").map(Number); return h * 60 + m; }

function currentSlotOf(date) {
  const mins = date.getHours() * 60 + date.getMinutes();
  for (const s of SLOTS) {
    if (mins >= toMin(s.start) && mins < toMin(s.end)) return s.slot;
  }
  return -1;
}

function realWeek() {
  const start = new Date(CONFIG.semesterStart + "T00:00:00");
  const day = start.getDay();
  start.setDate(start.getDate() + (day === 0 ? -6 : 1 - day));
  const week = Math.floor((Date.now() - start.getTime()) / (7 * 86400000)) + 1;
  return Math.max(1, week + store.weekOffset);
}

function getContext() {
  const now = new Date();
  const week = realWeek();
  if (state.mode === "demo") {
    const s = SLOTS.find(x => x.slot === state.demoSlot);
    return {
      week,
      weekday: state.demoWeekday,
      slot: state.demoSlot,
      timeText: s.start,
      metaText: `演示 · 周${"一二三四五六日"[state.demoWeekday - 1]} · ${s.label} · 第${week}周`
    };
  }
  const wd = now.getDay() === 0 ? 7 : now.getDay();
  const slot = currentSlotOf(now);
  return {
    week,
    weekday: wd,
    slot,
    timeText: now.toTimeString().slice(0, 5),
    metaText: `周${"一二三四五六日"[wd - 1]} · ${slot === -1 ? "非上课时段" : SLOTS.find(x => x.slot === slot).label} · 第${week}周`
  };
}

// ---------- 核心：判断教室状态 ----------
function inWeek(course, week) {
  const w = course.weeks || CONFIG.defaultWeeks;
  return w.includes(week);
}

function roomCourses(roomId) { return SCHEDULE.filter(s => s.room === roomId); }

function roomStatus(room, ctx) {
  const courses = roomCourses(room.id);
  let busy = null;
  if (ctx.slot !== -1) {
    busy = courses.find(c =>
      c.weekday === ctx.weekday && inWeek(c, ctx.week) &&
      ctx.slot >= c.slotStart && ctx.slot <= c.slotEnd
    ) || null;
  }
  const upcoming = courses
    .filter(c => c.weekday === ctx.weekday && inWeek(c, ctx.week) && c.slotStart > ctx.slot)
    .sort((a, b) => a.slotStart - b.slotStart)[0] || null;

  return {
    busy: !!busy,
    course: busy ? busy.course : null,
    slotEnd: busy ? busy.slotEnd : null,
    nextCourse: upcoming ? upcoming.course : null,
    nextSlot: upcoming ? upcoming.slotStart : null
  };
}

function slotCourse(roomId, weekday, week, slot) {
  return roomCourses(roomId).find(c =>
    c.weekday === weekday && inWeek(c, week) && slot >= c.slotStart && slot <= c.slotEnd
  ) || null;
}

// ---------- 渲染 ----------
const $ = id => document.getElementById(id);

// 楼栋主题色板：不同楼栋呈现不同颜色，让界面更丰富
const PALETTE = ["#0d9488", "#7c3aed", "#ea580c", "#2563eb", "#db2777", "#0891b2"];
function bColor(building) {
  const bs = [...new Set(CLASSROOMS.map(r => r.building))];
  const i = bs.indexOf(building);
  return PALETTE[(i < 0 ? 0 : i) % PALETTE.length];
}

function toggleFav(id) {
  const fav = store.fav;
  store.fav = fav.includes(id) ? fav.filter(x => x !== id) : [...fav, id];
}

function filteredRooms() {
  return CLASSROOMS.filter(r => {
    if (state.building && r.building !== state.building) return false;
    if (state.filters.power && !r.hasPower) return false;
    if (state.filters.ac && !r.hasAC) return false;
    return true;
  });
}

function roomCard(room, ctx) {
  const st = roomStatus(room, ctx);
  const fav = store.fav.includes(room.id);
  const open = state.expanded.has(room.id);
  const bc = bColor(room.building);

  let statusHtml;
  if (st.busy) {
    statusHtml = `<div class="status-line busy">上课中 · 《${st.course}》 至第${st.slotEnd * 2}节</div>`;
  } else if (st.nextCourse) {
    statusHtml = `<div class="status-line free">空闲 · 可自习到第${st.nextSlot * 2 - 1}节前《${st.nextCourse}》</div>`;
  } else {
    statusHtml = `<div class="status-line free">空闲 · 今天后面都没课</div>`;
  }

  const tags = [
    `<span class="tag cap">${room.capacity}座</span>`,
    `<span class="tag loc" style="color:${bc};background:${bc}1a">${room.building} ${room.floor}层</span>`,
    room.hasPower ? `<span class="tag power">有插座</span>` : "",
    room.hasAC ? `<span class="tag ac">有空调</span>` : ""
  ].join("");

  let timeline = "";
  if (open) {
    const cells = SLOTS.map(s => {
      const c = slotCourse(room.id, ctx.weekday, ctx.week, s.slot);
      const cls = (c ? "busy" : "free") + (s.slot === ctx.slot ? " now" : "");
      return `<div class="tl-cell ${cls}"><span class="t">${s.label}</span>${c ? "有课" : "空闲"}${c ? `<span class="c">${c.course}</span>` : ""}</div>`;
    }).join("");
    timeline = `<div class="timeline show"><div class="tl-row">${cells}</div></div>`;
  }

  return `
    <div class="room ${st.busy ? "busy" : "free"}" data-id="${room.id}">
      <div class="room-head">
        <span class="dot ${st.busy ? "busy" : "free"}"></span>
        <span class="room-name">${room.id}</span>
        <span class="room-sub">${st.busy ? "上课中" : "空闲中"}</span>
        <button class="star ${fav ? "on" : ""}" data-star="${room.id}" title="收藏">${fav ? "★" : "☆"}</button>
      </div>
      <div class="tags">${tags}</div>
      ${statusHtml}
      <button class="expand-btn" data-expand="${room.id}">${open ? "收起时间轴 ▲" : "查看今日时间轴 ▼"}</button>
      ${timeline}
    </div>`;
}

// 排序 + 按楼栋分组（分组标题带楼栋主题色）
function groupRooms(rooms, ctx) {
  rooms.sort((a, b) =>
    a.building.localeCompare(b.building) || a.floor - b.floor || a.id.localeCompare(b.id)
  );
  let html = "", lastBuilding = "";
  for (const r of rooms) {
    if (r.building !== lastBuilding) {
      html += `<div class="group-title" style="--bc:${bColor(r.building)}"><span class="gbar"></span>${r.building}</div>`;
      lastBuilding = r.building;
    }
    html += roomCard(r, ctx);
  }
  return html;
}

function renderList(ctx) {
  let rooms = filteredRooms();
  if (state.filters.free) rooms = rooms.filter(r => !roomStatus(r, ctx).busy);
  $("roomList").innerHTML = rooms.length
    ? groupRooms(rooms, ctx)
    : `<div class="empty">没有符合条件的教室</div>`;
}

function renderFav(ctx) {
  const fav = store.fav;
  const rooms = CLASSROOMS.filter(r => fav.includes(r.id));
  $("favList").innerHTML = rooms.length
    ? groupRooms(rooms, ctx)
    : `<div class="empty">还没有收藏<br>去「找教室」里点星标，把常用教室加进来</div>`;
}

// ----- 地图：生成某楼层的 SVG 平面图 -----
function mapSVG(rooms, ctx) {
  const W = 340, pad = 14, gap = 8, roomH = 56, corridorH = 26;
  const half = Math.ceil(rooms.length / 2);
  const top = rooms.slice(0, half);
  const bottom = rooms.slice(half);
  const topY = 12;
  const corY = topY + roomH + 12;
  const botY = corY + corridorH + 12;
  const H = (bottom.length ? botY + roomH : corY + corridorH) + 12;

  function row(list, y) {
    if (!list.length) return "";
    const w = (W - 2 * pad - (list.length - 1) * gap) / list.length;
    return list.map((r, i) => {
      const x = pad + i * (w + gap);
      const busy = roomStatus(r, ctx).busy;
      const fill = busy ? "#f43f5e" : "#10b981";
      const sel = state.mapSelected === r.id;
      const cx = x + w / 2;
      return `<g class="mroom" data-room="${r.id}">
        <rect x="${x.toFixed(1)}" y="${y}" width="${w.toFixed(1)}" height="${roomH}" rx="10"
          fill="${fill}" stroke="${sel ? "#14201c" : "none"}" stroke-width="${sel ? 3 : 0}"/>
        <text x="${cx.toFixed(1)}" y="${y + 24}" text-anchor="middle" fill="#fff" font-size="15" font-weight="600">${r.id}</text>
        <text x="${cx.toFixed(1)}" y="${y + 42}" text-anchor="middle" fill="rgba(255,255,255,.92)" font-size="11">${busy ? "上课中" : "空闲"}</text>
      </g>`;
    }).join("");
  }

  return `<svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg">
    ${row(top, topY)}
    <rect x="${pad}" y="${corY}" width="${W - 2 * pad}" height="${corridorH}" rx="8" fill="#e6ebe8"/>
    <text x="${W / 2}" y="${corY + corridorH / 2 + 4}" text-anchor="middle" fill="#6b7a75" font-size="12">走 廊</text>
    ${row(bottom, botY)}
  </svg>`;
}

function renderMap(ctx) {
  const buildings = [...new Set(CLASSROOMS.map(r => r.building))];
  if (!state.mapBuilding) state.mapBuilding = buildings[0];
  const floors = [...new Set(CLASSROOMS.filter(r => r.building === state.mapBuilding).map(r => r.floor))].sort((a, b) => a - b);
  if (!floors.includes(state.mapFloor)) state.mapFloor = floors[0];
  const mbc = bColor(state.mapBuilding);

  // 楼栋 / 楼层 pill 用各自楼栋的主题色
  $("mapBuildings").innerHTML = `<span class="plabel">楼栋</span>` + buildings.map(b =>
    `<div class="pill ${b === state.mapBuilding ? "on" : ""}" data-b="${b}" style="${b === state.mapBuilding ? `background:${bColor(b)};border-color:${bColor(b)};color:#fff` : ""}">${b}</div>`).join("");
  $("mapFloors").innerHTML = `<span class="plabel">楼层</span>` + floors.map(f =>
    `<div class="pill ${f === state.mapFloor ? "on" : ""}" data-fl="${f}" style="${f === state.mapFloor ? `background:${mbc};border-color:${mbc};color:#fff` : ""}">${f} 层</div>`).join("");

  const rooms = CLASSROOMS.filter(r => r.building === state.mapBuilding && r.floor === state.mapFloor)
    .sort((a, b) => a.id.localeCompare(b.id));
  $("mapTitle").textContent = `${state.mapBuilding} · ${state.mapFloor} 层`;
  $("mapTitle").style.color = mbc;
  $("mapCanvas").innerHTML = mapSVG(rooms, ctx);

  const sel = CLASSROOMS.find(r => r.id === state.mapSelected);
  $("mapDetail").innerHTML = sel
    ? roomCard(sel, ctx)
    : `<div class="map-placeholder">先在图上点一间教室</div>`;
}

function render() {
  const ctx = getContext();
  $("nowTime").textContent = ctx.timeText;
  $("nowMeta").textContent = ctx.metaText;
  $("weekInput").value = ctx.week;
  const totalFree = CLASSROOMS.filter(r => !roomStatus(r, ctx).busy).length;
  $("freeCount").textContent = totalFree;
  $("freeLabel").textContent = `/${CLASSROOMS.length} 间空闲`;

  if (state.view === "map") renderMap(ctx);
  else if (state.view === "fav") renderFav(ctx);
  else renderList(ctx);
}

// ---------- 事件 ----------
// 支持 URL 参数，便于演示/分享指定画面：
// ?view=list|map|fav  初始视图
// ?demo=1&weekday=1&slot=1  演示模式（周几/第几大节）
// ?building=教学楼A&floor=1&select=A101  地图楼栋/楼层/选中教室
// ?fav=A101,A102  预设收藏
function applyParams() {
  const q = new URLSearchParams(location.search);
  if (q.get("demo") === "1") {
    state.mode = "demo";
    state.demoWeekday = +(q.get("weekday") || 1);
    state.demoSlot = +(q.get("slot") || 1);
    $("demoWeekday").value = state.demoWeekday;
    $("demoSlot").value = state.demoSlot;
    $("demoRow").classList.add("show");
    [...$("modeSeg").children].forEach(b => b.classList.toggle("on", b.dataset.mode === "demo"));
  }
  if (q.get("fav")) store.fav = q.get("fav").split(",");
  if (q.get("filter")) {
    q.get("filter").split(",").forEach(f => { if (f in state.filters) state.filters[f] = true; });
    document.querySelectorAll(".chip").forEach(c => c.classList.toggle("on", !!state.filters[c.dataset.f]));
  }
  if (q.get("expand")) q.get("expand").split(",").forEach(id => state.expanded.add(id));
  if (q.get("building")) state.mapBuilding = q.get("building");
  if (q.get("floor")) state.mapFloor = +q.get("floor");
  if (q.get("select")) { state.mapSelected = q.get("select"); state.expanded.add(q.get("select")); }
  const v = q.get("view");
  if (v && $("view-" + v)) {
    state.view = v;
    document.querySelectorAll(".tab").forEach(t => t.classList.toggle("on", t.dataset.view === v));
    document.querySelectorAll(".view").forEach(x => x.classList.remove("show"));
    $("view-" + v).classList.add("show");
  }
}

function init() {
  const buildings = [...new Set(CLASSROOMS.map(r => r.building))];
  $("buildingFilter").innerHTML =
    `<option value="">全部楼栋</option>` +
    buildings.map(b => `<option value="${b}">${b}</option>`).join("");
  $("buildingFilter").addEventListener("change", e => { state.building = e.target.value; render(); });

  // 实时 / 演示
  $("modeSeg").addEventListener("click", e => {
    const btn = e.target.closest("button"); if (!btn) return;
    state.mode = btn.dataset.mode;
    [...$("modeSeg").children].forEach(b => b.classList.toggle("on", b === btn));
    $("demoRow").classList.toggle("show", state.mode === "demo");
    render();
  });
  $("demoWeekday").addEventListener("change", e => { state.demoWeekday = +e.target.value; render(); });
  $("demoSlot").addEventListener("change", e => { state.demoSlot = +e.target.value; render(); });

  $("weekInput").addEventListener("change", e => {
    const auto = realWeek() - store.weekOffset;
    store.weekOffset = (+e.target.value || 1) - auto;
    render();
  });

  // 筛选 chips
  document.querySelectorAll(".chip").forEach(chip => {
    chip.addEventListener("click", () => {
      const f = chip.dataset.f;
      state.filters[f] = !state.filters[f];
      chip.classList.toggle("on", state.filters[f]);
      render();
    });
  });

  // 底部 Tab 切换
  document.querySelectorAll(".tab").forEach(tab => {
    tab.addEventListener("click", () => {
      state.view = tab.dataset.view;
      document.querySelectorAll(".tab").forEach(t => t.classList.toggle("on", t === tab));
      document.querySelectorAll(".view").forEach(v => v.classList.remove("show"));
      $("view-" + state.view).classList.add("show");
      render();
    });
  });

  // 全局委托：收藏星标 / 展开时间轴（列表、收藏、地图详情三处共用）
  document.body.addEventListener("click", e => {
    const star = e.target.closest("[data-star]");
    if (star) { toggleFav(star.dataset.star); render(); return; }
    const ex = e.target.closest("[data-expand]");
    if (ex) {
      const id = ex.dataset.expand;
      state.expanded.has(id) ? state.expanded.delete(id) : state.expanded.add(id);
      render();
    }
  });

  // 地图：楼栋 / 楼层 / 教室
  $("mapBuildings").addEventListener("click", e => {
    const p = e.target.closest("[data-b]");
    if (p) { state.mapBuilding = p.dataset.b; state.mapFloor = null; render(); }
  });
  $("mapFloors").addEventListener("click", e => {
    const p = e.target.closest("[data-fl]");
    if (p) { state.mapFloor = +p.dataset.fl; render(); }
  });
  $("mapCanvas").addEventListener("click", e => {
    const g = e.target.closest("[data-room]");
    if (g) {
      state.mapSelected = g.dataset.room;
      state.expanded.add(g.dataset.room); // 点选即展开时间轴
      render();
    }
  });

  applyParams();
  render();
  setInterval(() => { if (state.mode === "live") render(); }, 30000);
}

document.addEventListener("DOMContentLoaded", init);
