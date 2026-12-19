#!/usr/bin/env node
// ============================================================
// 主通道：生成 App 数据 docs/data.json（由 GitHub Actions 每天定时运行）
// 抓取 -> 摘要 -> 写入 data.json -> 由 workflow 提交，GitHub Pages 自动更新
// 用法：node generate.mjs
// ============================================================

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { SECTIONS, collectSection, llmSummarize, shanghaiDate } from "./lib.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(here, "docs", "data.json");

async function main() {
  console.log(`== 生成 App 数据 ${shanghaiDate()} ==`);
  const sections = [];
  for (const section of SECTIONS) {
    console.log(`[板块] ${section.name}：抓取中…`);
    const picked = await collectSection(section);
    console.log(`  去重筛选后 ${picked.length} 条`);
    const summarized = await llmSummarize(picked, section);
    if (summarized.length > 0) {
      sections.push({ name: section.name, num: section.num, short: section.short || section.name.slice(0, 4), items: summarized });
    } else {
      console.log(`  [提示] ${section.name} 今日无有效内容，跳过该板块`);
    }
  }

  const total = sections.reduce((n, s) => n + s.items.length, 0);
  if (total === 0) {
    // 全部数据源失败时不覆盖旧数据，让 App 继续显示上一次的内容
    if (fs.existsSync(OUT)) {
      console.log("今日抓取结果为空，保留旧 data.json，App 继续显示上次内容");
      return;
    }
    throw new Error("今日抓取结果为空且无历史数据");
  }

  const data = {
    generatedAt: new Date().toISOString(),
    date: shanghaiDate(),
    total,
    sections,
  };
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify(data, null, 2) + "\n", "utf8");
  console.log(`已生成 ${OUT}（${total} 条，${sections.map((s) => `${s.name} ${s.items.length} 条`).join(" / ")}）`);
}

main().catch((e) => {
  console.error(`运行失败：${e.message}`);
  process.exit(1);
});
