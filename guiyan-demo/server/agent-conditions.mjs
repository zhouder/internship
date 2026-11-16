import { shiftDay } from "./insights.mjs";

export const publicConditions = (c) => Object.fromEntries(Object.entries(c || {}).filter(([key]) => ["city", "date", "people", "budget", "budgetMode", "category", "sessionTime", "cheaper"].includes(key)));
export const validDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s || "") && !Number.isNaN(Date.parse(s)) && new Date(s).toISOString().slice(0, 10) === s;
const chineseNumber = (s) => {
  if (/^\d+$/.test(s)) return Number(s);
  const map = { 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10 };
  if (s === "十") return 10;
  if (s.includes("十")) { const [a, b] = s.split("十"); return (map[a] || 1) * 10 + (map[b] || 0); }
  return map[s] || 0;
};

export function parseConditions(prompt, previous = {}, today, cities = []) {
  const c = { ...previous };
  if (/不限城市|任何城市|全广西/.test(prompt)) delete c.city;
  else {
    const city = cities.find((name) => prompt.includes(name));
    if (city) c.city = city;
  }
  const explicit = prompt.match(/(20\d{2})[年\-/](\d{1,2})[月\-/](\d{1,2})日?/);
  if (explicit) c.date = `${explicit[1]}-${explicit[2].padStart(2, "0")}-${explicit[3].padStart(2, "0")}`;
  else if (/后天/.test(prompt)) c.date = shiftDay(today, 2);
  else if (/明天/.test(prompt)) c.date = shiftDay(today, 1);
  else if (/今天/.test(prompt)) c.date = today;
  else if (/周末|[周星期][一二三四五六日天]/.test(prompt)) {
    const weekday = new Date(today + "T00:00:00Z").getUTCDay();
    const match = prompt.match(/(?:周|星期)([一二三四五六日天])/);
    const target = match ? { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 日: 0, 天: 0 }[match[1]] : 6;
    let delta = (target - weekday + 7) % 7;
    if (/下周|下星期/.test(prompt)) delta = 7 - ((weekday + 6) % 7) + ((target + 6) % 7);
    c.date = shiftDay(today, delta);
  }
  if (/不限日期|先不选日期/.test(prompt)) delete c.date;
  const people = prompt.match(/([一二两三四五六七八九十\d]+)(?:个)?(?:人|位|张票)/) || prompt.match(/一家([一二三四五六七八九十\d]+)口/);
  if (people) c.people = chineseNumber(people[1]);
  const budget = prompt.match(/(?:总预算|预算|不超过|不超|最多|每人|人均|一共|总共)\s*(\d+(?:\.\d{1,2})?)\s*(?:元|块)?/) || prompt.match(/(\d+(?:\.\d{1,2})?)\s*(?:元|块)(?:以内|以下|左右)/);
  if (budget) {
    c.budget = Math.round(Number(budget[1]) * 100);
    c.budgetMode = /每人|人均/.test(prompt) ? "person" : /总预算|一共|总共|合计|总价/.test(prompt) ? "total" : "unknown";
  } else if (/总预算|总价|一共的|一共预算/.test(prompt) && c.budget) c.budgetMode = "total";
  else if (/每人|人均/.test(prompt) && c.budget) c.budgetMode = "person";
  if (/不限预算|预算不限|不限制预算/.test(prompt)) { delete c.budget; delete c.budgetMode; }
  const categories = [["venue", /场馆|场地|剧场租|租场/], ["equipment", /设备|灯光|音响|舞台机械/], ["heritage", /非遗|手作|织造|壮锦|陶艺/], ["tourism", /文旅|旅行|旅游|景区/], ["artist", /找艺人|找演员|艺人团队/], ["digital", /数字演出|云演播|VR演出/], ["show", /演出|音乐会|歌舞|话剧|戏剧|看戏/]];
  const category = categories.find(([, re]) => re.test(prompt));
  if (category) c.category = category[0];
  if (/不限分类|都可以|换个类型/.test(prompt)) delete c.category;
  const session = prompt.match(/14:00|19:30/);
  if (session) c.sessionTime = session[0];
  if (/便宜|低一点|价格低|低价/.test(prompt)) c.cheaper = true;
  if (/重新开始|清空条件/.test(prompt)) return {};
  return c;
}

export function validateConditions(input, cities, today) {
  const c = publicConditions(input);
  if (c.city && !cities.includes(c.city)) throw Object.assign(new Error("请选择本站已有的城市"), { status: 400 });
  if (c.date && (!validDate(c.date) || c.date < today || c.date > shiftDay(today, 365))) throw Object.assign(new Error("请选择未来一年内的有效日期"), { status: 400 });
  if (c.people != null && (!Number.isInteger(c.people) || c.people < 1 || c.people > 20)) throw Object.assign(new Error("人数请填写1至20人"), { status: 400 });
  if (c.budget != null && (!Number.isSafeInteger(c.budget) || c.budget < 0 || c.budget > 100000000)) throw Object.assign(new Error("预算金额无效"), { status: 400 });
  if (c.budgetMode && !["person", "total", "unknown"].includes(c.budgetMode)) throw Object.assign(new Error("预算口径无效"), { status: 400 });
  if (c.category && !["show", "heritage", "tourism", "venue", "equipment", "artist", "copyright", "creative", "digital", "service"].includes(c.category)) throw Object.assign(new Error("资源分类无效"), { status: 400 });
  if (c.sessionTime && !["14:00", "19:30", "全天"].includes(c.sessionTime)) throw Object.assign(new Error("演出场次无效"), { status: 400 });
  return c;
}
