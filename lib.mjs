// ============================================================
// 共享库：数据源抓取 / 去重打分 / LLM 摘要
// 被 main.mjs（邮件通道，已搁置）和 generate.mjs（App 数据）共用
// ============================================================

export const MAX_ITEMS = Math.min(Number(process.env.MAX_ITEMS || 10), 20); // 每板块条数：默认 10，硬上限 20
export const UA = "ai-digest/1.0 (personal daily digest)";
const FETCH_TIMEOUT = 20000;

const AI_KEYWORDS = [
  "ai", "aigc", "llm", "gpt", "claude", "gemini", "agent", "rag",
  "diffusion", "transformer", "embedding", "mcp", "vision-language",
  "multimodal", "多模态", "人工智能", "大模型", "大語言", "机器学习",
  "深度学习", "神经网络", "智能体", "文生图", "文生视频", "语音识别",
];

// 板块注册表：以后再加板块，在 SECTIONS 加一项即可（fetchRSS 可直接复用）。
// mode: "quotes" = LLM 从新闻中筛选「人物言论」类条目并允许丢弃不相关项
export const SECTIONS = [
  {
    name: "AI 资讯",
    num: "一",
    short: "AI", // 导航栏短名
    aiFilter: true, // 只在 AI 板块做关键词过滤
    fetchers: [fetchTrending, fetchNewRepos, fetchWeekly],
  },
  {
    name: "AI 大佬言论",
    num: "二",
    short: "大佬言论",
    mode: "quotes",
    fetchers: [
      () => fetchRSS("https://techcrunch.com/category/artificial-intelligence/feed/", "TechCrunch AI", { maxAgeHours: 96, cap: 12 }),
      () => fetchRSS("https://www.theverge.com/rss/ai-artificial-intelligence/index.xml", "The Verge AI", { maxAgeHours: 96, cap: 10 }),
      () => fetchRSS("https://arstechnica.com/ai/feed/", "Ars Technica AI", { maxAgeHours: 96, cap: 12 }),
    ],
  },
  {
    name: "全球游戏资讯",
    num: "三",
    short: "游戏",
    fetchers: [
      () => fetchRSS("https://www.eurogamer.net/feed", "Eurogamer", { maxAgeHours: 36, cap: 12 }),
      () => fetchRSS("https://www.gcores.com/rss", "机核", { maxAgeHours: 96, cap: 10 }),
    ],
  },
  {
    name: "海外政治格局",
    num: "四",
    short: "时政",
    mode: "world",
    fetchers: [
      () => fetchRSS("https://feeds.bbci.co.uk/news/world/rss.xml", "BBC 世界", { maxAgeHours: 36, cap: 12 }),
      () => fetchRSS("https://www.theguardian.com/world/rss", "卫报世界", { maxAgeHours: 36, cap: 12 }),
    ],
  },
];

// ---------- 工具 ----------

const decodeEntities = (s) =>
  String(s || "")
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, " ")
    .trim();

export const escapeHtml = (s) =>
  String(s || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

async function get(url, extraHeaders = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT);
  try {
    const headers = { "User-Agent": UA, ...extraHeaders };
    // GitHub Actions 运行时自动提供 GITHUB_TOKEN；本地可在环境变量里自行配置（可选）
    const ghToken = process.env.GITHUB_TOKEN || process.env.GH_TOKEN;
    if (ghToken && url.includes("api.github.com")) {
      headers.Authorization = `Bearer ${ghToken}`;
    }
    const r = await fetch(url, { headers, signal: ctrl.signal });
    return r;
  } finally {
    clearTimeout(timer);
  }
}

const isAI = (item) => {
  const text = `${item.title} ${item.desc}`.toLowerCase();
  return AI_KEYWORDS.some((k) => text.includes(k));
};

export const shanghaiDate = () =>
  new Intl.DateTimeFormat("zh-CN", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "long",
    day: "numeric",
    weekday: "long",
  }).format(new Date());

export const shanghaiDateShort = () =>
  new Intl.DateTimeFormat("zh-CN", {
    timeZone: "Asia/Shanghai",
    month: "long",
    day: "numeric",
  }).format(new Date());

// ---------- 数据源 ----------

// 1) GitHub Trending（当日）：解析热榜页，取仓库名 / 描述 / 当日新增 star
async function fetchTrending() {
  const r = await get("https://github.com/trending?since=daily");
  if (!r.ok) throw new Error(`trending HTTP ${r.status}`);
  const html = await r.text();
  const articles = html.split("<article").slice(1);
  return articles
    .map((block, i) => {
      // 仓库链接在 <h2> 内的 <a href="/owner/repo">（h2 内可能带很长的 data-hydro-click 属性，
      // 因此先锁定 h2 元素再取其中的第一个 href，而非按字符距离猜测）
      const h2 = block.match(/<h2[^>]*>([\s\S]*?)<\/h2>/);
      const repo = h2 && h2[1].match(/href="\/([^"]+)"/);
      const desc = block.match(/<p class="col-9[^"]*"[^>]*>([\s\S]*?)<\/p>/);
      const starsToday = block.match(/([\d,]+)\s+stars today/);
      if (!repo) return null;
      const name = repo[1].replace(/\s+/g, "");
      return {
        title: name,
        url: `https://github.com/${name}`,
        desc: decodeEntities(desc?.[1] || ""),
        source: "GitHub Trending",
        meta: starsToday ? `${starsToday[1]} stars today` : "",
        score: (starsToday ? parseInt(starsToday[1].replace(/,/g, ""), 10) : 0) + (100 - i * 2),
      };
    })
    .filter(Boolean);
}

// 2) GitHub 新星仓库：近 7 天创建、AI 相关 topic、按 star 排序
async function fetchNewRepos() {
  const since = new Date(Date.now() - 7 * 864e5).toISOString().slice(0, 10);
  const topics = ["artificial-intelligence", "llm"];
  const all = await Promise.all(
    topics.map(async (topic) => {
      const q = encodeURIComponent(`topic:${topic} created:>${since}`);
      try {
        const r = await get(
          `https://api.github.com/search/repositories?q=${q}&sort=stars&order=desc&per_page=10`,
          { Accept: "application/vnd.github+json" }
        );
        if (!r.ok) {
          console.log(`  [警告] 新星仓库搜索 HTTP ${r.status}（topic:${topic}）`);
          return [];
        }
        const data = await r.json();
        return (data.items || []).map((repo) => ({
          title: repo.full_name,
          url: repo.html_url,
          desc: repo.description || "",
          source: "GitHub 新星",
          meta: `${repo.stargazers_count}★（7 日内新建）`,
          score: Math.min(repo.stargazers_count, 2000),
        }));
      } catch {
        return [];
      }
    })
  );
  return all.flat();
}

// 3) 科技爱好者周刊（ruanyf/weekly）：最新一期中 AI 相关条目（每周更新，质量高）
async function fetchWeekly() {
  try {
    const r = await get(
      "https://api.github.com/repos/ruanyf/weekly/issues?state=open&per_page=1",
      { Accept: "application/vnd.github+json" }
    );
    if (!r.ok) {
      console.log(`  [警告] 周刊接口 HTTP ${r.status}（未配置 GITHUB_TOKEN 时本机 IP 可能被限流，云端运行不受影响）`);
      return [];
    }
    const issues = await r.json();
    const issue = issues && issues[0];
    if (!issue) return [];
    const lines = String(issue.body || "").split("\n");
    const items = [];
    for (const line of lines) {
      const m = line.match(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/);
      if (!m) continue;
      const text = `${m[1]} ${line}`.toLowerCase();
      if (!AI_KEYWORDS.some((k) => text.includes(k))) continue;
      items.push({
        title: decodeEntities(m[1]),
        url: m[2],
        desc: decodeEntities(line.replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")).slice(0, 120),
        source: "科技爱好者周刊",
        meta: issue.title || "",
        score: 600, // 人工精选，稳定加分
      });
    }
    return items;
  } catch {
    return [];
  }
}

// ---------- 通用 RSS/Atom 抓取 ----------
// 适用于任何标准 RSS 2.0 / Atom 源；按发布时间过滤（maxAgeHours）并取最新 cap 条
async function fetchRSS(url, source, opts = {}) {
  const { maxAgeHours = 36, cap = 12 } = opts;
  try {
    const r = await get(url);
    if (!r.ok) {
      console.log(`  [警告] RSS ${source} HTTP ${r.status}`);
      return [];
    }
    const xml = await r.text();
    const clean = (s) => decodeEntities(String(s || "").replace(/<!\[CDATA\[|\]\]>/g, ""));
    const out = [];
    const blocks = xml.match(/<(?:item|entry)\b[\s\S]*?<\/(?:item|entry)>/g) || [];
    for (const b of blocks) {
      const title = clean(b.match(/<title[^>]*>([\s\S]*?)<\/title>/)?.[1]);
      const link =
        b.match(/<link[^>]*href="([^"]+)"/)?.[1] ||
        clean(b.match(/<link[^>]*>([\s\S]*?)<\/link>/)?.[1]);
      const dateStr =
        b.match(/<pubDate[^>]*>([\s\S]*?)<\/pubDate>/)?.[1] ||
        b.match(/<(?:updated|published)[^>]*>([\s\S]*?)<\/(?:updated|published)>/)?.[1] ||
        "";
      const desc = clean(
        b.match(/<description[^>]*>([\s\S]*?)<\/description>/)?.[1] ||
          b.match(/<summary[^>]*>([\s\S]*?)<\/summary>/)?.[1] ||
          ""
      );
      if (!title || !link || !/^https?:\/\//.test(link)) continue;
      const ts = dateStr ? Date.parse(dateStr) : NaN;
      const ageH = Number.isNaN(ts) ? 9999 : (Date.now() - ts) / 36e5;
      if (ageH > maxAgeHours) continue;
      out.push({
        title: title.slice(0, 120),
        url: link,
        desc: desc.slice(0, 300),
        source,
        meta: Number.isNaN(ts) ? "" : ageH < 1 ? "1 小时内" : ageH < 48 ? `${Math.round(ageH)} 小时前` : `${Math.round(ageH / 24)} 天前`,
        score: Math.max(1, Math.round(600 - ageH * 10)),
      });
    }
    return out.sort((a, b) => b.score - a.score).slice(0, cap);
  } catch (e) {
    console.log(`  [警告] RSS ${source} 失败: ${e.message}`);
    return [];
  }
}

// ---------- 汇总：去重 + 打分 + 截取 ----------

export async function collectSection(section) {
  const seen = new Set();
  const merged = [];
  const results = await Promise.all(
    section.fetchers.map((f) =>
      f().catch((e) => {
        console.log(`  [警告] 数据源 ${f.name} 失败: ${e.message}`);
        return [];
      })
    )
  );
  for (const items of results) {
    for (const it of items) {
      const key = it.url.replace(/\/+$/, "").toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      merged.push(it);
    }
  }
  const pool = section.aiFilter ? merged.filter(isAI) : merged;
  const ranked = pool.slice().sort((a, b) => b.score - a.score);
  // 没有足够条目时宁缺毋滥，不拿无关内容凑数
  return ranked.slice(0, MAX_ITEMS);
}

// ---------- LLM 一句话中文摘要（OpenAI 兼容接口） ----------

export async function llmSummarize(items, section = {}) {
  const key = process.env.LLM_API_KEY;
  const base = (process.env.LLM_BASE_URL || "https://api.deepseek.com/v1").replace(/\/+$/, "");
  const model = process.env.LLM_MODEL || "deepseek-chat";
  const mode = section.mode || "default";
  const isQuotes = mode === "quotes";
  const isFilter = mode === "quotes" || mode === "world"; // 允许 LLM 丢弃不相关条目的板块
  // 需要筛选的板块没有 LLM 就无法保证相关性，宁缺毋滥返回空
  const fallback = () =>
    isFilter ? [] : items.map((it) => ({ ...it, titleZh: it.title, summary: it.desc || "（无描述）" }));
  if (!key) {
    console.log("  [提示] 未配置 LLM_API_KEY，摘要降级为原始描述");
    return fallback();
  }
  const system = isQuotes
    ? '你是科技资讯编辑，读者是不懂英文的普通中文用户。逐条判断输入的新闻是否属于「AI 行业重要人物的言论/观点/惊人表态」（例如奥特曼、马斯克、黄仁勋、Karpathy、LeCun、Hassabis、Pichai、纳德拉等人物说了什么、预测了什么、批评了什么）。属于的输出 {"t":"人名（身份）+ 观点核心（≤20字）","s":"他具体说了什么、背景和为什么受关注（≤40字）"}；不属于的输出 null。只输出 JSON 数组，与输入条目顺序一致，不要输出任何其他文字。'
    : mode === "world"
      ? '你是时政编辑，读者是不懂英文的普通中文用户。逐条判断输入的新闻是否属于「海外政治格局」：各国政府与选举、外交与大国关系、战争与冲突、国际组织、地缘经济博弈、重大国际事件等。属于的输出 {"t":"≤20字中文标题","s":"≤40字中文摘要（发生了什么、为什么重要）"}；纯娱乐、体育、天气、社会趣闻等不属于的输出 null。只输出 JSON 数组，与输入条目顺序一致，不要输出任何其他文字。'
      : '你是科技资讯编辑，读者是不懂英文的普通中文用户。为每条资讯输出：t = 不超过 20 字的中文标题，概括它发生了什么，产品/游戏/媒体名可保留英文名（如 "freefall：语音操作电脑的开源助手"、"塞尔达新作官宣"）；s = 不超过 40 字的中文摘要，说明关键内容和为什么值得关注。只输出 JSON 数组（与输入条目顺序一致），每项形如 {"t":"标题","s":"摘要"}，不要输出任何其他文字。';
  const list = items
    .map((it, i) => `${i + 1}. ${it.title}：${it.desc || "（无描述）"}`)
    .join("\n");
  try {
    const r = await fetch(`${base}/chat/completions`, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model,
        temperature: 0.3,
        messages: [
          { role: "system", content: system },
          { role: "user", content: list },
        ],
      }),
    });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const data = await r.json();
    const text = (data.choices?.[0]?.message?.content || "").replace(/```json|```/g, "").trim();
    const arr = JSON.parse(text);
    return items
      .map((it, i) => {
        const v = arr[i];
        if (v == null) return isFilter ? null : { ...it, titleZh: it.title, summary: it.desc || "（无描述）" };
        const obj = typeof v === "string" ? { s: v } : v;
        return {
          ...it,
          titleZh: obj.t || it.title, // 中文标题（失败时回退原名）
          summary: obj.s || it.desc || "（无描述）",
        };
      })
      .filter(Boolean);
  } catch (e) {
    console.log(`  [警告] LLM 摘要失败（${e.message}），降级为原始描述`);
    return fallback();
  }
}
