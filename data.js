// ===================== 全局配置 =====================
// 修改 semesterStart 为你学校「开学第一周的周一」，周次即可自动对齐
const CONFIG = {
  semesterStart: "2026-09-07",
  totalWeeks: 18,
  defaultWeeks: Array.from({ length: 18 }, (_, i) => i + 1) // 默认 1~18 周都有课
};

// ===================== 大节次时间模板 =====================
// 按你学校作息改这里即可，全站共用
const SLOTS = [
  { slot: 1, label: "第1-2节", start: "08:00", end: "09:40" },
  { slot: 2, label: "第3-4节", start: "10:00", end: "11:40" },
  { slot: 3, label: "第5-6节", start: "14:00", end: "15:40" },
  { slot: 4, label: "第7-8节", start: "16:00", end: "17:40" },
  { slot: 5, label: "第9-10节", start: "19:00", end: "20:40" }
];

// ===================== 规模参数（改这里即可调整） =====================
const BUILDINGS = [
  { name: "教学楼A", prefix: "A" },
  { name: "教学楼B", prefix: "B" }
];
const FLOORS = 5;          // 每栋楼 5 层
const ROOMS_PER_FLOOR = 10; // 每层 10 间教室

// 课程池（生成课表时随机取用，可自行增删）
const COURSE_POOL = [
  "高等数学", "大学英语", "大学物理", "线性代数", "概率论", "程序设计",
  "数据结构", "操作系统", "计算机网络", "数据库", "软件工程", "电路原理",
  "模拟电子", "数字逻辑", "信号与系统", "大学语文", "思政原理", "体育理论",
  "形势与政策", "人工智能", "编译原理", "离散数学", "微机原理", "信息检索"
];

// ===================== 固定种子伪随机 =====================
// 种子固定 => 每次打开页面，教室与课表都完全一致，不会变
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = mulberry32(20260907);
const pick = arr => arr[Math.floor(rand() * arr.length)];
// 加权随机（让晚上的课比白天少，更贴近真实）
function weightedPick(items, weights) {
  const total = weights.reduce((a, b) => a + b, 0);
  let r = rand() * total;
  for (let i = 0; i < items.length; i++) { r -= weights[i]; if (r <= 0) return items[i]; }
  return items[items.length - 1];
}

// ===================== 生成教室（A/B 各 5 层 × 10 间 = 100 间） =====================
const CAPACITIES = [40, 50, 60, 80, 90, 100, 120, 150];
const CLASSROOMS = [];
for (const b of BUILDINGS) {
  for (let f = 1; f <= FLOORS; f++) {
    for (let n = 1; n <= ROOMS_PER_FLOOR; n++) {
      CLASSROOMS.push({
        id: `${b.prefix}${f}${String(n).padStart(2, "0")}`, // 如 A101 / A510
        building: b.name,
        floor: f,
        capacity: pick(CAPACITIES),
        hasPower: rand() < 0.7,  // 约 70% 有插座
        hasAC: rand() < 0.78     // 约 78% 有空调
      });
    }
  }
}

// ===================== 生成课表 =====================
// 规则：
//  - 每间教室一周安排 6~10 门课，分散在周一~周五
//  - 同一间教室同一天同一节次只允许一门课（不撞课）
//  - 大节次 1~5 加权（晚上的第5大节课更少）
//  - 70% 的课占 1 个大节（2 小节），30% 连占 2 个大节（4 小节）
// weekday: 1=周一...5=周五；weeks 省略 = 默认 1~16 周都有
const SCHEDULE = [];
for (const room of CLASSROOMS) {
  const occupied = new Set(); // 记录 "周几-大节次" 是否已被占用，防止冲突
  const courseCount = 6 + Math.floor(rand() * 5); // 6~10 门
  for (let k = 0; k < courseCount; k++) {
    const weekday = 1 + Math.floor(rand() * 5);
    const slotStart = weightedPick([1, 2, 3, 4, 5], [2, 2, 2, 2, 1]);
    const len = rand() < 0.7 ? 1 : 2;
    const slotEnd = Math.min(5, slotStart + len - 1);

    // 冲突检测：这段时间任一节点被占就跳过这门课
    let conflict = false;
    for (let s = slotStart; s <= slotEnd; s++) if (occupied.has(weekday + "-" + s)) conflict = true;
    if (conflict) continue;

    for (let s = slotStart; s <= slotEnd; s++) occupied.add(weekday + "-" + s);
    SCHEDULE.push({ room: room.id, course: pick(COURSE_POOL), weekday, slotStart, slotEnd });
  }
}
