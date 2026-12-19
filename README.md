# AI 日报 · 手机 App（PWA）

每天早上 8 点（北京时间）自动从 GitHub 抓取当日 AI 资讯，大模型写一句话中文摘要，发布到你的专属网页 App。手机上**添加到主屏幕**后就像原生 App：有图标、全屏打开、离线可看。

- **主通道**：GitHub Actions 定时抓取 → `docs/data.json` → GitHub Pages 上的 PWA 自动更新
- **备用通道**：邮件推送（已搁置，代码保留，见文末「恢复邮件通道」）

## 信息来源（当前）

| 板块 | 来源 | 说明 |
|---|---|---|
| 一 · AI 资讯 | GitHub Trending / GitHub 新星 / 科技爱好者周刊 | 当日热榜与 7 日内爆款项目 |
| 二 · AI 大佬言论 | TechCrunch AI / The Verge AI / Ars Technica AI | AI 从当日新闻中筛选人物言论类条目 |
| 三 · 全球游戏资讯 | Eurogamer / 机核 | 当日全球游戏新闻 |
| 四 · 海外政治格局 | BBC 世界 / 卫报世界 | AI 筛选国际政治类，滤掉娱乐社会新闻 |

每个板块默认 **10 条**（硬上限 20，改环境变量 `MAX_ITEMS` 可调）。每条资讯带中文标题、中文摘要和「B站搜讲解视频」按钮。

**加新板块**：对总管家说需求即可。代码层面 = 在 `lib.mjs` 的 `SECTIONS` 加一项（内置 `fetchRSS()` 可直接订阅任意 RSS 源）。

## 一次性配置（约 10 分钟）

### 第 1 步：建仓库（需要 GitHub 账号）

1. 注册/登录 [GitHub](https://github.com)
2. 新建仓库（比如叫 `ai-digest`）。**注意：免费账号的 GitHub Pages 只支持 Public 仓库**
   ——仓库里没有任何密钥（密钥放在 Actions Secrets，不会泄露），公开的只是抓取脚本和每日资讯数据；
   代价是：知道你 GitHub 用户名的人可以看到这份日报页面（内容只是公开资讯，一般无所谓）。
   想完全私密需要 GitHub Pro（$4/月）或改用其他方案，找总管家商量。
3. 把本目录所有文件推上去（对总管家说「帮我部署 ai-digest」即可代劳）

### 第 2 步：开启 Pages

仓库页面 → **Settings → Pages** → Source 选 **Deploy from a branch** → 分支 `main`、目录 `/docs` → Save。
等一两分钟，得到地址：`https://<你的用户名>.github.io/<仓库名>/`

### 第 3 步：配置大模型 API（生成一句话摘要，可选但推荐）

任选一家 OpenAI 兼容服务（每天 10 条摘要约几分钱）：

| 服务 | LLM_BASE_URL | 推荐 LLM_MODEL |
|---|---|---|
| DeepSeek | https://api.deepseek.com/v1 | deepseek-chat |
| 智谱 AI | https://open.bigmodel.cn/api/paas/v4 | glm-4-flash |
| OpenAI | https://api.openai.com/v1 | gpt-4o-mini |

仓库 → **Settings → Secrets and variables → Actions → New repository secret**，添加：

| Secret 名 | 值 |
|---|---|
| LLM_BASE_URL | 见上表 |
| LLM_API_KEY | 你的 API Key |
| LLM_MODEL | 见上表 |

不配置也能用：摘要自动降级为项目原始描述。

### 第 4 步：测试并安装到手机

1. 仓库 → **Actions** → 选 `publish-digest` → **Run workflow** 手动跑一次（绿色勾 = 成功）
2. iPhone 用 **Safari** 打开第 2 步的地址 → 分享按钮 → **「添加到主屏幕」** → 桌面出现红色印章图标
3. 点开即用：全屏运行、打开自动刷新、离线看缓存、右上角可手动刷新

以后每天北京时间 8 点自动更新（Actions 定时可能有几分钟延迟，属正常）。

## 日常使用

- **点开 App 就是今天的资讯**；没网时显示上次缓存（标注「离线缓存」）
- 内容没更新时去仓库 **Actions** 页看运行日志
- 想加板块（世界局势 / 游戏 / …）、调条数、换来源：直接对总管家说

## 目录结构

```
ai-digest/
├── lib.mjs                  # 共享库：抓取 / 去重打分 / LLM 摘要
├── generate.mjs             # 主通道：生成 docs/data.json（Actions 每日运行）
├── main.mjs                 # 邮件通道（已搁置）
├── scripts/make-icons.mjs   # 生成 App 图标（已运行过，无需再跑）
├── docs/                    # GitHub Pages 根目录
│   ├── index.html           # App 页面
│   ├── manifest.webmanifest # PWA 清单
│   ├── sw.js                # Service Worker（离线缓存）
│   ├── data.json            # 每日数据（Actions 自动提交）
│   └── icons/               # 图标
└── .github/workflows/
    ├── publish-digest.yml   # 每日抓取+发布（主）
    └── daily-digest.yml     # 邮件（已搁置，仅手动）
```

## 恢复邮件通道（想再要邮件时）

1. 仓库 Secrets 里配置 `SMTP_HOST` / `SMTP_PORT` / `SMTP_USER` / `SMTP_PASS` / `TO_EMAIL`（QQ/163/Gmail 授权码获取方法问总管家）
2. 编辑 `.github/workflows/daily-digest.yml`，把 `schedule` 的两行取消注释
3. 本地 `npm install` 后 Actions 无需额外配置（nodemailer 只在邮件通道用到）

## 已知限制

- 仓库为 Public（免费版 Pages 的要求）：日报页面知道你用户名的人可访问，内容仅公开资讯
- Actions 定时任务高峰期可能延迟几分钟到半小时
- 数据源全部失败时，App 保留显示上一次的内容（不会变成空白）
