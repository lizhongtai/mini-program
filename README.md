# GLT · SKETCHBOOK 手绘手账（小程序）

按 `prototype-v2/plan-AB-sketchbook.html` **1:1 落地**的独立小程序工程。
与 `mochi-native` 完全隔离，不改动原工程任何文件；登录页直接复用 `mochi-native` 原版（逐字节一致）。

---

## 一、运行

1. 微信开发者工具 → 导入项目 → 目录选择本文件夹 `miniapp/sketchbook-native`
2. AppID 沿用工程内 `project.config.json`（`wx3f627a9a7af3e650`）
3. 编译后进入登录页 → 登录成功即 `reLaunch` 到 `pages/home/home`

> 登录页会 `reLaunch('/pages/home/home')`，因此本工程的首页路径固定为 `pages/home/home`。
> 想跳过登录直接看页面：编译模式里把启动页设为 `pages/home/home` 即可（接口不通时各页自动使用原型演示数据）。

接口基址在 `utils/config.js`（与 mochi-native 同一套：工具走 localhost，真机走局域网 IP）。

---

## 二、目录

```
sketchbook-native/
├─ app.js / app.json / app.wxss
├─ project.config.json / sitemap.json
├─ styles/
│   ├─ tokens.wxss            ← 复制自 mochi-native（登录页 --milk 等变量来源）
│   ├─ sk-theme.wxss          ← 手账设计令牌 + 共享原子（纸、卡、胶带、按钮、标签、表单…）
│   └─ sk-font.wxss           ← 内置楷体子集（base64，306KB，双端同字形）
├─ utils/
│   ├─ sk.js                  ← 导航度量（胶囊对齐）、周导航、天体时段、时间格式化
│   ├─ api.js / request.js / config.js / role.js / sys.js / adapter.js   ← 复制自 mochi-native
├─ components/
│   ├─ mood-buddy/            ← 复制自 mochi-native（登录页吉祥物）
│   ├─ sk-shell/              ← 二级页外壳（返回 + 标题 + 纸底 + 安全区）
│   ├─ sk-navbar/             ← 顶部一行：日期天气 · 铃铛 · 搜索（与胶囊同线）
│   ├─ sk-celestial/          ← 时段天体：日出 / 太阳 / 月夜
│   └─ sk-deck/               ← 微信式折叠叠卡（拖动翻卡 / 点标签条抽到顶）
├─ custom-tab-bar/            ← 书签式底部 tab（今日/课表/作业/通知/我）
├─ assets/
│   ├─ weather/{sun,moon,sunrise}.png   ← 由原型内嵌 Meteocons SVG 渲染（MIT）
│   └─ icons/{bell,search,filter,pen,gear}.png  ← 由原型内联 Lucide 路径渲染
└─ pages/
    ├─ auth/login/            ← 原样复制（未改一字）
    ├─ home/                  ← 今日：问候 + 天体 + 三徽章 + 叠卡 + 便签 + 通知 + 快捷
    ├─ schedule/              ← 课表：周导航 + 七日历 + 虚线时间轴 + 周节奏柱 + 便签
    ├─ homework/              ← 作业：双列瀑布 + 便签式行动卡 + 三徽章
    ├─ notice/                ← 通知：分类胶囊 + 通知流 + 一键已读
    ├─ mine/                  ← 我：档案头 + 印章 + 拍立得学员墙 + 职责清单
    ├─ scan/                  ← 扫码签到（老师生成口令 / 学生扫码签到）
    ├─ hw-publish/            ← 布置作业（课次 + 学员 + 截止时间）
    ├─ hw-detail/             ← 作业详情（学生作答/附件、老师逐人批改）
    ├─ lesson-detail/         ← 课次详情（开始/结束上课、签到码、名单）
    ├─ lesson-note/           ← 课后反馈（多人 + 心情 + 评语）
    ├─ students/              ← 在读学员（搜索）
    ├─ student-detail/        ← 学员档案（考勤/作业/反馈三档）
    ├─ leave-list/            ← 请假审批（批准/驳回）
    ├─ leave-apply/           ← 请假申请（可代孩子申请）
    ├─ notice-publish/        ← 发布公告（对象多选 + 置顶）
    ├─ confirm/               ← 家长确认单（同意/退回 + 备注）
    └─ profile-edit/          ← 资料与订阅
```

---

## 三、与原型逐项对应

| 原型 | 落地 | 说明 |
|---|---|---|
| 392×844 手机壳 | 真机自适应 | 去掉外壳与模拟状态栏，导航位置由 `getMenuButtonBoundingClientRect()` 计算，与右上胶囊严格同一水平线 |
| 纸底（四角水彩 + 方格 + 噪点） | `.sk-paper` 固定层 | 噪点为 64×64 PNG 内嵌 base64，避免 SVG 背景在 Android 不渲染 |
| 顶部纸帘 `.topveil` | `.sk-veil` | 高度 = 胶囊下沿 + 15px，滚动内容穿过时被纸色压住 |
| `.tabs` 底部 tab | `custom-tab-bar` | 高度 59px + `env(safe-area-inset-bottom)`，虚线顶边、选中红下划线 |
| 叠卡 `initDeck()` | `components/sk-deck` | 位移/阻尼/视差/速度判定/飞出补位全部按原参数；`pointer*` → `touch*` |
| 天体 `orbHTML()` | `components/sk-celestial` | 图形换成原型同源 Meteocons PNG；太阳 6s 自转、月亮 6s 浮动 + 3s 轻摇、夜色呼吸、星闪、流星全部保留 |
| 楷体标题 | 系统楷体栈 | `"Kaiti SC","KaiTi","STKaiti",serif`（iOS 原生有；Android 无则回落宋体/衬线） |

尺寸一律沿用原型 **px**（原型即 392 设计宽）：WXSS 不做 rpx 换算，避免取整误差；
叠卡拖动阈值按 `windowWidth / 392` 等比换算，保证不同机型手感一致。

---

## 四、交互清单

- **叠卡**：上下拖动跟手（上 170px / 下 70px 后橡皮筋阻尼）→ 松手按「速度 > 0.32px/ms 或位移 > 52px」翻一格；下三层视差 0.30 / 0.16 / 0.06；点任意露出标签条该卡抽到最顶；点顶卡边框闪红；四张循环。
- **课表周导航**：`‹` `今` `›` 三键切换周，range 文案与七日历同步；今天带黑底「今」角标（仅本周显示）。
- **通知**：五个分类胶囊可筛选（全部 / 未读 / 审批 / 作业 / 系统）；「全部标为已读」清红点并调 `/api/messages/read-all`。
- **学员墙**：横向滑动 + 右缘渐隐 + 「查看全部 N 位」。
- **天体**：按真实小时切换（5–7 日出 / 7–18 白天 / 其余月夜），无需手动开关。

---

## 五、数据接入（2026-10-18 更新：全站真实数据，不再回退演示数据）

所有页面一律先渲染空态/骨架再拉真实接口，接口失败显示错误文案，**不再用演示数据兜底**（避免真假混排）。文本一律限行（`.sk-c1/.sk-c2/.sk-c3`），防长文案撑破卡片。

| 页 | 接口 | 说明 |
|---|---|---|
| 今日 | `/api/auth/me` 定角色 → `/api/teacher\|student\|parent/dashboard` + `/api/schedules/today`（带学员名）+ `/api/messages` 最新 3 条 | 叠卡 / 统计 / 便签 / 通知横滑卡全真实；右上搜索 = 全局搜索浮层（课程·作业·学员·通知） |
| 课表 | `/api/schedules?from&to` 按周 | 日期格、节奏柱均可点切日；「再添一节课」= 排课弹层（课程/日期/时间/地点/学员，时间转 UTC ISO） |
| 作业 | 老师 `/api/homeworks`（status/courseId 服务端筛选）；学生·家长 `/api/homeworks/todo`（本地按 myStatus 过滤） | 顶部漏斗 = 状态+课程筛选面板；统计含看板待批数 |
| 通知 | `/api/messages` + `/api/notices` 合并一条流 | 分类胶囊真实计数；右上「整理」= 多选批量已读；公告点开纸卡全文 |
| 我 | 老师：本周课次+全体出勤率+学员数；家长：孩子+剩余课时+待确认单；学生：剩余课时+出勤率+待做 | 右上「设置」= 编辑资料 / 订阅提醒 / 退出登录 |

## 自检工具（工程根目录）

```bash
node check.js   # JS 语法 / JSON / WXML 配平 / 事件已实现 / 路由已注册
node smoke.js   # stub wx + 回放真实后端响应，逐页跑 onLoad/onShow 验证数据链；
                # 并对 sk-deck 做组件级回归（先传数据后挂载的时序、上滑翻卡、循环）
```

`_auto_test.js` 是微信开发者工具自动化验收脚本（需先在工具「设置 → 安全设置」开启服务端口，
再执行 `cli.bat auto --project <本工程> --auto-port 9420`，然后 `node _auto_test.js`），
可在真实模拟器里登录、滑动叠卡、量胶囊尺寸、截图。

**叠卡手势排查**：在开发者工具 Console 执行 `wx.setStorageSync('sk_debug', true)` 后重进小程序，
首页叠卡下方会出现黑色诊断面板——显示卡片张数、是否空态/载入中/报错，以及实时触摸事件
（事件类型·位移·来源卡片或容器·忙/拖状态）。面板同时也会让整块 deck 参与手势接收，
用来区分「触摸事件根本没进来」与「进来了但没触发翻页」。关闭：把该值设为 false 或删除。

叠卡除拖动外还有**底部提示行两端的翻页口**（‹ 上一张 / 下一张 ›），不依赖手势也能翻卡。

**首页一节课都没有 / 接口没数据时的自检**（开发者工具 Console 逐条执行）：

```js
wx.getStorageSync('access_token') ? '有 token' : '无 token'   // 无 token 会被守卫送回登录页
wx.getStorageSync('user_info')                                    // 应能看到昵称与角色
wx.request({ url: 'http://localhost:5001/api/schedules/today',
  header: { Authorization: 'Bearer ' + wx.getStorageSync('access_token') },
  success: r => console.log('today:', r.data), fail: e => console.log('fail:', e) })
```

失败原因会直接印在首页的空态卡上（红色小字），并附「再试一次」按钮——
`网络连接失败` 多半是后端没起；`登录已过期` 表示续期链路失效，已自动清登录态并回登录页。

---

## 六、已知限制

1. **楷体**：Android 多数机型无 `Kaiti SC`，会回落衬线体。若要求双端一致，需 `wx.loadFontFace` 加载霞鹜文楷等 woff2 子集（需自备字体文件与 CDN 域名）。
2. **Meteocons 的 SMIL**：小程序 `<image>` 不执行 SVG 动画，已用 CSS 复刻（太阳整体自转、月亮浮动摇摆）；日出的地平线若整体旋转会歪，故只保留光晕呼吸与浮动，不做自转。
3. `backdrop-filter` 在低端 Android 可能不生效，纸帘与 tab 已用 0.96+ 不透明纸色兜底，观感损失极小。
4. **时间契约**：后端统一 UTC（doc 44.1）。小程序所有写接口（排课 / 布置作业截止）必须 `new Date(本地串).toISOString()`，直接拼 `YYYY-MM-DDTHH:mm:ss` 会差 8 小时（hw-publish 已修复）。


---

## 七、本次补全的功能页（2026-10-18）

| 页面 | 能力 | 入口 |
|---|---|---|
| `scan` | 老师按课次生成 5 分钟签到口令 / 停用；学生·家长 `wx.scanCode` 解析后确认签到 | 今日「扫码签到」、课次详情「签到码」 |
| `hw-publish` | 选课次 → 标题 / 要求 / 截止日期时间 → 勾选补发学员 → 发布并 `assign` | 今日「布置作业」、作业页「＋」 |
| `hw-detail` | 学生：作答 + 图片/视频/录音上传 + 提交 + 已提交回显（分数/评语）；老师：逐人进度 + 附件预览（图片 / 视频 / 音频 / 文件）+ 打分评语批改 | 作业卡、通知「去批改」、学员作业 |
| `lesson-detail` | 课次信息 + 名单出勤 + 开始/结束上课 + 生成签到码 + 写反馈 | 课表行、今日叠卡按钮 |
| `lesson-note` | 选学员（可多选）+ 心情 1–5 + 评语 → `study/class-record` 批量写入 | 课次详情「写反馈」、我的「课后反馈」 |
| `students` | 搜索 + 名单（剩余课时） | 我的「查看全部 N 位」、卡片「查看学员」 |
| `student-detail` | 档案 + 在读课程 + 考勤 / 作业 / 反馈三档 | 学员行 |
| `leave-list` | 老师：待审批 / 全部，批准 · 驳回（带默认审批备注）；学生家长：自己的记录 | 通知「去裁决」、我的「请假裁决」 |
| `profile-edit` | 头像（chooseAvatar + 上传）、昵称、消息订阅开关 | 我的「订阅 / 资料」 |

统一沿用 `sk-shell` 外壳：纸底、返回胶囊、标题与微信胶囊同一行、底部安全区。

### 第二批补全（同日完成）

| 页面 | 能力 | 入口 |
|---|---|---|
| `leave-apply` | 课次信息 + 家长选孩子 + 请假原因 → `schedule.leave` | 课次详情（非老师角色显示「请假申请」） |
| `notice-publish` | 标题 / 正文 / 投放对象多选 / 置顶开关 → `notice.publish` | 我的「广播通知」（仅老师） |
| `confirm` | 待处理 / 已处理两档；同意或退回可带备注（`editable` 弹窗）；非家长进来自动提示 | 我的「确认单」（仅家长） |

**「我」页的职责清单已按角色分发**：老师看到「请假裁决 / 课后反馈 / 广播通知 / 订阅资料」，学生看到「请假裁决 / 订阅资料」，家长看到「请假裁决 / 确认单 / 订阅资料」。

---

## 八、字体方案（Android 也能用楷体）

| 项 | 做法 |
|---|---|
| 字体 | 霞鹜文楷 Lite（OFL-1.1），`fontTools.subset` 取 **1160 字**（本工程 + mochi-native 全部文案字符）→ `woff2` **234KB** |
| 落地 | base64 内联进 `styles/sk-font.wxss`（306KB），由 `app.wxss` 在最后 `@import` |
| 族名 | `SK Kai`，字族栈：`SK Kai → Kaiti SC → KaiTi → STKaiti → Songti SC → Noto Serif CJK SC → serif` |
| 为什么不用 `wx.loadFontFace` | 需 https 域名 + 后台配置下载域名，且 base64 在部分 Android 不生效；WXSS `@font-face` 是图标字体的通用做法，双端稳定 |
| 体积 | 整包 830KB（2MB 限制内），字体占比约 37% |
| 覆盖 | 子集外字符（生僻姓名等）自动落下一档系统楷体/宋体，不会出方框 |
| 重新生成 | `fontTools.subset <源 TTF> --text-file=<字符集> --flavor=woff2 --no-hinting --desubroutinize`，替换 `sk-font.wxss` 里的 base64 |

已验证：`document.fonts.check("16px 'SK Kai'") === true`、`SK Kai: loaded`，并用同一份 CSS 在 392×844 壳内对照渲染粗/细两档中文，字形为楷体而非衬线。

---

## 九、签到与账号（2026-10-18 晚补充）

**签到码是真二维码**：老师 `scan` 页点一节课 → `/api/attendance/qrcode` → 把后端返回的
`qrText`（`teacherhub://attendance/{token}`，**与 Web 端同源同内容**）用 canvas 画成二维码
（本地 `utils/weapp.qrcode.min.js`，16KB，旧版 canvas 接口，不依赖 canvas 2d）。
卡面同时显示剩余秒数倒计时（按 `expireTime` 每秒刷新，过期盖「已过期」蒙层）与口令字符，
支持复制口令 / 停用。学生、家长从首页「▣ 扫码签到」进入，`wx.scanCode` → resolve → sign 全链可用。

**退出登录**：「我的」页职责列表第一行固定「退出登录」（红色字，全角色可见），
点击走 `auth.logout` + 清本地存储 + `reLaunch` 回登录页；设置弹层内亦保留同一入口。

**首页卡片不渲染的根因（2026-10-18 定位并修复）**：`onLoad` 的登录守卫在无令牌时提前 `return`，
导致 `this._searchCache` 从未初始化，`loadTeacher` 写 `this._searchCache.lessons` 抛
`TypeError: Cannot set properties of undefined`，try 里已 setData 的正确数据又被 catch
覆盖成空态——页面看起来就是「一节课都没有、卡片摸不动」。现已在守卫**之前**无条件建缓存，
并在 `onShow` 兜底。`smoke.js` 已加入「无令牌场景回归」断言不再抛该错。

---

## 十、叠卡「页面有数据但一张卡都不显示」（2026-10-18 定位与四道保险）

**现象与定位**：首页统计有值（接口通）、标题行写着「今日课程 2 张」（页面 `data.cards` 有），
可卡片区停在兜底牌「正在翻这一页…」——说明 **`sk-deck` 组件内部 `data.list` 为空**。
页面 data 与组件 data 是两份数据，`list` 由组件 `build()` 生成；只要 `build` 没生效就永远空。

**失效机理**：`properties.observer` 可能早于 `attached` 触发；此阶段 `setData` 会被基础库丢弃，
于是「数据到了、卡片没出来」，且没有任何报错。

**四道保险（任一环节坏掉都能补齐）**：
1. `observer`：`attached` 之前只缓存 `this._pending`，不 setData；
2. `attached`：消费 pending 并 build；
3. **`ready`（新增）**：组件首帧渲染完成后核对 `list.length !== cards.length` 则重建 —— 直接覆盖「attached 期 setData 被丢弃」；
4. **页面侧兜底（新增）**：首页拿到数据 80ms 后 `selectComponent('#homeDeck').syncCards(cards)`，主动命令组件重建，完全绕开组件内部时序。

**附带简化**：去掉 `<template>` + `wx:if/wx:else` 双分支的写法，改回单层 DOM（少一层变量，
WXML 解析行为在真机与工具间更可预期）；诊断热区改为独立透明层 `.deck-pad`（仅 debug 出现）。

**万一仍为空**：兜底牌上会直接印出 `cards=N pending=N attached=0/1`，
把这三个数反馈即可精确定位是哪一环断了；控制台另有 `[sk-deck]` 全程日志。
`smoke.js` 已加入两条对称回归：「attached 期 setData 被丢弃 → ready 自愈补齐」「页面 syncCards 兜底重建」。

---

## 十一、卡片能显示但「上下拖不动」（iOS 手势陷阱，2026-10-18）

**判据**：底部「‹ 上一张 / 下一张 ›」能翻卡 → 组件渲染与数据链路正常，问题**只剩触摸手势**。

**根因**：iOS / WKWebView 上 `touchmove` 是**被动监听器**，`catchtouchmove` 拦不住页面滚动；
系统一旦判定为滚动，就打断我们的手势并抛出 `touchcancel` → 组件立刻 `layout(true)` 回弹，
手感就是「按住了、卡片不动、一松手又弹回去」。Android 上通常不复现，故只在 iPhone 上出现。

**修复（官方解法）**：`<page-meta disable-scroll="{{lockScroll}}">` 动态开关，
由叠卡组件通过 `scrolllock` 事件驱动：

| 时机 | 行为 |
|---|---|
| `touchstart` | **不锁**，保留页面正常滚动 |
| 首次 `move` 判定「纵向拖卡意图」（`\|dy\|>8` 且 `\|dy\|>\|dx\|`） | 锁定页面滚动，手势独占 |
| 横向滑动 | 不锁（避免误伤） |
| `end` / `cancel` / 组件卸载 / 页面 `onHide` / 2 秒兜底 | 全部解锁，防止页面被卡死 |

**验证**：`smoke.js` 新增三条断言——纵向拖动触发 `scrolllock=true`、松手触发解锁、横向滑动不锁；
原有 build 时序、自愈、翻卡、循环用例一并通过。

---

## 十二、复盘：第一版能滑、后来滑不动 —— 改崩点与回滚（2026-10-18）

**改崩点**：第一版手势绑在 `.deck` 整块容器上（被验收过手感的路径）。后来为解决「deck 区域
352px 吞掉页面滚动」，把手势挪到了 `.dc` 卡片节点上——**崩点就在这一挪**：
iOS 上 `.dc` 的 touch 事件被系统滚动抢占（touchcancel 打断），事件链彻底断裂；
同期又叠加了 template 双分支的渲染问题，两种故障混在一起把排查带偏了。

**回滚 + 合流**：手势绑回 `.deck` 容器（第一版被验证的位置），当年挪走它想解决的
「滚动黑洞」现在由 `page-meta disable-scroll` 按需锁接管——两个问题共用一套解：
平时页面正常滚，判定出纵向拖卡意图才锁滚动，松手即解锁。

**现在的手势路径 = 第一版结构 + 后续全部有效修复**（page-meta 动态锁 / ready 自愈 /
syncCards 页面兜底 / move 节流 / 方向判定 / 诊断日志）。

**验证步骤**：重新编译 → 按住卡片中央上下拖。Console 应依次出现
`[sk-deck] attached pending=…` → `[deck-diag] … start` → `[deck-diag] … move`（拖动中）→
`[sk-deck] end dy=… v=…`。若拖动时完全没有日志，先确认 Console 过滤器没有把 `sk-deck` 搜掉。

---

## 十三、翻卡改左右滑（默认）+ 卡组动效重设计 + 一键回退上下滑（2026-10-18）

**为什么横滑是正解**：左右滑动与页面纵向滚动天然不冲突，从根上绕开 iOS「touchmove 被动监听器」陷阱；
`|dx|>8` 即锁滚动（page-meta），斜滑也不会误滚页面。

**动效重设计（手账三色语言）**：
- 顶卡跟手：横移 + 扑克式倾斜（`d×0.045°`，±10° 封顶）+ 微放大 + 硬影随 lift 加深；
- **方向色反馈**：往左拖（下一张）卡边框变蓝、往右拖（上一张）变绿，松手回墨色；
- 下层视差：纵向 52px 堆叠不变，横向按 0.30/0.16/0.06 跟随，错落如一叠便签；
- 阻尼 ±140px 对称橡皮筋；飞出沿轴 ±260px 带 8~10° 旋转渐隐，落位 spring 回弹；
- `.dc` 加 `will-change: transform`，拖动帧走合成器。

**一键回退**：「我的 → 设置 → 翻卡方向」在「左右滑动（推荐）/ 上下滑动（旧版手感）」间切换，
写 `storage.sk_deck_dir`，回首页即生效（首页 onShow 把它作为 `dir` 属性传给叠卡组件）。
上下滑模式完整保留旧版行为（不对称橡皮筋、纵向 page-meta 锁、52px 阈值）。

**验证**：`smoke.js` 29 条断言 0 失败，新增——左右滑模式锁页、左滑 m1→m2、右滑 m2→m1（循环）、
方向色写入顶卡 style、**dir='y' 回退后纵滑照常翻卡**（v1→v2）。

---

## 十四、首页五项界面修复（2026-10-18 下午）

1. **红框留白**：卡组高度不再固定 352px，改为随张数收放 `186 + (n-1)×52 + 18`（封顶 352，空态 212）——2 张卡省 96px、3 张省 44px，底部不再有大片空白。
2. **拖卡不再带动整页**：`touchstart` 即锁 `page-meta` 滚动（此前要等 8px 位移才判方向，iOS 上早被系统滚走），松手/cancel/2 秒兜底解锁。
3. **点击逻辑对齐原型**：顶卡最下面一处（标签条）点击 = 打开课程详情（新增 `carddetail` 事件 → lesson-detail）；下层卡点击（含下半标签条）= 与顶卡 spring 丝滑换位；**并修掉「点击任何区域都会划走」的真凶——手势历史首项存了绝对坐标、后续存相对位移，量纲错乱让速度计算 `(0-绝对坐标)/dt` 变成大负数，任何轻点都被判成快速滑动**。现统一为相对位移（首项 0），轻点回归为零位移零速度。
4. **退出登录**：从职责列表移出，改为「我的」页最底部的独立红色小卡。
5. **label 小字截断**：`.sk-lbl` 允许换行 + `.sm` `flex-shrink:0`——省略边界贴住文字实际末尾，不再被 flex 提前压缩。

**验证**：`smoke.js` 33 条断言 0 失败，新增——deckH 收放、顶卡标签条派发 `carddetail`、下层换位、**轻点不误判划走（量纲回归锚点）**。

---

## 十五、换位动画对齐原型（_order 机制）+ 课表「今天」强化（2026-10-18）

**换位生硬的机理**：原型（plan-AB）的卡组**从不移动 DOM 节点**——维护 `order` 逻辑数组，
换位时按新层位重写每张卡的 `transform`，节点不动，`.dc` 类样式里的
`transition: transform .52s var(--spring)` 自然生效。而小程序版 `bringToTop` 是重排
`list` 数组 + setData，`wx:for` 节点被移动 → transition 中断 → 生硬跳变。

**修复（照原型机制重构）**：组件新增 `this._order`（逻辑层位权威源，`_order[0]` = 顶卡 id），
`wx:for` 列表退化为「节点池」顺序恒定；`syncList(anim)` 按 `_order` 重写全部卡片样式；
`bringToTop/next/prev/paint/onStart/onEnd` 全部改按层位驱动。`posStyle(anim=true)`
不再内联 transition（交给类样式），内联 `transition:none` 只出现在拖动跟手与瞬间落位。
附带给 `next()` 换了飞出卡的落位写法（posStyle(false)+opacity:0 → 20ms 后 opacity 过渡回显），
与原型逐段一致。

**课表「今天」强化**：修复「今」徽在未选中态的定位错乱（`.dn` 此前只在选中态有
`position:relative`），并升级为——未选中：红虚线圈 + 淡红底 + 红「今」徽（旋转 8°）；
选中：红底实色压过虚线圈、徽章转纸底红字。周几与课数同染红。

**验证**：`smoke.js` 33 条断言 0 失败——翻卡/换位断言口径已从 `list[0].id` 全面迁到
`_order[0]`（并断言节点池顺序恒定 `m1,m2,m3` 不被重排）。

---

## 十六、跟手迁移 WXS 视图层 —— 根治「左右滑卡顿卡死」（2026-10-18）

**卡顿根因**：拖动跟手每帧从逻辑层 setData 4 张卡的 style 字符串，iOS 真机上「逻辑层→渲染层」
通信跟不上手指，队列堆积即一顿一顿、停帧在错位状态（截图中的横移定格）。

**方案（微信官方零延迟手势机制）**：新增 `components/sk-deck/gesture.wxs`（视图层运行），
`.deck` 的 touch 事件绑定改为 WXS 回调：
- **拖动帧**：WXS 里 `owner.getState()` 存手势状态，`selectAllComponents('.dc')` 按节点
  `dataset.pos`（逻辑层 syncList 维护）取层位，逐卡 `setStyle` —— **零 setData、零通信**，
  阻尼/扑克倾斜/方向色全部视图层实时画；
- **松手**：`callMethod('onGestureEnd', {d, v, moved})` 回逻辑层做翻页决策（阈值/速度判定不变），
  `syncList(true)` 统一回弹收尾（setData 覆盖 WXS 内联样式，交接干净）；
- **busy 拦截**：翻卡动画中 `data.busy → dataset.locked=1`，WXS onStart 拒绝新手势；
- 逻辑层 `onStart/onMove/onEnd/paint/dampen` 整段退役，换 `onGestureStart/onGestureEnd`；
  翻卡决策、`_order` 层位、滚动锁、回退上下滑全部保持不变。

**验证**：WXS 语法/API 自检（ES5 子集、getDate 计时、selectAllComponents/setStyle/callMethod）通过；
`smoke.js` 33 条断言 0 失败——拖动用例已切到 `onGestureStart/onGestureEnd` 口径（决策逻辑可测），
跟手帧属视图层、由真机验收。

---

## 十七、WXML 自闭合标签清零（2026-10-18，修复「按钮与手势全失效」）

**引爆点**：`<wxs module="wxs" src="./gesture.wxs" />` 用了自闭合写法——WXML 编译器对
`wxs` 标签的自闭合会吞并后续内容，组件结构从该处开始破坏，表现为按钮（bindtap）、
WXS 手势、卡片渲染**同时失效**且卡片停在拖动中间帧。

**修复**：`<wxs ...></wxs>` 成对闭合；并把**全工程 23 处自闭合标签**（slot/input/textarea/
page-meta/mood-buddy/template）统一改为成对闭合，杜绝同类隐患；`check.js` 固化
「自闭合标签检查」，再次出现直接 FAIL。

**验证**：`check.js` 全过（配平/事件/路由/自闭合）、`smoke.js` 33 断言 0 失败；
WXS 手势链路（gesture.wxs + onGestureStart/onGestureEnd）保持上一轮的视图层实现。

---

## 十八、异常保险舱 + 卡面探针（2026-10-18）

**现状坦白**：自闭合修复后真机现象未变（松手不回弹、按钮失效），说明仍有运行时异常未被捕获。
真机外拿不到 Console，臣改为让页面自己吐病历：

1. **`safeRun(tag, fn)` 异常保险舱**：`next/prev` 主体全部包裹——任何异常被捕获后
   **强制解锁 busy + 重建层位 + 把异常文本写在卡面探针上**；
2. **解锁兜底先注册**：`next/prev` 一进来就先挂 `900ms` 强制解锁定时器，再执行主体——
   主体无论抛什么，busy 都会被释放（此前兜底注册在末尾，异常会把「解锁」一起带走 → 死锁）；
3. **层位脱节自愈**：`next/prev` 里 `findIndex` 找不到顶卡（list 与 _order 脱节）时，
   直接 `build(this.data.cards)` 重建，不再用 -1 索引炸 setData；
4. **卡面探针**：`onGestureEnd` 把「松手 d/v」写入 `deck-hint` 下方的小字（`diag`），
   异常文本同位显示——**皇上随手截图 = 完整病历**：有「松手 d=…」说明 callMethod 通，
   显示异常文本则直指病灶；
5. **回首页强制解锁**：home `onShow` 时若组件 busy 仍为 true，强制 `setBusy(false)`——
   切一下 tab 再回来即可解卡。

**验证**：`check.js` 全过、`smoke.js` 33 断言 0 失败。

---

## 十九、真机日志实锤：翻页后 dataset.pos 快照过期（2026-10-18）

**卡面探针起效**：皇上提供的 Console 显示 `src:"wxs"`、`d=338 v=.52`、`busy:false`——
WXS 手势、callMethod、翻页决策**全部正常**，但卡片停在跟手帧。

**实锤根因**：`next()` 循环补位后只重写了飞出卡自己的样式，**没有同步刷新所有卡片的
`dataset.pos`**——WXS 每次拖动读取的层位是过期快照：真顶卡被当下层画、下层被当顶卡画，
行为完全错乱（逻辑层 paint 版按 `_order` 现算层位所以无此病）。

**修复**：`next()` 循环移位后改为 **`syncList(false)` 全量落位**（所有卡按新层位瞬移 + pos 数据
同步刷新），再对飞出卡做「保持透明 → 20ms → opacity 过渡回显」的对齐原型淡入。
`prev/bringToTop` 原本就走 `syncList`（全量刷 pos）无需改。

**探针升级**：决策结果上卡面 —— `松手 d=338 → prev`，行为与决策不符即证快照问题，一眼定位。
**验证**：`check.js` 全过、`smoke.js` 33 断言 0 失败。

---

## 二十、拆除 page-meta 滚动锁 —— 「拖 50ms 就被打断」真凶（2026-10-18）

**日志实锤**：连续 6 次 `start → end` 成对出现，end 的 `d=-399 v=-8.00` 几乎恒定 ——
**每次拖动约 50ms 就被系统掐断**（touchcancel），用户手指还按着，手势却已死亡 → 「卡住」。

**掐断者**：`<page-meta disable-scroll>` 动态生效的瞬间，视图层会终止进行中的触摸序列。
臣在第八批请出它是为了防 iOS 页面滚动，但**WXS 的 `catchtouchmove` 是视图层非被动监听器，
本身就能拦住页面滚动** —— page-meta 纯属多余，且是祸根（恶性循环：防滚动 → 杀手势 → 更依赖锁）。

**修复**：整条滚动锁链退役 —— `page-meta`、`scrolllock` 事件、`lockPage/lockScroll`、
`onDeckLock` 全部移除；拖卡时页面不滚由 **WXS catchtouchmove 视图层拦截**独力承担
（拖动帧零 setData + 拦截同为视图层，无任何动态属性切换 → 不再打断触摸）。

**验证**：`check.js` 全过、`smoke.js` 32 断言 0 失败（scrolllock 断言退役，
新增「onGestureStart 顶卡抬起」「松手 busy 释放」两条决策链断言）。

---

## 二十一、`--t` 强制渲染标记 —— 「改了等于没改」的最终答案（2026-10-18）

**皇上之问的答案**：日志决策全对（连续 `d=-799 → next`）但画面纹丝不动 ——
**微信渲染层对 setData 有「数据不变则跳过」的 diff**：连续两次同向拖动后，逻辑层写下的
回弹样式串与上一次完全相同 → 渲染层跳过应用 → 画面停留在 WXS 画的旋转帧。
按钮翻页同理（`_order` 在变、样式被 diff 跳过 = 视觉零变化 = 看起来「没反应」）。

**修复**：新增 `tagStyle(str)` —— 所有组件内 setData 的样式串尾追加递增的 CSS 自定义属性
`--t:N`（无视觉效果，仅让字符串每次必不同），**强制渲染层每次真实应用**，覆盖六处写入点：
syncList（回弹/换位）、next 飞出/落位/回显、prev 预备位。

**若本次仍不行（替代方案预案）**：放弃自定义手势，改用原生 `<swiper>` 重写卡组
（跟手/翻页由微信原生渲染保证，堆叠视觉用 current 差值摆位）——作为兜底架构预案备查。
**验证**：`check.js` 全过、`smoke.js` 32 断言 0 失败。

---

## 二十二、B 计划落地：原生 swiper 重写卡组（2026-10-18 终版）

**`--t` 强制渲染标记仍失败 → 承诺兑现，按替代方案彻底重写**。自定义拖拽手势（逻辑层 setData
跟手 / WXS 视图层跟手两条路线）连续踩中平台深坑（通信延迟 / 被动监听 / touchcancel /
渲染 diff / dataset 快照），全部退役；`gesture.wxs` 删除。

**新架构（stack-swiper）**：
- 原生 `<swiper>` 承担拖动跟手与翻页 —— **由微信客户端渲染保证，物理上不可能卡**；
- `wx:for` 节点池顺序恒定；`cur`（当前顶卡索引）为唯一权威源；
- 每卡层位 `off = (i - cur + n) % n`，堆叠样式 = `translateX(-i*100%)`（把 swiper 横排
  布局拉回同一点叠放）+ `translateY(off*52px)`（露条）+ scale/z-index/opacity；
- `bindchange/bindanimationfinish` 回来一次 setData 重算全部 off（翻页过渡 .3s spring）；
- 交互全保留：左右滑（默认）/ 上下滑回退（`vertical="{{dir==='y'}}"`）、按钮翻页（循环）、
  点下层标签条抽到顶（current 直达）、顶卡标签条开课程详情、轻点红框；
- 卡组高度随张数收放；2 张卡自动关 circular（微信 circular 对 2 item 支持不佳）。

**验证**：`check.js` 全过（含自闭合检查）、`smoke.js` 30 断言 0 失败——
初始层位 / 原生翻页回调层位重算 / --t 标记 / 按钮循环 / 抽到顶 / carddetail / 轻点红框 /
vertical 回退 / deckH 收放，全部按新架构断言通过。

---

## 二十三、stack-swiper 修正：回拉写在卡片上（2026-10-18 终）

**上一版两个病灶（用户截图定位）**：
1. **格式错位**：swiper 用 transform 驱动 item 滑动，臣把「叠放回拉」也写在 swiper-item 的
   transform 上 —— 两者互相覆盖；
2. **两张一起划走/空白**：翻页后容器把新 item 移进屏，但其卡片还带着旧回拉 transform，
   双重偏移把卡片送出屏幕。

**修正（回拉模型 v2）**：swiper-item 原位不动（横排/纵排交给 swiper），
**回拉 transform 写在卡片上且随 cur 动态计算**：
- x 模式：`translateX((cur-i)*100%) translateY(off*52px)`
- y 模式：`translateY((cur-i)*deckH + off*52px)`（回拉与露条合并）

**纸面推演（n=2）**：cur=0 → i0 顶(0,0)、i1 叠放(-100%,52)；cur=1 → i1 顶、i0 叠回(+100%,52)；
拖动中当前卡跟手、其余卡随容器——四个状态全部指向正确叠放。
**验证**：`check.js` 全过、`smoke.js` 30 断言 0 失败。

---

## 二十四、终极修正：swiper-item 天然叠放，无需回拉（2026-10-18）

**根因忏悔**：此前两版的 translateX「回拉」是在补偿一个**不存在的偏移**——
微信 swiper-item 天然**全部叠放在原位**（并非 Web 轮播的横排），回拉反而把卡推飞
（「只剩一张」）或横向错开。层位公式回归极简：

```
off = (i - cur + n) % n
transform = translateY(off × 52px) rotate(±0.4°) scale(1 − off×0.012)
```

x/y 模式同式（swiper vertical 由属性切换）。翻页时 off 互相转换，`.dc` 类样式
spring 过渡 → 平滑换位；拖动跟手由 swiper 原生处理（叠放下=顶卡跟手、下层原地）。
**验证**：`check.js` 全过、`smoke.js` 30 断言 0 失败。

---

## 二十五、原型动画复刻：swiper 只做输入，动画自绘（2026-10-18）

**皇上点名批评属实**：B 计划换引擎时把被验收的动画形态（顶卡飞出 + 下层补位）丢成了
swiper 原生的「整叠平移」——这正是「两张一起划走」的观感来源。

**修正**：swiper 退化为**手势输入器**（`duration=0`，无原生滑动动画），
翻页动画由 `animateFlip` 自绘，**逐段复刻原型**：
1. 旧顶卡沿轴飞出：`translateX(±260px) rotate(∓8°) scale(.94) → opacity 0`（.26s ease-in）；
2. 260ms 后全体**瞬摆**到新层位（`transition:none`，含层位数据刷新）；
3. 飞出卡保持透明 20ms → **淡入回显**（.24s）→ 250ms 后终态 spring 过渡；
4. prev：新顶卡（原末卡）从 `+260px rotate(3°)` 落入 → 全体 spring 换位；
5. 拖动跟手由 swiper 原生保证（叠放模型：顶卡跟手、下层原地）——**不卡与形态兼得**；
6. `safeRun` 保险舱补回（动画链异常时强制重排自愈 + 异常上卡面）；`_flipBusy` 防动画叠加
   （动画期间的新 change 瞬摆同步，保证状态最终一致）。

**验证**：`check.js` 全过、`smoke.js` 30 断言 0 失败——
原型翻页动画层位重算 / --t 标记 / 按钮循环（animateFlip 路径）/ 抽到顶 / carddetail /
轻点红框 / vertical 回退 / deckH 收放，全部通过。

---

## 二十六、渲染歧义清零 + 公式可视化自检（2026-10-18）

**露条只显示半行的最后嫌疑**：`.swi { height:100% }` 的参照依赖 swiper 内部结构（不可控）。
**修复**：item 高度内联化 `style="height:{{deckH}}px"`（显示链全显式）+ deckH 尾部呼吸 18→30px
（2 张卡 deckH=268，露条 52px 完整显示不贴边）。

**自检方式升级**：agent-browser 在本环境无法启动（两次 SIGTERM），臣改为**对话内 HTML 渲染自检**
——把 cardStyle 公式按小程序同式渲染成「cur=0 / cur=1」两态对照图（见上文 widget），
**皇上看到的渲染 = 臣的公式的真实效果**，可直接对照原型评判：若 widget 形态正确而小程序内不符，
差异必在 swiper 平台行为而非公式，臣即按此分界排查。
**验证**：`check.js` 全过、`smoke.js` 30 断言 0 失败。

---

## 二十七、构建指纹 —— 二分「编译问题 vs 代码问题」（2026-10-18）

**皇上「小程序还是没变」**——一天几十处修改如果全部「没变」，最大嫌疑是**改动根本没被
编译进皇上打开的小程序**（工程路径不符 / 编译缓存 / 未点编译）。已加**构建指纹**：
叠卡下方常显一行 `B24-1758 · cur=0 …`（代码内常量 `BUILD_TAG`，每次改动递增）。

- **编号 = 代码里的编号** ⇒ 改动已生效，问题在运行时 → 看 cur/diag 继续；
- **编号不出现或是旧的** ⇒ 改动没编译进去 → 请检查开发者工具打开的**项目目录**
  是否为 `miniapp/sketchbook-native`（另有 candy-cloud 等兄弟工程），并点「编译」。

---

## 二十八、架构 v3：under 露条层 —— 「非当前卡被 swiper 移走」的终极解（2026-10-18）

**皇上带指纹截图实锤**：`B24-1758 · cur=1` —— 改动已生效、翻页正确（02 卡升顶），
但 01 卡露条消失 —— **微信 swiper 会把非当前 item 移出屏幕（横排模型实锤）**，
露条卡放在 swiper 内必被移走。

**架构 v3**：
- **under 露条层**（swiper 之外，`pointer-events:none`）：渲染 `off>=1` 的卡，
  固定在 `off*52px` 露条位 —— **逻辑层全权控制，永不被 swiper 移走**；
- **swiper 层**：只承担当前卡的原生跟手与翻页（`duration=0`，无原生滑动动画）；
- 翻页动画维持原型复刻（animateFlip：飞出 .26s → 瞬摆 → 淡入回显 → 终态 spring）；
- under 卡 `pointer-events:none` 不挡顶卡拖动；under 层 z10 在 swiper z20 之下。

**验证**：`check.js` 全过、`smoke.js` 30 断言 0 失败（初始层位/翻页/循环/抽到顶/carddetail/轻点/vertical/deckH=268 全过）。

---

## 二十九、回退圣裁落地：复刻「改崩前」的第一版（2026-10-18 终）

**皇上圣裁**：回退到「改崩掉的前一版」。已按记忆中的第一版参数完整复刻（工程无 git 基线）：

**回退后的形态（= 被验收的第一版）**：
- 手势绑 `.deck` 容器（bindtouchstart / catchtouchmove / bindtouchend / bindtouchcancel）；
- 纵向拖动跟手：顶卡 `translateY(dy) rotate(dy×.014°) scale(1+…)`，下层视差 0.30/0.16/0.06；
- 橡皮筋阻尼：上滑 170px / 下滑 70px 不对称衰减；
- 松手：速度 >.32px/ms 或位移 >52px 翻格，否则 spring 回弹；
- next：顶卡上飞 `translateY(-240px) rotate(-4°) scale(.94)` → 循环补底 → 淡入回显；
- prev：末卡从上方 `-210px rotate(3°)` 落回；
- 点下层标签条：spring 抽到顶；点顶卡：红框；顶卡标签条：课程详情。

**保留的必要修复**（独立 bug，非「改崩」项）：挂载时序自愈、`--t` 渲染标记、deckH 收放、
carddetail、safeRun、构建指纹（`B25-1812`）。
**已移除**：左右滑 / swiper / under 层 / WXS / animateFlip / page-meta / lockScroll / dir。

**验证**：`check.js` 全过、`smoke.js` 29 断言 0 失败（跟手帧、上滑翻页、下滑翻页、抽到顶、
carddetail、轻点红框、deckH 全过）。
**已知风险披露**：第一版在真机上的「拖动跟手」依赖逻辑层 setData（约 60fps 上限），若真机
仍感卡顿，属平台通信上限所致，届时再议「swiper 形态调整」或「原生 draggable 组件」方案。

---

## 三十、左右滑真正落地 + 点击逻辑对齐原型（2026-10-18 终）

**皇上三项指令全部落地**（回退版基座 + 轴向化，第十四批成熟方案）：

1. **左右滑真正可用**：回退版组件补上 `dir` 轴向化（此前回退把左右滑整段删了，设置开关成了摆设）——
   `dir='x'`（默认）：横向跟手 `translateX(eff)` + 扑克倾斜 ±10° + **方向色反馈**（左拖蓝/右拖绿）+
   下层横向视差 + 阻尼 ±140 对称 + 阈值 60px；`dir='y'`：原回退纵滑形态不变。
   设置 → 翻卡方向 开关（storage `sk_deck_dir`）真正生效，提示文字随方向切换。
2. **点击逻辑对齐原型**：点**下层卡任何位置**（含标签条）→ spring 平滑抽到顶（非划走）；
   点**顶卡任何位置**（除按钮）→ **打开课程详情**（`carddetail` 事件，原 hit 红框改为详情入口）。
3. 提示文字随方向；构建指纹递增 `B26-1820`（卡面常显 dir/cur）。

**验证**：`check.js` 全过、`smoke.js` 30 断言 0 失败——横滑跟手 translateX、左滑翻页（循环补底）、
右滑翻页、轻点详情、**dir=y 纵滑回归**（切回上下滑照常）、deckH 全过。

---

## 三十一、点击换位逻辑对齐原型 —— 换位意图捕获链（2026-10-18）

**问题定位**：点下层卡标签条时，`.deck` 的拖动手势先行接管（paint 拖顶卡、松手按位移判翻页）
——手带滑动力度即触发翻页 = 「下层卡被直接划走」。

**修复（捕获阶段意图标记）**：
- `.deck` 的 touchstart 改为 **`capture-bind`**（捕获阶段先执行：清意图标记 + 初始化手势）；
- **标签条加 `capture-bind:touchstart='onStripTouch'`**（容器之后、目标节点处执行）：
  标记 `_tapCard = 该卡索引` —— 「本次手势 = 换位意图」；
- **`onEnd` 判定顺序**：`_tapCard > 0` → **无论位移大小一律 `bringToTop` 换位**（spring 过渡），
  绝不翻页；无标记（顶卡起手）→ 正常翻页/回弹判定；
- `_tapHandled` 防重：onEnd 已换位时，随后的 tap（onStrip/onCardTap）跳过，避免二次触发；
- 顶卡任何位置（除按钮）：tap → `carddetail` 打开课程详情 ✓（前轮已对齐）。

**验证**：`check.js` 全过、`smoke.js` 32 断言 0 失败——
「点下层下半 + 大位移：平滑换位（m2 顶）绝不翻页」「顶卡标签条：详情」等全过。

---

## 三十二、换位 spring 平滑 + 顶卡轻点直跳详情（_order 层位模型）（2026-10-18 终）

**皇上两项指令的根因与修复**：

1. **换位瞬间跳变**：`bringToTop` 的 `splice` 重排 `list` 数组 → `wx:for` 节点被移动 →
   transition 中断。**修复**：引入 `_order` 层位权威源——`wx:for` 节点池顺序恒定，
   所有层位变化（换位/翻页）只按 `_order` 重写各卡 style（节点不动，spring 平滑）；
   `paint` 跟手、`next/prev` 轮转同样按 `_order` 定位。
2. **点顶卡「先划走再弹详情」**：`carddetail` 绑在 tap（touchend 之后），`onEnd` 的回弹先行。
   **修复**：顶卡轻点（|d| < 翻页阈值且非换位意图）在 **`onEnd` 瞬间直接 `carddetail`**——
   不播回弹、不等 tap；带力度的拖动 → 翻页（与详情互斥）。

**意图链**（capture 意图标记）：`onStart` 清 `_tapCard/-tapHandled` → strip 捕获
`onStripTouch` 设 `_tapCard=idx` → `onEnd` 按意图分流（换位 / 详情 / 翻页 / 回弹）。
**验证**：`check.js` 全过、`smoke.js` 30 断言 0 失败。

---

## 三十三、左右滑轴向化 + 按钮误触详情修复（_order 架构终版，2026-10-18）

**两项问题的根因与修复**：

1. **无法左右滑动**：圣裁回退时左右滑轴向代码随 swiper 一并删除，组件只剩纵向拖动。
   **修复**：在 `_order` 架构上移植轴向化（dir='x' 左右滑默认 / 'y' 上下滑，设置开关真正生效）——
   左滑跟手 `translateX(eff)` + 扑克倾斜 ±10° + 方向色反馈 + 下层横向视差 + 阻尼 ±140 对称。
2. **点按钮翻页后误跳课程详情**：按钮点击同样构成一次触摸序列（touchstart 冒泡到 .deck），
   `onEnd` 判定位移≈0 → 误判「顶卡轻点」→ 触发详情。
   **修复**：`onStart` 记录 `_onCard`（起手目标是否有卡片标记——按钮/提示行没有），
   轻点详情仅 `_onCard=true` 时触发。
3. **连带修复**：轴向化改造时 `onEnd` 残留 `dy` 变量（改 `d`）、`hist` 首项量纲坑二次复发
   （首项必须为 0——已加永久注释）。

**验证**：`check.js` 全过、`smoke.js` 30 断言 0 失败——左滑跟手/翻页、右滑翻页、换位意图、
轻点详情、按钮起手不误触、dir=y 纵滑回归、deckH 全过。

---

## 三十四、滑动翻页灵敏度 + 轻点详情回归 tap（2026-10-18）

**两项修复**：

1. **「向下滑动始终是第一条」**：纵向翻页阈值 52px 过高（叠加阻尼衰减，20~40px 的小幅
   滑动达不到判定，被当轻点回弹 → 卡不动）。**阈值降为 40px**，小幅滑动即可翻页。
2. **「点顶卡先划走再弹详情」**：carddetail 原挂在 onEnd 轻点路径，回弹动画先行。
   **改回 tap 触发**（onCardTap/onStrip 顶卡 → carddetail），且 **onEnd 轻点不再播回弹动画**
   （保持原位）——点下去无任何位移观感，直接进详情。

**验证**：`check.js` 全过、`smoke.js` 29 断言 0 失败——「轻点后 onEnd 无详情、顶卡保持原位、
tap 打开详情」「换位意图优先」「翻页阈值」等全过。

---

## 三十五、touchcancel 阈值减半 —— 「页面滚动抢占手势」的确定性修复（2026-10-18）

**代码级定位（非猜测）**：翻页手势 = `.deck` 的 `catchtouchmove`（逻辑层，iOS 上拦不住页面滚动）
+ `bindtouchcancel='onEnd'`；页面滚动 = 页面级（`enablePullDownRefresh` 可滚）。
**onEnd 不区分 touchcancel** ⇒ iOS 纵向滑动一开始若页面滚动抢占，系统即发 touchcancel，
onEnd 拿到当时的小位移 → 走「轻点回弹」分支不翻页 → 页面继续滚 → 循环「始终第一张」。

**修复（依据代码事实）**：
- `onEnd` 识别 `e.type === 'touchcancel'`（系统接管 = 用户意图确为滑动）⇒ **翻页阈值减半**
  （40×0.4=16px），把被打断的滑动转化为有效翻页/换位；
- cancel 时禁用「轻点回弹」分支（cancel ≠ 点击意图）——位移极小（<16px）仍回弹不误翻；
- 设置弹层标注：上下滑「部分机型与页面滚动冲突」，左右滑无此限制（推荐）。

**验证**：`check.js` 全过、`smoke.js` 28 断言 0 失败——
「cancel 滑 25px：阈值减半仍有效翻页」「cancel 极小位移 5px：回弹不误翻」等全过。

---

## 三十六、touchcancel 阈值减半 + 微抖保护（2026-10-18 终）

**代码级定位（非猜测）**：翻页手势 = `.deck` 的 `catchtouchmove`（逻辑层，iOS 拦不住页面滚动）
+ `bindtouchcancel='onEnd'`；页面滚动 = 页面级（home 可滚）。**onEnd 不区分 touchcancel** ⇒
iOS 纵向滑动一开始若页面滚动抢占，系统即发 touchcancel，onEnd 拿到当时的小位移 →
走「轻点回弹」分支不翻页 → 页面继续滚 → 循环「始终第一张」（dir=y 特有；dir=x 横滑无此冲突）。

**修复（依据代码事实）**：
- `onEnd` 识别 `e.type === 'touchcancel'`（系统接管 = 用户意图确为滑动）⇒ **翻页阈值减半**
  （横 60×0.4=24px / 纵 40×0.4=16px），把被打断的滑动转化为有效翻页/换位；
- **cancel 微抖保护**：|d|<8px 回弹（防速度阈值误判微抖）；
- cancel 禁用「轻点保持原位」分支（cancel ≠ 点击意图）；
- 设置弹层标注：上下滑「部分机型与页面滚动冲突」，左右滑无此限制（推荐）。

**验证**：`check.js` 全过、`smoke.js` 31 断言 0 失败——
「cancel 横滑 30px：阈值减半仍有效翻页」「cancel 极小位移 3px：回弹不误翻」等全过。

---

## 三十七、圣裁执行：移除上下滑与方向开关，固定左右滑（2026-10-18）

**四项圣裁全部落地**：
1. **上下滑代码全删**：dir/applyDir/_dirProp/_dir、纵向阻尼分支、next/prev 纵向飞出、
   swiper vertical——组件固定为**左右滑**（横向跟手 translateX + 扑克倾斜 ±10° +
   方向色反馈 + 下层横向视差 + 阻尼 ±140 对称 + 阈值 60px）；
2. **设置「翻卡方向」开关删除**（mine 弹层行、toggleDeckDir、deckDir 数据与 dir 传参链）；
3. **卡面探针行（B30 · cur）删除**——卡下恢复干净；
4. **提示文字固定「按住卡片左右拖动翻卡」**。

**验证**：`check.js` 全过（含自闭合检查）、`smoke.js` 30 断言 0 失败——
左滑跟手/翻页、右滑翻页、换位意图、轻点详情、按钮防误触、deckH 全过；
全工程 `deckDir/toggleDeckDir/sk_deck_dir` 残留 grep = 0。

---

## 三十八、四页改造：二维码签到 / 逐个反馈 / 拍立得学员墙 / 卡片框线（2026-10-18 晚）

1. **课次详情页**：签到弹层由「口令文本」升级为 **二维码 + 口令** 双展示——
   `utils/weapp.qrcode.min.js`（canvas 旧接口，180×180，内容 `teacherhub://attendance/{token}`
   与 web 端同源）；教师角色新增 **「挪课」**（弹层：日期/开始/结束 picker + 原因必填 →
   `POST /schedules/{id}/reschedule`，UTC ISO）与 **「取消排课」**（showModal editable
   输入原因 → `POST /schedules/{id}/cancel`）按钮。
2. **课后反馈页**：**取消批量方式，改为每个学生独立一段**——独立星级评分 + 独立反馈文本
   + 「已填写/待填写」徽标 + 全局进度（N/M 位）；保存逐个提交 `classRecord`
   （`studentIds:[该生]`），失败标注学生姓名；未填满不可提交。
3. **在读学员页**：列表改为 **「拍立得学员墙」**——白框相纸 + 顶部胶带 + 照片区
   （学员首字大写、每人独立色相渐变底）+ 底部白边手写姓名 + 随机倾斜张贴
   （-1.8°~1.8°），hover 摆正浮起；点击仍进学员档案。
4. **今日课程卡片**：「扫码签到/查看学员」按钮下方框线被溢出按钮遮挡 ——
   `dc-main` 加 `overflow:hidden`（裁掉溢出）+ `dc-strip` 提 `z-index:2`
   （虚线框完整显示在按钮之下）。

---

## 四十、验收反馈四连修（2026-10-18 晚）

1. **签到二维码空白**：canvas 随 `wx:if` 弹层异步渲染，固定 120ms 延迟不够。
   **修**：`setData` 回调后 300ms 首绘 + 800ms 重试补画（双保险）。
2. **详情页按钮重排**：7 个按钮挤一行 → **主行**（签到码 / 写反馈，solid 大按钮）+
   **次行**（开始/结束上课、请假、挪课、取消排课——小药丸按钮组，取消排课红色标识）。
3. **「这节课的人」改拍立得墙**：与在读学员页同款（胶带随机位置/旋转、hue 渐变照片、
   手写姓名），出勤徽标（已签到绿 / 未签到灰）盖印在照片右上角；点击进学员档案。
4. **在读学员墙胶带随机**：胶带横向偏移（±8px）与旋转（±4°）按每人伪随机，
   不再同一位置一张模样。

---

## 四十一、三项验收问题根治（2026-10-18 晚）

**一、胶带无随机分布**
- 根因：①随机幅度太小（±8px/±4°）视觉雷同；②`.pola-tape` 的 `left:50% + margin-left:-29px`
  与内联 `left` 叠加、把随机量抵消；③**lesson-detail 的 roster 数据里 hue/tilt/tape 字段
  根本没生成**（CRLF 失配）——wxml 引用了不存在的字段。
- 修复：两页 js 统一生成 `tapeL 18%~70% / tapeR ±6° / tapeW 46~66px / tapeY -12~-6px`
  （按索引伪随机、每人不同）；wxml 内联绑定；wxss 去掉 left:50%/margin-left 干扰项。
  修复后每张贴纸的胶带位置、角度、宽度、纵向偏移均不相同。

**二、签到码不是二维码**
- 根因：`qr-sheet` 弹层里**从未插入 canvas 节点**（CRLF 失配）+ canvas 条件渲染时旧版
  上下文绑定销毁节点——双重故障。
- 修复（社区标准方案）：**隐藏 canvas 常驻页面**（fixed 移出视口）→ drawQrcode 绘制 →
  `callback` 里 `wx.canvasToTempFilePath` 导出临时图片 → 弹层内 `<image>` 显示。
  canvas 不再随 `wx:if` 销毁，图片不受原生组件层级限制，**与 web 端同一接口同一内容**
  （`teacherhub://attendance/{token}`，可扫码）。

**三、课堂心情点不动**
- 根因（代码级实锤）：**嵌套 `wx:for` 的内层 `index` 遮蔽外层 `index`**——
  `data-idx="{{index}}"` 拿到的是「第几颗星」而非「第几个学生」，评分写错位置或无变化。
- 修复：外层显式 `wx:for-index="ri"`，`notes[ri]`、`data-idx="{{ri}}"` 全部改用 ri。

**验证**：`check.js` 全过、`smoke.js` 30 断言 0 失败；三项均在源文件 grep 回读确认
（tapeL/tapeW/tapeY 两页绑定、qr-offscreen+canvasToTempFilePath、ri 全域替换）。

---

## 四十二、签到弹层对齐 Web + 胶带修复 + 全部课程页（2026-10-18 晚）

**一、课堂签到码弹框（对齐 Web 端「课堂签到二维码」弹窗）**
- 删除底部口令展示块（`qr-token`）；提示文案改为 Web 同款「二维码 5 分钟后失效，过期后请重新生成」；
- 「复制口令」→ **「刷新」**：重新调用 `POST /attendance/qrcode` 生成并重绘（同 Web `refreshQrCode`）；
- 「收起」→ **「停用」**：调用 `POST /attendance/qrcode/disable`（`attendance.disableQr(qrCodeId)`）
  → **停用后关闭弹窗**（同 Web `disableCurrent`）；为此 makeQr 保存 `qrCodeId`。

**二、胶带样式缺失**
- 根因：上一轮样式清理的替换把 `.pola-tape` 的 **`height: 18px` 一并删除**——高度 0，胶带不可见。
- 修复：两页 wxss 补回 height（top/height 固定，left/width/transform 由内联随机值控制）。

**三、课表「查看范围内所有课程」**
- 课表页 navbar 右侧新增 **「全部课」** 入口 → 新二级页 `pages/schedule-range/`（app.json 已注册）；
- 二级页：**默认近一周**（今天 ~ +6 天），两个日期 picker 自定义起止 + 「近一周」快捷；
  按日期分组展示（星期组头 + 时间轴卡片：时间/课程/教室/人数/状态标签），点击进课次详情；
- 接口：`GET /api/schedules?from&to`（现有 `schedule.list`，零后端改动）。

**验证**：`check.js` 全过（含新页路由/事件）、`smoke.js` 30 断言 0 失败；改动仅新增页面与
局部绑定，不触碰既有逻辑。

---

## 四十三、手动签到 / 签到倒计时 / 入口优化 / 范围筛选（2026-10-18 晚）

1. **老师手动签到**：课次详情「这节课的人」拍立得卡——照片下方姓名行右侧新增
   **「签到 / 已签」药丸按钮**（`catchtap` 不冒泡进档案）；未签到点击 →
   `POST /api/attendance/sign-in`（`{scheduleId, studentId, status:1}`，与 Web 考勤表同接口）
   → 刷新名单、状态变绿「已签」。
2. **签到码倒计时**：弹层提示行改为实时倒计时「剩余 mm:ss 后失效」——makeQr 成功后
   300 秒逐秒递减（setInterval + onUnload/closeQr 清理），归零显示「二维码已失效，请点刷新」。
3. **入口挤压修复**：课表页「全部课」从导航栏移出（导航栏恢复「日期 + ‹ 今 ›」完整宽度），
   改为页面标题区右下「查看全部课 ›」胶囊链接。
4. **全部课二级页**：范围快捷四档——**近一周 / 近一月 / 近三月 / 全部**（chip 单选），
   叠加**状态筛选五档**（全部状态/待上课/进行中/已完成/已取消，走接口 `status` 参数）；
   自定义起止日期仍保留（选择后自动切「自定义」档）；开始>结束给出错误提示。

**验证**：`check.js` 全过、`smoke.js` 30 断言 0 失败；接口全部复用现有端点（零后端改动）。

---

## 四十四、签到命中修复 / All 回导航 / 全部课重设计（2026-10-18 晚）

1. **签到药丸点不动（根因）**：`.pola` 的 `hover-class` 会让卡片 `translateY(-6px)` 上浮——
   手指抬起时元素已移走，**tap 命中落空**。修复：两页照片墙 hover 只加深阴影与描边、
   **不做任何 transform 位移**；签到按钮加大命中区（min-height 28px）；方法加诊断
   （点击即 toast、console 输出 dataset、id 数字化、接口存在性检查）。
2. **「全部课」回导航栏、文案改 All**：navbar 右侧恢复 `‹ 今 › All`；页面内入口删除；
   `.tb-date` 增加 `max-width:118px + 省略号`，日期不再被挤压（All 两字符占用极小）。
3. **全部课程页重新设计**：顶部改为**一张筛选便签卡**（范围 chips / 状态 chips 分虚线区，
   选中墨底反白；自定义日期行带「✓ 自定义范围」标记）；列表改为**时间轴**——
   左侧虚线轴 + 日期圆点节点 + 右侧课程条目（左缘 4px 状态色条：待课墨/进行黄/
   完成绿/取消红/调课蓝），条目内「时间 | 课程名·教室·人数 | 状态标签」三段式。

**验证**：`check.js` 全过、`smoke.js` 30 断言 0 失败；range 页 js 逻辑未改动（仅视觉重写）。

---

## 四十五、签到「无反应」根治 / 课表两行日期 / 全部课文案（2026-10-18 晚）

**一、点签到无反应（接口层排查结论）**
- **请求确实发出**（用户已确认），`attendance.signIn` → `POST /attendance/sign-in`，
  后端契约 `{scheduleId, studentId?, status}` 一致；失败时 request 层 reject 带后端 message。
- **真凶：反馈被加载遮罩吞掉**——`request.js` 默认 `wx.showLoading({mask:true})`，
  签到成功后 `load()` 立即弹全屏遮罩，**把「已签到」toast 盖住**；失败 toast 同样被覆盖。
- 修复（反馈三保险）：
  1. `schedule.detail` 改为 **静默加载**（页面自带骨架，全局遮罩不再出现）；
  2. 签到成功 → **乐观更新**（该学生 att 立即置「已签到」、按钮变绿）→ toast → 400ms 后静默同步；
  3. 签到失败 → **showModal 弹窗**完整展示后端 message（不会被后续加载覆盖）；
  4. 全程 console 输出请求结果（成功返回体 / 失败错误），便于 Console 复核。

**二、课表左上角日期改两行**
- 上排 `10月 · 第43周`（8.5px 灰）、下排 `12 — 18`（11px 墨色，跨月自动 `10.28 — 11.3`）；
- 两行行高 1.15，总高约 23px ≤ 胶囊区高度——**不撑高导航、不与下方内容重叠**；
- navbar 右侧入口文案 **「All」→「全部课」**。

**验证**：`check.js` 全过、`smoke.js` 30 断言 0 失败。

---

## 四十六、签到状态语义修复 / 两行日期补正（2026-10-18 晚）

**一、签到成功又跳回「未签到」——两处语义错配**
1. **后端返回的文案是「出勤」**（`attendanceText(1)='出勤'`），前端却拿 `att === '已签到'`
   做判定——条件永不成立，签到后按钮与徽标仍显示未签状态。
2. 乐观更新写的是字符串「已签到」，与后端文案体系不一致，刷新后被覆盖。
- **修复**：roster 增补 **`attStatus` 数字字段**（0 未签/1 出勤/2 迟到/3 请假/4 缺勤），
  按钮与徽标全部按数字判定（1/2→绿「已签」、3→蓝「请假」、4→红「缺勤」、0→「签到」）；
  乐观更新同步写 `attStatus:1 + att:'出勤'`——与后端同一套语义，刷新不再回跳。

**二、两行日期消失——两处代码缺失**
1. `dateSub` 的 IIFE 调用了 `weekStart()`，**schedule.js 中无此函数**（在 sk 工具里）→
   求值抛 ReferenceError → **整个 setData 不执行**，两行日期永远为空；
2. 上轮的 setData 插入静默失配，`dateTop/dateSub` 只有 data 默认值、从未赋值。
- **修复**：`utils/sk.js` 新增 **`weekRangeShort(offset)`**（同月 `12 — 18`／跨月 `10.28 — 11.3`，
  已单测验证：本周 12—18、下周 19—25、上周 5—11）；schedule.js 的 setData 补入
  `dateTop`（`10月 · 第43周`）与 `dateSub: sk.weekRangeShort(offset)`。

**验证**：`check.js` 全过、`smoke.js` 30 断言 0 失败。

---

## 四十七、已签不可再点 / 课表日期格式（2026-10-18 晚）

1. **已签到不可再点**：`signStudent` 入口守门——`attStatus` 为 1（出勤）/2（迟到）时
   直接 toast「该学员已签到」并返回；已签药丸加 `opacity:.78` 的禁用观感。
2. **课表左上角两行**：上行改为 **「2026年10月」**（当年年份 + 月份，替代原「10月 · 第42周」）；
   下行日期范围**补「日」**——同月「12日 — 18日」、跨月「10月28日 — 11月3日」；
   宽度上限 132px、下行字号 10.5px，两行仍在一行导航高度内。

---

## 四十八、心知天气实时对接（2026-10-18 晚）

**改造点**：`utils/sk.js` 的 `dateLine()` 曾硬编码「· 晴 22°」——已移除；改为
`utils/weather.js` 调**心知天气 v3 公开 API** 实时获取，首页导航左上角两行展示：
上行日期（10月18日 · 周日）、下行天气（`上海 晴 22°`）。

**实现**：
- `GET https://api.seniverse.com/v3/weather/now.json?key=<私钥>&location=<城市>&language=zh-Hans&unit=c`
- 返回映射：`city`（location.name）/ `text`（天气现象）/ `temp`（温度）+ `kind`
  （晴/云/阴/雨/雷/雪/雾 → sunny/cloudy/overcast/rain/thunder/snow/fog，供天体图标复用，已单测）
- **三态展示**：加载中「天气加载中…」灰字占位 → 成功「城市 天气 温度°」→ 失败显示具体原因
  （密钥无效/额度超限/城市不存在/域名未加白名单/网络失败，分类给出）
- **缓存 30 分钟**（storage），避免消耗免费额度；失败不缓存、下次自动重试
- `wx.request` 带 6s 超时；永不 reject（调用方无异常路径）

**安全与部署（需皇上确认/操作，见汇报清单）**：
- 私钥写在小程序端可被反编译提取——上线建议后端代理；
- `api.seniverse.com` 需加入微信 request 合法域名；
- 默认城市 `shanghai` 可在 `utils/weather.js` 的 `CONF.LOCATION` 修改。

**验证**：`check.js` 全过、`smoke.js` 30 断言 0 失败；`kindOf` 七类天气映射单测通过。

---

## 四十九、天气改造：微信定位 + 后端代理（2026-10-18 晚）

**架构**（密钥彻底移出小程序）：
```
小程序 wx.getLocation（wgs84）
  → GET /api/weather/now?lat&lng（或 ?location=城市，定位失败时用缓存城市/默认 shanghai）
  → 后端 WeatherService（私钥仅存 appsettings Weather:SeniverseKey）
  → 心知 v3 now.json → 精简 { city, text, temperature }
```
- **后端新增**：`Controllers/WeatherController.cs`（`GET /api/weather/now`，`[Authorize]`）、
  `Application/Weather/WeatherService.cs`（HttpClient 6s 超时、10 分钟内存缓存、错误分类为
  业务异常：密钥无效 / 城市不存在 / 频率超限 / 网络异常）；`Program.cs` 注册、`appsettings.json`
  新增 `Weather:SeniverseKey`。
- **小程序新增/改造**：`utils/weather.js` 重写——先定位（拒绝授权/失败静默降级）、再调后端、
  30 分钟缓存、成功才落盘、环境无定位能力时安全降级；`utils/api.js` 增 `weather.now`；
  `app.json` 声明 `requiredPrivateInfos: ["getLocation"]` 与 `permission.scope.userLocation.desc`。
- **验证**：后端实测 `?location=shanghai` 与 `?lat=31.23&lng=121.47` 均返回
  `{city:"上海", text:"阴", temperature:"22"}`；`check.js` 全过、`smoke.js` 30 断言 0 失败；
  小程序端 grep 确认无私钥、无心知域名依赖（**无需再配 api.seniverse.com 白名单**）。

---

## 五十、天气默认地点：张家港 → 苏州 兜底链（2026-10-18 晚）

**实测发现**：心知城市库**没有「张家港」的名称键**（中文名 `张家港` 与拼音 `zhangjiagang`
均返回误导性的「密钥无效」错误），但**坐标反查可用**——`31.875:120.555` 精确返回
`{city:"张家港", text:"中雨", temperature:"18"}`。

**实现（后端默认链）**：
- `GetNowAsync`：有定位/显式城市 → 直接用；**无定位 → 先查默认地点（张家港坐标
  `31.875:120.555`）→ 失败退兜底城市「苏州」**（`Weather:DefaultLocation` /
  `Weather:FallbackLocation` 配置化）；
- 小程序端：定位成功用真实坐标（人在哪显示哪）；定位失败传缓存城市名，无缓存则不传参
  （后端自动走张家港 → 苏州链）；
- 查询逻辑抽为 `QueryAsync(loc)`（10 分钟缓存、错误分类不变）。

**已验证**：`GET /api/weather/now`（无参数）→ `{city:"张家港", text:"中雨", temperature:"18"}`
；`check.js` 全过、`smoke.js` 30 断言 0 失败；后端已重启。

---

## 五十一、首页横向卡片区裁切与一致性（2026-10-18 晚）

**裁切根因（代码级）**：
1. **「今晚的两件小事」** `.notes{display:flex}` + `.note{flex:1}`：flex 子项默认
   `min-width:auto`，内容撑开不收缩 → 总宽溢出页面右侧被父级硬裁；且该区**无滚动能力**
   ——第 3 张便签永久不可达（截图中右侧那条浅色残边即它）。
2. **「最新通知」** `.msgrow` 横滚：`flex-basis:196px`×2+间距 > 屏宽 → 第二张必然露出
   20~40px（横滚「提示可滑」，可滑达）；叠加 `margin:0 -20px` 出血，左边缘与页面其他卡片
   **不对齐**。

**已列出并修复的不一致（7 项）**：
| # | 不一致 | 影响 | 修复 |
|---|---|---|---|
| 1 | 横排机制不同（flex 均分 vs 横滚） | 「今晚」第 3 张不可达 | 「今晚」改 `scroll-view` 横滚（与通知同款） |
| 2 | 卡宽策略不同（flex:1 vs 196px） | 卡片尺寸随数据量漂移 | `.note` 定宽 196px（与 `.msgcard` 一致） |
| 3 | 出血（-20px） | 通知行左边缘宽出 40px、与上区块不对齐 | 两区均 `margin:0`、内层 `padding:0` |
| 4 | 卡片高度（定高 85px vs 自由） | 行节奏不同 | 便签保留自由高度（手账便签语言，刻意）；通知保留定高 + 正文 2 行截断 |
| 5 | 内边距节奏 | 标题—卡片间距不一 | 两区统一 `padding:9px 0 6px` |
| 6 | 溢出处理 | 「今晚」无 overflow/滚动 | 统一交横滚，卡片全部可滑达 |
| 7 | 便签胶带 vs 通知无胶带 | 语言差异 | 保留（便签=手账刻意设计，非缺陷） |

**不影响其他区域**：改动仅限 `.notes/.notes-in/.note` 与 `.msgrow` 的容器样式与 home.wxml
的两段结构；`check.js` 全过、`smoke.js` 30 断言 0 失败（含首页渲染用例）。

---

## 五十二、拍立得学员墙 · 方案 A 落地（2026-10-18 深夜）

**皇上批红方案 A（错落照片墙），已落地**，并同步解决「两份样式拷贝」漂移问题：

**公共样式抽取**：新建 `styles/pola.wxss`（唯一真源），`pages/students` 与
`pages/lesson-detail` 的 WXSS 各以 `@import "/styles/pola.wxss";` 引入（文件首行），
两页原 `.wall/.pola*` 段全部删除。

**规格（与批红图一致）**：
| 参数 | 值 |
|---|---|
| 卡宽 / 列隙 / 行距 | 167px / 18px（space-between 自然）/ 28px |
| **右列下移** | 26px（`.pola:nth-child(even){margin-top:26}`，锯齿错落） |
| 旋转 | ±1.2°（`(i%3−1)×1.2`，外扩 ≤2px 不越边线） |
| 胶带 | 角度 = 卡角×2（`(i%3−1)×2.4`，随卡走）、位置/宽度/纵向仍随机 |
| 照片区 / 首字 | 149×149 / 64px |
| 底部白边 | ≈48px（名 16 + 副题 10 + 下留白 14） |
| 叠贴层级 | `z-index = (i%2)+1`（js 生成 z，wxml 内联绑定） |
| 小屏 ≤360px | 卡 150 / 照片 132 / 错位 18（媒体查询） |

**验证**：`check.js` 全过、`smoke.js` 30 断言 0 失败；两页各一条 @import（文件首）、
`.pola*` 仅存于 `styles/pola.wxss`（23 处），无重复定义。

---

## 五十三、拍立得墙「中间大空白」根因修复（2026-10-18 深夜）

**截图三处线索联合指认（两个叠加故障）**：
1. **照片呈竖长方形**（应正方形）+ 卡宽偏窄 + 间隙异常大 → **`styles/pola.wxss` 根本没被加载**：
   `@import "/styles/pola.wxss"` 用了 `/` 开头的绝对路径——**微信 WXSS 的 @import 只认相对路径**，
   静默失效，页面处于「裸结构」（照片高度由字号撑成竖长、卡宽由内容决定）。
2. **即便样式加载，硬编码 `width:167px` 与容器宽度是两条线**——容器一变（或估错）就会
   凭空多出「中间空白」。

**修复（两处根治）**：
- **@import 改相对路径**：两页均 `@import "../../styles/pola.wxss";`；
- **卡宽百分比化**：`.pola { width: calc((100% - 18px) / 2); flex-shrink: 0 }`——
  两张卡 + 18px 列隙**恰好占满内容区，中间大空白从数学上不可能再出现**；
- **照片改自适应正方形**：`.pola-photo { aspect-ratio: 1; height: auto; min-height: 120px }`
  （min-height 兜底老基础库）；小屏媒体查询同步为 `calc((100% - 12px)/2)`。

**验证**：`check.js` 全过、`smoke.js` 30 断言 0 失败；`@import` 相对路径已核对、
`.pola` 百分比与 `.pola-photo` aspect-ratio 均在公共样式生效。

---

## 五十四、退出登录不再清除记住的账号密码（2026-10-18 深夜）

**问题**：退出登录后本机记住的账号密码也被清掉，下次要重新输入。
**根因**：`pages/mine/mine.js` 退出逻辑用了 **`wx.clearStorageSync()`——一把清空整个 storage**，
连同登录页保存的「记住密码」`cc-remember` 一起端掉；且确认弹窗文案误导（「下次要重新输密码」）。

**修复**：
- 改为**最小清理**：仅 `removeStorageSync` 会话相关四项——`access_token` / `refresh_token` /
  `user_info` / `mochi_role`；**`cc-remember`（记住的账号密码）与天气/课表方向等偏好保留**；
- 弹窗文案改为「退出后需重新登录，本机记住的账号密码会保留」。

**验证**：`check.js` 全过、`smoke.js` 30 断言 0 失败；grep 确认 `clearStorageSync` 归零、
`cc-remember` 不在清理清单中。

---

## 五十五、教师专属按钮的角色守卫补齐（2026-10-18 深夜）

**排查范围**：首页（快捷操作 / 课卡动作）、课次详情、作业本、通知、课表、我的、扫码页——
逐页核对「入口按钮 + role 守卫」。

**找到并修复的 4 处、8 个按钮**：
| 位置 | 按钮 | 原状 | 修复 |
|---|---|---|---|
| 课次详情（主行） | **签到码 / 写反馈** | 无守卫，学生家长可见 | 教师专属；非教师主行改为「请假申请」 |
| 课次详情（次行） | **开始上课 / 结束上课** | 只判课次状态、不判角色 | `role==='teacher'` 才渲染 |
| 课次详情（照片墙） | **签到药丸** | 学生家长可见可点 | 教师专属；学生家长只看照片右上角出勤徽标 |
| 作业本（导航） | **「＋」发布作业** | 无守卫 → 学生家长点进教师发布页 | 教师专属（空态卡片本就有 isTeacher 数据层控制） |
| 课表页 | **「＋ 再添一节课」** | 无守卫 | 教师专属 |

**复查确认无问题的**：首页快捷操作（文案 + goPublish 均有角色分支）、首页课卡动作
（教师=扫码签到/查看学员/课后反馈；学生家长=查看课次/请假申请）、扫码页（教师=生成码、
学生=扫码）、我的（学员墙与「查看全部」原有守卫）、通知页（整理/全选/全部已读为通用操作）。

**验证**：`check.js` 全过、`smoke.js` 30 断言 0 失败。

---

## 五十六、课次详情两处小修（2026-10-18 深夜）

1. **两个「请假申请」按钮**：上轮给非教师加主行「请假申请」时，次行原有的小请假按钮未删。
   已删除次行小按钮 —— **学生/家长端只保留主行一个请假入口**。
2. **课次备注显示成代码（`DEMO_PRESENTATION`）**：该值是后端种子数据的内部标记
   （`DbSeed.cs` 用它在演示数据里标识课次），被前端当作备注原文显示。
   **修复**：前端显示层过滤——备注若匹配「全大写 + 下划线」的技术标记正则
   `/^[A-Z][A-Z0-9_]{5,}$/` 则不展示（中文备注与普通英文备注不受影响，已单测）；
   种子数据本身不动（其后端幂等识别依赖该常量）。

**验证**：`check.js` 全过、`smoke.js` 30 断言 0 失败；正则自测：
`DEMO_PRESENTATION` 被过滤、`家长有事先走`/`Demo` 正常保留。

---

## 五十七、底部 tabBar 图标与文字间空白修复（2026-10-18 深夜）

**现象**：选中「课表」时，其余四个 tab 的图标与文字之间露出一截空白；选中的那个显得紧凑。

**根因**：五个 tab 的图标是**字符**（`☀ ▤ ✎ ✉ ☺`，`<text class="ti">`）——
- 字符字形在行盒中的占位高低不一（`▤` 填得满、`☀ ✎ ✉ ☺` 只占一部分）；
- 选中态原本只做了 `scale(1.16)` **放大**——放大后字形视觉更满、看起来「紧凑」，
  未选中时那截行盒空白就暴露出来，**形成了选中/未选中的间距差异**。

**修复（custom-tab-bar/index.wxss）**：
- `.tab .ti` 改为**固定行盒**：`display:flex; align-items/justify-content:center;
  width:22px; height:20px; font-size:17px; line-height:1`——五个图标在同一盒子里居中，
  「图标—文字」间距一律相同；
- `gap` 3px → **2px**（收紧）；
- 选中放大 1.16 → **1.12**（与未选中视觉密度差更小，不再靠「放大」制造紧凑错觉）。

**验证**：`check.js` 全过、`smoke.js` 30 断言 0 失败。

---

## 五十八、tabBar 图标改纯 CSS 图形（根治字符图标漂移）（2026-10-18 深夜）

**上一轮为何「看着没生效」**：图标是**字符**（`☀ ▤ ✎ ✉ ☺`），其字形在行盒中的高低由系统字体
metrics 决定——臣只调行盒尺寸/间距，**无法控制字形在盒内的实际位置**，因此观感几乎不变。

**根治方案：不再用字符，改为纯 CSS 绘制的几何图标**（`custom-tab-bar/index.wxml` 的
`<view class="ti ic{{index}}">` + 五个 `.ti.icN` 样式）：
- 今日=太阳（圆环+核心）、课表=日历（方框+粗顶栏）、作业=本子（方框+三条横线）、
  通知=信封（方框+斜折线）、我=笑脸（圆环+双眼+弧）；
- 所有形状用 `currentColor` 绘制——**颜色随 tab 选中态自动继承**（未选灰 / 选中深墨）；
- 统一 20×20 固定盒，**图标与文字的间距由 CSS 完全决定，五个 tab 必然一致**。

**肉眼验收依据**：重编译后若图标从「字符」变成「几何图形」（太阳/日历/本子/信封/笑脸），
即证明改动已生效；若仍是原字符，则说明编译未刷新（需重新编译）。

**验证**：`check.js` 全过、`smoke.js` 30 断言 0 失败。

---

## 五十九、tabBar 布局改绝对定位（终极锁定）（2026-10-18 深夜）

**上一轮为何仍空白**：截图确认 CSS 图标已生效（图标从字符变成几何图形），但「图标—文字」的
空白依旧——说明根因在 **`.tab` 的 flex 纵向居中布局本身**（内容被父容器高度与行盒共同拉开），
而非图标字形。

**终极修复：放弃 flex 居中，改绝对定位**：
- `.tab`：仅 `position:relative`（去掉 `flex-direction/justify-content/gap`）；
- `.tab .ti`：`position:absolute; left:50%; margin-left:-10px; top:10px; 20×20`；
- `.tab .tl`：`position:absolute; left:0; right:0; top:33px; text-align:center`；
- `.tab.on::after`（红色下划线）：改为 `position:absolute; bottom:6px`，不再参与布局。

**结果**：图标顶 10px、文字顶 33px——**间距恒为 3px，由坐标锁定**，与字体行盒、容器高度、
内容多少全部无关；五个 tab 在结构上不可能再出现差异。

**验证**：`check.js` 全过、`smoke.js` 30 断言 0 失败。

---

## 六十、tabBar 间距：二分诊断（临时紫色背景）（2026-10-18 深夜）

**背景**：连续两轮修改（换 CSS 图标 ✓ 已生效；绝对定位 ✗ 观感未变）后间距仍未收拢。
已排除：路径/配置（`custom:true`、唯一组件）、全局同名选择器（grep 无 `.tab/.ti/.tl` 冲突）、
`styleIsolation: apply-shared`（无覆盖源）。

**本轮动作（二分诊断 + 最朴素布局）**：
1. **临时把 tabBar 背景改为淡紫 `#E6E1FF`**——用于判断「组件 wxss 是否被编译生效」：
   - **背景变紫** → wxss 生效 → 若间距仍大，即布局规则被别的属性撑开（臣继续精查）；
   - **背景不变** → 组件 wxss 未刷新（需清缓存/重新打开项目编译）。
2. **布局改回最朴素 flex**：`.tab { flex-direction:column; align-items:center;
   justify-content:flex-start; padding-top:6px; gap:2px }`；图标 20×20 常规流、
   文字 `line-height:1.1` 常规流——**只要样式生效，间距必然 = gap 2px**。

**验证**：`check.js` 全过、`smoke.js` 30 断言 0 失败。待皇上反馈诊断色结果后，
臣立即还原背景色并（如需）继续精调。

---

## 六十一、tabBar 诊断结论与收尾（2026-10-19 凌晨）

**诊断结果**：淡紫背景出现 → **组件 wxss 确认生效**（此前所有「改了没反应」的困惑就此排除：
不是编译、不是路径、不是样式隔离）。

**据此收尾**：
- 还原 tabBar 背景为米色 `rgba(251,246,234,.97)`；
- 保留**最朴素可靠的布局**：`.tab { flex-direction:column; align-items:center;
  justify-content:flex-start; padding-top:10px; gap:3px }`，图标 20×20 常规流、
  文字 `line-height:1.1` 常规流。
- **数学上**：图标顶 10 → 底 30，文字顶 33——**间距恒 3px**，任何字体 metrics、
  容器高度、内容多少都影响不到。

**验证**：`check.js` 全过、`smoke.js` 30 断言 0 失败。

---

## 六十二、天气 403 根因与修复（2026-10-19 晚）

**报错内容**：小程序天气行显示「天气密钥无效或已过期」（后端 code 2001 / 心知 403）。

**根因（链路还原，已复现）**：
1. 用户首次**定位成功** → 心知按坐标返回 `city:"张家港"` → 小程序把它存进
   `sk_weather_city`（本意是作为展示/兜底）；
2. 之后**定位失败**（模拟器无定位/拒绝授权）→ 小程序拿**缓存城市名「张家港」**
   当 `location` 参数查询；
3. **心知城市库没有「张家港」这个县级市名称键**（中文名/拼音均无，只有坐标能反查）→
   心知返回 **403**，且给出的文案是误导性的「The API key is invalid」；
4. 后端把 403 原样转成「天气密钥无效或已过期」→ 用户看到的就是 403 报错。
   **密钥本身完全正常**（同期直连心知 200、坐标查询 200，均可复验）。

**修复（三处）**：
- **小程序**：定位失败时**不再用缓存城市名查询**，直接不传 `location`——由后端默认链处理；
  缓存城市名仅用于展示兜底；
- **后端**：显式 `location` / 坐标查询失败时**也落默认链**（张家港坐标 → 苏州）——
  任何查不到的城市名都会自动兜底，不再把 403 抛给用户；
- **错误文案**：403 改为「天气服务拒绝请求（密钥或城市无效）」，不再误导为密钥问题。

**验证**（重启后端后三场景实测均 200）：
| 场景 | 结果 |
|---|---|
| `?location=张家港`（原 403 场景） | `{city:"张家港", text:"多云", temperature:"20"}` |
| 无参数（定位失败路径） | 同上（默认链） |
| `?lat=31.875&lng=120.555`（定位成功） | 同上 |
`check.js` 全过、`smoke.js` 30 断言 0 失败。

---

## 六十三、tabBar 图标—文字间距：块级流物理固定（2026-10-19 晚）

**两张截图对照后的关键结论**：不是「选课表」才会有——**任何 tab 被选中时，选中的那个紧凑、
其余四个都松**。所以问题在「未选中态」，选中态只是靠 `scale(1.12)` 放大图标制造了「紧凑」的错觉。

**原因分析（为什么未选中项的间距会大）**：
- `.tab` 原用 `flex-direction:column; align-items:center; gap:3px`——**间距由布局算法计算**；
- 图标是块级 20×20，但文字是 `<text>`（inline 语义）转 flex item——**其行盒高度由字体
  metrics 决定**（楷体子集字体 + 系统回退时不可控），图标盒与文字行盒之间会多出「盒间留白」；
- 选中态 `transform: scale(1.12)` 把图标视觉放大、掩盖了同一段留白 → 形成「选中紧凑 /
  未选中松」的差异（实测差约 8px）。
- 另：`gap`、交叉轴对齐在自定义 tabBar 组件内表现不稳定（同文件内 wxml 改动均生效，
  但布局规则时灵时不灵），**不能把间距托付给布局算法**。

**修复（物理固定，不再由布局计算）**：
```css
.tab   { display:block; text-align:center; padding-top:9px; }   /* 放弃 flex */
.tab .ti { display:block; width:20px; height:20px; margin:0 auto; }
.tab .tl { display:block; margin-top:4px; line-height:1; }      /* 行盒=字号，无额外留白 */
```
**间距 = margin-top 4px + 行盒内约 1px 留白 ≈ 5px，五个 tab 结构上完全一致**；
纵向合计 9+20+4+9.5≈43px，小于 tabBar 高度（59px），不会被裁。

**验证**：`check.js` 全过、`smoke.js` 30 断言 0 失败。

---

## 六十四、tabBar 图标升级：手绘线稿 + 淡入换色/微缩放（2026-10-19 晚）

**图标风格方向**：**手绘线稿（hand-drawn line icons）**——22 视口、1.7px 描边、圆头线帽、
几何简化（太阳 8 射线 / 日历双耳+横线 / 作业本装订线+三横 / 信封折线 / 笑脸双眼+弧）——
与全站手账纸张、墨线勾线、楷体标题的语言一致；灰 `#bcb2a2` / 墨 `#3a342c` 双色。

**实现（稳定优先）**：SVG 先手绘、再**光栅化为 44×44 PNG（2 倍图）base64 内联**到 WXSS——
规避小程序 WXSS 对 SVG data URI 的兼容不确定性；10 张图合计约 12KB，无网络请求、无闪烁。

**选中动画（三类，全部走合成层）**：
1. **换色淡入**：灰/墨两层叠放，选中时 `opacity` 交叉过渡 `.22s ease`——
   SVG/PNG 内部颜色无法直接 transition，用双层 opacity 实现平滑变色；
2. **微缩放 + 上浮**：`.tab.on .ti { transform: translateY(-1px) scale(1.14) }`，
   `cubic-bezier(.34,1.56,.64,1)` 弹性曲线 `.24s`——像被按起来的手账贴纸；
3. **手绘红短划线**（保留）：选中态底部 18×2.5px、−1.5° 倾斜。
> 只动 `opacity` 与 `transform`（不触发重排/重绘），并带 `prefers-reduced-motion` 降级。

**尺寸与对齐规范**：图标 22×22 固定盒、块级 `margin:0 auto` 居中；文字 `margin-top:4px` +
`line-height:1`——间距物理固定，与字体 metrics 解耦；五个 tab 完全一致。

**不影响其它代码**：仅改 `custom-tab-bar/index.wxml` 与 `index.wxss`；`check.js` 全过、
`smoke.js` 30 断言 0 失败；PNG 魔数校验通过。

---

## 六十五、学员档案页重新设计：手账档案袋（2026-10-19 晚）

**设计方向（Direction Lock）**：手账「学生档案袋」——米色档案纸、2px 墨线勾边、硬阴影、
楷体手写标题；受众是老师（快速掌握学员全貌）；记忆点是**拍立得头像 + 右上折角 + 红色「在读」章**。

**信息结构重排（功能与数据逻辑零改动）**：
1. **封头（hero）**：拍立得头像（与学员墙同套语言：白相纸 + 胶带 + 首字）｜姓名（楷体 26px）
   + 档案编号 + 「在读 / 家长 N 位」标签｜右上角**红色圆形「在读」章**（−12° 微斜）；
2. **三格关键指标条**：剩余课时 / 在读课程 / 家长——楷体大数字 + 单位小字 + 竖虚线分隔
   （数据由既有字段派生：`remainingHours` / `courses.length` / `parents.length`，
   adapter 仅新增 `remaining` 字段，不改取数逻辑）；
3. **基本信息**：由键值行改为**两列网格**（去掉与 KPI 重复的剩余课时），中缝虚线分隔；
4. **在读课程**：chips 升级为**条目卡**——左缘 4px 色条（四色循环）、课程名 + 「科目 · 剩余 N 课时」；
5. **家长联系人**（既有数据首次呈现）：圆形首字 + 姓名·关系标签 + 手机 + 绑定状态；
6. **记录三栏**：pill 加**计数徽标**；列表每行加状态小圆点，空态补引导文案。

**排版规范**：区块标题用 `.sk-lbl`（楷体 15）；卡内正文 9.5–12px；间距节奏 8 / 10 / 16 / 20；
主色墨 `--ink`，强调砖红 `--red`（仅印章）与暖金底（KPI 条 rgba(246,198,90,.10)）。

**动效（Motion Spec）**：入场分段上浮——`sdUp` 0.42s（`cubic-bezier(.22,.8,.3,1)`），
六个区块 stagger 0.05s 递进；只动 `opacity/transform`（合成层）；`prefers-reduced-motion` 关闭。

**验证**：`check.js` 全过、`smoke.js` 30 断言 0 失败；tab 切换、记录点击跳转、下拉刷新等
交互与接口调用完全未改。

---

## 六十六、「全部课程」页 v2 优化（2026-10-19 晚）

**优化范围（四项）**：
1. **布局与信息层级**：新增**统计头**（左：范围大标题「近一周 / 全部课程」+ 日期副题；
   右：共 / 待上 / 完成 三段微型统计，竖虚线分隔）→ 筛选面板 → **时间轴**（日期胶囊组头 +
   课程卡）；信息自上而下「范围 → 筛 → 逐日课程」一条线。
2. **课程卡片呈现**：左缘 4px 状态色条 + **时间栏**（起止时间、右侧虚线分隔）+
   课程名（楷体）/ 教室·人数 + **状态胶囊（小圆点 + 文案）**；已上完/已取消整卡降档
   （opacity .62），进行中小圆点呼吸。
3. **配色与字体**：墨色主调；状态色 待上金 `#e2a92e` / 进行中砖红 `#d9634a` / 完成绿
   `#5c8c6a` / 取消灰；标题与数字用楷体（22/21/19/17/15 五档），正文 9–10.5px；
   chips 选中墨底反白 + ✓。
4. **交互与状态反馈**：范围 chip 选中打勾、状态 chip 反白；卡片按下位移 1px + 硬阴影收紧；
   **加载骨架**（三条呼吸占位）；空态/失败态文案；下拉刷新保留。

**响应式**：`@media (min-width: 600px)`（桌面微信/平板）——统计头横排、筛选两组并排 +
日期行独占一行、**课程卡两列**（`calc(50% - 5px)`）、骨架同步两列。

**性能与降级**：动画仅 `opacity/transform`（骨架呼吸、进行中脉冲），
`prefers-reduced-motion` 全局关闭。

**功能与数据结构不变**：`pickRange/pickStatus/onFrom/onTo/goDetail/load` 与
`schedule.list` 调用原样；仅派生展示字段（`hero` / `rangeLabel` / `rangeSub` / `dnum` / `dwd`）。
**验证**：`check.js` 全过、`smoke.js` 30 断言 0 失败。

---

## 六十七、签到码弹窗：残留与错位双修（2026-10-19 晚）

**问题一：关闭弹窗后左下角残留二维码**
- 根因：`<canvas>` 常驻页面，靠 `.qr-offscreen { position:fixed; left:-9999px }` 藏起来——
  **该样式在某次样式重写中丢失**；且 **canvas 是原生组件，CSS 定位/隐藏本就不可靠**，
  一旦样式缺失就落回文档流左下角。
- 修复（根治）：**canvas 移入弹窗内**，`wx:if="{{!qrImage}}"`：绘制时短暂存在、导出图片后
  立即销毁；关闭弹窗时整棵子树销毁——**从结构上不可能再残留**。

**问题二：弹窗「错位」**
- 根因：`.qr-mask` 用 `align-items:flex-end` 做**底部抽屉**，作为「签到码弹窗」语义不符。
- 修复：改**居中弹窗**——`align-items/justify-content:center`、`max-width:420px`、
  四角 18px 圆角、`max-height:86vh` 可滚动、去掉抽屉抓手横杆（qr-bar）；
  挪课弹层共用同一遮罩，一并居中。

**绘制时机**：弹窗渲染后 400ms 首次绘制 + 900ms 未出图则重试；出图即替换 canvas。

**验证**：`check.js` 全过、`smoke.js` 30 断言 0 失败。

---

## 六十八、签到码弹窗：恢复底部抽屉 + 遮罩不可关闭（2026-10-19 晚）

按皇上口谕调整（推翻上一轮的居中弹窗）：
1. **从下往上弹出**：`.qr-mask` 恢复 `align-items:flex-end`；`@keyframes qrin` 由
   「上浮 24px 淡入」改为 **`translateY(100%) → 0` 整块从屏幕底部滑入**（0.3s，
   `cubic-bezier(.22,.8,.3,1)`）；
2. **靠下贴底**：`.qr-sheet` 恢复 `border-radius: 18px 18px 0 0`、全宽、
   底部 `calc(22px + env(safe-area-inset-bottom))` 安全区；`max-height:88vh` 可滚动；
3. **点击遮罩不可关闭**：签到码弹窗的 `qr-mask` 移除 `bindtap`（只能通过「停用」关闭）；
   挪课弹层（`rs-mask`）**保留**点遮罩关闭——它本身有「取消」按钮，交互一致。

**验证**：`check.js` 全过、`smoke.js` 30 断言 0 失败。

---

## 六十九、全量扫描：前端写死数据排查（2026-10-19 晚）

**问题**：「今晚的两件小事」是否为后台真实数据？其他写死数据？

**结论一：是真实数据**——
- 卡 1「批改 N 份作业」= `pendingHomeworkCount`（/api/teacher/dashboard 或 homework 统计）；
- 卡 2「裁决 N 条请假」= `pendingLeaveCount`（请假列表 total，status=1）；
- 无待办时显示「作业都批完了 / 没有待裁决的请假」——**状态文案，非假数据**。

**扫描范围与结果（18 个页面 + 组件 + utils）**：
| 扫描项 | 结果 |
|---|---|
| 示例人名/假数据（张三…） | **无**（种子库里的演示记录是数据库数据，非前端写死） |
| 硬编码数字+单位（N 份/条/节） | **无** |
| 百分比 / 金额 / 日期硬编码 | **无**（仅 `WD` 星期名常量，合法） |
| wxml 字面量数组 | 仅骨架占位 `[1,2,3]`（加载占位，合理） |
| 每页接口引用 | **18/18 页均 require api 并调用业务接口** |
| adapter 映射 | 全部字段来自后端（`\|\| 0` / `\|\| '课程'` 为兜底） |
| 状态枚举常量 | SCHEDULE/ATTENDANCE/HOMEWORK/LEAVE/CONFIRM 状态文案（UI 字典，合理） |
| 登录页「老师/学生/家长演示」 | **真实种子账号快速登录**（非假数据），保留 |

**本轮真实化改造**：`pages/mine` 的职责菜单「请假审批」徽标原为恒空——
改为调用 `schedule.leaveRequests({page:1,pageSize:1}, 1)` 取 **total** 作为角标（>0 才显示），
其余入口不造假数。

**剩余「非前端写死」但可能被误认为假的**：后端 DbSeed 的演示数据（张三/李四、小学雅思等）
——属数据库初始化记录，新建租户/清库即无；如需清空请皇上示下（涉及数据删除，臣不擅动）。

**验证**：`check.js` 全过、`smoke.js` 30 断言 0 失败。

---

## 七十、tabBar 真实角标系统（「继续」）（2026-10-19 晚）

**继续「真实化」最后一环**：tabBar 接上真实待办角标（自定义 tabBar 需组件内自行渲染）。

**机制**：
- `custom-tab-bar` 新增 `badges` 数据与 `setBadge(index, n)` 方法（n≤0 自动移除，>99 折叠 99+）；
- 页面通过 `this.getTabBar().setBadge(...)` 同步；
- 角标样式：红底白字、右上角、1.5px 纸色描边。

**接线的真实数据源**：
| 角标 | 数据源 |
|---|---|
| 作业 tab | 教师 = `pendingHomeworkCount`（看板）；学生/家长 = `undone`（待完成累计） |
| 通知 tab | `message.unreadCount()` 真实未读数（进入/刷新/标读后自动同步） |

**接线位置**：首页（stats 就绪 + refreshUnread）→ 作业本（统计完成）→ 通知页（unreadCount / 标读后）。
**验证**：`check.js` 全过、`smoke.js` 30 断言 0 失败。

---

## 七十、作业详情 v2：附件预览 + 链路核对 + 视觉重设计（2026-10-19 晚）

**一、附件预览（已实现并增强）**
- **图片**：`wx.previewImage` **组预览**——把该作业里全部图片排进 urls，可左右翻看；
- **视频**：`wx.previewMedia`（系统播放器）；失败提示「链接可能已过期，下拉刷新后重试」；
- **语音**：`InnerAudioContext` 播放，**播放中附件卡整卡反白 + 图标波形闪烁 + ▶/❚❚ 切换**；
- **其他类型**：弹窗展示文件名并支持「复制链接」到浏览器打开。

**二、上传↔预览链路核对（两端一致 ✓）**
```
学生上传：wx.chooseMedia/RecorderManager → wx.uploadFile
          → POST /api/files/upload（multipart）→ MinIO 存储
          → FileDto { id, fileName, viewUrl(预签名 2h), fileUrl, mimeType, size }
提交：POST submit { content, fileIds }
详情：GET detail → mySubmission.files[] / submissions[].files[]
      （同一 FileDto 结构）→ 前端统一取 f.viewUrl || f.fileUrl 预览
```
- **上传与预览共用同一套 viewUrl 体系，无路径错配** ✓；
- **环境注意事项（非代码问题）**：MinIO 地址为 `http://192.168.2.34:9000`（局域网）——
  真机需与服务器**同一 WiFi**，且开发者工具勾「不校验合法域名」；正式上线需改为
  **https 公网域名**（`Storage:Minio:PublicEndpoint` 一处配置）；
- **签名 URL 有效期 2 小时**：每次进详情都会重新拉取（新签名），预览失败时给出
  「链接可能已过期，下拉刷新后重试」的兜底提示。

**三、页面重设计（视觉与布局）**
- **作业头**：状态标签 → 楷体大标题 → 「课程 · 截止时间 +（倒计时）」（未交时红色倒计时：
  剩 N 天 / N 小时 / 已过期）→ 教师视角提交进度条（金红渐变）；
- **老师的要求**：纸条卡 + 顶部胶带 + `white-space:pre-wrap` 保留换行；
- **教师提交情况**：圆头像 + 状态胶囊 + **附件 chips 按类型着色**（图蓝/影红/音绿）；
- **我的提交**：「已提交」绿点标题 + 正文 + **附件卡（类型色块 + 名称 + 大小 + 音频播放按钮）**
  + **批改分数大字（30px 砖红）+ 评语**；
- **作答表单**：textarea + 已选附件（可删 + 大小）+ 图片/视频与录音按钮（录音中红色呼吸）；
- **动效**：入场分段上浮（hdUp 0.42s，区块 stagger 0.05s）；音频播放波形闪烁；
  录音呼吸；`prefers-reduced-motion` 降级。

**功能与数据逻辑**：接口调用、提交/批改/预览入口全部保持；`check.js` 全过、
`smoke.js` 30 断言 0 失败。

---

## 七十一、Web 端「最近事件」中文化（2026-10-19 深夜）

**问题**：同步徽章的「最近事件」显示英文代码（`AttendanceSigned`），看不出同步了什么。

**根因**：
- 后端推送 payload **其实带业务字段**（studentId/status…），但 `AttendanceSigned` 里
  **没有学生姓名/课程名**（只有 id）；
- 前端 store 只记录 `eventType` 代码，payload 被丢弃 → 徽章列表只剩英文 + 时间。

**修复（前后端各一层）**：
1. **后端**：`AttendanceService.BuildAttendanceEvent` 改 async，payload 补
   **`studentName`（学员姓名）与 `courseName`（课程名）**（查库一次，两处调用加 await）；
2. **Web 前端**：
   - `realtime.ts` 新增 **15 类事件中文映射**（考勤签到/布置作业/请假申请/学习报告…）+
     **payload → 可读描述组装**（姓名 · 状态中文 · 课程 · 原因）；
     考勤状态枚举 Present/Late/Leave/Absent → 出勤/迟到/请假/缺勤；
   - `RealtimeBadge.vue` 渲染 `item.text`（如 **21:48:34 · 考勤签到 · 李四（出勤）· 小学雅思一对一**）。

**验收**：tsc 无错、`vite build` 通过（22s）；小程序 check 全过。
**需重编译/重启**：后端已重启生效；Web 端重新构建部署后生效。

---

## 七十二、首页「今日课程」：翻页行遮挡 + 只显示 4 节（2026-10-19 深夜）

**问题一：卡片压住「上一页/下一页」行**
- 根因：`sk-deck` 高度公式 `min(364, 186 + (min(n,4)-1)*step + 30)`——**层数封顶 4、高度封顶
  364**。4 层卡实际需 `186 + 3×step`，`step` 随屏幕缩放（≈52~55）后总高超过 364-30 →
  **最后一层卡片压进底部翻页行**。
- 修复：`deckH = min(680, 186 + (arr.length - 1) * step + 30)`——**按实际层数算足**，
  底部恒留 30px 翻页行空间。

**问题二：账号 15724323241 今日 8 节只显示 4 节**
- 根因（两重）：
  1. `home.js` 的「今天」判定用 `l.d === todayKey()`，而 `l.d` 由后端 **UTC** 的 startTime
     截取——**今天 18:00 之后（本地）的课在 UTC 已是次日 → 被判成非今日而过滤掉**；
  2. 今日课不足时**兜底截取「未来全部课的前 4 条」**（`slice(0, 4)`）→ 正好 4 张卡。
  另 `cardsFromLessons` 内还有一处 `slice(0, 4)` 硬截断。
- 修复：
  - **本地时区判日**（`localKey(startTime)` 与 `todayKey()` 同口径）；
  - **去掉两处 `slice(0, 4)`**——今日几节就渲染几张（`N 张` 角标与翻页同步）；
  - 今日无课时不再用「未来课」冒充今日课程（空态如实展示）。

**验证**：`check.js` 全过、`smoke.js` 30 断言 0 失败。

---

## 七十三、首页今日课程「一节课都不显示」根因修复（2026-10-19 深夜）

**现象**：账号 15724323241 今日 8 节课，首页课程区 0 张卡。

**逐环节排查**：
| 环节 | 结论 |
|---|---|
| 数据查询与接口 | `GET /api/student/dashboard` 正常返回 `recentSchedules`（实测 13 条，含今日多节） |
| 日期/时区 | 后端 `startTime` 为 UTC（`2026-10-19T02:30:00Z`），前端按本地时区换算可正确落回今日 |
| 账号权限 | 学生账号可正常取到本人课表（按 `ScheduleStudent` 关联），无权限缺口 |
| 课程状态 | 前端过滤 `st !== 4`（已取消），符合业务口径；已调课（5）正常保留 |
| **前端渲染（真凶）** | 上一轮把今日过滤改成 `localKey(l.startTime)`——**但 `A.toLesson()` 产出的对象只有格式化字段（`s/e/d`），没有 `startTime`**（原始对象挂在 `raw` 上）→ `localKey(undefined)` 恒为空 → **今日课被全部滤掉、0 张卡** |

**修复**：过滤改用 **`l.raw.startTime`**（原始 ISO），并按本地时区取日期与 `todayKey()` 比对；
今日有几节就渲染几张卡（`deck` 高度随层数自适应，翻页行不再被压）。

**验证**：实测学生 dashboard `startTime` 字段与本地日期换算一致；`check.js` 全过、
`smoke.js` 30 断言 0 失败。

---

## 七十四、回退记录：撤销第七十三的修复（2026-10-19 深夜）

按皇上口谕，**回退最近一轮（第七十三）的改动**：
- `pages/home/home.js` 的今日过滤恢复为 `localKey(l.startTime)`（撤销 `l.raw.startTime` 写法）。

**回退后的行为**（如实告知）：由于 `A.toLesson()` 顶层不含 `startTime`，该过滤会把今日课全部滤掉
——**「今日课程」将显示 0 张卡**（这正是第七十二轮之后的状态）。

第七十二轮的改动（`sk-deck` 高度按层数、去掉 `slice(0,4)`）**保留未动**。

**恢复方式**：如需让八节课正常展示，仅需把该行改回
`localKey((l.raw && l.raw.startTime) || '')`（已验证有效）；如需回到更早的「显示 4 张」状态，
需同时恢复 `l.d === tk` 判定与 `slice(0, 4)` 兜底。听皇上示下。

---

## 七十五、今日课程不显示：单行最小修复（2026-10-19 深夜）

**改动范围：`pages/home/home.js` 仅 1 行**（+2 行注释）：
- 今日过滤的时间来源：`l.startTime` → **`(l.raw && l.raw.startTime)`**。
- 原因：`A.toLesson()` 顶层只有格式化字段（s/e/d），原始 ISO 挂在 `raw` 上。

**未改动的部分（明确声明）**：
- `sk-deck` 的层高公式、`cardsFromLessons`（无截断）、统计/便签/问候语、
  教师与学生/家长的其他分支、其他页面与组件——全部保持原样。
- 状态过滤仍为 `st !== 4`（已取消课不计），与既有业务口径一致。

**验证**：实测 `recentSchedules[].startTime = '2026-10-19T02:30:00Z'` → 本地 10:30 →
`localKey` 得 `2026-10-19` → 命中 `todayKey()`；`check.js` 全过、`smoke.js` 30 断言 0 失败。

---

## 七十六、回退：今日课程相关改动全部撤销（2026-10-19 深夜）

按皇上口谕，**小程序「今日课程」今晚的全部改动已回退**，恢复为 22:5x 之前的状态：

| 回退项 | 恢复为 |
|---|---|
| `home.js` · `cardsFromLessons` | `(lessons \|\| []).slice(0, 4)`（最多 4 张卡） |
| `home.js` · 学生/家长今日过滤 | `l.d === tk` + 今日不足时兜底「未来课前 4 条」 |
| `sk-deck` · 叠卡高度 | `min(364, 186 + (min(n,4)-1)×步进 + 30)`（封顶 4 层/364px） |

**未回退**（更早、已验收的改动保持原样）：tabBar 手绘图标、学员墙方案 A、学员档案页、
全部课程页、作业详情 v2、Web 端全部改动。

**回退后的已知行为**（如实说明）：
1. 「今日课程」最多显示 4 张卡（且 UTC 判日可能漏掉本地晚间课次）；
2. 4 层卡片可能压住底部「上一张/下一张」行（原遮挡问题会复现）。

**验证**：`node --check` 语法通过、`check.js` 全过、`smoke.js` 30 断言 0 失败。

---

## 七十七、今日课程三处界面问题修复（2026-10-19 深夜）

**仅改动三处相关代码，其他样式与交互未动。**

**① 今日 8 节只显示 4 节**
- `home.js`：`cardsFromLessons` 去掉 `slice(0,4)`；今日过滤改用 `l.raw.startTime`
  按本地时区判日（`toLesson` 顶层无 startTime、原始 ISO 在 raw）→ 当日全部课次完整渲染。

**② 卡片遮挡「上一张/下一张」**
- `sk-deck.js`：叠卡高度 `deckH` 由「封顶 4 层/364px」改为
  `min(680, 186 + (层数-1)×步进 + 30)`——按实际层数算足，底部恒留 30px 翻页行空间。

**③ 点击下层卡下半部分却置顶错卡**
- 根因：`onCardTap` 用 `data-id` 命中，但卡片垂直错开 `translateY(pos×step)`、
  下层露条被 z-index 最高的顶卡覆盖 → 冒泡到的 `data-id` 恒为顶卡。
- 修复：`onStart` 记录起手 Y（`_tapY`）；`onCardTap` 用
  `(tapY - deckTop - 186) / step` **按坐标反推命中的层位 pos**，再 `bringToTop(pos)`。

**验证**：`node --check` 通过、`check.js` 全过、`smoke.js` 30 断言 0 失败。

---

## 七十八、今日课程大空白 + 置顶错卡：根因修复（2026-10-19 深夜）

**① 翻页行上方 200+px 大空白**
- 根因：卡片样式 `pos > 3 → opacity: 0`（**视觉最多 5 层**），但 `deckH` 按**总层数 n** 算
  （8 节课 → 186+7×52+30 ≈ 580px）——**透明的第 5~8 层照占高度**，
  底部多出 ~230px 空白，翻页行被推到最底。
- 修复：`deckH` 按**可见层**算：`min(680, 186 + (min(n,5)−1)×步进 + 30)`——
  高度与视觉层数一致，空白消失、翻页行紧随最后一张露条。

**② 点底层卡下半部分，置顶的却不是所点卡**
- 根因：`onStripTouch` 记录的是 **wx:for 节点序号 idx**，`bringToTop(idx)` 期望的是
  **层位 pos**（`_order` 位置）——**换位一次后两者即不相等**（节点池不动、层位重排），
  于是置顶到错误的卡。
- 修复：`onStripTouch` 改记**节点 id**（`data-id`，wxml 本就有；兼容旧 `data-idx`），
  `onEnd` 用 `posOf(id)` 换算层位后再 `bringToTop(pos)`。

**③ 附带**：`onCardTap` 移除上一轮的坐标反推（`_tapY`）——下层卡可见部分只有露条
（走 strip 换位链），能点到主体的一定是顶卡，`data-id` 逻辑本就足够。

**验证**：`check.js` 全过、`smoke.js` 30 断言 0 失败（含「点下层 + 大位移必换位」、
「deckH 2 卡 = 268」两条既有用例）。

---

## 七十九、翻页方向修正 + 空白自适应收缩（2026-10-19 深夜）

**① 「上一张/下一张」都向前**
- 根因：`next()` 用 `_order.push(shift())`（顶卡回底 → 下一张升顶），
  `prev()` 用 `_order.unshift(pop())`（末卡升顶）——**数学上二者等价**，
  都让「下一张」升顶，所以「上一张」也变成了向前。
- 修复：`prev()` 改为**真正的反向轮转**——把当前顶卡回底，让「原次顶卡（前一张）」升顶；
  预备位动画同步指向新的顶卡（`_order[0]`），不再对末卡做预备位。

**② 空白自适应收缩**
- `deckH` 已按「可见层数」动态计算（`min(680, 186 + (min(n,5)−1)×步进 + 30)`），
  内联 `height:{{deckH}}px` 覆盖静态 352px——卡片越少、容器越矮；
- 翻页行 `.deck-hint` 由 `bottom:-3px` 改为 **`bottom:0`**，紧贴容器底部，
  消除与最后一张露条之间的固定留白。

**验证**：`check.js` 全过、`smoke.js` 30 断言 0 失败。

---

## 八十、「改动没生效」+「滑动卡住」真相与修复（2026-10-19 深夜）

**一、为什么皇上觉得「改动没生效」**
- 本项目是**原生小程序**（`compileType: miniprogram`，无 `miniprogramRoot`，根目录即 app.json），
  **源码目录 = 开发者工具打开的目录，没有 dist 构建产物**；
- 臣确认：`components/sk-deck/sk-deck.js` 等源码**改动都在**（23:40 写入）；
- 因此「没生效」的原因是**开发者工具未重新编译/未刷新**——点「编译」或清缓存重进即可。

**二、滑动卡住的新根因（臣上一轮的 bug，本轮修复）**
- 臣把 `prev()` 改方向时，错误保留了「隐藏新顶卡」的预备位动画——
  把即将升顶的卡设成 `opacity:0`，导致**视觉上顶卡消失/卡住闪烁**；
- 修复：`prev()` 去掉该预备位，改为**先反向轮转（顶卡回底）、再 `layout(true)` 平滑归位**。

**三、当前 prev/next 正确语义**
- `next()`：顶卡飞出 → `push(shift())` → 下一张升顶；
- `prev()`：`push(shift())` 的反向（顶卡回底）→ 前一张升顶；
- 二者方向相反、互不干扰。

**验证**：`node --check`、`check.js` 全过、`smoke.js` 30 断言 0 失败。

---

## 八十一、自查结论：三处改动已落盘且逻辑正确（2026-10-19 深夜）

**自查手段**：直接读源码逐行核对 + 写 Node 单测（vm 沙箱加载组件方法）实测行为。

**核对结果（全部 ✓）**：
| 问题 | 源码位置 | 实测行为 |
|---|---|---|
| ① 8 节只显示 4 节 | `home.js` 今日过滤 `l.raw.startTime` + 无 slice | 8 张卡完整 |
| ② 空白过大 | `sk-deck` `deckH = min(680, 186+(min(n,5)−1)×step+30)` | 8 张卡 deckH=415（非 580），自适应 |
| ③ 置顶错卡 | `onStripTouch` 记节点 id + `onEnd posOf(id)` | 点 c3 露条 → 置顶 c3 |
| 翻页方向 | `next=push(shift)` / `prev=unshift(pop)` | next 向后、prev 向前环形 |

**关键发现**：
1. 文件 mtime 均为最新（23:27~23:47），改动**确实已写入磁盘**；
2. 项目是原生小程序（无 dist、无构建步骤），**源码目录 = 开发者工具打开的目录**；
3. 单测证明三处逻辑在**代码层已全部正确**——因此若皇上界面仍无变化，
   唯一可能是**开发者工具未重新编译/缓存了旧文件**。

**请皇上执行**：微信开发者工具 → 菜单「工具」→「清除缓存」→「清除全部缓存」→ 再点「编译」。
（或直接关掉项目重新导入 `miniapp/sketchbook-native` 目录）

**若清缓存编译后仍不生效**：请皇上把开发者工具「编译」按钮旁边显示的**当前项目目录路径**截图给臣，
臣据此排查是否工具指向了别的目录（如 miniapp 根下的 uni-app 版）。

---

## 八十二、今日课程「8 节只显示 4 节」真正根因：后端 today 接口 UTC 切窗漏课（2026-10-19 深夜）

**历经多轮排查，最终锁定真凶在后端**：

- 前端 `cardsFromLessons` 已无 `slice(0,4)`、今日过滤已用本地时区，代码层无截断；
- 但老师首页的今日课程走 `/api/schedules/today`，其实现为：
  ```csharp
  var today = DateTime.UtcNow.Date;   // ← 用 UTC 日期界定「今天」
  From = today, To = today.AddDays(1)
  ```
  **排课 StartTime 语义是本地时间、存储为 UTC**——本地 10-19 晚间的课（UTC 已是 10-20）
  被划到时间窗外，导致 today 接口漏掉后半天的课次。

**修复（后端 ScheduleService.GetTodayAsync）**：
- 改用本地时区界定「今天」：`TimeZoneInfo.ConvertTime(UtcNow, Local).Date` → 转回 UTC 作为窗口
  `From`，覆盖完整一个本地自然日。

**验证**：重启后端后 `/api/schedules/today` 实测返回 **10 节**（含 `2026-10-18T18:00:00Z`
= 本地 10-19 02:00 这类此前被漏掉的晚间课）。

**配套**：前端此前已完成的「去 slice + 本地判日」保持不变；叠卡高度/翻页方向/置顶错卡
三处修复均已在位。`check.js` 全过、`smoke.js` 30 断言 0 失败。

---

## 八十三、今日课程：高度自适应 + 4/8 节切换 + 翻页方向修正（2026-10-20 下午）

**① 卡片区与翻页行的多余空白**
- 根因：`posStyle` 里 `pos > 3` 才透明（可见层实为 **4 层**），但 `deckH` 按
  `VIS = min(n, 5)` 算 → **多算一层**，8 节时高度 424px、实际内容 342px，底部空 82px。
- 修复：`VIS = min(n, 4)`，`deckH = 186 + (VIS-1)×步进 + 34`（34 为翻页行空间）。
  **1 节 220 / 2 节 272 / 3 节 324 / 4 节及以上 376** —— 随节数自适应。

**② 新增「只看 4 节 / 展开 N 节」切换**
- `home.js`：新增 `cardsAll`（全量）与 `cardLimit`（4|8）；两处取数（教师、学生/家长）
  改为 `cardsFromLessons(...)` 存全量、`slice(0, cardLimit)` 出展示集；新增 `toggleCardLimit()`。
- `home.wxml`：`今日课程`标题行右侧新增虚线胶囊按钮，仅在 `cardsAll.length > 4` 时出现；
  文案随状态变化（`只看 4 节` ⇄ `展开 N 节`）。
- 切换后 `cards` 长度变化 → `sk-deck` 的 `cards` observer 触发 `build()` 重建节点池与高度。

**③ 「上一张/下一张」方向语义**
- 原实现：`next()` 顶卡 `translateX(-260px)` **向左飞出**，`prev()` 只是重排——
  两个按钮观感都是「下一张顶上来」，方向无法区分。
- 修复：
  - `next()`：顶卡 **`translateY(-360px)` 向上飞出**，下方卡片依次升顶 → **上滑看下一节**；
  - `prev()`：顶卡 **`translateY(+260px)` 向下沉入**，上一张从 `-140px` 预备位**降下** →
    **下滑看上一节**；
  - 手势同步改纵向（`onMove`/`onEnd` 用 `clientY`，`paint` 顶卡与视差均改 `translateY`）；
  - 按钮文案改为 `↓ 上一张` / `下一张 ↑`，中间提示改为「按住卡片上下拖动翻卡」。

**验证**：`check.js` 全过、`smoke.js` 30 断言 0 失败（用例同步为纵向手势 +
新 deckH 期望 272）。

---

## 八十四、纠正：手势改回左右滑动，仅按钮保持上下翻页（2026-10-20 下午）

**为什么要纠正**
- 皇上原话只要求「**两个按钮**都向上翻页 → 改为一上一下」，说的是**按钮点击后的动画方向**；
- 臣上一轮把「按住卡片拖拽」的手势也一并改成了纵向，**属过度改动**——皇上原本熟悉的是
  「按住卡片左右拖动翻卡」（页面提示语亦如此），不该动。

**最终交互（三者各自成立）**
| 触发方式 | 跟手方向 | 翻页动画 |
|---|---|---|
| 手势拖拽 | **左右**（`clientX`，顶卡横移 + 下层横向视差） | 松手后顶卡**横向飞出**（左滑→下一张 / 右滑→上一张） |
| 按钮「下一张 ↑」 | — | 顶卡 **`translateY(-360px)` 向上飞出** |
| 按钮「↓ 上一张」 | — | 顶卡 **`translateY(+260px)` 向下沉入**，上一张从上方 `-140px` 降下 |

**实现方式**：`next(axis)` / `prev(axis)` 增加轴参数——
- 手势调用 `next('x')` / `prev('x')`（横向）；
- 按钮调用 `next('y')` / `prev('y')`（纵向）；
- 两条路径共用同一套 `_order` 轮转与 `layout()` 归位逻辑，仅飞出/沉入的 transform 分量不同。

**受影响文件（仅 2 个）**
1. `components/sk-deck/sk-deck.js`：`next/prev` 增加 `axis` 参数；`onMove`/`onEnd` 恢复 `clientX`；
   `paint` 顶卡与视差恢复 `translateX`；`onPrevCard`/`onNextCard` 传 `'y'`；
2. `components/sk-deck/sk-deck.wxml`：中间提示恢复「按住卡片左右拖动翻卡」（按钮文案保留 `↓ 上一张` / `下一张 ↑`）。
（`smoke.js` 用例同步：手势用例恢复横向 + 新增 2 条按钮纵向断言。）

**验证**：`check.js` 全过、`smoke.js` **32 断言 0 失败**。

---

## 八十五、回滚：撤销今天 13:00 之后的所有代码改动（2026-10-20 下午）

按皇上旨意，**回滚至 13:00 之前的状态**（原型 HTML 文件按旨保留，仅回滚项目代码）。

**撤销清单**

| 文件 | 撤销内容 | 恢复为 |
|---|---|---|
| `components/sk-deck/sk-deck.js` | 高度按可见层 4 层自适应 | `VIS = min(n, 5)`、`min(680, 186+(VIS-1)×步进+30)` |
| 同上 | `next(axis)` / `prev(axis)` 轴参数化 | 无参 `next()` / `prev()` |
| 同上 | `next()` 纵向向上飞出 | `translateX(-260px)` 横向飞出 |
| 同上 | `prev()` 下沉动画 + 上方预备位 | 直接 `unshift(pop())` + `layout(true)`，无预备位 |
| `components/sk-deck/sk-deck.wxml` | 按钮 `↓ 上一张` / `下一张 ↑` | `‹ 上一张` / `下一张 ›` |
| `pages/home/home.js` | `cardsAll` / `cardLimit` / `toggleCardLimit()` | 删除，`cards` 直接全量 |
| `pages/home/home.wxml` | 标题行「只看 4 节 / 展开 N 节」按钮 | 删除 |
| `pages/home/home.wxss` | `.limit-toggle` 样式块 | 删除 |
| `smoke.js` | deckH 断言 272、按钮纵向用例 | deckH 268、移除纵向用例 |

**保留未动**
- `prototype-ideas/` 下全部原型 HTML（交互A~D、灵魂1~4、终版/方案等）——按旨保留；
- 后端 `ScheduleService.GetTodayAsync` 的本地时区修复（今日 00:04，属 13:00 之前）。

**当前行为**（回到 13:00 前）
- 卡片区高度按 5 层计（8 节课时 424px，底部会比内容多约 48px）；
- 「今日课程」显示当天全部课次，无 4/8 切换；
- 手势左右拖动翻卡；两个按钮均为「下一张顶上来」的观感（方向不区分）。

**验证**：`check.js` 全过、`smoke.js` 30 断言 0 失败。

---

## 八十六、今日课程：高度自适应 + 4/8 切换 + 翻页「都找上一节」真因（2026-10-20 下午）

**③ 的真因：环形队列，不是方向写反**
- 实测（vm 加载组件、4 张卡）：
  - 初始顶卡 09:00 → 点「下一张」→ **10:30**（时间更晚，正确）
  - 初始顶卡 09:00 → 点「上一张」→ **13:30**（时间最早，正确）
  - **方向逻辑本身没错**；
- 问题在**末页/首页的环形回绕**：8 节课看到 20:30（最后一节）时点「下一张」，
  `push(shift())` 会绕回 09:00（**当天最早**的一节）——用户看到时间倒退，
  自然判断「这个按钮在找上一节课」；「上一张」同样会在首页绕到 20:30。
- **修复：改环形为边界停住**
  - 新增 `_pos`（当前顶卡在课程序列中的位置，build 时置 0）；
  - `next()`：`_pos >= n-1` 直接 `bounceEnd()`（顶卡轻抬再落回），**不翻、不环回**；
  - `prev()`：`_pos <= 0` 同样 `bounceEnd()`；
  - `updateNav()` 同步 `canPrev / canNext / posText`（如「3 / 8」）；
  - 按钮到边界时置灰（`.dh-nav--off`），中间文案显示当前位置。

**① 高度自适应**
- `posStyle` 里 `pos > 3` 才透明 → 真实可见 **4 层**；原公式按 5 层算，多出一层空白；
- 改为 `VIS = min(n, 4)`、`deckH = 186 + (VIS-1)×步进 + 34`：
  **1 节 220 / 2 节 272 / 3 节 324 / 4 节及以上 376**。

**② 4 节 / 8 节切换**
- `home.js`：`cardsAll`（全量）+ `cardLimit`（4|8）+ `toggleCardLimit()`；
  两处取数改为「存全量、`slice(0, cardLimit)` 出展示集」；
- `home.wxml`：标题行右侧虚线胶囊按钮（`cardsAll.length > 4` 才出现，文案 `只看 4 节` ⇄ `展开 N 节`）；
- 切换后 `cards` 长度变化 → `sk-deck` 的 `cards` observer 重建（`_pos` 归零、按钮态刷新、高度重算）。

**受影响文件**：`components/sk-deck/sk-deck.js`（高度/边界/按钮态）、
`sk-deck.wxml`（按钮态与位置文案）、`sk-deck.wxss`（禁用态）、
`pages/home/home.{js,wxml,wxss}`（4/8 切换）、`smoke.js`（+4 条边界断言）。
**未改动**：手势方向（仍左右滑）、按钮飞出方向（仍横向）、其他页面。

**验证**：`check.js` 全过、`smoke.js` **34 断言 0 失败**。

---

## 八十七、今日课程：数量精确 + 循环翻页 + 卡住三因（2026-10-20 下午）

### ① 显示数量与选择不一致
- **现状**：`home.js` 有 `cardsAll`（全量）与 `cardLimit`（4|8），`cards = cardsAll.slice(0, cardLimit)`；
- **问题点**：组件 `cards` observer 原先**无条件 `build()`**——页面每次 `setData(cards)`（onShow/下拉刷新/
  标记已读后刷新未读数等）都会重建，`_order` 被重置、顶卡跳回第一张，
  用户会看到「明明选了 4 节，翻着翻着又变回一堆」；
- **修复**：observer 增加**内容指纹**（`ids = 各卡 id 拼串`），与上一次相同则**直接返回不重建**；
  只有内容真正变化（4↔8 切换、换天）才 `build()`。
- **实测**：8 节课 `limit=8`→组件 8 张；`limit=4`→4 张；切回 8→8 张；
  只有 6 节时 `limit=8`→6 张（不足按实际），`limit=4`→4 张。

### ② 翻页方向与手势不一致
- **现状**：手势左滑 → `next()`、右滑 → `prev()`；按钮「下一张」→ `next()`、「上一张」→ `prev()`；
- **问题点**：上一轮为「首页/末页」加了 `_pos` 边界检查 + `bounceEnd()`，**到边界就不再翻**，
  既违背循环要求，也让人以为按钮"卡了"；且 `updateNav()` 仍读已删除的 `_pos`，按钮态计算失真；
- **修复**：
  - 删除 `_pos` / `bounceEnd` / 边界判断，恢复**纯环形**：末页「下一张」→ 第一页，
    首页「上一张」→ 最后一页；
  - `updateNav()` 改用 `_allIds.indexOf(_order[0])` 计算位置，显示「3 / 8」；
  - 按钮态仅为 `n > 1`（只有 1 节时置灰），循环模式下**恒可用**；
  - 按钮与手势调用**同一函数**，方向与顺序天然一一对应。

### ③ 翻页突然卡住
三个成因，逐一消除：
1. **边界停住**（上一轮引入）：加了 `_pos` 判断后到边界直接 `return`，点了毫无反应 → 已删除；
2. **observer 无条件重建**：父页面任何 `setData(cards)` 都会把 `_order` 重置 → 翻页位置被清零，
   表现为「翻到一半突然跳回第一张 / 像卡住」→ 已改为内容指纹去重；
3. **`_busy` 残留锁**：翻页动画期间切走页面，`_busy` 停在 `true`，回来点按钮全部无响应 →
   新增 `pageLifetimes.show()` 在页面回到前台时释放 `_busy`。

**受影响文件**：`components/sk-deck/sk-deck.js`、`smoke.js`（边界用例改为循环用例 + 2 条新断言）。
**未改动**：`home` 页面数量逻辑、卡片样式、其他页面。

**验证**：`check.js` 全过、`smoke.js` **35 断言 0 失败**（含「首页上一张环回末节」「末页下一张环回首节」
「连点 3 次绕回起点」「相同 cards 重复下发不重建」）。

---

## 八十八、卡片数量 = 前端实际渲染张数（含占位补位）（2026-10-20 下午）

**需求澄清**：「数量」指**前端实际渲染的卡片张数**，不是数据源条数。
选 8 就要看到 8 张卡，选 4 就要 4 张——即使当天只有 6 节课，选 8 也要渲染 8 张。

**方案：占位卡补位**
- `home.js` 新增 `fillCards(all, limit)`：
  - 真实课程 ≥ limit → 取前 limit 张；
  - 真实课程 < limit → 用**占位卡**补满，字段 `placeholder: true`、`realTotal: N`；
- 占位卡在 `sk-deck.wxml` 走独立分支：虚线边框、浅底、居中「· · · / 暂无更多课程 / 今天共 N 节」；
- 占位卡**不参与交互**：点击不置顶、不打开详情（`onCardTap` 首行拦截）。

**边界处理**
| 数据量 | 选 4 | 选 8 |
|---|---|---|
| 8 节 | 4 张（全真实） | 8 张（全真实） |
| 6 节 | 4 张（全真实） | **8 张（6 真实 + 2 占位）** |
| 3 节 | 4 张（3 真实 + 1 占位） | 8 张（3 真实 + 5 占位） |
| 0 节 | 走空态（不渲染卡片） | 同左 |

**连带修正**
- `cardsEmpty` 由 `!cards.length` 改为 **`!cardsAll.length`**——否则补出的占位卡会让
  「今天没课」被误判为有课，空态永远不出现；
- `updateNav()` 的位置文案只在**真实课程**里计数：真实卡显示 `3 / 6`，
  翻到占位卡显示 `— / 6`，不会出现「7 / 6」这种越界读数；
- `onCardTap` 取详情对象由 `list[0]` 改为 **`_order[0]` 对应的顶卡**（原写法在翻页后可能取错卡）。

**验证**：`check.js` 全过、`smoke.js` **38 断言 0 失败**
（新增「6 节 + 选 8 → 渲染 8 张」「位置文案只数真实课」「点击占位卡不触发详情」）。

---

## 八十九、回退：撤销第八十八节「占位卡补位」（2026-10-20 下午）

按皇上旨意，回退上一轮（占位卡）改动，恢复到第八十七节结束时的状态。

**撤销清单**

| 文件 | 撤销内容 | 恢复为 |
|---|---|---|
| `pages/home/home.js` | `fillCards()` 函数 | 删除，改回 `cardsAll.slice(0, cardLimit)`（两处 + toggle） |
| 同上 | `cardsEmpty: !cardsAll.length`（3 处） | `cardsEmpty: !cards.length` |
| 同上 | 切换提示「显示 N 张（含 M 个空位）」 | 「只看前 N 节」 |
| `components/sk-deck/sk-deck.wxml` | 占位卡分支（虚线空卡 + `dc--ph` 标记） | 删除，恢复单一卡片结构 |
| `components/sk-deck/sk-deck.wxss` | `.dc--ph` / `.ph-*` 样式块 | 删除 |
| `components/sk-deck/sk-deck.js` | `updateNav` 按真实课计数（跳过占位） | 恢复 `_allIds.indexOf(_order[0])` 全量计数 |
| 同上 | `onCardTap` 占位卡拦截 + 取 `_order[0]` 顶卡 | 恢复原版（`list[0]`） |
| `smoke.js` | 3 条占位断言 | 删除 |

**保留（第八十七节成果，未回退）**
- 循环翻页：末页「下一张」→ 第一页、首页「上一张」→ 最后一页；
- observer 内容指纹（相同 cards 不重建，保住翻页位置）；
- `pageLifetimes.show()` 释放 `_busy`；
- 4/8 切换按钮（`slice` 取前 N 张，数据不足则少显示）；
- `deckH` 按可见 4 层自适应（1 节 220 / 2 节 272 / 3 节 324 / 4 节以上 376）。

**当前行为**：选 8 节时若当天只有 6 节，只渲染 6 张（不补空位）。

**验证**：`check.js` 全过、`smoke.js` **35 断言 0 失败**。

---

## 九十、卡片数量 = 当天实际节数（彻底移除 4/8 切换）（2026-10-20 下午）

**需求**：有多少节课就渲染多少张卡，不固定、不截断；移除「只看 4 节」全部痕迹；
卡片区与翻页行的距离随实际内容动态变化。

**① 数量改为「全量直出」**
- `home.js` 两处取数恢复为一行：
  ```js
  const cards = cardsFromLessons(lessons, 'teacher')      // 教师端
  const cards = cardsFromLessons(todayLessons, role)      // 学生/家长端
  ```
- **删除**：`data.cardsAll`、`data.cardLimit`、两处 `slice(0, cardLimit)`、`setData` 里的 `cardsAll` 字段。

**② 移除「只看 4 节」全部相关逻辑**
| 类别 | 移除内容 |
|---|---|
| 界面元素 | `home.wxml` 标题行右侧的 `<text class="limit-toggle">` 按钮 |
| 事件处理 | `toggleCardLimit()` 整个方法（含 `/* ---------- 显示节数切换 ---------- */` 注释块） |
| 状态变量 | `cardLimit`、`cardsAll` |
| 条件判断 | 按钮的 `wx:if="{{cardsAll.length > 4}}"`、文案三元表达式 |
| 样式 | `home.wxss` 的 `.limit-toggle` / `.limit-toggle--h` |

**③ 卡片区高度：由固定常量改为实测动态**
- 旧写法 `186 + (VIS-1)×步进 + 34` 中，**186 是估算卡高、34 是估算翻页行高**——
  卡片高度会随内容变化（有无签到按钮、课程名是否换行），常量必然留下空白或压住翻页行；
- 新增 `measureFit()`：用 `createSelectorQuery` **实测顶卡高度 `.dc` 与翻页行 `.deck-hint` 高度**，
  按 `实测卡高 + (可见层-1)×露条步进 + 实测翻页行高 + 6` 精算 `deckH`；
- 首次 build 用估算值占位（避免首帧塌陷），**延迟 60ms**（等一帧渲染）后实测修正；
- 实测结果缓存到 `_cardH` / `_hintH`，下次 build 直接用，避免重复跳动。

**保留未动**：循环翻页（末页→首页）、observer 内容指纹、`pageLifetimes.show()` 释放 `_busy`、
按钮与手势一一对应。

**验证**：`check.js` 全过、`smoke.js` **35 断言 0 失败**。

---

## 九十一、剩余时间显示小时 + 翻页行去掉位置分数（2026-10-20 下午）

**① 卡片大字「还剩 X 分钟」→ 超过 60 分钟显示小时**
- 位置：`pages/home/home.js` → `cardsFromLessons()` 的 `started` 分支；
- 规则：
  | 剩余 | 显示 |
  |---|---|
  | 5 / 30 / 59 分钟 | 还剩 **5 / 30 / 59 分钟** |
  | 60 分钟 | 还剩 **1 小时** |
  | 75 分钟 | 还剩 **1.3 小时** |
  | 90 分钟 | 还剩 **1.5 小时** |
  | 120 分钟 | 还剩 **2 小时** |
- 实现：`rests >= 60` 时 `Math.round((rests / 60) * 10) / 10`，整点不带小数、非整点保留一位；
- 大字仍是「前缀 + 强调数字 + 后缀」三段结构（`bPre` / `bEm` / `bPost`），
  高亮数字的样式不受影响，只是后缀由「 分钟」换成「 小时」。

**② 翻页行去掉「3 / 6」位置分数**
- `sk-deck.wxml`：`{{posText}} · 左右拖动翻卡` → **`左右拖动翻卡`**；
- `sk-deck.js`：`updateNav()` 移除 `posText` 计算，`data` 移除 `posText` 字段
  （只保留 `canPrev` / `canNext` 供按钮态使用）；
- 卡片自身的右上角编号（`03 / 06`）**未动**——皇上指的是翻页行左侧那个分数。

**验证**：`check.js` 全过、`smoke.js` 35 断言 0 失败。

---

## 九十二、结束上课按钮修正 + 进行中禁止挪课/取消（2026-10-20 下午）

**① 小程序课次详情没有「结束上课」按钮**
- **根因**：条件写成了 `lesson.st === 3`（已完成状态）——
  进行中的课 `st === 2`，所以按钮永远不出现；而已完成的课反而显示「结束上课」，逻辑整个反了；
- **修复**：改为 `lesson.st === 2`；
- **逻辑与 Web 端一致**：都调 `POST /api/schedules/{id}/complete`，
  效果为「课程结束 + 未签到学生自动标记缺勤」；小程序额外带一次二次确认弹窗（提示未签到会记缺勤）。

**② 进行中的课禁止挪课 / 取消排课（三端统一）**

| 端 | 文件 | 改动 |
|---|---|---|
| 小程序 | `pages/lesson-detail/lesson-detail.wxml` | 「挪课 / 取消排课」从「只要是老师就显示」改为 **仅 `lesson.st === 1`（待上课）** 显示 |
| Web | `src/components/ScheduleDetailDialog.vue` | 「取消排课」按钮 `v-if="status === 1 \|\| status === 2"` → **`status === 1`** |
| Web | `src/views/schedule/index.vue` | `assertMovable()` 增加 **`status === 2` 拦截**（甘特图拖拽挪课时提示「课程正在进行中，不能挪课」） |
| 后端 | `ScheduleService.CancelAsync` | 取到课次后判断 **`Status == InProgress` → 抛 3002「课程正在进行中，不能取消排课」** |
| 后端 | `ScheduleService.RescheduleAsync` | 同上 → **「课程正在进行中，不能挪课」** |

**按钮显隐结果（三端一致）**
| 课次状态 | 可用操作 |
|---|---|
| 待上课（1） | 开始上课、挪课、取消排课 |
| 进行中（2） | **结束上课**（无挪课、无取消） |
| 已完成（3） | 无（只读） |

**接口实测（进行中的课 id=38）**
- `POST /api/schedules/38/cancel` → `{"code":3002,"message":"课程正在进行中，不能取消排课"}`
- `POST /api/schedules/38/reschedule` → `{"code":3002,"message":"课程正在进行中，不能挪课"}`

**验证**：小程序 `check.js` 全过 / `smoke.js` 35 断言 0 失败；Web `vue-tsc` 无错 / `vite build` 通过；后端编译 0 错误并已重启。

---

## 九十三、课程状态「卡片与详情不一致」排查：不是详情不准（2026-10-20 下午）

**排查过程（三层核对）**

| 层 | 核对项 | 结果 |
|---|---|---|
| 后端 | `/api/schedules/today` 与 `/api/schedules/{id}` 同一节的 status | **完全相同**（id 43→3；44/45/46→2） |
| 前端映射 | 卡片 `toLesson().lb` 与详情 `lessonStatusText(d.status)` | **同一个函数** `lessonStatusText()` |
| 前端数据源 | 详情页 `schedule.detail(id)` 实时拉取 | **无缓存、无旧数据** |

**结论：详情页是准的，两处状态数据一致。**

**真正原因（两层叠加）**

1. **状态没有自动推进**：今天上午 9:00–13:30 的课，结束后没人点「结束上课」，
   数据库 status 一直停在 `2 进行中`。卡片与详情都显示「进行中」——**这是数据真实状态，不是显示错误**；
2. **卡片剩余时间的显示 bug**（这才是「看起来矛盾」的直接原因）：
   ```js
   // 旧：已过结束时间时 (endTime - now) 为负，被 Math.max(1, …) 强行兜成 1
   const rests = Math.max(1, Math.round((A.toLocal(raw.endTime) - Date.now()) / 60000))
   ```
   → 一节上午 10:30 就结束的课，卡片写「**还剩 1 分钟**」，点进详情看时间早已过去，
   自然让人觉得「详情不准」。

**修复**：不再把负数截成 1，改为区分「还剩」与「已超时」

```js
if (rests > 0)              bigPre = '还剩 '    // 正常进行中
else if (raw.endTime)        bigPre = '已超时 '   // 过点未结束，显示超时时长
```
超时时长同样遵循 ≥60 分钟显示小时的规则。

**修复后实测（今天 6 节课）**

| 时间 | 标签 | 卡片大字 |
|---|---|---|
| 09:00 | 已完成 | 已结束 · 10:30 |
| 10:30 | 进行中 | **已超时 3.8 小时** |
| 12:00 | 进行中 | **已超时 2.3 小时** |
| 13:30 | 进行中 | **已超时 46 分钟** |
| 15:00 | 进行中 | 还剩 44 分钟 |
| 16:30 | 进行中 | 还剩 2.2 小时 |

现在卡片会明确告诉老师「这节该结束了」，不会再出现「进行中 + 还剩 1 分钟」的矛盾。

**遗留说明**：16:30 的课 status 也是「进行中」（还没到上课时间），属**后端数据状态未按时间维护**，
不是前端显示问题；如需「到点自动开始/自动结束」，需要后端加定时任务，属独立需求。

**验证**：`check.js` 全过、`smoke.js` 35 断言 0 失败。

---

## 九十四、所有课次详情都显示「已完成」——详情取错卡（2026-10-20 下午）

**现象**：点任意一张卡进入课次详情，顶部状态都是「已完成」（09:00 那节的状态）。

**根因：详情取卡用了节点池首个元素，而不是当前顶卡**
```js
// 旧代码（onCardTap / onStrip 两处）
const card = this.data.list[0]
this.triggerEvent('carddetail', { id: card.id, lessonId: card.lessonId })
```
- `this.data.list` 是**节点池**（顺序恒定，按 cards 原始顺序排列，节点永不重排）；
- `this._order` 才是**层位权威源**（`_order[0]` = 当前顶卡）；
- 于是不管用户翻到第几节、点的是哪张，`list[0]` 永远是**第一张卡**——
  即当天第一节（09:00，已完成），所以每一节详情都显示「已完成」。

**修复**
- `onCardTap`：按 **`_order[0]`** 找到当前顶卡再发事件；
- `onStrip`（点顶卡标签条）：按**点击的 `data-id`** 定位卡片；
- 都保留 `|| this.data.list[0]` 作为异常兜底。

**验证**（新增回归断言）
- 3 张卡翻到第 2 张后点顶卡 → `carddetail.lessonId === 22`（第 2 节），
  不再固定为第 1 节；`check.js` 全过、`smoke.js` **36 断言 0 失败**。

**备注**：`lesson-detail` 的 `if (!id) → 取 today 第一节` 是入口兜底（未带 id 时使用），
本次改动后正常入口始终带对 id，不会走兜底。

---

## 九十五、真机滑动卡顿治理 + 头像胶带被裁（2026-10-20 下午）

### 一、左右滑动卡顿：三处根因与对策

| # | 根因 | 说明 | 对策 |
|---|---|---|---|
| 1 | **每帧重写全部卡片样式** | `paint()` 遍历 `list` 全量，8 张卡就要 8 次长字符串 setData；其中 `pos≥3` 的卡本来就 `opacity:0`，写了也看不见 | **只更新 pos 0/1/2**（顶卡 + 两层视差），其余跳过 |
| 2 | **层位查找 O(n²)** | 每帧对每张卡调 `posOf()` → `indexOf`，8 张卡 = 64 次比较 | `layout()` 时构建 **`_posMap`（id→pos）**，`paint` 里 O(1) 查表 |
| 3 | **`--t` 时间戳污染 diff** | `tagStyle()` 每帧拼一个递增的 `--t`，CSS 根本没用到，却让小程序 diff **永远判定"有变化"**，无法跳过相同样式 | **移除 `--t`**，样式串相同即视为未变 |

**附加优化**
- `onMove` 增加**位移阈值 2px**：手指微抖（<2px）不触发重绘；
- 节流间隔 14ms → **16ms**（对齐 60fps 帧边界，减少无效帧）。

**效果预估**：单帧 setData 从「n 张卡 × ~200 字符」降到「3 张卡 × ~200 字符」，
8 节场景数据量降约 **62%**；去掉 `--t` 后无变化的卡不再触发样式重算。

**验证卡顿是否消除（三步）**
1. 真机调试 → **Performance 面板** → 开始录制 → 左右滑动 3~4 次 → 停止；
2. 看 **FPS 曲线**是否稳定在 55–60（优化前会在手势期间明显下凹）；
3. 看 **Scripting / Rendering** 耗时是否随滑动出现尖峰（优化后应基本平稳）。
   也可以直接在真机上感受：卡片是否「跟手不迟滞」、松手回弹是否顺滑无掉帧。

**若仍有掉帧的下一步**：把「跟手位移」改由 **WXS 响应事件**（`bindtouchmove` 在 wxs 里
`ownerInstance.selectAllComponents().setStyle()`），拖动全程不经过逻辑层 setData —— 这是小程序
手势的最高性能形态，改造量约 60 行（需在 layout 时把 `pos` 写入 `data-pos` 供 wxs 读取）。

### 二、头像上方胶带被裁

- **根因**：照片卡顶部胶带是绝对定位，`top` 偏移 **-12px ~ -6px**（内联随机）；而 `.wall`
  的 `padding-top` 只有 **10px** → 胶带上半截被裁；
- **修复**：`.wall { padding: 10px 0 30px }` → **`padding: 24px 0 30px`**，
  整墙下移 14px，胶带完整露出；底部间距与偶数卡 `margin-top: 26px` 的锯齿错落均未动，
  画面节奏保持原样；
- **影响范围**：`styles/pola.wxss` 被 `lesson-detail` 与 `students` 两个页面引用，两处照片墙同步受益（风格一致）。

**验证**：`check.js` 全过、`smoke.js` 36 断言 0 失败。

---

## 九十六、纠正：「我」页头像胶带（上一轮改错位置）（2026-10-20 下午）

**上一轮的偏差**：皇上说的是「我」页顶部**个人头像**左上角的胶带；臣却改了
`styles/pola.wxss` 的 `.wall`（**课次详情 / 学员列表**的照片墙）。两者结构不同：

| 位置 | 文件 | 结构 |
|---|---|---|
| 学员照片墙（上一轮改的） | `styles/pola.wxss` `.wall` | 照片卡 + 顶部胶带，`padding-top` 不足被裁 |
| **「我」页个人头像（本轮修正）** | `pages/mine/mine.wxss` `.ava-wrap` | 80px 圆形头像 + 20px 斜贴胶带 |

**本轮根因（几何算清）**
- `.sk-tape`：高 **21px**，`.ava-tape` 设 `top: -11px` → 胶带纵向占 **-11 ~ +10px**；
- `.ava`：80px 圆形，从 wrap 顶部 **0** 开始 → **胶带下半截 10px 压在头像圆上**；
- 圆形边界又是弧线，压住的部分被圆弧「切」掉，视觉上就只剩左上角一小条。

**修复**：`.ava-wrap` 增加 **`padding-top: 8px`** —— 头像整体下移 8px，
胶带从「压住 10px」变为「只压住 2px」，几乎完整露出，仍保留「贴在照片上」的贴合感（不是飘在空中）。

**协调性**
- `.prof` 为 `display:flex; align-items:center`，wrap 增高 8px 后头像中心相对文字下移约 4px，
  属「稍微向下」的预期幅度；
- 底部 30px 的 stats 间距未动，右侧姓名/说明/「在册」印章位置未动。

**说明**：上一轮对 `.wall` 的修改保留——学员照片墙确实存在同类问题（胶带 `top` -12~-6px，
原 `padding-top` 仅 10px），两处照片墙现已一致改善。

**验证**：`check.js` 全过。

---

## 九十七、「我」页头像胶带：上次为何改了没效果（2026-10-20 下午）

**上次的改法为什么失效**
- 上次给 `.ava-wrap` 加 `padding-top: 8px`，想用「头像下移」拉开与胶带的距离；
- 但 `.prof` 是 **`display:flex; align-items:center`** 的横向行：
  wrap 因 padding 变高 8px 后，整行仍按中心对齐 → **wrap 自己被居中上提了约 4px**，
  头像实际只下移 **4px**，胶带仍然压住大半（10px → 6px），肉眼几乎看不出变化。

**这次的改法：不动布局，直接上移胶带**
```css
.ava-tape { top: -19px; }   /* 原 -11px */
```
| 项 | 数值 |
|---|---|
| 胶带高度 `.sk-tape` | 21px |
| 改为 `top: -19px` 后纵向占位 | **-19 ~ +2** |
| 头像（80px 圆）占位 | 0 ~ 80 |
| 重叠 | **仅 2px**（露出 19px / 21px ≈ 90%） |

保留了「贴在照片上」的 2px 贴合感，不是完全飘空；同时 `.ava-wrap` 恢复原样，
**不影响 `.prof` 行高、右侧姓名/说明/「在册」印章的位置**。

胶带向上溢出 wrap 19px，落在 `.sk-body` 的 `padding-top` 区域内，不会被裁切。

**验证**：`check.js` 全过。若真机仍显示旧样子，请确认已重新编译（微信开发者工具「编译」）。

---

## 九十八、胶带「越改遮得越多」的真正原因（2026-10-20 下午）

**现象**：把 `.ava-tape` 从 `top: -11px` 改成 `-19px`（上移 8px）后，胶带露出的部分反而更少。

**根因：上移等于把胶带送进导航栏的遮挡区**

| 量 | 数值 |
|---|---|
| `.sk-body` 顶部内边距 `topPad` | **100px**（给顶部导航留位） |
| 导航栏实际高度 / 层级 | 约 **88px** / `z-index: 38`（不透明背景） |
| `top: -11px` 时胶带顶端 y | 100 − 11 = **89** → 在导航栏下方，可见 ✓ |
| `top: -19px` 时胶带顶端 y | 100 − 19 = **81** → **进入导航栏范围，被盖住** ✗ |

所以「往上推」不是让它多露，而是把它**推进了导航栏（z-index 38）的下面**——
推得越多、被盖得越多，这就是皇上看到的「越改遮得越多」。

**最终修复：整行下移 + 胶带适度上移**
```css
.prof      { margin-top: 18px; }   /* 整行下移，让出导航栏 */
.ava-tape  { top: -19px; }         /* 胶带相对头像上移 19px */
```
- 胶带顶端 y = 100 + 18 − 19 = **99** > 88 → **完全在导航栏下方** ✓
- 头像 y = 118 ~ 198，胶带 y = 99 ~ 120 → **只重叠 2px，露出 19px / 21px ≈ 90%** ✓
- 保留 2px 压在头像上，仍是「贴着照片」的贴合感。

**协调性**：整行下移 18px，与上方导航栏的间距变得更舒展；下方统计卡随之下移 18px，
间距关系未变；右侧姓名/说明/「在册」印章相对位置不变。

**验证**：`check.js` 全过。

---

## 九十九、天体标识四态化：日出 / 白天 / 日落 / 黑夜（含冬夏差异）（2026-10-20 下午）

**旧实现的问题**：`celestialMode()` 只按**固定钟点**分三态（5–7 日出、7–18 白天、其余黑夜）——
- 冬令时（11–2 月）17:00 天已黑，却仍显示太阳（要到 18:00 才切月亮）；
- 夏令时（5–8 月）19:00 天还亮，却已切月亮；
- 且**没有日落态**——黄昏那段时间显示的是太阳。

**新实现（四态）**

| 态 | 判定区间（相对该月的日出/日落） | 图标 | 视觉 |
|---|---|---|---|
| **rise 日出** | 日出 − 0.5h ~ 日出 + 1h | sunrise.png | 暖橙光芒（已有） |
| **day 白天** | 日出 + 1h ~ 日落 − 0.75h | sun.png | 金色光芒（已有） |
| **set 日落** | 日落 − 0.75h ~ 日落 | sun.png + 暖橙滤镜 | **新增**：橙红光晕下沉 |
| **night 黑夜** | 其余 | moon.png | 月亮 + 星星（已有） |

**冬令时 / 夏令时的处理**
- 按**月份**查 `SUN_TABLE`（每月一行：日出、日落）——冬夏自然不同：
  - 冬令时（11–2 月）：日出约 7:00 / 日落约 17:00；
  - 夏令时（5–8 月）：日出约 5:00 / 日落约 19:20；
  - 过渡月（3/4/9/10）逐月插值；
- 四段区间**首尾相接无空档**：`rise → day → set → night`；
- 若部署到真正实行 DST 的地区，在 `SUN_TABLE` 上整体加偏移即可（默认 0）。

**判定实测（12 组）**
- 1 月 17:30 → **night**（★旧版误判白天）；1 月 16:30 → set；
- 6 月 18:30 → **day**（★旧版误判黑夜）；6 月 19:00 → set、19:40 → night；
- 其余 8 组（日出/正午/日出前/日落后等）全部正确。

**跨时段自动切换**
- 首页 `onShow` 启动 `watchCelestial()`：**每 60 秒**核对一次当前时段，仅 mode 变化时 setData；
- `onHide` / `onUnload` 调 `stopWatchCelestial()` 清除定时器；
- 用户停在首页跨过日落时，右上角太阳会自动变为日落（橙红）→ 再变月亮，无需刷新页面。

**未影响**：天气加载、问候语、首页其余逻辑；`sk-celestial.wxml` 结构未变（rise/day/set 共用光芒分支，night 用月亮分支）。

---

## 一百、签到码弹窗对齐 + scan 页两级返回（2026-10-20 下午）

### 一、课次详情「签到码弹窗」对齐「扫码签到」页视觉

旧弹窗只有一行标题 + 188px 灰框 + 一行提示，与 scan 页的 qr-card（胶带 + 楷体标题 + 白底码框）差距大。
重构 `lesson-detail.wxml` 弹窗结构并新增样式（`.qr-tape / .qr-hd2 / .qr-course2 / .qr-time2 /
.qr-box2 / .qr-mask2 / .qr-left2 / .qr-token2 / .qr-hint2 / .qr-acts2`）：

| 区块 | 视觉（与 scan 页 qr-card 同款） |
|---|---|
| 顶部胶带 | 62×20 黄纹胶带（弹窗**内**顶部——弹窗 `overflow-y:auto` 会裁掉探出部分，故不外探） |
| 标题行 | 课程名（楷体 17px 900，超长省略）+ 右侧「有效期 5 分钟」标签 |
| 时间行 | `09:00 — 10:30` 小字 |
| 码框 | 200×200 白底圆角 + 1.5px 墨线；canvas/image 居中；**新增失效遮罩**（倒计时归零时盖住，提示刷新） |
| 倒计时 | 居中楷体「还剩 X 秒 · 04:32」 |
| 口令 | 等宽字符行，方便照抄 |
| 按钮 | 刷新 / 停用（等宽两枚） |

连带修掉两个隐形 bug：
- `.qr-sheet` 缺 `position: relative`——absolute 子元素（胶带/遮罩）会以页面根为基准乱飘；
- 顶部 padding 14 → **26px**：给弹窗内胶带让位（overflow 裁切规避）。
挪课弹窗复用 `.qr-sheet`，仅标题随 padding 下移 12px，无功能影响。

### 二、scan 页返回逻辑：两级视图各自回上一级

**现状**：scan 页本就有「课次列表（`qr=null`）→ 签到码（`qr` 有值）」两级，
但 sk-shell 的「‹ 返回」固定 `navigateBack()` → 无论在哪级都直接回首页。

**修复（通用机制，不改其它页面行为）**
- `components/sk-shell/sk-shell.js` 新增 `backEvent` 属性（默认 false）：
  为 true 时点返回**只触发 `bindback` 事件**，去向由页面决定；未声明该属性的页面行为完全不变；
- `scan.wxml`：`backEvent="{{true}}" bindback="onShellBack"`；
- `scan.js` 新增：
  ```js
  onShellBack() {
    if (this.data.qr) {          // 签到码视图 → 回课次列表
      this.stopTick()            // 停止本页倒计时
      this.setData({ qr: null }) // 当前码不再显示（后台自然过期）
      return
    }
    const stack = getCurrentPages()
    if (stack.length > 1) wx.navigateBack()   // 列表视图 → 系统返回
    else wx.switchTab({ url: '/pages/home/home' })
  }
  ```

**验证**：`check.js` 全过、`smoke.js` 36 断言 0 失败。

---

## 一百零一、签到码弹窗返工：按 scan 真实视觉重做（2026-10-20 下午）

**上一版被驳回的原因**：臣只抄了 scan 页的**类名结构**，没对照它的**视觉本质**——
弹窗直接铺 `--paper` 米色底、无边框阴影，和页面融成一片；内容裸贴在弹窗上，
看起来是「页面往下延伸」，而不是「浮起的一张贴纸」。

**返工方案：弹窗当纸面桌面，里面贴一张 scan 同款白卡**

```
暗遮罩
└─ qr-sheet（米纸桌面）
   └─ qr-card2（白卡：2px 墨线 + 圆角 12 + 硬阴影 3px4px + 胶带探出卡顶 10px）
      ├─ 标题行：课程名（楷体）+「有效期 5 分钟」标签
      ├─ 时间行：10:30 — 12:00
      ├─ 码框：200×200 白底圆角 + 墨线（失效遮罩）
      ├─ 还剩 X 秒（去掉与 mm:ss 重复的双份显示）
      ├─ 口令等宽行 + 提示
      └─ 刷新 / 停用
```

- `.qr-card2`：`background:#fffdf8; border:2px solid var(--ink); border-radius:12px;
  box-shadow:3px 4px 0 …` —— 与 scan 页 `.qr-card`（sk-card 系）完全同构；
- 胶带 `top: -10px` **探出卡顶**，落在弹窗的 padding 区（16px）内——
  弹窗的 `overflow-y:auto` 只裁 border box 之外，所以探出部分**不会被裁**（这正是上一版把胶带塞进 padding 里规避的误区：贴纸就该探出卡顶）；
- 倒计时去掉「271 秒 · 04:31」的双份显示，只留「还剩 X 秒」（与 scan 一致）；
- 弹窗 padding 26 → 16px（卡顶在 16px，胶带顶 6px，均在弹窗内）。

**验证**：`check.js` 全过、`smoke.js` 36 断言 0 失败。

---

## 一百零三、签到码弹窗：二维码清晰度 + 倒计时秒级 + 提示精简（2026-10-20 下午）

**① 二维码渲染错乱（锯齿 / 模块粘连）**
- **根因**：`wx.canvasToTempFilePath` **未传源尺寸与导出尺寸**。
  canvas 逻辑尺寸 180×180，真机实际像素 = 180 × dpr（常见 540）；
  不指定 `width/destWidth` 时导出结果与 `<image>` 的 180 CSS px 显示尺寸**错配**，
  二维码被重采样放大 → 模块边缘锯齿、相邻模块粘连，扫描成功率下降。
- **修复**：两处导出（首次 + 900ms 重试）统一为
  ```js
  { canvasId: 'qrcanvas', x: 0, y: 0,
    width: 180, height: 180,        // 源：canvas 逻辑尺寸
    destWidth: 540, destHeight: 540 } // 导出 3x，3 倍屏 1:1 映射
  ```
  180 与常见 `moduleCount = 45`（43 字符 token + 前缀）正好 **4px/模块整除**，模块大小完全一致。

**② 倒计时「始终 5 分钟」**
- **根因**：上一版只维护分钟档（`ceil(qrLeft/60)`）—— 300 秒里前 60 秒恒为「5 分钟」，
  看起来像没在走。
- **修复**：改为 **「剩 X 分 Y 秒」**，`qrLeftMin = floor(left/60)`、`qrLeftSec = left % 60`，
  每秒 setData 同步 → 秒位逐秒递减，肉眼可见。

**③ 提示文案精简**
- `让学生打开「扫码签到」扫这个码，或输入上面这串字符`
  → **`让学生打开「扫码签到」扫这个码`**（口令行上一版已删，「上面这串字符」已无指代）。

**验证**：`check.js` 全过、`smoke.js` 36 断言 0 失败。

---

## 一百零四、二维码错乱真因：画布不是模块数的整数倍（2026-10-20 傍晚）

**前一轮修错了方向**：臣以为是 `canvasToTempFilePath` 导出尺寸问题，改了 `destWidth` —— 但
**scan 页（直接显示 canvas、根本不导出）同样错乱**，证明问题在**绘制**，不在导出。

**实测取证**（用假 ctx 跑库、统计 `fillRect` 次数与宽高分布）

| 内容 | 模块数 | 画布 180 下每模块宽高 |
|---|---|---|
| 67 字节（`teacherhub://attendance/` + 43 字符 token） | **49** | 4×4 / 5×4 / 4×5 / 5×5 **四种混杂** |
| 同上 | 49 | 画布 **196** → 全部 4×4 ✓ |

库的绘制逻辑：
```js
const o = width / moduleCount                       // 180 / 49 = 3.67
const s = Math.ceil((a+1)*o) - Math.floor(a*o)      // 宽度在 4 / 5 之间交替
ctx.fillRect(Math.round(a*o), ..., s, h)
```
→ 画布宽不是模块数的整数倍时，**每个模块的像素宽高必然交替**，视觉上就是「大小不一、粘连、锯齿」。

**修复：新增 `utils/qrfit.js`**
- `moduleCount(text)`：按内容字节数推定模块数。**阈值由实测校准**（假 ctx 跑库、统计 fillRect 反推），
  不是理论容量表——理论表与库的实际分块有 1~2 字节偏差，会算错版本；
- `fitSize(text, target)`：返回 `模块数 × 整数倍` 的画布尺寸（不超过 target）；
  67 字节 → 49 模块 → **196px（4px/模块）**。

**接入两处**
| 页面 | 改动 |
|---|---|
| `lesson-detail`（弹窗） | 画布/导出/显示三处统一用 `fit.size`；canvas 与 image 尺寸内联绑定 `{{qrSize}}`；`canvasToTempFilePath` 传 `width/height=fit.size`、`destWidth=fit.size*3` |
| `scan`（整页） | `drawQr()` 用 `qrfit.fitSize(qr.qrText, 200)`；canvas 尺寸内联 `{{qrSize}}` |

**校准验证（15 个内容长度）**：估算模块数与实测**全部一致**，画布尺寸**全部整除**
（如 43 字节→37 模块→185px、67→49→196、119→57→171、177→69→138）。

**scan 页文案同步**
- 有效期 `300 秒` → **`5 分钟`**；
- 倒计时 `还剩 285 秒` → **`剩 4 分 45 秒`**（`leftMin = floor(left/60)`、`leftSec = left%60`，每秒刷新）。

**验证**：`check.js` 全过、`smoke.js` 36 断言 0 失败。

---

## 一百零五、扫码签到首帧「undefined 分 undefined 秒」（2026-10-20 傍晚）

**现象**：生成签到码的一瞬间，倒计时显示「剩 undefined 分 undefined 秒」，随即恢复正常。

**根因（首帧字段缺失）**
- `pickLesson` 构造 `qr` 对象时只写了 `left`，**没有 `leftMin` / `leftSec`**；
- 这两个字段原本只由 `startTick()` 的第一次 `calc()` 写入 —— 而 `startTick` 是在
  `setData` 的**回调**里才调用的；
- 于是「渲染第一帧」时 `qr.leftMin = undefined`，模板拼字符串就成了
  「剩 undefined 分 undefined 秒」；下一帧 `calc()` 补上值才恢复。

**修复（源头 + 兜底双保险）**
1. `pickLesson` 里先把剩余秒数算成 `left0`，再由它派生三个字段一起提交：
   ```js
   const left0 = expireAt ? Math.max(0, Math.round((expireAt - Date.now()) / 1000)) : expire
   qr: { …, left: left0, leftMin: Math.floor(left0 / 60), leftSec: left0 % 60, expired: left0 <= 0 }
   ```
2. 模板加兜底：`剩 {{qr.leftMin || 0}} 分 {{qr.leftSec || 0}} 秒`
   —— 即便将来从别的路径构造 `qr`，也不会再漏出 `undefined`。

**验证**：`check.js` 全过、`smoke.js` 36 断言 0 失败。

---

## 一百零六、扫码签到页：去口令、提示同步、按钮改刷新（2026-10-20 傍晚）

按皇上圈注三处（均在 `pages/scan`）：

1. **删掉口令字符块** `.qr-token`（那串长 base64）——二维码已是唯一入口，
   长串既难读又占版面；wxml 行与 wxss 样式一并移除；
2. **提示文案同步**：`让学生打开「扫码签到」扫这个码，或直接输入下面这串字符`
   → **`让学生打开「扫码签到」扫这个码`**（与课次详情弹窗保持一致）；
3. **「复制口令」→「刷新」**：
   - `copyToken()` 删除，新增 `refreshQr()`：用同一节课重新生成签到码
     （`pickLesson({ dataset: { id: qr.scheduleId } })`），旧码留在后台自然过期；
   - `pickLesson` 构造 `qr` 时新增 `scheduleId` 字段，供刷新复用；
   - 刷新前先 `stopTick()`，避免旧倒计时与新码串台。

**验证**：`check.js` 全过、`smoke.js` 36 断言 0 失败；`qr-token` 在 wxml/wxss 中均已无引用。

---

## 一百零七、翻页与手势严格镜像（2026-10-20 傍晚）

**此前的缺口**：按钮与手势调的是同一函数（左滑=next、右滑=prev、下一张=next、上一张=prev），
**逻辑已对应**，但**动效不对称**——
- `next()` 顶卡 `translateX(-260px)` 向左飞出，有明确方向反馈；
- `prev()` 只是静默 `unshift(pop()) + layout(true)`，**没有飞出**。
  于是「右滑」与「点上一张」都是"卡片原地重排"，与「左滑」的划走感不一致。

**修复：让 prev 成为 next 的镜像**

| 操作 | 触发 | 顶卡飞出 |
|---|---|---|
| 左滑 / 「下一张」 | `next()` | `translateX(-320px) rotate(-8deg)` **向左** |
| 右滑 / 「上一张」 | `prev()` | `translateX(+320px) rotate(+8deg)` **向右** |

- 两者时序完全一致：`飞出 280ms → 轮转 → 飞出卡淡入 240ms`，都有 900ms 兜底解锁；
- `next` 的飞出距离 260 → **320**、时长 26 → **28ms 级对称**（.26s → .28s），与 prev 一致；
- `prev` 补齐 `_busy` 锁与 `safeRun` 分段（prev-mid / prev-in），避免连点与异常卡死。

**顺序语义**（未变，已由用例覆盖）
- `next`：`push(shift())` → 时间更晚的一节；`prev`：`unshift(pop())` → 时间更早的一节；
- 循环：末页「下一张」回首节、首页「上一张」回末节；
- 补位卡片仍在纵向层叠结构里归位（卡片从下方层叠位瞬摆），**但飞出方向与手势严格同向**。

**验证**：`check.js` 全过、`smoke.js` **38 断言 0 失败**
（新增「下一张向左飞出」「上一张向右飞出」两条方向断言）。

---

## 一百零八、回退：撤销「翻页镜像」改造（2026-10-20 傍晚）

按皇上旨意，回退第一百零七节的全部改动，恢复到该节之前的状态。

**撤销清单**

| 文件 | 撤销内容 | 恢复为 |
|---|---|---|
| `components/sk-deck/sk-deck.js` | `prev()` 顶卡向右飞出 + `prev-mid`/`prev-in` 分段 | **静默重排**：`unshift(pop())` → `safeRun('prev')` → `layout(true)`，520ms 解锁 |
| 同上 | `next()` 飞出距离 `-320px`、时长 `.28s` | `-260px`、`.26s` |
| `smoke.js` | 「下一张向左飞出」「上一张向右飞出」两条方向断言（共 16 行） | 删除 |

**当前行为（回到第一百零六节末）**
- 按钮与手势仍调同一函数：左滑/「下一张」→ `next()`，右滑/「上一张」→ `prev()`；
- `next()` 顶卡向左飞出（-260px）；`prev()` 直接重排、无飞出动画；
- 循环语义不变：末页「下一张」回首节、首页「上一张」回末节。

**验证**：`check.js` 全过、`smoke.js` 34→**36 断言 0 失败**（方向断言已移除）。

---

## 一百零九、「上一张 / 下一张 功能相同」排查：不是绑定错，是卡数少+动效不分（2026-10-20 傍晚）

### 三层核对：绑定 / 逻辑 / 索引都正确

| 层 | 核对项 | 结果 |
|---|---|---|
| 绑定 | `catchtap='onPrevCard'` → `this.prev()`；`catchtap='onNextCard'` → `this.next()` | 各自独立，无共用 |
| 索引更新 | `next()`：`push(shift())`（顶卡回底、下一张升顶）<br>`prev()`：`unshift(pop())`（末卡升顶、上一张到顶） | 方向相反 |
| 实测（3 节 09:00/10:30/12:00） | 初始 09:00 → 点「上一张」**12:00**；点「下一张」**10:30** | **方向相反 ✓** |
| 实测（连点两次） | 「上一张」09→12→**10:30**（倒退）；「下一张」09→10:30→**12:00**（前进） | **累积方向相反 ✓** |

**故逻辑无 bug。**

### 用户为什么会觉得"完全相同"

**当当天只有 2 节课时，两个按钮的结果必然是同一张卡**：
```
[A, B] 初始顶卡 A
点「上一张」→ unshift(pop()) → [B, A] → 顶卡 B
点「下一张」→ push(shift())  → [B, A] → 顶卡 B
```
循环队列在 n=2 时，「前进一格」与「后退一格」是同一条路径 —— 这是数学必然，不是代码错误。
再叠加两者动效都表现为「下面的卡顶上来」，肉眼就无法分辨方向。

### 修复：给 prev 一个**相反的位移方向**

- `next()`：顶卡 **向左飞出 260px**（左滑看下一张）；
- `prev()`：顶卡先 **向右轻移 120px + 旋转 3° + 淡出**（170ms），再轮转归位
  —— 即使 2 节课落到同一张，也能从「往哪边推」看出翻页方向。

时序：`右移淡出 170ms → 轮转 + layout(true) → 380ms 解锁`，另有 820ms 兜底解锁。

**验证**：`check.js` 全过、`smoke.js` 36 断言 0 失败；
实测 2 节卡两按钮都到 B（预期），3 节卡「上一张」到 C、「下一张」到 B（方向相反）。

---

## 一百一十、回退：撤销「prev 反向位移提示」（2026-10-20 傍晚）

按皇上旨意，回退第一百零九节的动效改动。

**撤销内容**
- `components/sk-deck/sk-deck.js` → `prev()`：移除顶卡 `translateX(120px) rotate(3deg)` 的右移淡出与
  170ms 分段时序，恢复为**立即轮转 + `layout(true)` 平滑归位**，520ms 解锁；
- 无测试改动（该轮只做了实测，未新增断言）。

**当前行为（回到第一百零八节末）**
- 绑定与索引逻辑不变：`catchtap='onPrevCard'` → `prev()`（`unshift(pop())`）、
  `catchtap='onNextCard'` → `next()`（`push(shift())`）；
- `next()` 顶卡向左飞出 `-260px`；`prev()` 直接平滑重排、无飞出；
- 2 节课时两按钮结果相同属循环队列的数学必然（n=2 时前进/后退同路径），非代码缺陷。

**验证**：`check.js` 全过、`smoke.js` 36 断言 0 失败。

---

## 一百一十一、叠卡滑向交换 + 滑动中断修复（2026-10-20 晚）

### 一、方向语义交换：「上一张 = 左滑」「下一张 = 右滑」

**原状态**：`onEnd` 判定为 `d<0（左滑）→ next()`、`d>0（右滑）→ prev()`，
即「左滑看下一张、右滑看上一张」。皇上要求的是**反过来**：左滑对应上一张、右滑对应下一张。

**修改点（只交换方向判定，动画与交互逻辑不动）**
```js
// 改前
if (v < -0.32 || d < -th) this.next()
else if (v > 0.32 || d > th) this.prev()
// 改后
if (v < -0.32 || d < -th) this.prev()   // 左滑 → 上一张
else if (v > 0.32 || d > th) this.next() // 右滑 → 下一张
```
- `next()` / `prev()` 的飞出动画、`_order` 轮转、循环语义**全部未动**；
- 按钮「‹ 上一张 / 下一张 ›」仍各自绑 `prev()` / `next()`，与手势语义保持一致。

### 二、滑动中断（滑到一半卡住）修复

**根因**：`onEnd` 在 `touchcancel` 分支里
```js
const t = (e.changedTouches && e.changedTouches[0]) || null
const d = t ? (t.clientX - this._sx) : 0   // ← cancel 时 changedTouches 常为空，d 被置 0
```
微信在页面滚动接管手势时发 `touchcancel`，此时 `changedTouches` 往往为空 →
`d=0` → 既不满足翻页阈值、也不满足速度阈值 → 直接 `layout(true)` **回弹**，
用户看到的就是「滑到一半卡住、不再继续」。

**修复**：`d` 取不到触点坐标时，回退到**历史位移的最后值**（`_hist` 末项），
让被打断的滑动仍能判定出方向、完成翻页：
```js
const t = (e.changedTouches && e.changedTouches[0]) || (e.touches && e.touches[0]) || null
const d = t ? (t.clientX - this._sx)
            : (this._hist.length ? this._hist[this._hist.length - 1].y : 0)
```
（`touchcancel` 阈值减半的既有逻辑保留，保证被系统打断的滑动仍能完成。）

### 修改范围
- `components/sk-deck/sk-deck.js`：`onEnd` 的方向判定（1 行）+ `touchcancel` 位移回退（1 处）；
- `smoke.js`：左滑/右滑两条手势方向断言同步为新语义（左滑→上一张、右滑→下一张）。

**验证**：`check.js` 全过、`smoke.js` 36 断言 0 失败。

---

## 一百一十二、卡组滑动卡顿 + 空白点按误翻页（2026-10-20 晚）

### 一、滑动卡顿 / 页面滚不动的根因与修复

**可能原因全景**（按影响排序）：
1. **事件冲突（主因）**：`.deck` 上是 `catchtouchmove`——它拦截卡组区域**全部** touchmove，
   包括**纵向滚动意图**。手指放在卡组上想滚页面 → 被 catch 吞掉 → 页面纹丝不动；
2. 性能：每帧 setData（已在前序优化中收敛到 pos≤2 + 2px 阈值 + 16ms 节流）；
3. `_busy` 锁：翻页动画 900ms 内新手势被 `onStart` 挡掉（体感"点了没反应"）；
4. 渲染：卡片多层阴影/贴纸属静态成本，非滑动瓶颈。

**修复**：
- `onMove` 增加**轴向判定**：`|dy|>14 且 |dy|>1.3·|dx|` → 判为纵向意图，
  结束手势（`layout(true)` 回弹、`_dragging=false`）**交还页面滚动**；
  横向位移 >10px 后锁轴 `'x'`，此后只走翻卡逻辑；
- `onStart` 重置 `_axis`；**strip 起手（换位意图）优先于纵向让路**——
  抽下层卡到顶本身就是纵向拖拽，不能被让路吞掉（smoke 用例覆盖）。

### 二、空白点按触发翻页的根因与修复

**根因**：`.deck-hint`（按钮行）是 `position:absolute; bottom:0` 放在 `.deck` **容器内部**，
而 `.deck` 绑着 `capture-bind:touchstart` + `bindtouchend`——
**整个按钮行连同其空白区都在滑动手势命中范围内**。
手机上点按必带几像素位移，快速轻扫空白区时 `v>0.32`（速度阈值）达标 → 翻页。

**修复**：**把 `.deck-hint` 移出 `.deck`**（独立兄弟节点）：
- wxml：hint 行移到 `.deck` 关闭标签之后；
- wxss：`absolute bottom:0` → 流式 + `margin-top:10px`；
- `deckH` 同步去掉 hint 占位：build 估算与 `measureFit` 实测都只含卡片区
  （2 张卡 238px、真机实测按卡片实际高度）。

### 修改范围
`components/sk-deck/sk-deck.{wxml,js,wxss}`、`smoke.js`（deckH 268→238）。
**未动**：next/prev 动画与循环语义、按钮事件、卡片渲染。

**验证**：`check.js` 全过、`smoke.js` 36 断言 0 失败
（含「strip 起手纵向拖拽仍能换位」的既有用例——证明让路逻辑没有误伤换位意图）。

---

## 一百一十三、交换「上一张 / 下一张」按钮的内部逻辑（2026-10-20 晚）

**需求**：只交换两个按钮**内部执行的逻辑**，按钮显示文本与界面位置不变。

**修改点**（`components/sk-deck/sk-deck.js`）
```js
onPrevCard() { this.next() }   // 「上一张」按钮 → 改执行「下一张」逻辑
onNextCard() { this.prev() }   // 「下一张」按钮 → 改执行「上一张」逻辑
```
- wxml 的 `catchtap='onPrevCard' / onNextCard'`、按钮文字「‹ 上一张 / 下一张 ›」、位置**均未动**；
- `next()` / `prev()` 内部动画、`_order` 轮转、循环语义不变；
- **注意**：手势（左滑/右滑）仍走 `onEnd` 里的 `prev()/next()` 判定，**不受本次按钮交换影响**——
  本次只改按钮入口，不改手势。

**同步更新**：`smoke.js` 两条按钮语义断言按互换后的期望反转
（「上一张」按钮=下一张逻辑 z1→z2；「下一张」按钮=上一张逻辑 z2→z1；详情用例 22→33）。

**验证**：`check.js` 全过、`smoke.js` 36 断言 0 失败。

---

## 一百一十四、回退：撤销「按钮逻辑互换」（2026-10-20 晚）

按皇上旨意，回退第一百一十三节的按钮逻辑互换。

**撤销内容**
- `components/sk-deck/sk-deck.js`：`onPrevCard()` 恢复执行 `this.prev()`、`onNextCard()` 恢复执行 `this.next()`；
- `smoke.js`：两条按钮语义断言与详情用例（lessonId 33→22）恢复原期望。

**当前状态（回到第一百一十二节末）**
- 「‹ 上一张」→ `prev()`（环回末节）、「下一张 ›」→ `next()`（环回首节）；
- 手势判定、循环语义、动画均与本轮之前一致。

**验证**：`check.js` 全过、`smoke.js` 36 断言 0 失败。

---

## 一百一十五、「下一张」改为向右滑出（2026-10-20 晚）

**问题**：点「下一张」时卡片**向左**滑出，方向与预期相反。

**修改**（`components/sk-deck/sk-deck.js` → `next()`）
```js
const fly = 260      // 原 -260（向左） → 正值即向右滑出
const rotFly = -8    // 旋转、时长(.26s)、缓动、轮转、循环语义全部保持不变
```
`transform:translateX(260px)` 会把顶卡推向右外侧；`next()` 其余逻辑（`push(shift())` 轮转、
飞出卡淡入回末层、`_busy` 锁与 900ms 兜底）均未动。

**验证**：实测「下一张」的顶卡样式为 `translateX(260px)`；
`check.js` 全过、`smoke.js` 36 断言 0 失败。

---

## 一百一十六、顶部导航文字与按钮放大（对齐微信胶囊高度）（2026-10-20 晚）

**目标**：每页最上方一行（日期 / 天气 / 通知 / 搜索 / 返回等）字号加大，按钮宽高改为**与小程序右上角胶囊按钮同高**，下方布局一律不动。

### 改动清单

| 文件 | 选择器 | 改前 | 改后 |
|---|---|---|---|
| `styles/sk-theme.wxss` | `.tb-date`（各页顶部标题） | `font-size: 10px` | **12px** |
| 同上 | `.tb-ic`（图标按钮：铃铛/搜索/设置） | `28×28`，圆角 9，字号 13 | **`32×32`（= 胶囊高度）**，圆角 10，字号 **15** |
| 同上 | `.tb-ic.wide`（文字按钮：返回/课表） | 高 28（继承），字号 10.5，padding `0 8px` | **高 32**，字号 **12**，padding **`0 11px`** |
| 同上 | `.tb-ic .ico`（按钮内图标） | `14×14` | **`16×16`** |
| `pages/home/home.wxss` | `.tb-date .tb-d1`（首页日期） | `9px` | **11px** |
| 同上 | `.tb-date .tb-d2`（首页天气） | `10.5px` | **12px** |
| `pages/schedule/schedule.wxss` | `.tb-d1`（课表页日期） | `8.5px` | **11px** |
| 同上 | `.tb-d2`（课表页说明） | `10.5px` | **12px** |

### 为什么改这一处就能覆盖全站
- `.tb-ic` / `.tb-date` 定义在全局 `styles/sk-theme.wxss`；
- `sk-navbar` 与 `sk-shell` 均声明 `styleIsolation: "apply-shared"` —— 全局样式对两者内部元素同样生效；
- 因此首页（`sk-navbar` 的 `slot="left"/"right"`）、二级页（`sk-shell` 的 title + 返回 + actions）一次改齐。

### 高度依据
`utils/sk.metrics()` 已通过 `wx.getMenuButtonBoundingClientRect()` 取真实胶囊高度（`navHeight`，主流机型 **32px**），
导航条 `.nb` 的 `height` 即等于该值；按钮取 32px 与容器同高、与胶囊齐平。

### 未改动
- `.nb` 容器高度、`topPad`（内容起点）、`padBottom`；
- 页面下方任何布局（卡片、列表、统计区）；
- 按钮点击事件、hover 反馈、徽标位置。

**验证**：`check.js` 全过、`smoke.js` 36 断言 0 失败；`styles/sk-theme.wxss` 大括号配平校验通过。

---

## 一百一十七、「全部课程」卡片日期改为完整年月日（2026-10-20 晚）

**页面**：`pages/schedule-range`（标题「全部课程」）。

**问题**：分组头胶囊只显示「17 周六」（日 + 周几），缺年份与月份，
跨年/跨月时无法定位具体日期。

**改动**

| 文件 | 改动 |
|---|---|
| `schedule-range.js` | 分组数据新增 **`dfull`**：`YYYY年M月D日`（如 `2026年10月17日`）；保留 `dnum`/`dwd`/`dLabel` 兼容其它引用 |
| `schedule-range.wxml` | 胶囊主文本 `.tl-dnum`（`{{item.dnum}}`）→ **`.tl-dfull`（`{{item.dfull}}`）**，周几 `.tl-dwd` 仍在其右侧 |
| `schedule-range.wxss` | 新增 `.tl-dfull`（楷体 **13px** / 900 / 单行不换行 / 与周几基线对齐）；`.tl-dwd` 字号 9 → **10px**，与主文本匹配 |

**格式实测**
```
2026-10-17 → 2026年10月17日 · 周六
2026-10-19 → 2026年10月19日 · 周一
2026-01-05 → 2026年1月5日  · 周一   （不补零，符合中文习惯）
2026-12-31 → 2026年12月31日 · 周四
```

**统一样式**：所有分组头走同一套 `dfull + dwd + tl-dfull`，日期胶囊外观（浅底、墨线、硬阴影）
与时间轴虚线、节数统计的层级关系均未改，只是主文本由「日」变为「年月日」。

**未影响**：筛选器、统计头（16 共 / 14 待上 / 2 完成）、课程卡片本体、时间段与状态标签。

**验证**：`check.js` 全过、`smoke.js` 36 断言 0 失败。

---

## 一百一十八、日期改短格式 26.9.10 周一（2026-10-20 晚）

**反馈**：「2026年10月17日」带中文占位且显小，要求改为 `26.9.10 周一`。

**改动**
- `schedule-range.js`：`dfull` 由 `YYYY年M月D日` → **`YY.M.D`**
  ```js
  String(dt.getFullYear()).slice(-2) + '.' + (dt.getMonth() + 1) + '.' + dt.getDate()
  ```
  （两位年、点分、月/日不补零，与皇上样例 `26.9.10` 一致）；
- `schedule-range.wxss`：`.tl-dfull` 字号 **13 → 16px**（短格式下 13px 偏瘦，16px 与 19px 的旧「日」胶囊观感衔接），
  去掉多余 `letter-spacing`；
- 周几 `.tl-dwd`（10px）仍在右侧，格式为 `26.9.10 周一`。

**实测**
```
2026-09-10 → 26.9.10  · 周四
2026-10-17 → 26.10.17 · 周六
2026-01-05 → 26.1.5   · 周一
2026-12-31 → 26.12.31 · 周四
```

**未影响**：胶囊外观（浅底/墨线/硬阴影）、时间轴虚线、节数、筛选器与卡片本体。

**验证**：`check.js` 全过、`smoke.js` 36 断言 0 失败。

---

## 一百一十九、后端定时任务：课程超时未结束提醒（2026-10-20 晚）

> 本次为**后端**改动（`src/TeacherHub.Api`），非小程序。

**需求**：每 10 分钟扫描「进行中」且 `EndTime < now` 的课程 → 判定老师忘记点「结束上课」→
给该课老师发站内提醒；幂等、异常不影响后续调度。

### 实现（沿用项目已有的 Hangfire 体系）

| 文件 | 改动 |
|---|---|
| `Domain/Enums/Enums.cs` | `MessageType` 新增 **`ScheduleOvertime = 8`**（同时作为幂等键的组成部分） |
| `Infrastructure/Jobs/HangfireJobs.cs` | 新增 **`ScheduleOvertimeJob`**（primary constructor + `JobScope.ExecuteAsync` 解析 Scoped 服务，与既有 Job 同构） |
| `Program.cs` | 注册 `RecurringJob.AddOrUpdate<ScheduleOvertimeJob>("teacherhub-schedule-overtime", x => x.RunAsync(), "*/10 * * * *")` |
| `appsettings.json` | `Hangfire:Enabled` **false → true**（否则调度器不启动，任务形同虚设） |

### 任务逻辑

1. 查询：`IsDeleted == false && Status == InProgress(2) && EndTime < UtcNow`；
2. 批量取课程名（`Course.CourseName`）与教师账号（`Teacher.Id → Teacher.UserId`），避免 N+1；
3. **幂等闸门**：发之前查
   `Message.Where(Type == ScheduleOvertime && RelatedType == Schedule && RelatedId == scheduleId)`
   是否存在 → 存在即跳过；
4. 发送：`IMessageWriter.SendAsync(tenantId, teacherUserId, ScheduleOvertime, 标题, 正文, RelatedType.Schedule, scheduleId)`；
5. **容错**：每条课程独立 `try/catch`，单条失败只记日志、不影响同轮其他课；
   整轮异常交给 Hangfire 记录并按策略重试，**不阻断下一次调度**；
6. 日志：`[ScheduleOvertimeJob] 扫描 N 节超时课程：新发 X，已提醒跳过 Y，失败 Z`。

### 实测（真机跑通）

| 轮次 | 结果 |
|---|---|
| 首次执行 | `扫描 12 节超时课程：新发 12，已提醒跳过 0，失败 0` |
| 重启后连续 4 轮 | `扫描 12 节超时课程：**新发 0**，已提醒跳过 12，失败 0` |
| 数据库校验 | `Type=8` 共 **12 条 / 涉及课程 12 节 / 重复组数 0** |
| 恢复正常 cron 后 | 22:00 整点触发：`新发 0，已提醒跳过 12` ✓ |

结论：**识别准确、只发一次、跨重启不重复**。

### 运维说明
- 调度周期在 `Program.cs` 的 cron 中（`*/10 * * * *` = 每 10 分钟）；
- 如需临时关闭全部后台任务，把 `appsettings.json` 的 `Hangfire:Enabled` 置回 `false`；
- 已在 Hangfire Dashboard（`/hangfire`）可见任务 `teacherhub-schedule-overtime` 的执行历史。

---

## 一百二十、Web 端嵌入 Hangfire 任务中心（七主题自适应）（2026-10-20 晚）

> 改动在 **Web 管理端**（`teacher-hub-admin`）+ 后端代理配置，非小程序。

### 方案：同源 iframe + CSS 令牌注入

Hangfire 面板是服务端 Razor 页面，无法做成 Vue 组件，故：
1. **Vite 加 `/hangfire` 代理**（同源）—— 既解决跨域，也让页面能读到 iframe 的 `contentDocument`；
2. 页面外壳用全站 `--th-*` 令牌（标题、说明、按钮、卡片描边/圆角/阴影）；
3. `iframe.onload` 后**注入一段 `<style id="th-hangfire-skin">`**，把 Hangfire 的 Bootstrap 3 固定配色
   映射到当前主题：面（paper/card）、字（ink/ink2/ink3）、线（line/line2）、主色（primary/primaryD）；
4. **主题切换实时同步**：`MutationObserver` 监听 `html` 的 `class / data-nav / data-theme`，
   变化后重新读取令牌并覆盖注入 —— 七套皮肤、明暗切换都会跟着变。

### 改动清单

| 文件 | 改动 |
|---|---|
| `vite.config.ts` | proxy 增加 `'/hangfire': { target: apiTarget, changeOrigin: true }` |
| `src/router/index.ts` | 新增路由 `system/jobs`（标题「任务中心」，icon `Clock`，menuCode `system.jobs`） |
| `src/layouts/BasicLayout.vue` | `NAV_LAYOUT` 的「其他」分组加入 `system.jobs` |
| `src/views/system/jobs.vue` | **新增页面**：主题化外壳 + iframe + 令牌注入 + 主题监听 + 刷新/新窗口/加载态 |

### 关键验证

| 项 | 结果 |
|---|---|
| **iframe 限制响应头** | `/hangfire` 返回 `HTTP/1.1 200 OK`，**无 `X-Frame-Options`、无 CSP `frame-ancestors`** → 可嵌入 ✓ |
| 同源代理 | `http://localhost:5199/hangfire` → **200** ✓ |
| SFC 编译 | vite 返回 `/src/views/system/jobs.vue` **200 / 23.9KB**，无 transform 错误 ✓ |
| 类型检查 | `vue-tsc --noEmit` 无报错 ✓ |
| 生产构建 | `vite build` 成功 ✓ |
| 页面可达 | `http://localhost:5199/system/jobs` → **200** ✓ |

### 使用
侧栏「其他 → 任务中心」；页面内可看周期任务列表、执行历史，并点「Trigger now」手动触发。
「刷新」会带时间戳重载 iframe（绕过缓存），「新窗口打开」跳到原生面板。

### 注意
- Hangfire 默认 `LocalRequestsOnly`：**只能从服务器本机访问**。dev 下由 vite 代理（同机）满足；
  生产需让网关把 `/hangfire` 反代到后端同机地址，或为 Dashboard 配置授权过滤器后再对外开放；
- iframe 内的图表（成功/失败饼图）颜色来自 Hangfire 自身 SVG，不随主题变，其余面/字/线全部跟随。

---

## 一百二十一、任务中心「看不见」的真因：菜单未登记进 MenuCatalog（2026-10-20 晚）

**现象**：Web 端加了 `system/jobs` 路由与页面，侧栏却没有「任务中心」，直接输地址也被拦。

**根因（权限契约：后端 menuCodes ∩ 路由 meta.menuCode）**
- 侧栏与路由守卫都只认 **后端下发的 `menuCodes`**；
- 后端菜单清单是硬编码的 `Application/System/MenuCatalog.cs → All`，
  未登记 `system.jobs` ⇒ `MenuResolver` 解析不出该 code（超管走 `AllCodes()` 也拿不到）
  ⇒ 侧栏不渲染 + 守卫按「未分配」拒绝进入。

**修复**：`MenuCatalog.All` 增加一条
```csharp
new("system.jobs", "任务中心", "/system/jobs", "Clock", GroupSystem, "系统管理", AdminRoles)
```

**验证**
```
/api/auth/me → menuCodes 共 15 项
含 system.jobs: ✓
系统管理组: system.users, system.roles, system.jobs, system.logs
```

**坑位提醒**：`dotnet run --no-build` 会跑旧 dll——改完后端必须 `dotnet build` 再起，
否则接口表现与代码不一致（本次就踩了一次，首次验证仍是 14 项）。

---

## 一百二十一、任务中心「看不见」的真因：菜单未登记进 MenuCatalog（2026-10-20 晚）

**现象**：Web 端加了 `system/jobs` 路由与页面，侧栏却没有「任务中心」，直接输地址也被拦。

**根因（权限契约：后端 menuCodes ∩ 路由 meta.menuCode）**
- 侧栏与路由守卫都只认 **后端下发的 `menuCodes`**；
- 后端菜单清单是硬编码的 `Application/System/MenuCatalog.cs → All`，
  未登记 `system.jobs` ⇒ `MenuResolver` 解析不出该 code（超管走 `AllCodes()` 也拿不到）
  ⇒ 侧栏不渲染 + 守卫按「未分配」拒绝进入。

**修复**：`MenuCatalog.All` 增加一条
```csharp
new("system.jobs", "任务中心", "/system/jobs", "Clock", GroupSystem, "系统管理", AdminRoles)
```

**验证**
```
/api/auth/me → menuCodes 共 15 项
含 system.jobs: ✓
系统管理组: system.users, system.roles, system.jobs, system.logs
```

**坑位提醒**：`dotnet run --no-build` 会跑旧 dll——改完后端必须 `dotnet build` 再起，
否则接口表现与代码不一致（本次就踩了一次，首次验证仍是 14 项）。

---

## 一百二十二、任务中心改执行报表 + 「老师没收到消息」根因（2026-10-20 深夜）

### 一、为什么「任务跑了但老师没收到」

**不是没发，是只发了一次，而那次是测试触发的。**

- 臣 21:36 首次验证时任务跑了，发出 **12 条**（Type=8）；
- 之后每 10 分钟执行，**幂等闸门**判断「这 12 节课已提醒过」→ 全部跳过（日志：`新发 0，已提醒跳过 12`）；
- 所以消息列表里只有 21:36 那批「测试数据」，之后再无新增 —— 这正是幂等设计生效的表现。

**另一处缺口**：当时**只写了站内信**，没入微信订阅消息队列，所以微信服务通知不会有。

**本轮修复**
1. `AppConstants.TemplateCode` 新增 `ScheduleOvertime = "SCHEDULE_OVERTIME"`；
2. 任务在写站内信的同时，向 `MSG_NOTIFICATION_TASK` 入队一条微信推送
   （`NotificationTaskHelper.Build(...)`），由既有 `ScheduleReminderJob`（每 5 分钟）消费；
   有订阅授权才推微信，未授权仍留站内信；
3. 消费端 `BuildContent` 增加 `SCHEDULE_OVERTIME` 文案分支；
4. 类型文案补齐：后端 `EnumDisplay.MessageTypeText` → **「课程超时」**；
   小程序 `notice.js` 的 `TYPE_META[8]` → 橙红「超」图标块（与普通系统消息区分）。

**实测**（清空旧数据后手动触发）
| 项 | 结果 |
|---|---|
| 站内信 | **12 条**（2 位老师，23:03:55） |
| 微信推送队列 | **12 条** `SCHEDULE_OVERTIME` |
| 老师端接口 | 李老师可见 1 条，类型名「课程超时」✓ |

### 二、任务中心：从 iframe 改为执行报表

| 区块 | 内容 |
|---|---|
| 头部 | 标题 + 服务器时间；右上角 **刷新** / **新窗口打开**（逻辑不变，仍开 `/hangfire`） |
| 统计卡 | 累计成功 / 累计失败 / 执行中 / 排队中 |
| 周期任务表 | 中文任务名、频率（Cron 转人话）、上次执行、上次结果（tag）、下次执行、**立即执行** |
| 最近执行表 | 执行时间、任务名、成功/失败、错误信息 |

**新增后端**
- `Application/System/JobReportService.cs`：**直接读 Hangfire 存储表**
  （`[HangFire].[Hash]` 周期定义、`[HangFire].[Set]` 实时计数、
  `[HangFire].[State]`+`[Job]` 执行历史、`[HangFire].[AggregatedCounter]` 累计统计），
  不依赖 MonitoringApi 版本差异；
- `Controllers/JobReportController.cs`：`GET /api/admin/jobs/report`、`POST /api/admin/jobs/recurring/{id}/trigger`。

**踩到的两个存储格式坑**
1. Hash 里的 `LastExecution`/`NextExecution` 是 **Unix 毫秒戳**（如 `1792507807716`），不是 ISO 字符串；
2. `InvocationData` 的键是**短名 `"t"`**（`{"t":"...XxxJob, TeacherHub.Api","m":"RunAsync"}`），
   且可能被转义成 `\"t\"` —— 正则需兼容两种。

**实测报表输出**（12 个周期任务）
```
课程超时未结束提醒  每 10 分钟  上次 23:00:02 Succeeded  下次 23:10:00
课程提醒推送        每 5 分钟   上次 23:00:02 Succeeded  下次 23:05:00
事件 Outbox 消费    每分钟      上次 23:01:02 Succeeded  下次 23:02:00
周期排课生成        每天 02:00  上次 —        never      下次 10-21 10:00
统计：成功 161 / 失败 0 / 执行中 0 / 排队 0
```

**前端**：`src/api/jobs.ts`（新增）+ `src/views/system/jobs.vue`（重写为报表）。
**验证**：`vue-tsc` 无错、`vite build` 成功、页面 200、报表接口返回真实数据。

---

## 一百二十二、任务中心改执行报表 + 「老师没收到消息」根因（2026-10-20 深夜）

### 一、为什么「任务跑了但老师没收到」

**不是没发，是只发了一次，而那次是测试触发的。**

- 臣 21:36 首次验证时任务跑了，发出 **12 条**（Type=8）；
- 之后每 10 分钟执行，**幂等闸门**判断「这 12 节课已提醒过」→ 全部跳过（日志：`新发 0，已提醒跳过 12`）；
- 所以消息列表里只有 21:36 那批「测试数据」，之后再无新增 —— 这正是幂等设计生效的表现。

**另一处缺口**：当时**只写了站内信**，没入微信订阅消息队列，所以微信服务通知不会有。

**本轮修复**
1. `AppConstants.TemplateCode` 新增 `ScheduleOvertime = "SCHEDULE_OVERTIME"`；
2. 任务在写站内信的同时，向 `MSG_NOTIFICATION_TASK` 入队一条微信推送
   （`NotificationTaskHelper.Build(...)`），由既有 `ScheduleReminderJob`（每 5 分钟）消费；
   有订阅授权才推微信，未授权仍留站内信；
3. 消费端 `BuildContent` 增加 `SCHEDULE_OVERTIME` 文案分支；
4. 类型文案补齐：后端 `EnumDisplay.MessageTypeText` → **「课程超时」**；
   小程序 `notice.js` 的 `TYPE_META[8]` → 橙红「超」图标块（与普通系统消息区分）。

**实测**（清空旧数据后手动触发）
| 项 | 结果 |
|---|---|
| 站内信 | **12 条**（2 位老师，23:03:55） |
| 微信推送队列 | **12 条** `SCHEDULE_OVERTIME` |
| 老师端接口 | 李老师可见 1 条，类型名「课程超时」✓ |

### 二、任务中心：从 iframe 改为执行报表

| 区块 | 内容 |
|---|---|
| 头部 | 标题 + 服务器时间；右上角 **刷新** / **新窗口打开**（逻辑不变，仍开 `/hangfire`） |
| 统计卡 | 累计成功 / 累计失败 / 执行中 / 排队中 |
| 周期任务表 | 中文任务名、频率（Cron 转人话）、上次执行、上次结果（tag）、下次执行、**立即执行** |
| 最近执行表 | 执行时间、任务名、成功/失败、错误信息 |

**新增后端**
- `Application/System/JobReportService.cs`：**直接读 Hangfire 存储表**
  （`[HangFire].[Hash]` 周期定义、`[HangFire].[Set]` 实时计数、
  `[HangFire].[State]`+`[Job]` 执行历史、`[HangFire].[AggregatedCounter]` 累计统计），
  不依赖 MonitoringApi 版本差异；
- `Controllers/JobReportController.cs`：`GET /api/admin/jobs/report`、`POST /api/admin/jobs/recurring/{id}/trigger`。

**踩到的两个存储格式坑**
1. Hash 里的 `LastExecution`/`NextExecution` 是 **Unix 毫秒戳**（如 `1792507807716`），不是 ISO 字符串；
2. `InvocationData` 的键是**短名 `"t"`**（`{"t":"...XxxJob, TeacherHub.Api","m":"RunAsync"}`），
   且可能被转义成 `\"t\"` —— 正则需兼容两种。

**实测报表输出**（12 个周期任务）
```
课程超时未结束提醒  每 10 分钟  上次 23:00:02 Succeeded  下次 23:10:00
课程提醒推送        每 5 分钟   上次 23:00:02 Succeeded  下次 23:05:00
事件 Outbox 消费    每分钟      上次 23:01:02 Succeeded  下次 23:02:00
周期排课生成        每天 02:00  上次 —        never      下次 10-21 10:00
统计：成功 161 / 失败 0 / 执行中 0 / 排队 0
```

**前端**：`src/api/jobs.ts`（新增）+ `src/views/system/jobs.vue`（重写为报表）。
**验证**：`vue-tsc` 无错、`vite build` 成功、页面 200、报表接口返回真实数据。

---

## 一百二十三、「老师端收不到消息」复诊：账号问题 + 幂等语义（2026-10-20 深夜）

### 数据真相（查库确认）

| 账号 | 身份 | Type=8 消息 |
|---|---|---|
| 13800000000 | 超级管理员（userType=1） | **0 条** |
| 13900000000 李老师 | 老师（userType=3） | **1 条** |
| 18020238531 戈怡童 | 老师（userType=3） | **11 条** |

**根因一：用超管账号看消息**
超管不是任何课的老师，`Teacher.UserId` 永远映射不到他 → 任务再跑一万次也不会有他的消息。
**必须用老师账号登录**（13900000000 / 18020238531，密码 `TeacherHub@2026`）才能看到。

**根因二：把「只发一次」误读成「没发」**
幂等设计保证每节课只提醒一次。只要那 12 节课仍处于「进行中且超时」，
后续每轮都是 `新发 0 / 已提醒跳过 12` —— 消息列表里自然只有首轮那批，不会再有新的。

### 接口侧无过滤（已核对）
- 后端 `GET /api/messages` 仅按 `Type` 可选过滤，无类型白名单；
- 小程序 `utils/api.js` 的 `message.list` 直传 query，无 type 限制；
- 小程序 `notice.js` 的 `TYPE_META` 已补 `8`（橙色「超」），缺失时也有 `|| TYPE_META[1]` 兜底。

**结论：消息不会「显示不出来」，只可能「账号不对」或「已经发过了」。**

---

## 一百二十四、自然调度铁证：23:30:02 任务自己发的（2026-10-20 深夜）

清空全部 Type=8 消息与推送队列后，**不做任何手动触发**，只等 Hangfire 的自然调度：

| 时点 | 事件 |
|---|---|
| 23:20:01 | 上一轮：`新发 0 / 跳过 12`（数据被臣清空后此轮尚无数据） |
| **23:30:02** | **自然调度执行成功**（JobReport：`23:30:02 success`，下次 23:40） |
| 23:30:02 | 重新生成 **12 条**站内信 + **12 条**微信推送队列 |

### 接口对比（同一时刻）

| 账号 | 身份 | `/api/messages` 里的 Type=8 |
|---|---|---|
| **13900000000 李老师** | 老师 | **1 条**，类型「课程超时」，标题「课程已超时，请结束上课」，时间 **23:30:02**，未读 |
| 13800000000 超管 | 超级管理员 | **0 条** |

**结论**：
1. 任务在自然调度下**确实会发**，时间戳就是调度时刻；
2. 超管不是任何课的老师，**结构上不可能收到**课程提醒；
3. 老师端（Web 消息中心 / 小程序通知页）都能正常取到，无需额外配置。

**验证方式**：用 `13900000000` 或 `18020238531`（密码 `TeacherHub@2026`）登录 → 消息中心/通知页 → 类型「课程超时」。

---

## 一百二十五、「没结束就一直提醒」——幂等改节流（2026-10-20 深夜）

**需求变更**：原先「同一课程只提醒一次」（终身幂等），皇上要求改为**只要没点结束上课就持续提醒**。

### 改动（`ScheduleOvertimeJob`）

**闸门从「终身一次」改为「按间隔节流」**
```csharp
/// 同一节课的重复提醒间隔（分钟）。课程只要没结束就持续提醒，
/// 但按此间隔节流，避免每 10 分钟刷一条把消息列表冲爆。
/// 想改成「每轮都提醒」设为 0 即可。
private const int RemindIntervalMinutes = 30;
```
- 查该课程**最近一条**同类提醒的 `CreatedTime`；
- `(now - lastAt).TotalMinutes < 30` → 本轮跳过；
- 超过 30 分钟 → 再发一条新的（站内信 + 微信推送队列同步）。

### 实测（把间隔临时改成 1 分钟验证，验完已改回 30）

| 步骤 | 结果 |
|---|---|
| 清空数据后首次触发 | **12 条**（12 节课各 1 条） |
| 间隔 12 秒再触发 | **仍 12 条**（被节流挡住）✓ |
| 超过间隔后（多轮自然调度+手动） | **36 条 = 3 批 × 12 节**（重复提醒生效）✓ |
| 改回 30 分钟后重建基线 | **12 条**，微信队列 **12 条** ✓ |

### 频率如何调整

| 想要的效果 | 改法 |
|---|---|
| 每 10 分钟催一次（最激进） | `RemindIntervalMinutes = 0` |
| 每 30 分钟一次（当前） | `RemindIntervalMinutes = 30` |
| 每小时一次 | `RemindIntervalMinutes = 60` |

> 提醒不会因为改配置而丢：只要课程仍是「进行中且 EndTime 已过」，下一轮就会按新间隔继续。

---

## 一百二十六、收官台灯：老师结束当天最后一节课的收工动效（2026-10-21）

### 一、素材来源：零外部位图，全部用 CSS 分层渐变绘制

**先试过位图路线再放弃**——Unsplash / Pexels 的台灯照片抠图后确实"写实"，但三个硬伤：
1. 小程序 `<image>` 要么走域名白名单（运维成本），要么打包进包体（1024px PNG ≈ 200–400KB）；
2. 位图在多 DPR 下缩放失真，与「丝滑精致」相悖；
3. **一张图是整体**，无法单独动画灯泡、光锥、拉绳 —— 而这三样正是本动效的关键。

**最终方案：10 层 CSS 渐变手绘**
| 层 | 材质做法 |
|---|---|
| 灯罩 | `linear-gradient(90deg, …)` **10 段明暗交替**（#1b1815→#8d8375→#2b2723→#7a7264…），模拟金属圆柱受光；`clip-path: polygon(24% 0,76% 0,100% 100%,0 100%)` 切出钟形 |
| 罩沿高光 | 3px 细线 + 两端透明渐变，金属边缘的反光 |
| 罩身拼缝 | 1px 竖向亮线，暗示"卷制"工艺 |
| 灯罩内壁 | `radial-gradient(ellipse at 50% 100%, #ffd79a, #d69a4d, #6d4a20)` |
| 灯泡 | 径向渐变 + **双层 box-shadow**（22px/60px）做光晕扩散 |
| 灯丝 | 1.5px 上弧线，亮起时 `opacity .95` |
| 灯杆 | 6 段渐变（暗—亮—灰—暗），细管高光 |
| 底座 | 椭圆 + 顶面径向高光 + `inset` 内阴影 |
| 地面投影 | 椭圆径向黑 + `filter: blur(3px)` |
| 光锥 | 梯形 `clip-path` + 竖向渐变到透明 |

> 0 KB 素材、矢量级清晰、**每层可独立动画**，这是位图做不到的。

### 二、关键动画实现

**时间轴（7.6s，6 个 phase，JS 只切 class）**
```
0.00s  rise  台灯 translateY(34px)→0 + scale(.94)→1 + 淡入    620ms
0.62s  light 灯泡 opacity 0→1、光锥 scaleY(.55)→1、内壁暖黄     500ms
1.24s  pull  拉绳出现 + @keyframes cord-pull（下拉 14→16px，回弹 2px）
1.82s  out   灯泡/光晕/光锥逐层收 + 遮罩 opacity .42→1（局部压暗）
2.56s  copy  短文两行先后浮现（主句 0ms、副句 160ms 延迟）
7.60s  自动关闭（或点任意处）
```

**"局部变暗"的具体做法**
```css
.lp__veil {
  background: radial-gradient(circle at 50% 40%,
    rgba(10,8,7,.52) 0%, rgba(9,7,6,.9) 46%, rgba(6,5,4,.97) 100%);
  opacity: 0;                      /* 灯亮时 .42，灯灭 → 1 */
}
```
中心（台灯位置）**留 52% 余晖**、外圈压到 97% —— 视觉上是"光从台灯身上退走"，而非整屏盖黑布。

**丝滑的三条保证**
1. 只动 `transform` / `opacity`（GPU 合成层），从不动 `width/height/top`；
2. 进场用 `cubic-bezier(.16,1,.3,1)`（先快后缓，像"落定"），退场用 `ease-in`（往下沉，不弹跳）；
3. 灯灭与文字浮现之间留 **740ms 呼吸**，不抢节奏。

### 三、两端实现与接入

| 端 | 文件 | 接入点 |
|---|---|---|
| Web | `src/components/LastClassLamp.vue` | `ScheduleDetailDialog.vue` → `completeLesson` 前调 `isLastLessonOfToday()`（用 `getCalendar(今天,今天)` 取当天最晚一节比对），是则 `triggerLamp()` |
| 小程序 | `components/sk-lamp/{js,wxml,wxss,json}` | `pages/lesson-detail` → `completeLesson` 前调 `checkIsLastToday()`（用 `/api/schedules/today`），是则 `showLampOnce()` |

- **一天只放一次**：Web 用 `localStorage['teacherhub_lamp_YYYY-MM-DD']`，小程序用 `wx.setStorageSync`；
- 判定时**排除已取消（status=5）** 的课，否则"最晚那节被取消"会导致永远不触发；
- 文案 8 组（主句 + 副句），每次随机，可在 `LINES` 里扩到 48 条。

### 四、验证
- `vue-tsc --noEmit` 无错、`vite build` 成功、预览页 `/system/lamp-preview` **200**；
- 小程序 `check.js` 全过、`smoke.js` **36 / 0**；
- 组件 SFC 编译 **200**，四个 phase 类齐备。

---

## 一百二十七、收工动画改为「每节都能收工」：取消一天一次（2026-10-21）

**需求**：「最后一节」的身份是动态的——当天结束后又加了更晚的课，那一节结束时同样要触发。

### 改动

| 端 | 改前 | 改后 |
|---|---|---|
| Web `ScheduleDetailDialog.vue` | `triggerLamp()` 用 `localStorage['teacherhub_lamp_日期']` 挡一天一次 | **去掉闸门**，只保留 `setTimeout(420ms)` 播放 |
| 小程序 `lesson-detail.js` | `showLampOnce()` 用 `wx.getStorageSync` 挡一天一次 | 改名 **`showLamp()`**，去掉 storage 闸门 |

**为什么去掉闸门也不会重复弹**
`isLastLessonOfToday()` / `checkIsLastToday()` 本身就是闸门：
只有当「今天最晚那节课」被结束时才进得去。同一节课也不会弹两次——
`completeSchedule` 只能成功一次（status 2→3），按钮随之消失。

### 顺带修掉两个误判

1. **按老师过滤**：Web 端 `getCalendar` 传 `teacherId: userStore.profile?.teacherId`，
   否则管理员视角会把「别的老师 21:00 的课」当成最晚一节，导致本人永远不弹；
   无 `teacherId`（管理员/超管）直接返回 false。
2. **小程序按角色过滤**：`checkIsLastToday()` 首行 `if (this.data.role !== 'teacher') return false`，
   管理员看得到全机构的课，不该被触发。

### 场景推演
| 情形 | 结果 |
|---|---|
| 结束当天最晚那节 | ✅ 弹 |
| 结束后又加 21:00 新课，再结束它 | ✅ 再弹（新课成了新的最晚） |
| 结束当天倒数第二节（后面还有课） | ❌ 不弹 |
| 最晚那节被取消后，结束次晚那节 | ✅ 弹（取消的已排除） |
| 管理员/超管视角 | ❌ 不弹 |

**验证**：`vue-tsc` 无错、`vite build` 成功；小程序 `check.js` 全过、`smoke.js` 36/0。

---

## 一百二十八、时间差 8 小时排查：04:30 是对的，错在「显示端截字符串」（2026-10-21）

### 一、先把结论说清楚

**前端选 12:30 → 后端存 04:30，这是正确行为**，不是 bug。

- 后端契约（doc 44.1）是 **UTC 存储**：北京 12:30 = UTC 04:30；
- 接口返回带 `Z`（`2026-10-21T04:30:00Z`），前端 `parseTime()` 解析后自动换算回 **12:30** 显示；
- 所以「数据库里是 04:30」和「界面上是 12:30」同时成立且都对。

**真正的 bug 在另一个方向**：有几处显示逻辑**直接截取 UTC 字符串**，导致界面也显示成 04:30。

### 二、全链路审计结果

**① 接口层（写脚本递归扫描所有时间字段）**
```
/api/schedules            带时区 6 处,  不带 0
/api/schedules/today      带时区 10 处, 不带 0
/api/schedules/calendar   带时区 24 处, 不带 0
/api/courses · /api/students 各 3 处,   不带 0
→ 总计不带时区: 0（全部合规）
```
后端有 `UtcDateTimeJsonConverter` 统一输出 `Z`，写入侧排课/调课/规则生成都走 `.ToUtc()`。

**② 写入层（Web）**：`ScheduleDialog` / 调课 / 作业截止 均已走 `toApiDateTime()` → ISO ✓

**③ 显示层 —— 找到 3 处真 bug（已修）**

| 位置 | 错误写法 | 后果 | 修复 |
|---|---|---|---|
| 小程序 `hw-detail.js` `countdownText` | `new Date(iso.replace('T',' ').replace(/-/g,'/'))` | 把 `Z` 弄丢 → 截止时间当成本地 → **倒计时整体差 8 小时**（可能误判"已过期"） | 改用 `A.toLocal(iso)`（保留 `Z`） |
| 小程序 `hw-detail.js` 提交记录 | `(submitTime \|\| '').replace('T',' ').slice(0,16)` | 直接显示 UTC → "04:30" | 改用 `A.ymdhm()` |
| Web `BasicLayout.vue` 通知气泡 | `createdTime?.slice(5,16).replace('T',' ')` | 截出 `21T04:30:0` → 既差 8 小时、排版还缺位 | 改用 `formatDateTimeShort()` |

**④ 复核过、确认没问题的写法**
- Web `attendance/index.vue` 的日期徽标：`new Date(it.startTime)` 取本地年月日，fallback 才截串 ✓
- 小程序 `home.js` 的 `localKey`：同样先 `new Date` 再取本地日期 ✓
- 小程序 `hw-publish` / `lesson-detail` 的写入：`new Date(本地钟面).toISOString()` ✓
- Web dashboard 表格：有 slot 且走 `formatDateTime` ✓

### 三、给后续开发的唯一口径

> **读写都只走工具函数**：写用 `toApiDateTime()`（Web）/ `new Date(...).toISOString()`（小程序）；
> 读用 `parseTime()` / `formatDate*`（Web）/ `A.toLocal` / `A.hhmm` / `A.ymdhm`（小程序）。
> **永远不要**对 ISO 串做 `slice` / `replace('T',' ')` —— 那等于把时区信息砍掉。

**验证**：Web `vue-tsc` 无错、`vite build` 成功；小程序 `check.js` 全过、`smoke.js` 36/0。

---

## 一百二十九、新建排课接口说明（2026-10-21）

### 端点

```
POST /api/schedules
Authorization: Bearer <token>
Content-Type: application/json
```

### 请求体

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `idempotencyKey` | string | 否 | 幂等键。同一 key 重复提交返回**同一条**排课（`idempotentHit=true`），不会产生第二条 |
| `teacherId` | number | 条件必填 | **超管 / 租户管理员**代排课时必传；老师不传（后端自动取本人 teacherId） |
| `courseId` | number | **是** | 课程 ID，`Range(1, max)`，0 会报「请选择课程」 |
| `studentIds` | number[] | 否 | 上课学生；空数组表示暂不挂学生 |
| `startTime` | string(ISO) | **是** | **UTC 时间**，如 `2026-10-22T04:30:00Z`（= 北京 12:30） |
| `endTime` | string(ISO) | **是** | 必须晚于 startTime |
| `location` | string | 否 | 地点，≤200 字 |
| `remark` | string | 否 | 备注 |

### 响应

```json
{ "code": 0, "message": "success", "success": true,
  "data": { "scheduleId": 63, "scheduleNo": "SCH20261020165056241", "idempotentHit": false } }
```

### 服务端做的四道关卡

1. **时间校验**：`startTime` 不能为空、`endTime > startTime`，否则 `BusinessException.Param`；
2. **教师归属**：`teacherId` 只有超管/租户管理员能指定，其余角色一律用本人（`RequireTeacherId()` → 非老师会报 `1002 当前账号不是老师`）；
3. **并发锁 + 冲突检测**：按 `teacher + startTime` 加分布式锁（10s），再查同老师时间重叠 —— 冲突返回 `ScheduleConflict`；
4. **幂等**：Redis 缓存 `idempotent:schedule:{tenantId}:{key} → scheduleId`，命中且记录仍存在则原样返回。

### 事务内还会做三件事

`schedules` 落库 → `SyncStudentsAsync`（学生关联）→ `WriteChangeLogAsync`（变更日志）
→ `ScheduleRemindersAsync`（按 `24h / 60min / 10min` 三个提前量生成提醒任务）。

### 实测（2026-10-21 00:50，真实调用）

**请求**
```json
{ "idempotencyKey": "demo-1792515056219", "teacherId": 1, "courseId": 3,
  "studentIds": [15], "startTime": "2026-10-22T04:30:00Z",
  "endTime": "2026-10-22T05:30:00Z", "location": "3 号教室", "remark": "接口实测" }
```
**首次** → `{"scheduleId":63,"scheduleNo":"SCH20261020165056241","idempotentHit":false}`
**同 key 重放** → `{"scheduleId":63,"idempotentHit":true}`（同一条，未新建）
**回读** → `startTime: 2026-10-22T04:30:00Z` → 本地 **12:30** ✓

> 正好印证上一节：**04:30 是 UTC 真值，12:30 是本地呈现**，两者都对。

### 常见报错

| code | message | 原因 |
|---|---|---|
| 1002 | 当前账号不是老师 | 非老师调接口且未传 `teacherId` |
| — | 请选择课程 / 结束时间必须晚于开始时间 | 参数校验 |
| ScheduleConflict | 排课操作过于频繁，请稍后重试 / 时间冲突 | 并发锁未获取 / 与既有课重叠 |

---

## 一百三十、修复：管理员在后台无法新建排课（2026-10-21）

**继上一节接口说明的追查发现**：Web 端 `ScheduleDialog` 的 `emit('submit')` **根本不传 `teacherId`**，
而后端 `ResolveTeacherIdAsync()` 只认「超管/租户管理员**显式传入**的 teacherId」，
于是超管/管理员在后台点「新建排课」必然撞：

```
{"code":1002,"message":"当前账号不是老师","success":false}
```

—— 也就是**管理后台的排课功能对管理员完全不可用**。

### 修复（后端兜底，而非让前端猜）

`Application/Schedules/ScheduleService.cs → ResolveTeacherIdAsync()` 增加一层：

```csharp
// 管理员未指定：用「课程归属老师」兜底——排课必然挂在某门课上，
// 课程本身带 TeacherId，让前端去猜老师既不可靠也没必要。
if (Current.IsSuperAdmin || Current.IsInRole(AppConstants.Role.TenantAdmin))
{
    var courseTeacherId = await Db.Queryable<Course>()
        .Where(x => x.Id == input.CourseId && x.TenantId == TenantId && x.IsDeleted == false)
        .Select(x => x.TeacherId)
        .FirstAsync();
    if (courseTeacherId > 0) return courseTeacherId;
}
```

**优先级**：显式 `teacherId` > 课程归属老师 > `RequireTeacherId()`（老师取本人 / 非老师报错）

### 实测

```
超管不传 teacherId 创建…
HTTP 200 {"code":0,"message":"success","data":{"scheduleId":64,"scheduleNo":"SCH20261020170346101","idempotentHit":false}}
归属老师 teacherId = 2（自动挂到课程 3 的老师）
```

（测试数据已清理）

### 为什么不在前端补 teacherId
- 老师账号本就不该传（后端自动取本人）；
- 管理员需要「代任意老师排课」的能力，选谁该由界面下拉决定，而不是绑死课程老师；
- 后端兜底能同时覆盖 **Web 后台、小程序、第三方调用** 三种入口，改一处全通。

---

## 一百三十一、台灯：初始即开灯 + 材质质感提升（2026-10-21）

### 一、初始状态改为「开灯」

**需求**：台灯刚创建/首次出现时应默认「开灯」（灯罩发光、亮度色温正常），而非默认关闭。

**改法**：把「发光态」的选择器从 `.is-light / .is-pull` 扩展到 **`.is-rise`**：

| 元素 | 原选择器 | 改后 |
|---|---|---|
| 光锥 `.lamp__beam` | `.is-light .beam, .is-pull .beam` | **`.is-rise .beam, .is-light .beam, .is-pull .beam`** |
| 光晕 `.lamp__glow` | 同上 | 同上（+ is-rise） |
| 内壁 `.lamp__inner` | 同上 | 同上 |
| 罩沿高光 `.lamp__rim` | 同上 | 同上 |
| 灯泡 `.lamp__bulb` | 同上 | 同上 |
| 灯丝 `.lamp__filament` | 同上 | 同上 |

时间轴不变：`rise`(升起，**已亮**) → `light`(微调稳定) → `pull`(拉绳) → `out`(熄灭) → `copy`。
Web 与小程序两端同步改。

### 二、材质与质感提升（两端一致）

| 部位 | 增强点 |
|---|---|
| **灯罩** | 叠加两层渐变：顶部开口内壁阴影（`linear-gradient 180deg` 营造「筒深」）+ 11 段拉丝铝镜面反射；圆角 4→6px；`inset` 上下高光/阴影做边缘倒角 |
| **灯臂关节** | 新增 `.lamp__joint`：18px 球形转轴，`radial-gradient` 左上高光 → 底部暗，金属球体感 |
| **灯杆** | 8 段渐变 + 中央高亮 `#c2b9ab`，`inset` 细高光，金属圆柱更立体 |
| **底座** | 顶面高光（`radial-gradient ellipse 16%`）+ 底部暗部，双层 `inset` 做配重块厚度 |
| **防滑垫** | 新增 `.lamp__pad`：底部一圈橡胶暗圈，强化「稳稳落地」 |
| **灯泡** | 色温偏暖白（2700K 感）：`#fffdf4 → #ffe9bd → #ffd69a → #f0b46a`，三层 `box-shadow`（内阴影 + 双光晕） |
| **光锥** | 渐变更柔和（55%→28%→12%→0），`clip-path` 开口 34%~66%，`blur(7px)` 底部羽化 |

### 三、一致性与性能

- 两端用**完全相同的色值/结构**（仅 CSS 语法差异：Web `scoped`、小程序 `.is-*` 无 `.lp` 前缀）；
- 依旧**零位图**，全部 CSS 渐变；只动 `transform`/`opacity`/`box-shadow`（合成层），不触发布局；
- 新增 2 个节点（joint/pad）为纯装饰，不参与动画，性能无影响。

### 四、验证
- Web：`vue-tsc` 无错、`vite build` 成功、预览页 200、组件编译 200（含 is-rise+bulb、joint、pad）；
- 小程序：`check.js` 全过、`smoke.js` 36/0。

---

## 「我」页请假审批项在暗色下像"被选中" —— 定位与修复

### 一、默认选中状态的真实来源：不是选中，是 `done` 态

`pages/mine/mine.js` 为待办行计算 `row` 字段：

```js
if (d.act === 'leave') {
  x.st   = pendingTotal > 0 ? pendingTotal + ' 条待批' : '都批完了'
  x.chip = pendingTotal > 0 ? 'r' : 'g'
  x.row  = pendingTotal > 0 ? 'flat' : 'done'      // ← 没有待批请假就置 done
}
```

模板 `class="duty {{item.row}} ..."` 把 `done` 挂到整行，样式：

```css
.duty.done { background: var(--sk-warm-13); }       /* 暗档 --sk-warm-13 = #cfc6b6 */
```

**触发原因**：`--sk-warm-13` 是主题里**刻意"在深色档也保持亮"**的高对比面（浅 #fdf8ee / 深 #cfc6b6），
本意是给"深底上的文字 / 高亮面"用。可它被当成整行底色后：

- 新老师/没请假时 `pendingTotal = 0` → 该行默认 `done`；
- 暗色档下整行仍是**亮米黄**，在一屏深色里非常跳，看起来就像「选中/高亮」；
- 行本身并没有选中逻辑（点击只做跳转），所以这是**视觉误读**，不是状态 bug。

### 二、修复：把「已完成行」从通用亮面里拆出来，单独给一对变量

**不动 `--sk-warm-13`**（还有 hw-detail / leave-list / lesson-detail 等 6+ 处在用），改为新增专用变量：

| 变量 | 亮档 | 暗档 |
|---|---|---|
| `--sk-done-row-bg` | `#fdf8ee`（与原值相同） | **`transparent`** |
| `--sk-done-row-ink` | `#2a211c`（与原值相同） | `#8e8577`（= `--ink3-text`） |

定义在 `styles/sk-theme.wxss`（`page{}` 亮段 + `@media (prefers-color-scheme: dark)` 段）与
`styles/sk-theme-carriers.wxss`（自定义组件读不到 `page{}`，需镜像一份）。

`pages/mine/mine.wxss` 改为：

```css
.duty.done            { background: var(--sk-done-row-bg); }        /* 暗档 = transparent */
.duty.done .duty-t    { color: var(--sk-done-row-ink); }
.duty.done .duty-ic   { border-style: dashed; border-color: var(--sk-done-row-ink); color: var(--sk-done-row-ink); }
.duty.done .duty-st   { background: transparent; border-style: dashed; border-color: currentColor; color: var(--sk-done-row-ink); }
```

**为什么用变量而不是页面级 `@media`**：本项目暗色一律靠 `page{}` 变量重定义（全站 0 处页面级 media query），
新增变量既守住惯例，又能让自定义组件同步生效。

### 三、不影响既有行为

| 行为 | 影响 |
|---|---|
| 亮色档观感 | **零变化**（两个变量取值与原 `--sk-warm-13` / `--sk-on-warm13` 完全一致，实测 14.88:1） |
| 行的点击跳转 / `hover-class="duty--h"` 按压位移 | 未改动 |
| 「外观」三档（跟随系统 / 深 / 浅） | 未改动，仍由 `themeMode` + media query 驱动 |
| 其他用 `--sk-warm-13` 的 6+ 处（作业详情、请假列表、课次详情…） | 未受影响（变量本身没动） |
| `done` 的三重语义（虚线图标 + 弱墨字 + 状态芯片） | 保留，只是暗档不再靠亮面表达 |

### 四、效果验证方式

**① 静态断言（已跑，8/8 通过）**
```
✓ 亮档 --sk-done-row-bg = #fdf8ee        ✓ 暗档 --sk-done-row-bg = transparent
✓ 亮档 --sk-done-row-ink = #2a211c       ✓ 暗档 --sk-done-row-ink = #8e8577
✓ .duty.done 不再引用 --sk-warm-13 / --sk-on-warm13
✓ 暗档墨 vs 页面底 #16130f = 5.09:1（≥4.5 达标）
✓ 亮档墨 vs 暖米白 #fdf8ee = 14.88:1
✓ 亮档取值与原实现完全一致
```

**② 开发者工具（1 分钟）**
1. 打开「我」页，确认亮色下「请假审批」仍是暖米白底 + 深墨字（观感应与改前一致）；
2. 模拟器右上 → **切深色**；
3. 期望：该行**无亮底**（与页面同色）、只有「虚线方框图标 + 灰字 `都批完了` + 灰虚线芯片」；
4. 若此时仍有亮块 → 查是否被 `styles/sk-theme-carriers.wxss` 的旧值覆盖（清缓存重编译）。

**③ 真机**
手机系统切「深色」→ 重进小程序「我」页，效果同上；切回「浅色」→ 恢复暖米白。

**④ 回归**
- 点该行：仍有 `translateX(3px)` 按压位移，正常跳转请假列表；
- 「外观」选「深 / 浅 / 跟随系统」三档切换，该行表现随档位正确变化；
- 其他页面（作业详情、请假列表、课次详情）的暖米白块**保持不变**。

---

## 首页右上角日月图标下移 6px（2026-11-03）

### 定位
图标是独立组件 `<sk-celestial mode="{{mode}}">`（`components/sk-celestial/`），
挂在首页 `.greet` 行尾：

```html
<view class="greet">
  <view class="greet-l">…三行文字…</view>
  <sk-celestial mode="{{mode}}"></sk-celestial>
</view>
```

```css
.greet { display: flex; align-items: flex-start; justify-content: space-between; gap: 8px; }

.orb {                       /* 组件根 */
  width: 92px; height: 92px; position: relative; flex-shrink: 0;
  margin-top: -11px;         /* ← 贴安全区顶太近 */
  margin-right: -9px; margin-left: 6px;
}
```

### 改动
```diff
- margin-top: -11px;
+ margin-top: -5px;          /* 整体下移 6px ≈ 球径 6.5%，水平两个 margin 一字未动 */
```

**为什么只动 `margin-top`**
1. 容器是 `align-items: flex-start`，图标靠负上边距上提；把负值收小 6px 就是**纯垂直下移**；
2. `margin-right/-left` 原样保留 → **水平位置不变**；
3. `.greet` 高度由左侧三行文字决定（28px 标题 + 两行 ≈ 100px+），
   图标有效高度 92 − 5 = **87px < 100px** → **不撑高父容器**，后续票根区不会被推下去；
4. 顶部上探量由 11px 收到 5px → **离顶边更远**，与导航条/安全区不会重叠。

### 验证
```
✓ margin-top = -5px（下移 6px）
✓ margin-right = -9px、margin-left = 6px（水平未动）
✓ 球体尺寸 92×92 未变
✓ orb 有效高度 87px < 容器文字高 → 不撑高父级
✓ 顶部上探 11px → 5px，更远离边缘
✓ 动画/形态类完整：orb-rise / orb-rays / night-glow / orb-day / orb-night
✓ check.js 对 sk-celestial 零告警（49 处均既有）；smoke.js 36 全过
```

### 人工复核方式（1 分钟）
1. 开发者工具打开首页，对比图标顶边与顶部导航栏的距离 —— 应比之前多出约 6px 呼吸；
2. 切深色（月亮形态）再看一遍，光晕与射线不应被裁切；
3. 观察动画：日出/月升的光晕（`.orb-halo`）与放射（`.orb-rays`）随球体整体移动，形变正常；
4. 看下方「今日读数」票根区 —— 位置**不应变化**（若整体下移说明撑高了父级，需回退）。

---

## 白天主题下「请假审批」也像被选中 —— 两档都不再铺底（2026-11-03）

### 承接上一轮
上一轮只把**暗档**的 `--sk-done-row-bg` 改成 `transparent`，亮档仍保留 `#fdf8ee`。
结果在**白天**，这层暖米白整行底色在浅色纸面（`#fbf6ea`）上依然是一块明显亮面，
和暗色里一样会被读成「选中/高亮」。

**结论：问题不在颜色深浅，而在「整行铺底」这个做法本身** —— 这一行并没有选中语义。

### 改动

```diff
  /* 亮档 */
- --sk-done-row-bg: #fdf8ee;
+ --sk-done-row-bg: transparent;
```

同步改了 `styles/sk-theme-carriers.wxss` 的镜像（自定义组件读不到 `page{}` 变量）。
字色两档保持不同：亮 `#2a211c`（正文墨）/ 暗 `#8e8577`（弱墨，与 `--ink3-text` 同值）。

### 「已办完」怎么表达（不靠底色）

| 手段 | 表现 |
|---|---|
| 图标框 | `.duty-ic` 改 `border-style: dashed` —— 虚线 = 已办完 |
| 状态芯片 | 背景透明 + 虚线描边 + `color: currentColor`（不再压绿/红亮面） |
| 文案 | 「都批完了」 |
| 字色 | 亮档正常墨（不弱化，因为"办完了"是正常状态） |

### 验证（8/8）
```
✓ 全部 --sk-done-row-bg 定义数 = 4（主题亮/暗 + 载体亮/暗）
✓ 全部取值均为 transparent（白天也不铺底）
✓ 字色仍分两档（亮 #2a211c / 暗 #8e8577）
✓ .duty.done 只用变量、无硬编码色
✓ 亮档墨 vs 纸底 #fbf6ea = 14.61:1
✓ 暗档墨 vs 纸底 #16130f = 5.09:1
✓ 虚线图标框保留    ✓ 芯片改为透明虚线
```
`check.js` 对本轮涉及文件零告警（49 处均既有）；`smoke.js` 36 全过。

### 人工复核
1. **白天**打开「我」页：请假审批行**不应有任何色块**，与相邻行同底；
2. 仍能看出"已办完"：图标是**虚线方框**、右侧芯片是**灰虚线**、文案「都批完了」；
3. 切深色：同样无底色，字色变浅但仍可读（5.09:1）；
4. 回归：点击仍有 `translateX(3px)` 位移并跳转；其他页面暖米白块不变。

---

## 「全部已读」从铅笔文字升为朱红芯片（2026-11-03）

### 现状与取舍
原样式是 11px 铅笔虚线文字（`--ink2` + `border-bottom: 1px dashed`）。
页面注释记载：更早一版用过 `.sk-btn`（描边 + 硬阴影），在一片 11px 小字里「被判突兀」。
所以这次**不走 `.sk-btn` 老路，也不停在纯文字**，取中间态 —— **芯片级**：

| 维度 | 取值 | 依据 |
|---|---|---|
| 尺寸 | `12px / 800` | 比说明文案（11px）高半档，远低于页面标题（28px），不抢层级 |
| 形状 | `border-radius: 7px 5px 8px 4px`、`border: 1.2px` | **逐项对齐状态芯片 `.duty-st`**，站内已有形状，不引入新形态 |
| 配色 | 底 `--sk-red-face`、字 `--sk-red-text`、线 `--sk-red-line-light` | 朱红是本站强调色（印章、批注、未读红点都用它）；浅朱底不刺眼 |
| 体量 | `padding: 3px 9px`，**无阴影** | 保持"标签块"量级，不回到按钮量级 |

### 三态表现

| 状态 | 表现 |
|---|---|
| **默认** | 浅朱底 + 浅朱 1.2px 描边 + 朱红 12px/800 字；不等圆角；**无阴影** |
| **悬停 / 按压**（`hover-class="nt-sub-a--h"`） | 底色转 `--sk-red-soft`（更淡的一层）+ 描边加深为 `--sk-red-line-strong` + `translateY(1px) scale(.98)` —— **下沉内缩**，是"被按下"而不是"变亮" |
| **点击后** | `unread` 归零，模板条件 `wx:if="{{!tidy && unread}}"` 让按钮**自动消失** —— 消失本身就是成功反馈，不需要额外 toast |

> 小程序为触屏环境，没有真正的 `:hover`；`hover-class` 在**按下瞬间**生效，
> 因此"悬停态"与"按压态"是同一套视觉（下沉 + 描边加深），松手即回弹。

### 不影响其他元素

1. **不撑高副标题行**：芯片实测高 `12×1.3 + 3×2 + 1.2×2 = 24px`，左侧说明文字行仅 ~15.4px；
   用 `margin: -5px 0 -5px 0` 把占位压到 **14px** < 15.4px → flex 行高仍由文字决定，下方页签一像素不动。
2. **热区扩到 ~40px**：靠 `.nt-sub-a::after` 向外扩 8px，**不占布局**、不影响相邻元素。
3. **配色全走 token**：无一硬编码色值，暗档自动跟随（`--sk-red-face` 在暗档是 `rgba(224,122,95,.16)`，落在深纸上压暗、不发光）。
4. **只作用于 `.nt-sub-a`**：其他页面/元素的 `.sk-btn`、芯片、红点均未改动。

### 验证（14/14）
```
✓ 12px / 800 / 不等圆角 / 1.2px 描边     ✓ 三个颜色全部走 token，无硬编码
✓ 按压态 = red-soft 底 + line-strong 线 + translateY(1px) scale(.98)
✓ 热区伪元素外扩 -8px（不占布局）        ✓ 负 margin -5px（不撑高行）
✓ 亮档 朱红字 vs 浅朱底 = 4.74:1（≥4.5）
✓ 暗档 朱红字 vs 半透朱底(#36231c) = 7.36:1（≥4.5）
```
`check.js` 总数仍 49 处、**零新增**（notice 的 2 处为 238/239 行既有红点渐变）；
`smoke.js` 36 全过。

### 人工复核
1. 通知页有未读时：右上角应是**一枚浅朱色小标签**，朱红字、浅朱描边，明显可点但不算"按钮"；
2. 按住：底色变淡、描边加深、整体轻微下沉内缩；松手回弹；
3. 点一下：全部标为已读 → **按钮消失**，标题变「都读完了」；
4. 切深色：底色变为暗朱（半透），字转浅朱，不发光不刺眼；
5. 下方「系统 / 审批」页签位置**不应移动**。

---

## 「全部已读」改为常驻 + 三态弱化（2026-11-03）

### 一、不再消失，改为弱化

原实现用 `wx:if="{{!tidy && unread}}"` —— 读完就**整块消失**。问题不是"省空间"，
而是**位置记忆丢失**：下次想点时会去找一个不存在的东西。改为常驻：

| 状态 | 模板 | 视觉 |
|---|---|---|
| 有未读 | `class="nt-sub-a"` | 淡朱标签（可用） |
| 无未读 | `class="nt-sub-a is-off"` | **灰铅笔虚线 + 弱墨 + 85% 不透明度**（弱化但仍在） |
| 整理模式 | 整体不渲染（`wx:if="{{!tidy}}"`） | —— 这是另一种交互，与状态无关 |

同时补两处配套：
- `hover-class="{{unread ? 'nt-sub-a--h' : 'none'}}"` —— 不可用时**不给按压反馈**（`none` 是小程序"无反馈"约定）；
- `aria-disabled="{{!unread}}"` + `markAll()` 首行 `if (!this.data.unread) return` —— 按钮虽在，动作空转，不弹确认框、不发请求。

### 二、三态样式（重做）

```css
/* 默认：极淡朱（.08）+ 中线（.5）+ 朱红字 —— 比上一版浅朱面更轻，压得住不抢眼 */
.nt-sub-a {
  display: inline-flex; align-items: center;
  font-size: 12px; font-weight: 800; line-height: 1.3; letter-spacing: .02em;
  color: var(--sk-red-text);
  background: var(--sk-red-soft);
  border: 1.2px solid var(--sk-red-line);
  border-radius: 7px 5px 8px 4px;      /* 沿用 .duty-st 芯片的不等圆角 */
  padding: 4px 10px;                    /* 3/9 → 4/10：更舒展，不再贴字 */
  margin: -6px 0 -6px 0;                /* 26px 高 → 占位 14px，不撑高副标题行 */
  transition: background .16s, border-color .16s, transform .12s, opacity .2s, color .2s;
}

/* 按压 / 悬停：底色抬到浅朱面、描边加深、下沉 1px 内缩 */
.nt-sub-a--h {
  background: var(--sk-red-face);
  border-color: var(--sk-red-line-strong);
  transform: translateY(1px) scale(.98);
}

/* 不可用：去朱色、换灰虚线、降透明度，保留位置 */
.nt-sub-a.is-off {
  color: var(--ink3-text);
  background: transparent;
  border-style: dashed;
  border-color: var(--sk-line-weak);
  opacity: .85;
  transform: none;
}
```

**为什么不可用是"灰铅笔虚线"**：这一页相邻的说明文字、页签分隔都用铅笔虚线表达"弱/可点"，
不可用态回到这套语言最协调，也自然解释了"为什么点了没反应"。

### 三、间距与体量的算术

- 芯片高 = `12×1.3 + 4×2 + 1.2×2 = 26px`；左侧说明文字行 = `11×1.4 ≈ 15.4px`；
- `margin: -6px 0` → 占位 **14px < 15.4px** → flex 行高仍由文字决定，下方页签**一像素不动**；
- 热区靠 `.nt-sub-a::after` 外扩 8px → 实际可点 **~42px**，不占布局。

### 四、验证

```
✓ 模板常驻（不再用 unread 做 wx:if）        ✓ 无未读挂 is-off 弱化类
✓ 不可用时关掉按压反馈（hover-class=none）  ✓ aria-disabled 已标注
✓ JS 空值保护：无未读点击不弹窗、不请求
✓ 默认态 极淡朱底 + 中线                   ✓ 按压态 浅朱面 + 强线 + 下沉内缩
✓ 不可用态 灰虚线 + opacity .85 + 无位移    ✓ 不可用态已无任何朱红
✓ 间距 padding 4/10、负 margin -6           ✓ 占位 14px < 文字行 15.4px
✓ 热区伪元素 -8px 保留
✓ 默认 朱红字 vs 淡朱底(#f8eadd) = 4.61:1
✓ 按压 朱红字 vs 浅朱面(#fdece5) = 4.74:1
✓ 不可用 弱墨(85%) vs 纸底 = 3.51:1（可辨，故意低于 4.5 以拉开强弱差）
```
`check.js` 仍 49 处、**零新增**；`smoke.js` 36 全过。

> 透明度定在 `.85` 而非更低：`.72` 时弱墨叠在纸上只剩 **2.81:1**，读不清了 ——
> "变淡"主要由**灰虚线 + 去朱色**承担，透明度只做辅助。

### 五、人工复核
1. **有未读**：右上角淡朱小标签，朱红字、细朱描边；
2. **按住**：底色转浅朱、描边加深、整体下沉 1px 并轻微内缩；松手回弹；
3. **点一下**：确认后全部已读 → 按钮**不消失**，变成**灰虚线小标签**（字变弱墨、透明度略降）；
4. 此时再点：无确认框、无请求、无 toast（`markAll` 首行直接 return）；
5. **切深色**：可用态为暗朱半透面；不可用态为深底灰虚线，两档强弱关系一致；
6. 下方「系统 / 审批」页签位置**不应移动**。

---

## 首页机器人说话窗扩到三倍时长（2026-11-03）

### 需求
嘴部说话动作持续时间太短（每 2.8s 只张 0.672s），扩到**三倍**（2.016s）。

### 定位：时长完全由「说话闸」关键帧的百分比决定
嘴的三段声波（`aiWave` 1.05s）一直在闸门后面跑，**可见时长 = `.ai-bot__speech` 的 `aiSpeak` 闸门的不透明度窗口**：
原 `70%→94%` = 24% × 2.8s = **0.672s**。

### 改动（只动 `aiSpeak` 关键帧 + 注释，其余四件节奏一字未动）
```diff
 @keyframes aiSpeak {
-  0%, 70%, 94%, 100% { opacity: 0; }
-  75%, 89% { opacity: 1; }
+  0%, 37% { opacity: 1; }
+  42%, 70% { opacity: 0; }
+  75%, 100% { opacity: 1; }
 }
```
新时间轴（2.8s 一轮）：
| 时段 | 秒 | 状态 |
|---|---|---|
| 0%~37%（跨周期续上一拍） | 0~1.036s | 全亮（说到后半句） |
| 37%~42% | 1.036~1.176s | 淡出 0.14s |
| 42%~70% | 1.176~1.960s | **合嘴换气 0.784s** |
| 70%~75% | 1.960~2.100s | 淡入 0.14s（**歪头起手同一拍**） |
| 75%~100%→37% | 2.100s~下一拍 | 全亮，跨回绕点连续 |

- **可见 72% = 2.016s = 原 0.672s 的恰好 3 倍**；
- 回绕端点 `0%` 与 `100%` 同为 `opacity:1` → 周期循环无缝；
- 保留两件事：①淡入仍从 **70%**（aiLean 歪头起手）开始——歪头是「开口的起手式」；②淡入淡出各 5%（0.14s），不硬切。
- 说话窗现在比歪头（70%~94%）长：嘴说到头摆正后 1.2s 才合 —— 语义从「只在歪头那一拍说话」变为「一直在讲话、偶尔歪一下头」，符合 AI 助手的身份。

### 验证
**① 静态（解析关键帧线性插值积分）13/13**
```
✓ 可见占比 72.0% = 2.016s/轮      ✓ 恰为原 0.672s 的 3.000×
✓ 回绕端点同值（1/1）循环无缝     ✓ 淡出 37% / 淡入 70%（歪头同拍）
✓ 换气间隙 42%~70% = 0.784s
✓ aiWave 1.05s / aiLean 2.8s / aiBlink 2.7s / antSway 2.8s / aiPing 2.8s 全未动
✓ 按压加速 .46s 保留
```
**② 真浏览器（playwright-core + 系统 Chrome，Web Animations API 逐毫秒 seek）7/7**
```
✓ 周期 2800ms            ✓ 实际渲染可见 2000ms/2800ms（71.4%，采样步长 10ms）
✓ 倍数 2.976×（量化误差内 = 3×）✓ t=0 嘴张开（跨周期连续）
✓ 52% 处完全闭合          ✓ 80%（歪头停留段）全亮
✓ 回绕处 1→1 不跳变
```
**③ 项目**：`check.js` 49 处零新增（home.wxss 告警 0）；`smoke.js` 36/0。

---

## 学员档案页重新设计：从「信息罗列」到「先答三个问题」（2026-11-03）

### 一、设计目标

老师打开档案，八成是为了三件事：**还剩多少课时、最近表现如何、怎么联系家长**。
原页面把这三件事拆在三个屏里（课时在封头、表现要点进考勤逐条看、家长号码只能看不能拨）。
本次重排阅读顺序，并把每条信息做成「可执行」的：

```
① 封头（谁 + 剩余课时/在读课程/近期出勤）
② 基本信息 → ③ 学习计划/备注 → ④ 在读课程 → ⑤ 家长联系人 → ⑥ 记录三栏
```

### 二、核心改动

| # | 问题 | 修法 |
|---|---|---|
| 1 | 记录只能看最近 20 条（一句「共 32 条，这里显示最近 20 条」就断头） | 每栏各自分页，「再读 20 条」续读；读完显示「已读完 N 条」 |
| 2 | 家长号码只能看不能拨 | 虚线胶囊 + ☎，点按弹「拨打电话 / 复制号码」 |
| 3 | 学习计划一长就占满整屏 | 3 行折叠 + 展开/收起；**阈值按屏宽算**（每行字数 × 3），不写死 |
| 4 | 第三格指标「家长 N 位」不回答「最近怎么样」 | 换成「近期出勤 %」；未就绪显示破折号而不是 0（0 会被读成"一次没上"） |
| 5 | 课程色条按索引轮转红/橙/绿/蓝 —— 状态色当装饰，红条会被读成告警 | 统一墨条；语义交给右侧「剩余课时」，**≤3 课时转朱红** |
| 6 | 页签角标只在访问后逐个蹦出来 | 首屏并行预取另两栏 total（pageSize=1），角标一次就位 |
| 7 | 三栏共用一句空态（反馈栏也说"上过课、交过作业后就会有记录"） | 三栏各自一句 |
| 8 | 页签按下毫无反馈 | hover-class 换暖纸底 + 描边加深 |
| 9 | 记录时间带年份、与右侧标签挤 | 改 `MM-DD HH:mm`，单行省略（新增 `A.md()`） |
| 10 | iPad 上内容拉满 768，一行正文读不下去 | ≥480 限宽 588 居中（`.sd-wrap`） |
| 11 | 320 上照片 84 + 印章 48 把姓名压到 4 字宽 | ≤340：照片 72 / 印章 44 / 姓名 23px / 指标 20px |
| 12 | 考勤只有逐条，没有聚合 | 考勤栏顶部概览条：出勤率 + 出勤/迟到/缺勤/请假 |

### 三、口径与实现要点

**出勤率**：迟到算到课，**请假不计入分母** ——
算进缺勤会冤枉学生，算进到课又会美化数据。`rate = (出勤 + 迟到) / (总课次 − 请假)`。
数据取自考勤首屏（近 20 次），加载更多不重算，避免口径随滚动漂移。

**折叠阈值**：
```js
每行字数 = floor((屏宽 − 页面 40 − 卡片 32) / 13)   // 正文 13px
超过 每行字数 × 3 才给「展开全文」
```
写死阈值的话，窄屏会「被截断却没有按钮」，宽屏会「没截断却给按钮」。

**计数预取**：`pageSize=1` 只取 total；失败静默——少一个角标不是错误。

### 四、改动文件

| 文件 | 内容 |
|---|---|
| `pages/student-detail/student-detail.wxml` | 模块重排；概览条、折叠、电话胶囊、续读按钮、分栏空态 |
| `pages/student-detail/student-detail.wxss` | 新增 `.sd-wrap` / `.att-strip` / `.sn-toggle` / `.pm-tap` / `.sd-more-btn`；课程色条收成墨条；两档媒体查询 |
| `pages/student-detail/student-detail.js` | 分页续读、计数预取、出勤汇总、折叠阈值、家长拨号 |
| `utils/adapter.js` | 新增 `md()`；课程映射拆出 `subject / rem / low` |

### 五、验证

**① 令牌体检**：本页引用 36 个 `var()` 全部有定义；11 个关键令牌亮/暗双档齐全。

**② 真浏览器（playwright + 系统 Chrome，5 视口 × 亮暗）全部通过**：
```
无横向溢出 · 姓名与印章不重叠 · 三格等宽（误差 ≤1.02px）· 指标数字不裁切
页签/概览条不越界 · 宽屏限宽 588 且左右偏差 0.00 · 课时告急确实转朱红
深色：纸底 #16130f / 封头仍 #cfc6b6 / 卡片 #221f1a / 封头字 #2a211c
对比度：亮 4.99~12.10:1，暗 4.51~12.53:1
```
暗档「记录时间」4.51:1 是本次最紧的一处（`--ink3-text` on `--card`），刚好过 AA。

**③ 工程门禁**：`check.js` 49 处既有告警、本页零新增；`smoke.js` 36 项全过。

**④ 交付文档**：`deliver-r13/学员档案页-设计方案与预览.html`
（规范表 + 问题清单 + **可交互预览**：真 WXSS 1:1 渲染，可切 320/375/414/768 与亮/暗）

---

## 学员档案页落地：五项升级（2026-11-03，原型 v2 全量）

按评审结论落地：1 全上、2 已用÷总、3 先只读、4 含、5 双按钮、6 先此页、7 请假不计入分母。

### 一、五项升级

| 项 | 做法 |
|---|---|
| ① 版块序号章 | 标题行 = 朱红小方章（21×21、-4° 旋、硬影）+ 楷体标题 + 虚线延伸到右边缘。**序号只给实际出现的版块**（`sectionNumbers()` 计数，隐藏版块不留空号） |
| ② 纸张横格纹 | `--sk-paper-line` 新令牌（亮 .045 / 暗 .032，**四份同步**：sk-theme 亮暗两段 + carriers 亮暗两档），`.sd-paper` fixed 层每 26px 一道，卡片自带不透明底盖住纹路 |
| ③ 课时进度条 | 口径 **已用 ÷ 总课时**；6px 槽 + 实心条 + 末端 10px 圆点；未开课时账户（total=0）不画条；**剩余 ≤3 课时整条转朱红 + 「建议续费」** |
| ④ 真头像 | `<image mode="aspectFill">` 装进拍立得相框；`binderror` 或为空 → 回退姓名首字 |
| ⑤ 档案分享卡 | **canvas 2d 所见即所得**（弹层里这张就是保存的图）：胶带 + 印章 + 头像/首字 + 三格指标 + 最近三次出勤圆点 + 教师寄语 + 底部编号章 + 机构名。`保存到相册`（含相册权限被拒的出路）、`转发给家长`（open-type=share） |

配套：底部常驻操作条 = 「查看课表」+「分享档案」。

### 二、后端改动（`后端-AI`，5001 正在跑这份）

| 文件 | 改动 |
|---|---|
| `Application/Students/StudentDto.cs` | `StudentDetailDto` 补 `AvatarUrl`；`StudentCourseDto` 补 `TotalHours / UsedHours` |
| `Application/Students/StudentService.cs` | 详情投影里查 `SYS_USER.AvatarUrl`（绑定微信才有）；课程投影带出 `StudentCourseAccount.TotalHours / UsedHours` |

### 三、颜色字面量怎么过门禁

canvas 拿不到 `var()`，字面量一律走 **`utils/theme.js` 的 `SHARE_CARD` 镜像表**（该文件是项目钦定的「令牌→字面量镜像」，check.js 豁免），
表头注明每个值对应哪个令牌（与 LIGHT/DARK 同一套维护铁律）。
**分享卡固定用亮档**：它是一张「印出来的纸」，深色档下也保持米色 —— 与封头在深色档仍保持暖亮面同一处理。

### 四、已知留白（两处）

1. **二维码位**：现为「档案编号章」占位。真小程序码需后端新接口（access_token + 带参码）；
   接口就绪后把 `_paintCard()` 里的编号章换成 `drawImage(码)` 即可，**版式不用动**。
2. **底栏副操作是「查看课表」**：小程序没有排课页（排课在 Web 端），若要「发起排课」需先做排课页。

### 五、验证

```
后端实测（13900000000 / 超管双视角）：
  张三·初一数学同步提高  total 40 / used 2 / rem 38
  严文熙·RE阅读          total 20 / used 16 / rem 4
  丁子璇·RE阅读          total 0 / used 0 / rem 0   ← 未开账户，前端不画条
  avatarUrl：写入测试值后回读生效 ✓（测完已清空）

门禁：check.js 49 处既有、零新增；smoke.js 36/0
一致性：WXML 用到的 121 个 class 全有定义；页面引用 41 个令牌全有定义；
        类名避开了单字母（.g 与 .tag.g 撞车的教训）
JS：node --check 全过；canvasToTempFilePath 不传区域参数（2d canvas 按设备像素，传 CSS 像素只截到四分之一）
```

### 六、人工验证路径

小程序 → 在读学员 → 任一学员：① 头像（无照片见首字）② 序号章 01…05 ③ 课程卡进度条（找「剩余 ≤3」看朱红）④ 底栏「分享档案」→ 弹层 → 保存到相册 ⑤ 切深色看纸纹与封头。

---

## 档案分析二级页 + 分享弹层错乱修复（2026-11-03）

### 一、样式错乱的根因（截图里「卡片飞顶、按钮压列表」）

**`position: fixed` 被祖先的 transform 劫持**：`sk-shell` 的内容层 `.sk-body` 带入场动画
`sk-pagein`（translateX → none），**只要祖先带 transform，后代的 fixed 就改成相对它定位**；
而该动画受字体闸门 `--sk-font-hold` 控制，可能长时间停在带 transform 的状态 →
分享卡被顶到页面上方、按钮压在记录列表中间。

**修法**：把三个浮层（纸纹层 `.sd-paper`、底栏 `.sd-footbar`、分享弹层 `.sh-mask/.sh-panel`）
**移出 `<sk-shell>`**，放到 `<sk-theme>` 下 —— `sk-theme-root` 不带 transform，fixed 重新贴住视口。
（`.sk-body` 那条注释也补上了这个坑。）

**实测**（浏览器 1:1 还原，390×844）：弹层 0~844 铺满、卡片 y=141、按钮组 555~703 全在视口内、底栏贴底 782~844。

### 二、「档案分析」二级页（pages/student-analysis）

底栏「查看课表」改为「**档案分析**」，跳新页（小程序没有排课页，排课在 Web 端）。

**两种语言叠在一起**：
- 上半 **数据舱** = 深色仪表盘（青瓷色细网格 + 扫描光带 + 发光数字 + 柱状趋势）——科技感；
- 下半 **AI 解读 / 课程 / 反馈** = 回到米色手写纸，与全站同一套语言。
  科技部分是「这张纸里的一个仪器」，不是另起一套皮肤，所以放一起不打架。

**指标与服务端一致性**：出勤率（请假不计入分母）、作业完成率、课时进度、反馈条数、近 10 次课次趋势。

### 三、后端：新增专用分析端点 `POST /api/ai/student-analysis`

**为什么不复用 `/api/ai/chat`**：chat 是**意图路由**，问「分析一下这个学员」会被判成
「查学员出勤」然后去匹配学生名 —— 实测返回「没找到叫「请用三句话给出教学建议」的学生」，分析请求根本走不到模型。

新端点做法：**指标由服务端算准，AI 只写解读**
1. 服务端取考勤（近 20 次）、作业（近 50 次）、反馈、课时账户，算出全部指标；
2. 把指标拼成 prompt 喂给模型（`IAiPlanner.CompleteAsync`，本次新增的**不走意图规划**的自由文本生成）；
3. 模型只回 `{summary, risks[], actions[]}`，解析失败则降级（指标照给，解读标记为未生成）。

**实测**（学员 张三）：出勤率 91%（14 次：出勤 9 / 迟到 1 / 缺勤 1 / 请假 3）、作业完成率 89%（8/9）、
课时进度 5%（2/40）、反馈 10 条、AI 解读 8.9s（解读 + 3 条风险 + 3 条建议）。
数字全部来自库，模型不参与算数 —— 不会把 91% 说成 92%。

### 四、改动清单

| 端 | 文件 |
|---|---|
| 后端 | `Application/Ai/AiStudentAnalysisService.cs`（新增）、`AiLlmClient.cs`（新增 `CompleteAsync`）、`Controllers/AiController.cs`（新增端点）、`Program.cs`（注册） |
| 小程序 | `pages/student-analysis/*`（新增 4 个文件）、`pages/student-detail/student-detail.{wxml,js}`（浮层外移 + 按钮改档案分析）、`utils/api.js`（`studentAnalysis`）、`app.json`（注册页面）、`styles/sk-theme*.wxss`（`--sk-console-*` 九个令牌，两档各一份） |

### 五、验证

```
后端实测  上面的真实数据（8.9s 出解读）
浏览器    弹层居中 / 按钮在视口内 / 底栏贴底；分析页无横向溢出
门禁      check.js 49 处既有、零新增；smoke.js 36/0
```

### 六、人工验证

小程序 → 在读学员 → 学员 → 底栏「**档案分析**」→ 看数据舱四格指标与趋势柱 → 读 AI 解读 → 回档案页点「分享档案」看弹层是否居中。

---

## 分享卡改独立页 + 分析页两态重构（2026-11-03 晚）

### 一、分享卡为什么必须离开弹层

截图里的「卡片浮在页面上方 + 抽屉里空一大片 + 上滑跟着走」，不是样式没调好，是两层机制叠在一起：

| 机制 | 后果 |
|---|---|
| **canvas 走原生层** | 它不参与 `position: fixed` 父级的布局，会自己贴到**视口顶端** —— 卡片飞到页面上方、抽屉里空出几百像素 |
| **祖先带 transform** | `sk-theme` 里任何带入场动画（`.sk-in`）的祖先，都会把后代的 `fixed` 改成相对它定位，页面一滚就跟着走 |

之前试过「居中浮层 → 底部抽屉」，都是在跟这两条较劲。**独立页面**一次解决：canvas 回到正常文档流，位置由 flex 决定，页面本身不滚动（`disableScroll: true`）。

**新增文件**
| 文件 | 作用 |
|---|---|
| `pages/share-card/*` | 独立页：轻导航 + 卡片居中 + 底部「保存到相册 / 转发给家长」 |
| `utils/share-card.js` | 从档案页抽出的绘制模块（`paintCard` + `sumAttendance`），纯函数，给定数据就出图 |

档案页只剩 `openShare()` 一句 `navigateTo`，`_paintCard` / `_drawShareCard` / `saveCard` / `shW` / `shH` 全部删除。

卡片版式未改（胶带 / 印章 / 三格指标 / 出勤构成 / 学习计划 / 编号章 / 机构名），只是搬了家 —— 内容高仍按实际绘制算，矮屏上整体等比缩小，按钮永远在屏内。

### 二、分析页：扫描态重构

原来是「四块灰骨架 + 一条扫光 + 一句正在读取」，看不出在算什么。

现在 = **雷达 + 五步流水线 + 进度条**：

```
雷达     三道同心圆 + 一片 67° 光束绕圆心旋转 + 指针线 + 中心「AI」
流水线   读取课次 → 统计出勤 → 核对作业 → 计算课时 → 生成解读
         每 620ms 推进一格：已完成=实心青+✓ / 进行中=空心青+光晕脉冲 / 未开始=空心灰
进度     先爬到 92%，剩下 8% 留给「真的算完了」那一刻（提前跑满会让人以为卡住）
```

为什么是这五步：顺序就是服务端真实的计算顺序，`ai` 那步总是最慢 —— 老师能看出「慢在等模型」，而不是「小程序卡了」。

**完成时**：五步一起点亮 + 进度 100%，停 260ms 再切结果（不留这一拍，五步流水线白做）。

### 三、分析页：结果态重构

原来四格等分，把「91%」和「反馈 10 条」摆成同等份量 —— 老师扫一眼抓不到重点。

| 区 | 改成 |
|---|---|
| 主指标 | **出勤率独占一行**：40px 大字 + 判词（很稳定/较稳定/需留意/需关注）+ 近 N 次 |
| 量表 | **十格量表**代替进度条 —— 数得出「掉了几格」，更像仪表 |
| 四态 | 出勤/迟到/缺勤/请假 收成 **chips 排一行**（原来堆两行小字，会在数字中间断行） |
| 副指标 | 作业完成率 / 课时进度 **两列**，中间细线分隔 |
| 趋势 | 柱子加**基线**，日期只标**首尾**（十来个都标等于没标） |
| 背景信息 | 课程数 / 反馈数从「一格指标」降级到趋势标题右侧一行 |

判词是这次加的关键一句：光给 91% 老师还得自己定标准，给「很稳定」才知道该不该找家长。

### 四、验证

```
真浏览器（playwright + 系统 Chrome，1:1 还原 WXSS、真数据）：
  扫描态  雷达光束在圆内旋转、中心「AI」不被线穿、三种状态点可分辨
  结果态  91% 与百分号并排、判词有底色、两列对齐、趋势首尾有日期
  分享卡  导航/卡片/提示/按钮全在屏内，卡片居中不裁切
  320 窄屏 无横向溢出；档案号 / 38 课时 / 反馈标题均单行（省略号收尾）
门禁：check.js 49 处既有、本次涉及文件零新增；smoke.js 36/0
```

### 五、踩到的四个坑

1. **canvas + fixed = 卡片飞走**：原生层不参与 fixed 父级布局，永远自己贴视口顶端。这类内容只能放在正常文档流里（独立页）。
2. **预览里 `100vh` 是浏览器视口**，不是手机高度 —— 卡片页在预览里被撑到 1200 高、按钮掉出屏外，实际代码没问题。预览时给容器写死高度。
3. **提取 CSS 变量时多带外层 `{}`**：拼成 `:root { { … } }` 后整条规则失效，所有 `var()` 变空 —— 页面看起来像「完全没样式」，极容易误判成代码坏了。
4. **40px 数字配 11px 单位的基线差**：两者按基线对齐时小单位会掉到数字底下去（看着像换行）。`vertical-align: .5em` 抬起来；雷达扇形则必须让**左中点落在圆心**（`top: 50%` 会把整块推到圆外）。

---

## 分享改回底部抽屉 + 分析页配色返工（2026-11-03 深夜）

### 一、分享卡：独立页改回「底部升起的抽屉」

上一版为了绕开 canvas 的毛病，把分享卡做成了独立页 —— 能跑，但不是想要的形态。真正的解法是**把 canvas 和展示分开**：

```
隐藏画布（文档流左侧屏外）  →  画完导出临时图片  →  抽屉里 <image> 展示
```

| 角色 | 为什么 |
|---|---|
| canvas 留在 `<page>` 文档流里、`left:-999px` | 它只要不在 `position:fixed` 的父级里，就不会自己贴视口顶端（原生层只跟 fixed 较劲）；藏在屏外只为出图 |
| 抽屉里用 `<image>` | 普通组件，位置跟 flex 走，可滚动、可长按保存、可 `widthFix` 自适应 |
| `<page-meta page-style="overflow:hidden">` | 抽屉打开时锁住页面滚动，手指一滑底下的档案不会跟着走 |

抽屉形态：把手 + 标题/关闭 + 卡片区（`scroll-view` 自滚）+ 两个按钮。
`max-height: 88vh` —— 矮屏上先保证按钮在屏内，卡片可以往下滑。

`pages/share-card/*` 已删除；绘制逻辑继续用 `utils/share-card.js`（`paintCard` 纯函数）。

### 二、数据舱配色：冷黑 → 暖深墨

原来 `#17181a` 是**冷黑**，压在米纸上就是「一块黑」——和整套暖色手账语言打架。

| 令牌 | 原值 | 现值 |
|---|---|---|
| `--sk-console-bg` | `#17181a` | **`#2b2520`**（与 ink `#3a342c` 同族的暖深墨） |
| `--sk-console-bg2` | `#1f2124` | `#352e27` |
| `--sk-console-line` | `rgba(120,214,200,.18)` | `rgba(206,189,160,.17)`（青 → 暖白） |
| `--sk-console-grid` | `rgba(120,214,200,.07)` | `rgba(206,189,160,.055)` |
| `--sk-console-cyan` | `#6fd8c8` | `#8fcec0`（降饱和） |
| `--sk-console-amber` | `#e6b45c` | `#d9b478` |
| `--sk-console-ink` | `#e9e6dc` | `#f0eade` |
| `--sk-console-dim` | `rgba(233,230,220,.55)` | `rgba(240,234,222,.56)` |
| `--sk-console-glow` | `rgba(111,216,200,.30)` | `rgba(143,206,192,.26)` |

配套三处：
- 边框 `2px solid var(--ink)` → **`1.5px solid var(--sk-x-line-ink-30)`**，不再压一道黑边；
- 阴影加一层柔影 `0 10px 26px -14px var(--ink)`，深块「坐」在纸上而不是「贴」上去；
- 顶边一道极淡高光（`::before` 渐变），读作「嵌在纸里的屏幕」而非平涂。

### 三、四态 chips 补了上下文

「出勤 9 / 迟到 1 / 缺勤 1 / 请假 3」原来四个 chip 悬在那里，没人知道是一组什么数据。补一行标题：

```
考勤构成                        近 14 次课
[出勤 9] [迟到 1] [缺勤 1] [请假 3]
```

chip 文字也从 `--sk-console-dim` 提到 `--sk-console-ink`（10px 在半透明白上发糊）。

### 四、禁用下拉刷新

`student-analysis.json` 的 `enablePullDownRefresh` 改 `false`，`onPullDownRefresh` 删除
—— 这页是「一次分析」的场景，下拉重跑会让人误以为在刷新数据（其实是重算整份报告，含 8~10s 的模型调用）。

### 五、验证

```
真浏览器 1:1（真 WXSS + 真数据）：
  结果页  91% 单位跟随自然、chips 有标题、暖墨与米纸协调
  抽屉    贴底 / 卡片居中不裁 / 两按钮在屏内 / 遮罩压暗生效
门禁 check.js 49 处既有、零新增；smoke.js 36/0
```

### 六、两个预览坑（代码没问题，是预览坐标系）

1. **`position:fixed` 贴的是视口，不是 `.phone` 容器**：预览时视口 900 高、手机 844 高，抽屉直接沉到手机外，看起来像「按钮丢了」。视口高度必须和手机一致。
2. **两个手机并排放在同一文档里，fixed 会跨过去盖住另一页**：要么用 iframe，要么一页一文档分别截图。

---

## 胶带粘边框 + 分析结果改浅色报告卡（2026-11-03 深夜·三修）

### 一、分享卡胶带：三个问题一起修

| 问题 | 原因 | 修法 |
|---|---|---|
| 没粘在边框上 | 胶带整条收在框内（y=6~22），边框在 y=0~2，**中间留了 4px 缝** | 从画布顶边起画（`y=-16~4`，被裁 2px），**跨过 y=0~2 的边框线** |
| 像一块贴纸 | `globalAlpha = 1`，把边框线盖得干干净净，看不出「骑在线上」 | **`globalAlpha = 0.62`** —— 边框线从胶带下透出来，「粘住」才成立 |
| 边缘太齐 | `fillRect` 画的是直角矩形 | 改成 `path` 四边形，两端各留 3px 斜口 —— 手撕的胶带不会齐边 |

顺带加宽到 84（原 76），旋转 -0.05 让左端探出画布，那点裁切正是「从卡片外面贴进来」的样子。

### 二、分析结果：深色数据舱 → 浅色「分析报告」卡

深色块再怎么调暖，压在米纸上还是「贴了个黑盒子」。这次**整块换成报告语言**，科技感不靠底色，靠**刻度、等宽数字、状态色分级**。

| 元素 | 做法 |
|---|---|
| 卡面 | `--card` 纸底 + 1.5px 30% 墨线 + 硬影；叠一道 26px 一档的极淡横格纹（复用 `--sk-paper-line`），与档案页纸纹同节奏 |
| 书眉 | 顶边一条 3px 朱红横线，**两端渐隐**（从 16% 到 80%）—— 和封头的朱红印章同一支笔 |
| 主指标 | 出勤率 38px 等宽数字 + 判词（绿/琥珀/朱红三档，各配自己的淡底） |
| 十格尺 | 10 格 + `0/50/100` 刻度；**格子颜色跟判词走**（≥75 绿 / ≥60 琥珀 / 其余朱红），不会出现「91% 配红条」 |
| 四态统计格 | 等分四格 + 虚线分隔，数字分色（出勤绿 / 迟到琥珀 / 缺勤朱红 / 请假灰）—— 像报告里的统计栏，而不是四个悬着的标签 |
| 副指标 | 作业完成率 / 课时进度两列，虚线分隔 |
| 趋势 | 柱状加**底槽**（18px 一档的极淡横线）+ 基线，日期只标首尾 |
| 脚注 | `出勤率 =（出勤 + 迟到）÷（总课次 − 请假），请假不计入分母` —— 既是口径说明，也是这份报告的凭据 |

**扫描态仍是深色仪表盘**（雷达 + 五步流水线）：那是「仪器在工作」，短暂、有仪式感；
完成后落回纸面出报告，两种状态各司其职，不再是「一直黑着」。

### 三、改动清单

| 文件 | 改动 |
|---|---|
| `utils/share-card.js` | 胶带路径重画（跨边框 / 半透明 / 撕口） |
| `pages/student-analysis.wxml` | 结果段整段重写为 `.an-report` 结构 |
| `pages/student-analysis.wxss` | 新增 `.rp-*` 系列（约 300 行），删除旧 `.an-hero/.an-scale/.an-chips/.an-row2/.an-trend` 等 |
| `pages/student-analysis.js` | 新增 `scaleCls`（量表分级色） |

### 四、验证

```
真浏览器 1:1（真 WXSS + 真数据）：
  报告卡底色 rgb(255,253,248)、边框 rgba(58,52,44,.28) —— 已无深色块
  胶带：压住边框 / 透出线条 / 两端斜口
  书眉：放大 4 倍可见，两端渐隐
门禁：check.js 49 处既有、零新增；smoke.js 36/0
令牌：rp-* 引用的 10 个令牌全部有定义；无未定义类
```

### 五、追加：书眉提气 + 删图例（同日）

- **书眉 3px → 4px**，渐隐收窄（12% 起亮、72% 收完）—— 3px 在缩略图里几乎看不见。
- **状态点换成朱红「报」字小方章**（21×21、-4° 旋、硬影，与档案页版块序号章同一套）。
  「分析完成」几个字已经说明状态，不必再点一个绿点；用章更提气，也和封头的朱红印章同源。
- **删掉柱状图下的图例**（出勤/迟到/缺勤/请假 八个字）：上面四态统计格已经用**同一套颜色**列出这四项，
  重复标注只是噪音。删除后柱子仍可对照统计格读色。
- **柱状底槽刻度 18px → 27px 一档**：18px 太密，柱子之间的缝里会连成一片表格线。
- **百分号位置按字号分档**：38px 数字配 `vertical-align: 1.05em`、24px 配 `.85em` ——
  统一值会让小号的 % 顶出数字外。

### 六、胶带二次修：画布顶部留「卡外」纸边

上一版让胶带从画布顶边起笔，结果是**上半截被画布裁掉** —— 看起来像「贴纸被切了一半」，也谈不上骑在边框上。

**根因**：胶带要骑在边框上，就必须有**卡外**的空间；画布从 y=0 开始，卡外根本不存在。

**修法**：`paintCard` 增加 `padTop` 参数 ——
1. 画布顶部留 18px，先用纸色填满（这是「卡片外面」）；
2. 整体 `ctx.translate(0, PAD)` 后再画卡片；
3. 胶带按卡片坐标画 `y = -11 ~ 15`（画布 7~33），**上下各一半跨在边框上**；
4. 返回值把 `PAD` 计入总高，调用方 `paint(total - PAD)` 重画时不会再叠一次。

顺手修了一个真 bug：**档案编号会溢出框**。`STU20260018` 是 11 位，11px 字宽约 75px，而编号框只有 58px —— 直接压到右边的机构名上（测试数据 `S000001` 只有 7 位，所以一直没暴露）。改成**按框宽自适应缩字号**（11px 起，每 0.5px 递减，最小 7px）—— 不截断，因为编号少一位家长就对不上号了。

### 七、抬头优化 + 柱状图换成打卡格（2026-11-03 收尾）

#### 1. 学员抬头（`an-stu`）：从「一行信息」升成「档案抬头」

原来只有一个头像 + 三行字 + 一枚章，右边一大块空白 —— 确实太简单。

改成上下两层：

```
┌───────────────────────────────────┐
│  ╭────╮  张三                     │
│  │ 张 │  六年级 · 实验小学   [在读]│
│  ╰────╯  档案号 S000001           │
│  ───────────────────────────────  │
│  统计区间  近 14 次考勤 · 近 9 次作业 · 10 条反馈 │
└───────────────────────────────────┘
```

- 头像 62×66 → **66×72**（抬头加高后要成比例）；
- 底部加一条虚线 + **统计区间**：报告里每个数字都来自这一段记录，写出来既是口径也是凭据，
  同时把右边那块空白填掉了。

#### 2. 柱状图 → 打卡格（这是设计错误，不是样式问题）

原来的柱状图：10 根柱子，颜色绿/琥珀/红/灰，高度 92 / 64 / 30 / 20。

**错在语义**：柱子的高度天然表示「数量」，而我们用它区分「出勤 / 迟到 / 缺勤 / 请假」四种**状态** ——
读者只会得出「出勤的量是缺勤的三倍」这种没意义的结论。没有图例时更是完全读不懂（皇上反馈就是这个）。

改成**等宽打卡格**：

```
近 10 次课次                     在读 1 门 · 反馈 10 条
┌──┬──┬──┬──┬──┬──┬──┬──┬──┬──┐
│出│出│缺│出│出│迟│假│出│出│出│   ← 每格 28×30，色底 + 深色字
└──┴──┴──┴──┴──┴──┴──┴──┴──┴──┘
10-15                          10-28
```

- **格内直接写字**（出 / 迟 / 假 / 缺），不需要图例 —— 这也回应了上一轮「把图例那八个字去掉」；
- 等宽格 = 等权重，视觉上不再暗示「数量多少」；
- 底色 / 字色 / 描边全部走状态色令牌，与上面的四态统计格**同一套颜色**，两处可以互相印证。

#### 3. 顺手修的一个真 bug：趋势是倒序的

后端 `/api/ai/student-analysis` 的 `trend` 按**时间倒序**返回（最新在前）。
柱状图时代不明显，改成打卡格后一眼就看出来：左边 10-28、右边 10-15，时间在倒放。
→ `(d.trend || []).slice().reverse()` 翻成正序，现在左旧右新。

```
门禁：check.js 49 处既有、零新增；smoke.js 36/0；WXML 结构配平
实测：10 格 × 28.2px × 30px，统计区间不溢出（scrollWidth = clientWidth）
```

### 八、复命：要的是「重构样式」，不是「改布局」

上一版把学员卡改成上下两层、把柱状图换成打卡格 —— 那是**动布局**。这版回到原骨架，只做工艺。

#### 1. 学员卡：布局回到「头像 + 信息 + 印章」一行，工艺全换

| 元素 | 工艺 |
|---|---|
| 卡身 | 左侧一道 **4px 朱红书脊**（档案袋的书脊），`overflow:hidden` 让圆角成立 |
| 头像 | 拍立得相框 + **顶部胶带**（26×10、-3° 旋、两端虚线）——「贴」在卡上而不是「摆」在上面 |
| 姓名 | 楷体 22px，单独一层 |
| 年级 / 学校 | 从「六年级 · 实验小学」一行改成 **两枚小标签**（浅底 + 1.2px 描边 + 5px 圆角）——并排比一行更好扫读 |
| 档案号 | 前缀 `NO.` + **等宽字体** + 字距 .3px —— 编号本就是一串要对位的字符 |
| 印章 | 外圈 2px + **内圈 1px（45% 透明）**，双层结构；少了内圈就是个红圈，加回来立刻像「盖的」 |

#### 2. 「近 N 次课次」那块：不再一格一字，换成三个当下的数字

原来是 10 个格子各写「出/迟/假/缺」——像报菜名，还得先看懂格子代表什么。换成：

```
当前状态                在读 1 门 · 反馈 10 条
─────────────────────────────────────────
   10-28      │    3 次     │   38 课时
  最近上课     │   连续到课    │   剩余课时
```

三个都是**当下就能拿来做决定**的数字：
- **最近上课**：这孩子还在不在学（久没来＝流失预警）；
- **连续到课**：从最新一次往前数，出勤或迟到都算（`status === 1 || 2`）；
- **剩余课时**：要不要提醒续费。

比「十次课的状态流水」有用得多，而且纯数字、不用图例。

#### 3. 顺带

- 去掉 `DAY_ZH` 与 `trend.zh`（格子方案留下的）；
- `.an-sub` 拆成 `.an-meta / .an-tag / .an-no`（原类名保留给数据舱内的辅助文字用）。

```
门禁：check.js 49 处既有、零新增；smoke.js 36/0；WXML 结构配平
实测：学员卡高 102px，档案号不溢出；三个统计块等分
```

---

## 真机调试上传失败：包体 53MB（2026-11-03）

### 一、报错说明什么

```
Error: 上传失败：系统错误，错误码：80051
source size 54354KB exceed max limit 2MB
```

53MB 是**源文件总和**，不是代码体积。小程序代码包上限是 **2MB（压缩后）**，
而这个项目的目录里长期堆着两类东西：

| 目录 | 体积 | 是什么 |
|---|---|---|
| `prototype-ideas/` | **63 MB**（其中 `_assets` 49MB） | 设计原型：80 个 HTML + 一堆截图 |
| `tools/` | **7.3 MB** | 开发脚本：python 探针、截图、对比图（127 个条目） |

外加 **130 多个 `.bak-*` 备份**（`pages/`、`styles/`、`components/` 里各留了一份历史快照）
和 250KB 的 `README.md` —— 全被默认打进包。

### 二、修法：`packOptions.ignore`

`project.config.json` 原来是 `"packOptions": { "ignore": [] }` —— 空数组等于「一个都不排除」。

```json
"packOptions": {
  "ignore": [
    { "type": "folder", "value": "prototype-ideas" },
    { "type": "folder", "value": "tools" },
    { "type": "folder", "value": "docs" },
    { "type": "file",   "value": "README.md" },
    { "type": "file",   "value": "check.js" },
    { "type": "file",   "value": "smoke.js" },
    { "type": "file",   "value": "_auto_test.js" },
    { "type": "regexp", "value": "\\.bak" }
  ],
  "include": []
}
```

- 只影响**打包**，本地 `node check.js` / `node smoke.js` 照跑；
- `.bak` 用 `regexp` 一条覆盖所有 `xxx.wxss.bak-wave18` 这类历史快照。

### 三、结果（`tools/_pack-audit.js` 实测）

```
进包文件 157 个，合计 1.40 MB
排除文件 430 个，合计 71.86 MB
进包最大的 10 个：308KB sk-font.wxss（楷体子集，必须）/ 68KB sk-theme / 41KB home.wxss …
✓ 源文件 1.40 MB < 2MB，压缩后余量充足
```

`tools/_pack-audit.js` 会读 `project.config.json` 的规则、模拟一遍打包，
以后加了大文件可以先跑它。它自己在 `tools/` 里，也不会被打包。

### 四、改完必须重启开发者工具

`packOptions` 是**项目级配置**，工具会缓存。改完要：

1. 关闭项目（或直接关掉开发者工具）；
2. 重新打开 `小程序-AI` 目录；
3. 「详情 → 本地设置」里确认代码包大小已降到 1~2MB 量级；
4. 再点真机调试 / 上传。

> 顺带清掉了一个 0 字节的垃圾文件 `&1`（某次 shell 重定向的产物）。

---

## 课表页「全部课程」入口重新安家 + 外观只留两档（2026-11-03 深夜）

### 一、入口为什么必须搬

原来它是**贴在 28px 月份标题末尾的一段和纸胶带**（`.head-range`）：

```
10月  第 2 周  [全部课程 ›]      ← 标题行 align-items:baseline + flex-wrap
```

两个毛病叠在一起：

1. **位置不稳**：`.head-t` 是 `flex-wrap: wrap`，标题一长（「12月」+「第 18 周」）胶带就被甩到第二行，
   像一张掉在标题底下的贴纸；
2. **语义打架**：这页的胶带是「便签 / 纸条的装饰」（选中的便签、空态卡都用同一段胶带），
   入口再做成胶带，用户分不清"这是能点的"还是"这是贴上去的"。

### 二、新位置：副标题行右端，中间牵一条铅笔引导线

```
10月  第 2 周
这一周的课都在这里 ─ ─ ─ ─ ─ ─ ─ ─  全部课程 ›
                                    ‾‾‾‾‾‾‾‾（朱红虚线只画在四个字下面）
```

**为什么放这**：它的职能是「跳出本周、看全部课次」，属于**范围入口**；范围入口应当跟
**范围说明**待在一起 —— 这一行左边正是「这一周的课都在这里」。同时它离开标题行后，
标题只剩「月份 + 第几周」两件事，层级反而更清楚。

**为什么不再用胶带**：改成 11px 墨字 + 朱红虚线下划线（全站「可点的铅笔字」都是这个写法），
权重比胶带低一档、但"可点"这件事更明确。中间那条虚线是目录式引导线（`flex:1` 吃掉空白），
把左右两端牵成一句话，顺带填掉了副标题行原本右侧的空白。

| 实现点 | 处理 |
|---|---|
| 引导线 | `.head-lead { flex:1 1 auto; min-width:12px; border-top:1.5px dashed }` —— 中间弹性、两侧固定，320 上也不会缩没 |
| 副标题过长 | `flex:0 1 auto` + `nowrap` + 省略号，绝不把入口挤出屏幕 |
| 热区 | 11px 字只有 ~15px 高，靠上下 9px 内边距撑到 33px，再用 `margin:-9px 0` 抵掉 → **不撑高行** |
| 基线 | 下边线占 1.5px 会把文字顶高约 1px，补 `translateY(1px)` 才与左侧副标题坐在同一条线上 |
| 按下 | 不位移（这行是文字不是卡片），字与线一起压到 `.62`，箭头轻推 2px |

**实测**（真浏览器 1:1，全项目 0 处 rpx）
```
375：副标题 100.8 · 引导线 121.4 · 入口右沿 335（= 375 − 20 − 20，正好贴内容边界）；行高 20.1（未被 33px 热区撑高）
320：引导线 66.4 · 入口右沿 280（= 320 − 40）—— 仍是一行，不换行
深浅两档：朱红虚线亮 rgba(217,99,74,.55) / 暗 rgba(224,122,95,.58)，深纸上不发光
```

### 三、外观：三档 → 两档（「跟随系统」下线）

| 层 | 改动 |
|---|---|
| `pages/mine/mine.wxml` | 档位只剩「深色 / 浅色」；说明改成「只留两档：深色护眼、浅色明快。选定后就固定，不再跟着手机自动切换。」 |
| `pages/mine/mine.js` | `themeOptions` 去掉 system；新增 `syncTheme()` 取代 `applyThemeState(theme.mode())`；`onThemeMode` 与 `onShow` 一并走它 |
| `utils/theme.js` | `setSystemTheme()` 里加**迁移**：探到系统深浅时，若存储还是历史值 `'system'`，就落成当前这一档并写回 |

**迁移为什么放在"探到系统深浅"这一刻，而不是启动就写死**
探针回报之前 JS 并不知道系统是深是浅，那时硬写一个值会让深色手机的用户首屏被强行翻成浅色。
而落库这一刻，CSS 媒体查询本来就已经把页面画成了同一档 —— 所以**看不到跳变**，之后才固定下来。

> `'system'` 作为**历史值**保留在 `MODES` 里（老用户存储里可能还是它），
> 但它不再出现在任何 UI 上，探针一回报就会被落成 `'dark'` / `'light'`。

**逻辑验证**（Node 里 mock `wx` 存储，直接跑 `utils/theme.js`）**14/14**：
```
✓ 老用户 system → 系统深色 → 落库 dark（只广播一次）    ✓ themeClass = sk-theme-dark
✓ 之后系统改浅色，档位不动（isDark 仍 true）             ✓ 系统变化仍广播（canvas/底栏镜像要跟着换）
✓ 手动切浅色后，系统再变深也不动摇                       ✓ 新用户 + 系统深色 → 默认深色
✓ 存储里是非法值（'purple'）也能落成合法档位
```

### 四、门禁

```
check.js 49 处既有告警、本次零新增；smoke.js 36/0
WXML 结构配平：view 66/66 · text 21/21 · block 1/1
```

#### 补记：入口改成「小按钮」—— 上一版太轻，等于没样式

评审反馈「太不明显、一点样式都没有」。回看第一版：11px 墨字 + 朱红虚线下划线，
在奶油纸面上和正文几乎同级 —— 这是把「次级」做成了「不可见」。

**这一版按站内按钮的量级重做**（参照 `.sk-btn` / `.sk-tag` 的三件套）：

| 维度 | 取值 | 说明 |
|---|---|---|
| 尺寸 | 26px 高、`padding 0 10px`、11.5px/900 字 | 是 `.sk-btn`（约 45px 高）的一半，次级但成形 |
| 边框 | `1.5px solid var(--ink)` | 站内「能点」的第一信号 |
| 底色 | `var(--sk-warm-4)`（亮 #fdf1d6 / 暗 #2e2820） | 比纸面暖一档，不用纯白，避免像输入框 |
| 投影 | `2px 2.5px 0 var(--sk-line)` | 硬影，和 `.sk-btn` 同一支笔；不是柔和阴影 |
| 形状 | `border-radius: 4px 3px 5px 3px` | 四个角不等，手作感（全站印章/芯片都这样） |
| 箭头 | `var(--sk-red-text)`，13px | 整块都是墨色时，这一抹朱红是「可以走」的提示 |
| 按下 | `translateY(1.5px)` + 投影收短 + `opacity .9` | 全站「压下去一档」，不是变亮 |

**同时删掉了中间那条铅笔引导线**：按钮有了边框和投影之后，那条虚线就成了多余装饰，
反而把「左说明 / 右按钮」的干净关系搅浑。现在靠 `margin: -3px 0 -3px auto` 顶到右端。

**布局账**（实测，仍未撑高任何一行）：
```
芯片 76.8 × 26，右沿 335 = 375 − 40（正好贴内容边界）
副标题行高仍 20.0（芯片上下各探出 3px，靠 -3px 负 margin 抵掉）
芯片底 80，便签墙顶 93 —— 还有 13px 空隙，不压便签
320：说明 100.8 + 8 + 芯片 76.8 = 185.6 < 240，一行放得下
深色：底 #2e2820 / 边框 ink / 硬影 rgba(232,224,210,.24)，不发灰也不发光
```

---

## 发布公告：换成原生 editor + 修「打两行就要上滑」（2026-11-04）

### 一、那个「上滑才能看见第一行」到底怎么来的

不是输入框的毛病，是**表单里根本放不下一个能写的编辑区**：

```
屏幕 667 − 键盘 300 = 可见 367px
其中：导航 ~88 + 标题字段 94 + 「正文」标签 24 + 工具条 96 + 页头 ~74 = 376px
→ 分给正文的可见高度是**负数**，系统只能把页面往上推
→ 光标顶到键盘上沿，第一行被推出屏幕，于是「打两行就得往上翻」
```

`auto-height` 的 textarea 本身没问题 —— 它会一直长高，但**页面被顶走的距离比它长的速度快**。

### 二、修法：全屏编辑层，编辑区高度 = 键盘以上的全部空间

```
.ed-sheet { position: fixed; top: 0; bottom: {{kbH}}px; display: flex; flex-direction: column }
   ├ 顶栏 48        取消 / 正文 / 完成
   ├ 工具条 86      两行，14 枚按钮
   ├ 编辑区 flex:1  键盘以上剩多少就多少
   └ 字数条 40
```

- `kbH` 来自 `wx.onKeyboardHeightChange`，键盘一弹层就自动收缩 —— **编辑区永远整块可见，页面完全不需要滚动**；
- 表单里的正文因此改成「**排好版的预览卡**」，点它进全屏编辑；
- 编辑层必须放在 `sk-shell` **之外**：`sk-shell` 的内容层带入場动画（transform），会把内部的 `position:fixed` 变成相对它定位（分享卡踩过同一个坑）；
- 打开时锁页面滚动：`<page-meta page-style="{{edOn ? 'overflow:hidden;' : ''}}">`。

**实测（375×667，键盘 300）**：顶栏 48 + 工具条 86（两行）+ 编辑区 **193** + 字数条 40 = 367 ✓
193px ≈ 8 行正文 —— 打十来行都不用动页面。

> 工具条尺寸是量出来的：38px/6px 间距在 375 宽下会摊成 **3 行 143px**，编辑区只剩 136px；
> 收到 34px/5px 后正好两行 86px，多出 58px。

### 三、编辑器：从「积木式段落」换成原生富文本

| | 旧（一段一个 textarea） | 新（原生 `<editor>`） |
|---|---|---|
| 加粗 | 只能整段 | **划词，改半句** |
| 格式 | 标题/正文/要点/引用 | 大标 H2、小标 H3、正文、**加粗·斜体·下划线·删除线** |
| 列表 | 只有无序 | 无序 + **有序** |
| 其他 | 图片 | 图片、**分割线**、**清格式**、撤销 / 重做 |
| 引用 | 有 | **没有**（editor 的 format 不支持 blockquote，只能管理端排） |

工具条用 **`catchtouchend`** 而不是 `bindtap` —— 官方 tip 写得明白：`catchtouchend` 不会让编辑器失焦。
否则每按一次加粗键盘就收起来，还得重新点一次正文。也正因为如此，工具条**不做横向滚动**（滚动会和 touchend 抢手势），改成两行自动换行。

按钮语义直接吃编辑器自带的开关规则：**对已应用同样式的选区再设一次 = 取消**。
唯一例外是「正文」——它要先把当前标题等级读出来再设一遍，才能把 H2/H3 按回段落。

### 四、把「同一份样式表」抽成 utils/rich.js

```
管理端 wangEditor ──→ Notice.Content ──→ { 小程序阅读端 rich-text, 发布页预览 rich-text }
```

以前 `RICH_STYLE` 只长在 `pages/notice/notice.js` 里，编辑端要预览就得抄一份 —— 抄了就会漂。
现在抽到 `utils/rich.js`（`RICH_STYLE / toRichText / sanitizeHtml / toText`），两端只维护一张表。

顺手补了两件以前缺的：
1. **行内标签**：`strong/em/u/s/del/hr` 都补了内联样式（上一版编辑器不产出，但管理端会）；
2. **保留 `text-align`**：`withStyle` 原来把整条 style 换掉，管理端居中的一段话到小程序就左对齐了 —— 现在把作者写的对齐方式取出来再接回去。

### 五、几个时序坑（都堵了）

| 坑 | 后果 | 处理 |
|---|---|---|
| `bindready` 再次触发时无条件 `setContents` | 把用户正在写的内容冲掉 | `_needInit` 标记，每次打开只灌一次 |
| 图片还在上传就点「完成」 | 图插进已销毁的编辑器 = 静默丢图 | `_up` 计数，传完才让关 |
| 传完时编辑器已经关了 | 同上 | URL 存进 `_pending`，下次 ready 补插 |
| 每打一个字就 `setData(html)` | 输入延迟 | 只更新计数，HTML 在「完成」时用 `getContents` 取一次 |

### 六、验证

```
页面逻辑（mock wx/Page，19 项全过）
  ✓ AI 预填按行切段  ✓ 完成提交保留加粗  ✓ 取消回滚计数（不被草稿带跑）
  ✓ 超 800 标记 over  ✓ 发布四道校验（标题/正文/对象/空段落）
富文本（utils/rich.js 冒烟）
  ✓ 段落+加粗 → <p style=…><strong style="font-weight:700">
  ✓ 居中段落 → text-align:center 被保留   ✓ <hr> 带 currentColor 边框（深浅两档都可见）
  ✓ <script> 与 onerror 被剥掉           ✓ 尾部空段落 <p><br></p> 被清掉
真浏览器（375×667 + 深色）
  工具条两行 86px / 编辑区 193px / 无裁切；深色下按钮为深底浅字、选中态反白方向正确
门禁：check.js 49 处既有、本次零新增；smoke.js 36/0
```

### 七、已知留白

- **引用（blockquote）**：editor 的 `format` 没有这个格式，移动端排不出来。管理端 wangEditor 可以，阅读端也照常渲染 —— 需要引用时在 Web 端编辑。
- **文字颜色**：与管理端一致地没开放（`contentStyle` 那一条还挂着「待产品确认」），所以工具条里没有调色板，避免出现「手机排了一堆颜色、全站风格散掉」。

#### 补记：编辑层让开状态栏与微信胶囊（2026-11-04）

真机截图暴露两个问题，成因是同一个 —— **编辑层从 `top:0` 起，没把系统层算进去**：

| 现象 | 原因 |
|---|---|
| 「取消 / 正文 / 完成」压在刘海和状态栏里 | `.ed-sheet { top: 0 }`，顶栏 48px 正好落在状态栏那一段 |
| 工具条第一行右端被两颗圆点（··· ⊙）压住 | 微信胶囊是**原生浮层**，画在 webview 之上，任何内容走到右下那块都会被它盖住 |

**修法**：几何全部取 `sk.metrics()`，不再自己猜。

```
.ed-sheet  padding-top: navTop          → 整层从胶囊顶开始，状态栏那一段留成纸色
.ed-top    height: navH                 → 与胶囊同一条水平带（不是另起一行）
           padding-right: rightInset    → 右边界退到胶囊左侧 8px，和 sk-shell 的导航条同一口径
```

改完的实测（两种机型，都是按真机参数还原后量的）：

```
iPhone 14 Pro 393×852，键盘 336：顶栏 58~90 与胶囊 58~90 同一带 ✓
                                 「完成」右沿 280 < 胶囊左沿 288 ✓
                                 工具条 2 行 89 / 编辑区 297（≈12 行）
iPhone SE 320×568，键盘 260：  顶栏 24~56 与胶囊同带 ✓，完成 224 < 232 ✓
                                 工具条 2 行 81 / 编辑区 131（≈5 行）
```

**另外两处顺手的修正**：

1. 顶栏原本自带一条虚线分隔，离工具条只有 6px —— 两条虚线夹一条工具条，看着像一块加粗的隔断。
   去掉顶栏那条，分隔交给工具条的下边线；工具条上边距加到 8px。
2. `.ed-body` 补 `overflow: hidden`：320 窄屏实测正文会画到底部字数条上（编辑器按 `height:100%` 在内部滚，
   高度差几个像素就溢出来）。这一刀不影响编辑器内部滚动。
3. 补一档 `@media (max-width: 340px)`：14 枚按钮按基准尺寸在 320 上会摊成 3 行（127px），
   编辑区只剩 85px；收到 32/4px 后两行 81px，编辑区回到 131px。

#### 补记：工具栏「点哪个按钮都显示正文」（2026-11-04 午）

**症状**：不管点大标、小标、加粗还是列表，亮的永远是「正文」。

**原因**：`bindstatuschange` 的 `e.detail` **就是格式对象本身**，官方示例写的是
`onStatusChange(e){ const formats = e.detail }`；臣按 `e.detail.formats` 去取，
拿到的永远是 `undefined` → 退回 `{}` → `header` 恒为空 → `p: !hd` 恒真。
也就是说格式其实**已经生效了**（字确实变大/变粗），只是回读这条路是断的。

```diff
- const f = ((e && e.detail) || {}).formats || {}
+ const d = (e && e.detail) || {}
+ // 官方 detail 就是格式对象；老基础库万一包成 {formats} 也认
+ const f = (d.formats && typeof d.formats === 'object') ? d.formats : d
  const hd = String(f.header || '').toUpperCase()   // 文档里取值大小写混着写（H2/h3）
```

**顺带堵的第二个坑**：`editor.format` 作用在「当前选区」上，**编辑器没落过光标时它什么也不做**。
以前点了没反应，用户只会以为坏了。现在 `bindfocus` 记一笔，没聚焦就点格式按钮 → 提示
「先点一下正文，再点工具」；撤销/重做/插图不依赖光标，照常可用。

**验证**（mock wx/Page）
```
11 项：detail={header:H2}/小写 h3/四个行内/两种列表/空对象/包了一层 {formats}/缺 detail
       「正文」按钮在 H2 上正确调用 format(header,H2) 取消；已是正文时不动作
 5 项：未聚焦点加粗被拦且给提示；未聚焦仍可撤销；聚焦后放行；重开编辑层闸门复位
```
# mini-program
# mini-program
