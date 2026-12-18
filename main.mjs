#!/usr/bin/env node
// ============================================================
// 邮件通道（已搁置，保留备用）：抓取 -> 摘要 -> HTML 邮件 -> SMTP 发送
// 用法：
//   node main.mjs                      # 完整流程（需 SMTP/LLM 环境变量，见 README）
//   node main.mjs --preview out.html   # 只抓取+渲染，不发邮件
// 主通道是 App（GitHub Pages），见 generate.mjs 与 docs/
// ============================================================

import fs from "node:fs";
import path from "node:path";
import { SECTIONS, collectSection, llmSummarize, escapeHtml, shanghaiDate, shanghaiDateShort } from "./lib.mjs";

// ---------- 渲染邮件 HTML ----------

function renderItem(it) {
  const meta = it.meta ? ` · ${escapeHtml(it.source)} · ${escapeHtml(it.meta)}` : ` · ${escapeHtml(it.source)}`;
  return `      <div style="margin:18px 0;">
        <div style="font-size:14px;line-height:1.6;">
          <a href="${escapeHtml(it.url)}" style="color:#26241f;font-weight:600;text-decoration:underline;text-decoration-color:#9e3128;">${escapeHtml(it.title)}</a>
          <span style="font-size:11px;color:#6e6a61;">${meta}</span>
        </div>
        <div style="font-size:13px;color:#6e6a61;line-height:1.75;margin-top:3px;">${escapeHtml(it.summary)}</div>
      </div>`;
}

function renderSection(section, items) {
  return `        <div style="font-size:15px;font-weight:700;color:#26241f;letter-spacing:2px;margin:22px 0 2px;">
          <span style="color:#9e3128;margin-right:10px;">${escapeHtml(section.num)}</span>${escapeHtml(section.name)}
        </div>
        <div style="border-top:1px solid #dad8cf;margin:10px 0 4px;"></div>
${items.map(renderItem).join("\n")}`;
}

function renderEmail(sections) {
  const date = shanghaiDate();
  const total = sections.reduce((n, s) => n + s.items.length, 0);
  return `<!DOCTYPE html>
<html lang="zh-CN">
<body style="margin:0;padding:24px 12px;background:#f7f6f2;font-family:-apple-system,'PingFang SC','Microsoft YaHei','Segoe UI',sans-serif;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
    <tr><td align="center">
      <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="max-width:640px;width:100%;background:#ffffff;border:1px solid #dad8cf;">
        <tr><td style="height:3px;background:#9e3128;font-size:0;line-height:0;">&nbsp;</td></tr>
        <tr><td style="padding:26px 32px 6px;">
          <div style="font-size:20px;font-weight:700;color:#26241f;">AI 日报</div>
          <div style="font-size:12px;color:#6e6a61;margin-top:4px;">${escapeHtml(date)} · ${total} 条精选</div>
        </td></tr>
        <tr><td style="padding:0 32px;">
${sections.map((s) => renderSection(s, s.items)).join("\n")}
        </td></tr>
        <tr><td style="padding:18px 32px 26px;">
          <div style="border-top:1px solid #dad8cf;padding-top:14px;font-size:11px;color:#6e6a61;line-height:1.7;">
            由你的 AI 总管家整理 · 来源：GitHub Trending / GitHub 新星 / 科技爱好者周刊<br>
            回复本邮件可直接向总管家提需求（加板块、调条数、换来源）
          </div>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;
}

// ---------- 发送 ----------

async function sendEmail(subject, html) {
  const host = process.env.SMTP_HOST;
  const port = Number(process.env.SMTP_PORT || 465);
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;
  const to = process.env.TO_EMAIL;
  for (const [k, v] of Object.entries({ SMTP_HOST: host, SMTP_USER: user, SMTP_PASS: pass, TO_EMAIL: to })) {
    if (!v) throw new Error(`缺少环境变量 ${k}（配置方法见 README）`);
  }
  const nodemailer = (await import("nodemailer")).default;
  const transporter = nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    auth: { user, pass },
  });
  const info = await transporter.sendMail({
    from: `"AI 日报" <${user}>`,
    to,
    subject,
    html,
  });
  console.log(`邮件已发送：${info.messageId} -> ${to}`);
}

// ---------- 主流程 ----------

async function main() {
  const args = process.argv.slice(2);
  const previewIdx = args.indexOf("--preview");
  const previewFile = previewIdx >= 0 ? args[previewIdx + 1] || "preview.html" : null;

  console.log(`== AI 日报（邮件通道）${shanghaiDate()} ==`);
  const sections = [];
  for (const section of SECTIONS) {
    console.log(`[板块] ${section.name}：抓取中…`);
    const picked = await collectSection(section);
    console.log(`  去重后 AI 相关 ${picked.length} 条，取前 ${Math.min(picked.length, 10)} 条`);
    const summarized = await llmSummarize(picked);
    sections.push({ ...section, items: summarized });
  }

  const total = sections.reduce((n, s) => n + s.items.length, 0);
  if (total === 0) {
    console.log("今日没有抓到任何条目，跳过发送（避免发空邮件）");
    return;
  }

  const html = renderEmail(sections);
  const subject = `AI 日报 · ${shanghaiDateShort()} · ${total} 条精选`;

  if (previewFile) {
    fs.writeFileSync(path.resolve(previewFile), html, "utf8");
    console.log(`预览已生成：${path.resolve(previewFile)}（${total} 条）`);
    return;
  }
  await sendEmail(subject, html);
}

main().catch((e) => {
  console.error(`运行失败：${e.message}`);
  process.exit(1);
});
