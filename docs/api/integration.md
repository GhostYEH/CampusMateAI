# Web 接入约定与完整功能流程

[文档导航](README.md) · [字段字典](schemas.md) · [Web 调用对照](web-map.md)

## 基础请求

CampusMate HTTP 基础路径为 `/api/v1`。当前 Web 使用 `VITE_API_BASE_URL` 覆盖基础路径，默认同源 `/api/v1`；开发代理同时转发 `/api` 与 `/static`。新前端应把服务 Origin 放入配置，接口说明中的路径已经包含 `/api/v1`，不要重复拼接。

JSON 请求发送 `Content-Type: application/json`；上传使用 FormData；下载使用 Blob 或 ReadableStream；SSE 使用 authenticated fetch。普通 Axios 请求当前超时为 8 秒，任务拆解为 45 秒；异步任务创建后读取任务状态，不应把整个生成过程作为普通短请求等待。

```js
const base = "/api/v1";
const response = await fetch(`${base}/auth/me`, {
  headers: { Authorization: `Bearer ${accessToken}` },
  credentials: "include",
});
const payload = await response.json();
if (!response.ok) throw new Error(payload.message || "请求失败");
const user = payload.user;
```

响应没有全站统一的 `{data: ...}` 包装。普通对象、数组、`Page`、`{items,next_cursor}` 和二进制响应同时存在，按各接口契约读取。

<a id="auth"></a>
## 登录与凭据

1. 可选调用 `GET /health` 检查连接。注册用 `POST /auth/register`，只创建 student 用户，返回用户信息，不返回登录态。
2. `POST /auth/login` 发送 username/password，返回 TokenPair。保存 access_token 和 refresh_token，再 `GET /auth/me` 读取 `{user: ...}`。
3. 普通受保护接口带 `Authorization: Bearer <access_token>`。当前 Web 保存于 `campus_access_token`、`campus_refresh_token`；不要把 refresh token 发送到业务接口。
4. 本站 401 时用 `POST /auth/refresh` 的 `{refresh_token}` 换发一整对 token；旧 refresh token 被撤销。并发失败只发一次 refresh，失败清理登录态；旧请求不得覆盖后续登录的新账号。
5. `POST /auth/logout` 撤销 refresh token，并尝试撤销当前浏览器可信设备 cookie。可信设备相关请求带 cookie（当前 Axios `withCredentials:true`）；跨源接入需要服务端已有 CORS 配置允许该 Origin 和凭据。

扫码流程：浏览器 `POST /auth/qr/create` → 展示返回二维码并保留 browser_token → `GET /auth/qr/{session_id}/status`，头为 `x-browser-token` → 等待 CONFIRMED → `POST /auth/qr/exchange` 发送 session_id/browser_token → 保存 TokenPair。二维码只携带 session_id/scan_token，browser_token 只由创建二维码的浏览器持有；exchange 一次消费，不能重放。scan/confirm/cancel 也列在认证手册中，是配对协议的公开后端能力。

`POST /auth/trusted-device/auto-login` 使用 device_id 和 HttpOnly cookie；`GET /auth/trusted-devices`、revoke 管理已信任设备。扫码状态、错误和各字段见 [认证模块](01-auth.md)。

非法 access token（含非 ASCII 字符）在受保护 HTTP 接口返回 401，实时语音 WebSocket 握手关闭码为 1008。可信设备自动登录因凭据无效、撤销、过期或用户停用失败时，401 响应同时清除原 Cookie（`Path=/api/v1/auth`），浏览器仍须携带凭据接收响应，不能持续自动重试旧凭据。

系统仅提供 student 用户角色。历史 admin 账号和 Token 按普通用户权限解释，不具有跨用户、课程或学校特权。是否可操作资源还取决于所属用户、课程可见性、班级 active enrollment、发布状态等；有合法 token 不代表能访问任意 ID。旧 teacher 账号一般降级为 student，但 student_only 排除该兼容身份。

<a id="errors"></a>
## 统一错误与状态判断

普通业务异常与请求校验由 [全局异常处理器](../../backend/app/core/exceptions.py) 返回：

```json
{
  "code": "VALIDATION_FAILED",
  "message": "请求参数校验失败",
  "details": [{"type": "missing", "loc": ["body", "title"], "msg": "Field required"}],
  "request_id": "req_example"
}
```

| 字段 | 含义 |
| --- | --- |
| code | 稳定业务错误码；优先据此分支，避免匹配中文文案 |
| message | 可读错误描述；HTTPException.detail 在这里转换成 message，并非默认 `{detail:...}` |
| details | 可空对象 / 数组；校验失败为字段位置及原因，不回显输入 |
| request_id | 请求标识；同时读取 X-Request-ID 响应头以便定位 |

| HTTP | 前端处理 |
| --- | --- |
| 200 | 仍检查 mode/state/warnings/supported 等；HTTP 成功不能替代业务成功 |
| 201 | 资源创建成功；部分异步任务也在普通成功状态中返回 run，需要继续追踪 |
| 202 | 已接受任务；按返回的任务标识轮询，不表示生成完成 |
| 204 | 没有响应体；不要调用 response.json() |
| 400 / 422 | 参数、业务组合、格式或操作前置条件不满足；定位到具体字段 |
| 401 | 区分本站登录失效和学习通等外部连接失效 |
| 403 | 角色或资源权限不足 |
| 404 | 资源不存在，或为了隔离其他用户而返回不可见 |
| 409 | 重复、版本冲突、状态冲突、幂等冲突、同步进行中；回读资源并让用户重新决定 |
| 413 / 415 | 文件超限或格式不支持 |
| 429 | 频率限制；如存在 Retry-After 则使用该值 |
| 502 / 503 / 504 | 依赖服务失败、未配置或超时；保留其他功能并提供重试 |

例外：TTS 503 为兼容旧客户端会省略 body.request_id；壁纸代理直接构造 `{code,message,details}`；SSE 已建立后使用流内 error 事件。默认 OpenAPI 的 422 HTTPValidationError 并不代表真实全局错误响应。

正常业务错误与意外 500 响应均携带 `X-Request-ID`，允许的跨源请求也可读取 500 的 JSON 错误体。CORS 的端口通配只接受数字端口，域名通配只匹配一个 DNS 标签；精确 Origin 按字面匹配。

登录、注册及匿名聊天新增进程内限流，具体额度见 [认证](01-auth.md) 和 [AI 助手](10-assistant-knowledge.md)；429 返回 `RATE_LIMITED`、`details.retry_after_seconds` 与 `Retry-After`。

## 分页、时间、空值与表单

- 普通分页常见 `{items,total,page,page_size,has_more}`，page 从 1 开始；具体上限以接口参数表为准。社区分页没有 has_more，考试列表直接是数组。
- Agent 事件 REST 为数组，使用 **after_sequence / limit**。当前 Web 无 REST 事件封装；按手册发送 after_sequence，或复用 agentSseStream.js 的 SSE 订阅。
- 明确声明的 date-time 使用 ISO 8601 与时区；个人考试 exam_date/start_time/end_time 当前为字符串，建议发送 `YYYY-MM-DD` 与 `HH:mm`；部分舞台时间是毫秒数，按字段契约处理。
- 省略字段与传入 null 含义可能不同。个人考试 PATCH 使用 ExamIn，必填字段与创建相同。
- unknown 字段是否拒绝由模型 additionalProperties 决定；Agent 契约普遍 `extra=forbid`，不能随意附带 UI 状态或调试信息。

## 首页、课程、待办与考试

首页用 `/dashboard/student`、`/agenda/today`、横幅接口及所需状态接口。首页、学习陪伴、任务总览和角标共用 `/agenda/today`，不要各自重新拼接出不同的“今日待办”。

课程详情先读 `/courses/{course_id}`、`/classes?course_id=...`，再读课程 content-summary/content、知识图谱及班级 assignments/announcements。远程内容和资源来自已同步资料；资源 open 返回外链，download 返回文件。先尊重 can_open/can_download、stale、warnings 等字段，再展示下载或重新同步。

个人待办 `/tasks` 与课程作业 `/assignments` 分开：个人待办有完成/恢复、导入分析/提交、重要度排序；作业有 draft submission、submit、附件及审核等独立状态。作业提交时先保存草稿取得 submission_id，再 `/submissions/{id}/submit`。公告已读调用 `/announcements/{id}/read`。前端不要用个人待办完成接口替代作业提交。

考试页面的手动记录来自 `/student/exams`；教务 `/edu/exam/items`、学习通远程考试和课程内容 exam_candidate 各有来源与状态，不把它们当成完全相同的数据模型。

## 通知提取与事务确认

简单通知流程：`POST /notices/extract` 提取原文 → 展示需确认字段 → 用户决定是否建立 `/tasks`。`/notices/ingest-batch` 是服务端批量文本接入，Web 可以查看处理后的记录，但当前 Web 不读取系统通知栏。

通知事务流程：`POST /notices/manual` 得到 notice_id → `POST /notices/{notice_id}/workflow` → 读 workflow 的动作及关联运行 → 对具体 action 调用 `/notice-workflow-actions/{action_id}/decision` → 获批准的 action 再调用 `/execute` → 回读结果。不能用旧 agentApi 的 `/notice-workflows/{id}/confirm` 或 `/execute`，这些路径未注册。

notification-sources 配置来源开关；workflow/reanalyze 支持重新分析。审批只表示授权某个动作，执行是另一个操作；拒绝、过期或不确定字段不能自动转换成执行。

## 学习陪伴、目标与计划

1. 日目标读写 `/study/goals/daily`；签到先确认 `/health` 的 study_checkins_supported，再读写 `/study/checkins`。
2. 进入页面先读 `/study/sessions/active`（无活动会话可返回 null），创建 session 后使用 pause/resume/finish，最终以服务端状态及持续时间为准。pause 的 reason 位于 query；finish 可携带主动自报等字段。
3. 任务拆解 `/study/task-breakdown` 可用 task_id 或 goal 文本，按请求字段及后端归属校验发送。拆解结果并不等于已建立待办，创建动作仍由用户触发。
4. 学习状态读 runs/snapshots/changes/evidence；显示投影范围、时间、来源和证据不足状态。预测读 forecasts，what-if 模拟调用 simulations，不把预测结果标为事实。
5. 通用目标使用 student-goals，记录进度、归档；计划使用 learning-plans generate → decision（ACCEPT/REJECT）→ execute，支持 undo/replan/feedback/evaluation/summary。生成和接受不等于已经执行；计划过期、状态陈旧或已有任务变化时按冲突码回读。
6. 异步 learning_goal Agent job 走 Agent 通道，不要误认为同步 learning-plans/generate 返回 run_id。自适应干预由服务端后台闭环产生，页面读取 interventions/outcome/decision 及实际采纳情况。
7. corrections、data-controls、delete-request/delete-status 提供用户的数据纠正、来源暂停与删除控制。按接口返回状态展示；请求删除不代表同步完成。

跨字段例：LearningPlanGenerateRequest 的 window_end 非空时必须同时给 window_start。所有枚举严格区分大小写，目标/计划与 Agent 运行的状态集合不通用。

<a id="chat"></a>
## 聊天 SSE 与数字人音频

`POST /counselor/chat` 与 `/assistant/chat` 是两个已注册别名，接受同一个 ChatRequest。stream=false 返回 [ChatFinalMeta](schemas.md#schema-chatfinalmeta)；stream=true 返回 `text/event-stream`：

| event | data |
| --- | --- |
| sources | `{sources:[ChatSource,...]}`；字段见 [ChatSource](schemas.md#schema-chatsource)，有来源才发，不保证出现 |
| chunk | `{text:"增量文本",mode:"..."}`，逐段拼接 text |
| done | 完整 ChatFinalMeta，包含 answer、来源、置信度、证据等级、需确认标记、建议动作、warnings 和 context 信息 |
| error | `{code:"RAG_ERROR",message:"..."}`；保留已收到文本并展示中断 |

```text
event: chunk
data: {"text":"你好","mode":"llm"}

event: done
data: {"answer":"你好", "sources":[], "mode":"llm", "warnings":[]}

```

上例仅示意 SSE 分帧，done 的完整字段以 ChatFinalMeta 为准。解码 UTF-8、处理跨网络块的 JSON、多行 data 和 CRLF；chunk 不保证与一次网络读取一一对应。done.answer 是最终权威文本，不要重复追加。当前聊天会检索知识库，LLM 未配置或失败可能降级；关注 mode、evidence_level、needs_human_confirmation。

recent_tasks 仅表示当前用户的 PersonalTask，后端重新读取权威字段；self_report 为自报。无权限上下文通常被忽略并返回 context_warnings。建议动作只作为客户端提示。

数字人文字转音频使用 `POST /assistant/tts`，请求 text/style；响应 `application/octet-stream`，PCM16LE、单声道。读取 X-Audio-Sample-Rate、X-Audio-Format、X-Audio-Channels；二进制流可能在一个 16bit 样本中间分块，播放端需缓存残留字节。数字人 Unity 资源位于 `/digital-human`；静音、重播和口型控制由 Web 完成。

<a id="agents"></a>
## Agent 运行与事件续传

先读取 `/agent-runtime/capabilities` 与 `/skills`；创建 `/agent-jobs` 得到关联 job/run，然后读取 job/runs/run 与事件。运行终态为 `SUCCEEDED/PARTIAL/FAILED/CANCELLED`，其他状态和阶段见 RunStatus/RunPhase；`PAUSED` 与 `AWAITING_APPROVAL` 不表示任务完成。`WAITING_FOR_APPROVAL` 是 phase，不能作为 status 使用。

过期租约的恢复会先领取执行权，无法恢复的运行进入 `FAILED`；`RUN_RECOVERY_STARTED` 作为普通事件消费。审批过期与用户决定并发时保留先落定的状态，决定落库时已达到 expires_at 则返回 410，不以请求发出时间延长有效期。客户端按幂等重放、409 冲突和 410 过期处理，详见 [运行时并发契约](12-agents.md#并发工具调用与执行归属)。

<a id="agent-input"></a>
### 创建任务的嵌套输入与可用入口

`POST /agent-jobs` 要求 student 身份；运行时停止接单返回 `503 AGENT_RUNTIME_UNAVAILABLE`。首次创建返回 202，同一幂等键与同一输入重放返回 200，响应均为 AgentJobOut。body.idempotency_key 优先于 `Idempotency-Key` 请求头；相同键、不同 job_kind/input_ref 返回 `409 AGENT_IDEMPOTENCY_CONFLICT`。

外层 AgentJobCreateIn 的 job_kind 正则允许四个值，但通过格式校验不表示已经注册了 Handler。当前 [容器注册](../../backend/app/services/container.py) 与 [Handler 注册器](../../backend/app/services/agent_runtime/handlers/registry.py) 的实际入口如下：

| job_kind / 功能 | 当前入口与 input_ref |
| --- | --- |
| `learning_goal` | 通用 `/agent-jobs` 可创建；input_ref 为 [LearningGoalInput](schemas.md#schema-learninggoalinput)：goal_id 必填，available_minutes 默认 60（1～1440），course_id/window_start/window_end/plan_id 可空 |
| `final_review` | 通用创建接口未注册这个名称，返回 `409 AGENT_CAPABILITY_DISABLED`；使用复习 campaign/plan/activate/adjustment-proposals 的专用接口 |
| `course_research` | 通用创建接口未注册这个名称，返回同上 409；使用 `POST /course-research/runs` |
| `notice_workflow` | 通用创建接口未注册这个名称，返回同上 409；使用通知事务与动作 decision/execute 接口 |
| 内部 `final_review_plan_activate` / `final_review_adjust_apply` | 容器注册了处理器，但名字不符合公开 AgentJobCreateIn 正则，不能通过通用接口提交；由复习专用接口创建 |

路由会根据 Handler 的输入模型校验 input_ref。校验失败返回 VALIDATION_FAILED。学习目标任务生成计划草案并回写 plan_id、intervention_id，仍须由本人决定是否接受计划。

```json
{
  "job_kind": "learning_goal",
  "input_ref": {"goal_id": "<当前用户的目标ID>", "available_minutes": 60},
  "idempotency_key": "<本次动作唯一键>"
}
```

事件流 `GET /agent-runs/{run_id}/events/stream` 用 fetch 带 Bearer，Accept 为 text/event-stream。每帧包含 id、event 和完整 [AgentEventOut](schemas.md#schema-agenteventout)：

```text
id: evt_example
event: RUN_STARTED
data: {"id":"evt_example","type":"RUN_STARTED","sequence":1,"run_id":"run_example","status":"RUNNING","phase":"CONTEXT_BUILDING","created_at":"2026-09-30T09:00:00+08:00"}

: keep-alive

```

示例包含必需字段，可空的可选字段省略；event 为实际 AgentEventType，且与 data.type 一致。重连发送 **Last-Event-ID（event id，不是 sequence）**；按 sequence 去重并保持顺序。心跳注释不改变业务状态；流断开不会取消运行。无效或不属于本 run 的游标返回 AGENT_CURSOR_INVALID，改用 REST `/events?after_sequence=0&limit=...` 归并，再续传。终态事件发送后流会关闭，不能把正常关闭当作任务失败。

pause/resume/retry/cancel 通过 run 控制接口执行。pause/resume/retry 每次独立动作生成新 idempotency_key，仅网络重试复用；body 的键优先于请求头，省略键会使后续相同动作不再执行。retry 首次成功返回新 run_id，但同键重放返回原运行，首次响应丢失时须回读任务的 runs 并检查 retry_of；多个候选时不能自动认定关联，也不能盲目换键重试。cancel 按状态机幂等，当前不消费控制键。完整规则见[运行控制与重试幂等](12-agents.md#run-controls)。

审批决策为 APPROVED/REJECTED；相同决策重放幂等，相反决策冲突，过期不等于批准。产物先读 `/agent-artifacts/{id}`，再 `/content` 获取文本（按 mime_type 读取 Markdown/JSON）；记忆的建立与 withdraw 独立管理。全局运行观测页面及管理接口已移除，客户端只追踪当前用户的任务与运行。

当前普通依赖支持 access_token query 回退，但 Web Agent SSE 明确使用 Authorization fetch，避免把 token 放进 URL；不要照搬原生 EventSource。

## 期末复习与课程研究

期末复习：创建 campaign → generate plans → 追踪关联 Agent run → 读 plan-versions/版本 → 明确选择 version activate → today agenda → daily-item complete 与 daily-checkins → adjustments/analyze → adjustment-proposals → 对 proposal decision。用户接受调整才允许切换计划；activate 请求应按当前 schema 提供 version，不能照搬旧 agentApi 的空请求。

课程研究：`POST /course-research/runs` → GET run → 追踪 agent_run_id → GET artifacts → 阅读有来源的产物；需要取消时调用 cancel。使用 source_policy、assistance_mode、academic_policy 等声明，不使用未注册的 `/course-research/sessions`。

## 学习通与教务同步

连接学习通后，服务端在后端运行期间自动执行每日同步（成功结束后间隔 24 小时，重启补执行，部分失败 30 分钟后重试），无需打开 Web；每批处理结束后再等待 60 秒扫描，不是固定零点或实时提交推送。题目快照与列表独立采集，按 sync 的 assignments 分区及 warnings 展示部分成功。已完成作业还会尝试采集批改报告页的逐题对错，只保存 `is_correct` 布尔值，不保存学生原始作答；报告页失败时保留题干但错题整理不可用。作业的 completed 表示最近同步时的平台观测，current 不是实时联网或服务可用性检测。

作业详情以本站任务 ID 读取学习通题目快照。先检查 available 与 current，再展示题干、选项和已取得的批改结果。需要更新时由本人发起同步并重新查询。参见[作业快照](09-integrations.md#assignment-review-flow)。

学习通：login → status → sync（按返回 sections/warnings 展示部分成功）→ 课程局部 sync → disconnect。局部同步 depth=fast/deep，sections 为逗号分隔；force_refresh 及支持分区见课程接口。reauth_required/verification_required 表示外部连接需重新认证，不能循环刷新本站 JWT。

教务两条入口：已知学校 detect/bind/binding/sync；未知网址 discovery/probe → connections/from-url → challenge（验证码）→ authenticate → connection sync → 读取 schedule/grade/exam items。需要额外验证时展示接口 action/status，不自动假定绑定完成。解绑与删除连接不同，按实际模型处理；来源未同步、失败或 stale 状态应可辨识。

课表同步包含时间和地点等完整内容的比较，字段变化会计入 `updated`；旧摘要首次刷新可能计入一次更新。课程资源内容重复同步保留有效缓存，远端资源身份变化后旧缓存失效并在下次下载重新获取。非流式下载途中被替换的资源最多尝试 3 次，旧下载不得作为新资源有效缓存；耗尽时按既有 502 `HTTP_ERROR` / `resource_metadata_error` 处理，稍后刷新内容再重试。请求和响应字段不需迁移。

`/academic/*` 是兼容路径；academic/bind 当前直接拒绝，用 `/edu/bind` 或 connections 流程。大学选择用 `/profile/university`，个人资料编辑使用 `/auth/me`。

## 上传、下载与静态资源

上传字段名各接口不同：社区 `image`，其他 file/material/attachment 以参数表为准。大小、MIME、扩展名和文件名还有服务端校验，不能只由浏览器 accept 限制。知识库保留只读能力，不提供在线导入入口；个人文件、课程资料、作业附件是不同资源。

下载先检查 HTTP 和 Content-Type，再读取 Blob；非 2xx 的 JSON 错误不能当作下载文件。当前 Web 部分下载封装只处理 /static/community_images 与通用 blob 文件名，跨 Origin 的 /static/banner-images、课程附件也须按服务 Origin 解析；不要将 /static 路径加到 /api/v1 后。

根 `GET /` 返回 `{name,version}`；`/docs`、`/redoc`、`/openapi.json` 是 FastAPI 文档入口。`/static/community_images/*`、`/static/banner-images/*`、`/digital-human/*` 是静态资源挂载，不列为业务 HTTP 操作。数字人目录存在时才挂载。

<a id="local-features"></a>
## 当前仅在 Web 本地实现的功能

主题、动效、导航布局、背景图、白噪声播放、静音、数字人重播、倒计时显示，以及部分助手会话/草稿偏好由当前 Web 的 localStorage、组件状态、静态文件或浏览器播放器管理。对应源码在 pages、features 与 app；它们没有统一的服务端设置 CRUD API。

`/profile/:section`、`/study/plans`、`/study/docs`、`/study/statistics` 等页面会复用现有接口和前端聚合，不意味着后台有同名路由。社区分类中的 activity 是帖子分类，已移除的 `/activities/*` 业务接口没有注册。页面和全部封装的实际路径见 [Web 对照](web-map.md)，不要按页面名称臆造新接口。

## 可信反代与限流身份

限流按 ASGI `request.client.host` 区分客户端，不直接读取客户端提交的 `X-Forwarded-For`。Uvicorn 默认启用代理头处理，但只接受可信代理地址（缺省 `127.0.0.1`）。跨主机或容器反代必须在启动 Uvicorn 前设置进程环境 `FORWARDED_ALLOW_IPS`，或传入 `--forwarded-allow-ips`，内容仅为实际代理 IP/CIDR；不要设为 `*`。仅修改应用读取的 `backend/.env` 不保证 Uvicorn CLI 生效。代理必须覆盖/追加真实连接地址，不能把外部提交的头原样作为可信来源。

已验证可信代理后的两个客户端独立限流、未受信代理的伪造头被忽略，以及伪造转发链不能绕过已耗尽的客户端额度。

## 管理能力移除与平台适配

管理员角色及所有管理专用 API 已删除，包括账号管理、社区审核、横幅编辑、课程写入、教务配置/候选审核、知识库写入和全局 Agent 观测。删除的路径返回 404；同一路径仍保留其他方法时，删除的方法返回 405。不要把这些能力改为普通用户可调用的全局写入入口。

Web 已移除运行观测页面，并改为 `PATCH /auth/me` 编辑本人资料；社区举报功能及 `POST /community/reports` 已移除，Web、Android、HarmonyOS、微信小程序的入口或调用封装已同步清理；旧客户端须停止调用，删除的路径返回 404。其余学生接口保持兼容，源码核对未发现管理接口调用；移动端构建和真机流程尚未验证。共享课程、公告、横幅与知识库的已有数据和只读能力保留，由仓库的内部数据准备/同步工具提供内容，产品没有在线管理界面。

## 桌面设备与学习偏好接入补充

桌面设备使用[设备协议](15-devices.md)中的独立设备凭据，只能访问 `/devices/me/*`。设备凭据不能调用用户 JWT 接口，也不能作为已有实时语音 WebSocket 的 `access_token`；专用设备语音 WebSocket 使用 Authorization 请求头，流程见设备协议；用户凭据不能代替设备凭据。确认二维码绑定、列出设备和撤销设备由已登录学生执行。后端仅接收允许的结构化观察，不接收相机画面。

后续客户端设置学习偏好时，先 `GET /learner-state/preferences` 读取 `version`，再 `PUT` 完整配置并携带 `expected_version` 和操作唯一 `idempotency_key`。丢失响应时重放原请求和原键；`LEARNER_PREFERENCE_VERSION_CONFLICT` 后重新读取配置并由用户决定覆盖，不能自动用新版本重试覆盖。学期第一周的星期一由用户明确设置，后端不猜测学校校历。`configured=false` 的默认值只用于初始化界面，不能称为已观测用户偏好。

本轮只验证后端。Web、Android、HarmonyOS、微信小程序及桌面设备应用均尚未接入新增协议；旧调用继续兼容。详见[学习状态与计划](11-learner.md)和[设备协议](15-devices.md)。

<a id="planning-client-handoff"></a>

### 新增能力接入顺序

以下路径均相对 `/api/v1`。先阅读本节，再阅读对应模块和字段字典；实际请求以部署版本的 OpenAPI 和模块业务说明共同为准。

| 开发任务 | 调用顺序及界面要求 |
| --- | --- |
| 学习偏好设置 | GET `/learner-state/preferences` → 编辑完整配置 → PUT 同路径，携带原 version 和新操作 key。保留所有未编辑字段；省略字段会恢复默认值。超时重试原请求与原键；版本冲突重新读取并让用户决定。 |
| 学期校历与课表冲突 | 用户明确提供学期标识与第一教学周星期一，再读取状态/预测。学期标识需与该账号教务事实中的 semester 一致；缺基准时展示 partial 和 warnings，不显示成确定无冲突。 |
| 状态纠正与计划 | 从本人快照复制投影、scope、state_type 和 snapshot ID 发起 corrections；历史快照不会被改写。计划执行返回 LEARNING_PLAN_STALE 时重新生成并重新展示供用户决定，不能静默执行旧建议。 |
| 方案比较 | POST `/learner-state/simulations` 仅用于预览。展示 limitations、warnings 和数据质量；模拟成功不表示任务已移动或现实计划已执行。 |
| 账号侧设备管理 | 用户 JWT 扫描并确认设备二维码 → GET `/devices` → DELETE 本人设备。204 不解析 JSON；不把设备凭据当作用户登录凭据。 |
| 设备应用 | 匿名创建绑定 → 独立 poll token 领取设备凭据 → heartbeat → config → 创建专注会话 → 按需暂停/恢复、上传事件、连接语音 → finish。会话操作保存原 Idempotency-Key 和请求；事件保存原 event_id 和完整内容，收到 accepted/duplicate 确认后才清理本地队列。 |

设备语音入口需要 WebSocket Authorization 请求头，适用于支持自定义握手头的设备网络库。浏览器原生 WebSocket 无法设置该头，Web 页面继续使用[用户语音协议](response-contracts.md#voice)。设备语音创建/连接须落到同一后端进程；创建幂等状态不会跨重启保留。新增接口尚无各端适配验收，接入后需独立验证用户交互、网络重试和目标平台流程。

## 河湾学苑物联网课堂

主站已停用原共同课堂的 17 个 HTTP 操作。旧客户端的邀请、消息、专注监督和音视频凭证调用将返回 404，应升级客户端。Web、Android、HarmonyOS 和 iOS 从主站课堂进入，联机申请和讨论由主站使用 WebSocket 完成。该协议不提供旧式音视频通话或课堂监督。原数据库的历史记录不作清空，新库不再创建对应表。自习室和个人专注功能独立。微信小程序未接入此次课堂入口。

通过 `scripts/start-local.mjs` 启动时，本地实验台默认端口为 18947，课程生成工作台为 18948。主站 `/classroom` 和 `/courses/:courseId/classroom` 提供通用在线自学课与可选物联网验证台。需要多人同步时进入 `/classroom/live` 或 `/courses/:courseId/classroom/live`，主站在 `VITE_API_BASE_URL` 基础上建立 `/hewan/live` WebSocket，开发代理转发 `/api` 的协议升级。**两位同学需连接同一个后端进程**，本机实验台可以各自运行。仅打开独立实验台不会登记在线席位。

学生进入同步课堂后，由浏览器在首帧发送当前访问令牌。输入另一位在线成员的 UID 提交申请，经发起人同意后同步当前公开题面。发起人负责交互台操作和正式提交，加入者可举手、投票、讨论或切回本机练习。页面仅信任指定实验台 iframe 和来源的消息，登录凭据不会进入实验台。申请 60 秒过期，每组含发起人最多 8 人。短暂断网可在 15 秒内恢复同一席位。多端接入条件、消息、权限和关闭码见[联机课堂协议](hewan-live.md)。

发起人需要启动实验台，浏览器须能加载 `VITE_HEWAN_CLASSROOM_URL`。启动器默认信任 `http://127.0.0.1:5174` 和 `http://localhost:5174`，修改 Web 端口时同步更新两个来源。单独启动实验台时，`IOT_EMBED_ORIGIN` 为用空格分隔的完整 HTTP(S) 来源，省略路径。若留空，则不接受跨来源嵌入。实验台的本机 `GET /api/lab` 返回 `200` JSON，在原有的服务名称和设备状态之外新增 `parentOrigins` 字符串数组。页面只接受该列表内且来自直接父窗口的消息，允许嵌入的响应头采用同一份配置。未启动实验台的加入者仍能从主站输入 UID，在获批后看题和互动。切回个人练习或自己发起题面共享时，需连接本机实验台。

### 课堂世界生成与笔记预览

Web 的 `/classroom/world` 在教学楼内嵌入课程生成工作台的 `/voyage.html`。下列路径相对于工作台来源（默认本机端口 18948），由工作台页面同源调用，无校园 JWT。仅用于受信任的本地环境。移动端通过浏览器访问，Android、HarmonyOS、iOS 和微信小程序均无须接入新的原生请求。下列协议独立于 FastAPI 的 OpenAPI 统计、联机课堂 WebSocket 和实验台的自学课接口。

1. 用 `POST /api/ai-course/generate` 提交一次 JSON 课题，类型为 `application/json`，请求体最多 16 MiB。教学楼发送 `{"courseName":"风怎样影响水的蒸发？","mode":"ai","worldShell":"shell.hewang"}`。成功返回 `201` 和 `{"ok":true,"jobId":"00000000-0000-4000-8000-000000000001"}`。每次提交都会新建任务，成功后由工作台发布世界，**断线时只重试读取**。
2. 用 `GET /api/ai-course/jobs/{jobId}` 轮询，无请求体。路径参数为返回的任务编号。成功返回 `200` 和完整快照。模型支持流式输出时，工作台在本机解析分段返回的大纲，浏览器不连接模型流。旧任务或普通 JSON 返回可能直接跳到完整大纲。
3. 仅当 `status="done"`、`result.published=true` 且 `worldId` 有效时进入 `/play/index.html?world={worldId}&meet=1`。先用 `HEAD` 检查播放器，失败可重新连接同一地址。加载时从已校验的世界包读取最终大纲和首站，首帧绘制完成再关闭笔记。父页面只接收 `hewan:voyage-ready` 和 `hewan:boarding` 两个页面状态信号。

| 课题请求字段 | 约定 |
| --- | --- |
| `courseName` | 仅输入课题时必填字符串，去除首尾空白后 2 至 120 字。 |
| `worldShell`、`mode` | 可选字符串。教学楼显式选择 `shell.hewang`，仅输入课题时该骨架默认 `ai`，需配置可用的模型服务。四个离线示例使用 `deterministic`，工作台另支持 `hybrid`。省略骨架时使用工作台配置的默认值。 |
| `duration`、`educationLevel` | 可选。时长为 15 至 120 的整数，课题默认 20 分钟。学段为 `primary`、`junior`、`senior`、`undergraduate`、`graduate`、`vocational` 或 `general`，省略时从课题推断。 |
| `lessonPath`、`specialtyId`、`template`、`chapterTitle` | 可选字符串。前两项须为已注册的目标和专题编号，模板默认 `auto`。教学楼无需传入。 |
| `fileName`、`contentBase64` | 工作台上传资料时成对传入文件名和 Base64 字符串，可代替课题，默认使用 `deterministic`。支持 md、txt、json、csv、pdf、docx 和 pptx。上传和补丁任务不生成笔记预览。 |

下例节选一条正在生成的快照。

```json
{
  "ok": true,
  "id": "00000000-0000-4000-8000-000000000001",
  "kind": "generate", "mode": "ai", "courseName": "风怎样影响水的蒸发？",
  "status": "running", "stage": "course-parse", "progress": {"done": 0, "total": 7},
  "agents": [{"id": "outline", "label": "知识提纲", "status": "running", "expected": 3, "accepted": 0}],
  "notebook": {
    "draft": true,
    "items": [{"title": "水的蒸发", "summary": "水在常温下也能变成水蒸气。"}]
  },
  "result": null, "worldId": null, "godotUrl": null, "error": null, "failedStage": null
}
```

- `status` 依次为 `queued`、`running`，最终为 `done` 或 `failed`。可空的 `stage` 是当前阶段，`stages[]` 记录 `name`、`status`（`pending/running/done/failed`）和 `ms`。七个固定阶段依次为 `course-parse`、`world-compose`、`schema-validation`、`asset-retrieval`、`quality-control`、`publish`、`token-summary`。进度的 `done` 包含已失败阶段，不能据此判定发布成功。
- `agents[]` 可能为空。各项含岗位编号、名称和状态，可带 `attempts`、`expected`、`accepted` 等整数。多个岗位可以同时为 `running`。大纲的 `accepted` 在整次回复校验后更新，写入中的条数取 `notebook.items.length`。
- **可选的 `notebook`** 只供课题生成预览。未生成、失败或旧版本可省略。若存在，`draft` 是布尔值，`items` 是按顺序排列的数组，可为空，每项只有非空标题 `title` 和简短摘要 `summary` 两个字符串。草稿会因重试、去重或校对而变化，应按最新数组替换，按纯文本显示。校对或离线解析完成后 `draft=false`。备课中可陆续出现字符串 `focus`（重点）、`activity`（活动）、`place`（首站）、`mentor`（导师）、`question`（引导问题）、`quiz`（校对后的练习题干）。预览不带提示词、判分键或模型原文。无预览时仍可使用阶段信息。
- `result` 是可空的编译结果对象，`worldId`、`courseName`、`godotUrl` 和 `failedStage` 为可空字符串。快照还包含 ISO 时间字符串 `createdAt`、`updatedAt` 和工作台内部的 `outDir`、`uploadPath`，不要转发本机路径。生成失败仍返回 HTTP 200，例为 `{"status":"failed","error":{"code":"pipeline_failed","message":"课程生成失败"},"failedStage":"course-parse"}`（节选）。保留课题，允许修改后重新提交。
- HTTP 错误形如 `{"ok":false,"code":"job_not_found","error":"任务不存在或已被清理"}`。提交时 `400` 表示 JSON、课题、时长或所选参数不合法（如 `invalid_json`、`missing_course_input`、`invalid_course_name`、`invalid_duration`、`invalid_mode`、`invalid_world_shell`），`413 payload_too_large` 表示超限。读取时 `404 job_not_found` 表示任务不存在或已清理。网络错误和 5xx 可以退避重读，页面连续自动重试最多四次，保留已展示的笔记。

### 本机自学课生成接口

实验台和 Vite 开发服务各自提供同源入口，均独立于主站 FastAPI，无需校园账号或 JWT。Web 已接入，Android、HarmonyOS、iOS 和微信小程序无原生调用，协议不变。离线示例和可计算的标准实验优先在本机完成。其他课题或附加材料会交给已配置的课程网关处理，默认使用工作台的 DeepSeek 反代。材料可能出现在课文里，请勿提供私密内容。浏览器不传网关地址、密钥或模型名。网关失败不切换服务。仅桌面源码环境可显式设置 `IOT_STUDY_PROVIDER=ollama` 使用原有本机服务。ARM 终端使用课程网关或电脑转发，Windows 离线演示包仅提供导入和内置示例。

| 方法与路径 | 请求要求 | 成功响应 |
| --- | --- | --- |
| `POST /api/study-plan` | `Content-Type: application/json`、`X-Lab-Action: generate`。请求体为 `{ "topic": "机会成本", "level": "start", "notes": "" }`。`topic` 为 1 至 80 字，`level` 可为 `start`、`practice` 或 `challenge`，`notes` 最多 1500 字。 | `200`，`{ "plan": { "format": "hewan-study/1", "topic": "机会成本", "level": "start", "goal": "…", "cards": [{"title":"…","body":"…","example":"…"},{"title":"…","body":"…","example":"…"}], "pitfall":"…", "recall":"…", "reference":"…", "next":"…", "activities":[{"title":"…","interaction":{…}}, {…}, {…}] } }`。三个 `activities` 依次是引入判断、设备动手任务和迁移判断，均通过课堂现有的旋钮、灯环、网页模拟器或 USB/MQTT 交互台判分。 |
| `POST /__classroom/lesson` | 仅 Vite 开发服务的本机回环地址，`Content-Type: application/json`、`X-Classroom-Action: generate`。同上请求体，例如 `{"topic":"欧姆定律"}`。 | `200`，`{"plan":{…},"readings":[{"value":3,"result":2,"label":"2 A"},{"value":6,"result":1,"label":"1 A"},{"value":12,"result":0.5,"label":"0.5 A"}]}`。同一课包结构。仅变量对照实验按原参数顺序返回有限数值和带单位的标签，其他任务为 `null`。 |

两条路由都要求同源请求。`level` 缺省为 `start`，`notes` 缺省为空字符串。单次请求体上限 24 KiB，每个服务同时只处理一堂生成中的课。课包的 `source` 为 `local`（内置计算）、`model`（课程生成），Vite 精选示例也可为 `sample`。完整三步结构与校验见 [study-plan.mjs](../../iot-lab/public/study-plan.mjs)。客户端只在校验成功后替换课程，分离本次的预测、对照实验和手账，导出的课程包不带学生成绩。

错误用 `{"error":"…"}` 提示，访问被拒或方法不符时也可能没有正文。`400` 表示 JSON 或课题无效，`403` 表示来源或 Host 不符，`405` 表示方法或操作头不符（Vite 缺少操作头返回 `403`），`413` 表示请求超限，`415` 表示媒体类型不正确，`429` 表示已有生成任务，`503` 表示离线包不提供生成、网关不可用、超时或复核失败。中途取消会中断当前请求，客户端保留原课程，用户可以重试。这里没有新增主站端点、模型或数据库记录。

#### 讲解页配图

上述两个本机接口在原有请求和响应上支持可选的 `plan.cards[i].visual`。未配图时省略该键，旧客户端可直接忽略。模型规划每页是否需要图，讲解和题目通过校验后，仅将需要配图的页面交给同一文字网关绘制。每页最多一幅。画图结果按页码绑定，定位词须能在对应页找到。未规划、请求失败、无匹配标注或图形无效时继续使用完整文字，配图不参与判分和硬件选择。原有取消操作同时终止绘图。无新的请求参数、鉴权、接口或设备指令。

群岛课程采用同一种图形，在产出的世界包 `worldSpec.extensions.teaching.studio.visual` 中保存首站导演选定的讲解图。仅用于首位导师的开场与第一段概念讲解。使用主站在线生成方式时，浏览器经原有登录对话服务发起可选的第二次文本请求，并执行相同的图形检查。

Web、自学终端和群岛播放器已适配。课程包可以离线携带图形。在外部客户端中忽略未知键即可，Android、HarmonyOS、小程序与 iOS 未发现直接使用上述两个本机接口的调用。本次不改变 FastAPI 课程数据、实时课堂 WebSocket 或账号权限。

字段和可重放的示例见[课堂插图结构](response-contracts.md#课堂插图结构)。

网页「导出课包」与终端「导出课程包」使用相同的 `hewan-study/1` JSON。文件为上述响应的 `plan` 对象本身，包含题目与答案，省略原始笔记、个人作答记录和网关配置。打开文件时限制 12 MB，重新验证活动与图形，并从模型参数重算实验读数，不发生成请求。无法解析的文件或学习报告不会开始新课程。

#### 同步课堂笔记

三位虚拟同学在 Web 端根据当前可见题面互动。小跃演示思路，小笺记录步骤与反馈，阿澈追问条件变化。可分别暂停，不调用模型、不参与判分。笔记只保留在本页内存中，最多 80 条，刷新或离开前可复制或导出。阿澈的追问可以填入联机讨论的空白草稿，由本人决定是否发送。
