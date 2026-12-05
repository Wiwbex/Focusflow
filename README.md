# FocusFlow

FocusFlow 是一款本地优先的个人番茄钟与学习规划应用。它把番茄计时、学习任务、日历日程和数据统计整合在一个界面里，采用 Windows 11 Fluent 风格，支持浅色 / 深色主题与全屏专注模式。

**无需账号、无需 API Key、无需后端服务器，所有数据只保存在当前浏览器本地，断网后依然可以完整使用。**

## 核心特性

- **番茄钟**：专注 / 短休息 / 长休息三阶段，开始、暂停、继续、重置、跳过，圆形动态进度环，每完成 4 个专注轮次自动进入长休息。
- **绝对时间戳计时**：剩余时间由 `endAt - Date.now()` 计算，不依赖 `setInterval` 累加秒数；切换标签页、浏览器休眠或刷新页面都不会造成计时偏差。
- **刷新恢复**：计时状态、当前阶段、轮次、关联任务与设置都持久化，刷新后自动继续。
- **任务管理**：新增、编辑、删除（二次确认）、优先级、预计番茄数、截止日期、完成状态、实际专注时长与番茄进度。任务与日历已合并：点击日历中的任意一天，右侧面板只显示当天的任务，也可以把未安排日期的任务一键安排到选中日；首页「接下来要做」同样只列当天任务，其他日期到日历查看。
- **番茄关联任务**：开始专注时锁定这一轮的归属任务，中途切换「关联任务」只影响下一轮，已经过去的分钟不会被搬走；完成一个专注番茄后自动累加对应任务的番茄数与专注分钟；首页的 ↺ 重置会先确认，再把当前任务的番茄进度清零并从第 1 个番茄重新开始，专注历史仍保留。
- **日历**：月 / 周 / 日三种视图，月视图只显示当月日期（不再混入上月 / 下月的日期），点击日期查看当天的任务与日程；创建、编辑、删除日程，支持开始 / 结束时间、备注与关联学习任务，展示每日计划与完成状态。
- **数据统计**：今日 / 本周 / 本月专注时长、完成番茄数、可按月切换的每日专注趋势、今日任务完成率、连续专注天数。「今日」数据按自然日统计，跨天后自动归零，任务与历史记录本身保留。
- **本地通知与提示音**：桌面通知（需用户授权），阶段结束提示音可用内置 Web Audio 合成音，也可从电脑导入自己的音频文件（mp3 / wav / m4a 等，存于 IndexedDB，不上传）。
- **数据管理**：JSON 完整备份 / 恢复、全部数据清除（二次确认）。
- **PWA 离线**：生产构建注册 Service Worker，预缓存应用外壳与同源静态资源，断网后仍可重新打开。

## 技术栈

| 层次 | 选型 |
| --- | --- |
| 框架 | React 18 + TypeScript 5 |
| 构建 | Vite 5 |
| 样式 | 原生现代 CSS（Fluent 风格变量、圆角、阴影、动画） |
| 持久化 | IndexedDB（核心数据）+ localStorage（轻量设置与降级兜底） |
| 图表 | 纯本地 CSS 绘制，不引入云端统计服务 |
| 通知 | 浏览器 Notification API |
| 提示音 | Web Audio API 本地合成，或用户导入的本地音频文件 |
| 离线 | 构建期生成的 Service Worker（`scripts/sw-template.js`） |
| 测试 | playwright-core 驱动本机 Edge / Chrome 的端到端测试 |

## 快速开始

环境要求：

- Node.js 20 或更高版本
- npm（随 Node.js 一并安装）
- 运行端到端测试需要本机安装 Microsoft Edge 或 Google Chrome

```sh
npm install
npm run dev
```

打开 Vite 输出的地址（默认 `http://localhost:5173/`）。`localhost` 在现代浏览器中视为安全上下文，因此通知、Service Worker 等能力在本地开发时也可正常测试。

生产构建：

```sh
npm run build      # 类型检查 + 构建，产物输出到 dist/
npm run preview    # 本地预览生产构建
```

部署时把 `dist/` 目录作为静态站点托管即可，支持任意静态文件服务器或 GitHub Pages 等平台。**必须通过 HTTP(S) 访问**（不要直接双击 `dist/index.html`），否则 Service Worker 与通知不可用。

## 在线部署（GitHub Pages）

仓库已内置 `.github/workflows/deploy-pages.yml`：每次推送到 `main`（或手动触发 workflow）时，GitHub Actions 会安装依赖、以子路径基址构建，并发布 `dist/` 到 GitHub Pages。

- 预期在线地址：<https://Wiwbex.github.io/Focusflow/>
- 首次部署需要在仓库 **Settings → Pages → Build and deployment → Source** 选择 **GitHub Actions**（工作流也尝试自动启用）
- 部署在 `https://<用户名>.github.io/<仓库名>/` 这类子路径时，构建会自动使用 `/<仓库名>/` 作为基址；其他子路径托管可通过环境变量 `VITE_BASE` 指定
- 托管到域名根路径（如 Netlify / Vercel / 自有服务器）时无需设置，默认 `VITE_BASE=/`

说明：部署上线只是让任何人可以打开应用，**数据仍然只保存在每个访问者自己的浏览器里**，不同用户之间不会共享数据。

## 测试

```sh
npm test       # 等价于 npm run test:e2e
```

执行流程：先 `npm run build`，再启动 `vite preview`（127.0.0.1:4173），用本机 Edge / Chrome 无头运行 `tests/e2e.mjs` 中的 14 组端到端用例：

1. 首次加载无控制台 / 页面错误，无失败请求，IndexedDB 与 localStorage 职责正确
2. 开始、刷新恢复、暂停、继续、重置与跳过
3. 自然完成计时、写入专注记录、四轮后进入长休息
4. 任务新增、编辑、关联番茄、完成与确认删除
5. 专注归属在计时中不会被切换任务搬走
6. 日历（仅月视图）与日程完整 CRUD
7. JSON 备份与恢复，CSV / ICS 入口确认已移除
8. 主题持久化、专注模式与移动端布局
9. 生产构建首次访问后断网重载
10. 跨天后「今日」数据自动归零：昨天的完成番茄 / 完成任务 / 轮次不计入今天，统计页完成率回到今日口径
11. 日历按天查看任务：点选日期只显示当天任务、新任务默认落在选中日、未排期任务可安排到选中日，日历角标只统计当天未完成任务
12. 统计页按月查看每日专注：只保留一张日专注图，可前后翻月并显示该月每一天的专注分钟
13. 重置清除当前任务的番茄进度：确认后任务进度与轮次清零，专注历史仍保留
14. 逾期任务不能关联为当前专注任务：点击「设为当前专注任务」提示「不能关联已逾期任务」，计时器不被写入；任务完成状态不可手动修改

测试过程会把界面截图写入 `.shots/`，把失败产物写入 `test-results/`，两者均已在 `.gitignore` 中排除。

## 项目结构

```
.
├─ index.html                  # HTML 入口、主题初始化与 PWA 元信息
├─ vite.config.ts              # Vite 配置 + 构建期生成 dist/sw.js
├─ public/
│  ├─ favicon.svg              # 站点图标
│  ├─ manifest.webmanifest     # PWA 清单
│  └─ icons/                   # 192 / 512 / apple-touch 图标
├─ .github/workflows/
│  └─ deploy-pages.yml         # 推送 main 后自动构建并部署 GitHub Pages
├─ scripts/
│  ├─ sw-template.js           # Service Worker 模板（注入构建产物清单）
│  └─ generate-icons.mjs       # 生成标准尺寸 PNG 图标
├─ src/
│  ├─ App.tsx                  # 应用外壳、页面路由与全局 Provider
│  ├─ main.tsx                 # 入口、ErrorBoundary、SW 注册（仅生产）
│  ├─ types.ts                 # 数据模型与默认值
│  ├─ style.css                # 设计令牌、主题与全部组件样式
│  ├─ store/AppStore.tsx       # 全局状态、持久化调度与业务动作
│  ├─ hooks/
│  │  ├─ TimerProvider.tsx     # 计时器状态机与自然完成结算
│  │  └─ useTheme.ts           # 主题解析与持久化
│  ├─ pages/                   # Home / Calendar / Stats / Settings
│  ├─ components/              # Sidebar、Topbar、对话框、通用 UI、确认框
│  └─ lib/
│     ├─ storage.ts            # IndexedDB 读写、数据校验归一化、降级逻辑
│     ├─ timer.ts              # 阶段切换、格式化等计时纯函数
│     ├─ download.ts           # 本地文件下载（仅 JSON 备份使用）
│     ├─ sound.ts / notify.ts  # 内置提示音与桌面通知
│     ├─ chime.ts              # 阶段结束提示音：内置音与自定义音频的分发
│     └─ date.ts / id.ts
└─ tests/e2e.mjs               # 端到端测试
```

## 数据存储策略

### IndexedDB（权威数据源）

- 数据库：`focusflow`，版本 `1`
- Object Store：`app`
- 记录键：`data`
- 保存内容：任务、日程、专注记录、计时器状态、设置（完整 `AppData`，`version: 2`）

每次状态变化都会整体写回该记录。读取时会经过 `normalizeData` 校验与字段归一化，损坏或缺失的字段会回落到安全默认值，非法记录不会导致白屏。

### localStorage（轻量设置与兜底）

| 键 | 用途 |
| --- | --- |
| `focusflow:settings:v2` | 设置缓存，便于 IndexedDB 异常时仍保留主题、时长等偏好 |
| `focusflow:data:v2` | 仅在 IndexedDB 不可用或写入失败时保存完整数据兜底副本 |
| `focusflow` | 旧版原型数据，首次启动时自动迁移进 IndexedDB 后删除 |

设计原则：**IndexedDB 可用时以它为准，不会在 localStorage 中重复保留整份数据**。只有浏览器禁用 IndexedDB（如部分隐私模式）时才退回 localStorage；两者都不可用时应用仍可在当前内存会话中运行。

### 不会发生什么

- 不会自动清理或裁剪历史记录。
- 不会把数据发送到任何服务器。
- 清除浏览器站点数据会一并删除本地数据，请定期导出 JSON 备份。

## JSON 备份格式

设置页 →「数据管理」→「导出 JSON 备份」会下载 `focusflow-backup-YYYY-MM-DD.json`，内容为完整 `AppData`：

```jsonc
{
  "version": 2,
  "tasks": [
    {
      "id": "…", "title": "…", "notes": "", "priority": "high",
      "estimate": 4, "due": "2026-12-31", "done": false,
      "completed": 0, "minutes": 0,
      "createdAt": 1730000000000, "updatedAt": 1730000000000, "completedAt": null
    }
  ],
  "events": [
    {
      "id": "…", "uid": "…@focusflow.local", "title": "…", "notes": "",
      "date": "2026-12-02", "start": "09:00", "end": "10:00",
      "taskId": "", "done": false,
      "createdAt": 1730000000000, "updatedAt": 1730000000000
    }
  ],
  "sessions": [
    { "id": "…", "taskId": "…", "date": "2026-12-02", "minutes": 25, "phase": "focus", "finishedAt": 1730000000000 }
  ],
  "timer": {
    "phase": "focus", "running": false, "endAt": null,
    "remaining": 1500, "minutes": 25, "round": 0, "roundDate": "2026-12-02",
    "activeTaskId": "", "focusTaskId": null
  },
  "settings": {
    "focus": 25, "short": 5, "long": 15, "longBreakEvery": 4,
    "dailyGoal": 8, "sound": true, "volume": 0.7,
    "notifications": false, "theme": "system"
  }
}
```

恢复时会先校验文件结构与字段，再弹出确认框；确认后**整体替换**当前数据，然后重新加载界面。恢复操作不会自动合并，如需保留现有数据请先导出备份。

## 数据交换

项目只保留 **JSON 完整备份 / 恢复** 这一种数据交换方式，它覆盖任务、日程、专注记录、设置与当前计时状态，可 100% 还原。

CSV 统计导出与 ICS 日程导入 / 导出已整体移除（界面入口、构建逻辑与解析代码均已删除），原因：

- 统计数字在页面内即可查看，导出文件的额外价值有限。
- ICS 是单向的一次性文件交换，容易让人误以为是「同步」，反而增加理解成本。

如需与 Outlook、Apple 日历、Google 日历交换日程，请使用这些软件自身的导入导出功能；FocusFlow 不做任何实时同步，也不连接 Windows 任务栏日历。

### Windows 11 右下角任务栏日历

结论：**当前不实现系统级关联。**

原因：浏览器页面没有可靠、免权限的 API 向 Windows 11 任务栏日历写入日程；可行路径通常需要打包桌面应用、注册系统日历账户、申请特殊权限或修改注册表。这些方案稳定性与安全性都不符合本项目的本地优先原则，因此明确放弃，也不通过注册表 hack 或后台服务绕过。

## 通知与提示音

- 提示音默认由 Web Audio 本地合成，不请求任何网络资源；可在设置中关闭或调整音量。
- 也可以「选择音频」导入电脑上的本地音频作为提示音（mp3 / wav / m4a / ogg 等，≤ 8 MB）。音频以 Blob 形式存于 IndexedDB，与设置分开保存，不会写进 localStorage，也不会离开本机；选择「恢复内置」即删除该音频。
- 若换了浏览器或清除了站点数据，自定义音频会失效并自动回落到内置提示音。
- 桌面通知需在设置中开启并授权浏览器通知权限；若用户拒绝或浏览器不支持，会给出提示但计时功能不受影响。
- 页面处于后台时，通知是否实际弹出取决于操作系统与浏览器的通知策略。

## 隐私说明

- 无注册、无登录、无遥测、无广告、无第三方分析脚本。
- 不调用任何付费 API 或需要 Key 的服务。
- 所有用户数据仅存于当前浏览器的 IndexedDB / localStorage。
- 导出的 JSON 备份文件由用户自行保存，应用不会上传。

## 已知限制

- 数据按浏览器与域名隔离，更换浏览器、域名或清除站点数据后不会自动迁移（可用 JSON 备份恢复）。
- 隐身 / 隐私模式下浏览器可能限制 IndexedDB 或通知权限。
- 应用为纯前端静态站点，关闭标签页后不会在后台运行计时提醒；再次打开会依据绝对时间戳正确恢复剩余时间。
- 统计基于本地完成的专注记录，未完成或中途重置的番茄不计入。
- 「今日」按本机时区的自然日划分：跨天后首页的完成番茄、完成任务与「本轮已完成」轮次自动归零，统计页的任务完成率也只统计今天；昨天的任务记录、专注历史与连续天数仍会保留。

## Git 版本管理

- 仓库：`https://github.com/Wiwbex/Focusflow`
- `node_modules/`、`dist/`、`.shots/`、`test-results/`、日志与本地环境文件均已通过 `.gitignore` 排除。
- 每个稳定开发阶段在测试通过后单独提交。
- 不执行 `git reset --hard`、`git clean -fd`、强制推送等破坏性操作；未经确认不向远程推送。

## License

个人学习与自用项目。
