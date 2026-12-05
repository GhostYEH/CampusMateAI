# 课程互动课堂、受管工作台与学习空间入口

> 对照日期：2026-10-18。本模块共 92 个 HTTP 方法与路径组合；以当前后端注册路由和 Web 调用为依据。

[文档导航](README.md) · [接入与流程](integration.md) · [字段字典](schemas.md) · [OpenAPI](openapi.json)

## 按主题生成综合课堂

新生成的 AI 课堂按主题安排至少一个可作答的随堂练习。练习使用课内案例、材料或观察证据，让学生先判断结果、选择依据或决定下一步，提交后查看解析。课程内受管生成的各模式均适用，已有测验的课可直接用该测验。幻灯片、实验和项目保留各自的主体场景。

受管生成通过 `POST /api/v1/courses/{course_id}/home-generate` 或 `POST /api/v1/courses/{course_id}/workspaces/{workspace_id}/generate` 提交，权限和请求字段见下文。成品仍在 `GET /api/v1/courses/{course_id}/workspaces/{workspace_id}/stages/{stage_id}` 的 `document.scenes[]` 中交付，练习沿用 `type="quiz"` 和 `content.questions`。例如 `{"type":"single","question":"这两则史料年代不同，哪一项能支持事件的先后判断？","options":[{"label":"各自的记载日期","value":"A"},{"label":"展开后的篇幅","value":"B"},{"label":"字体的大小","value":"C"}],"answer":["A"],"analysis":"记载日期为判断事件先后提供了时间线索。","points":1}`。生成稿缺少练习或题目无法作答时，服务按已有流程重试，仍失败时返回任务错误 `provider_invalid_response`。

Web、Android、iOS 继续使用各自已有的课堂测验渲染与作答接口。HarmonyOS 和微信小程序尚未接入这条主题生成流程。旧课件与既有任务的重用遵循原幂等规则。

独立「学习空间」的普通、深度交互和一键生成会在缺少测验的大纲末尾补一页随堂练习，题目依据已有知识点生成。已规划操作实训的职业任务课堂可以用该实训承担练习环节。

受管综合课堂默认暂停。Web「课程课件」、课程导学和备课工作台默认使用 `slide`，独立 OpenMAIC 继续使用自己的生成流程。后台显式设置 `MAGICCLASS_ADAPTIVE_GENERATION_ENABLED=true` 后，Web 从就绪的受管课堂状态中读取 `adaptive-generation` 能力并开放该模式。暂停期间，受管提交与重试 `adaptive` 生成任务返回 400。已入队的任务可继续执行，历史课件可读取、编辑和播放。

生成接口是 `POST /api/v1/courses/{course_id}/home-generate` 或 `POST /api/v1/courses/{course_id}/workspaces/{workspace_id}/generate`，均需要 Bearer 登录、课程访问权限和 `Idempotency-Key`。首页 `prompt` 接受知识点或最多 750 字的学习材料，工作台按学生和课程复用。`home-generate` 未传 `mode` 时默认为 `slide`。

暂停时的脱敏错误示例为 `{"code":"MAGICCLASS_INVALID_REQUEST","message":"综合课堂生成已暂停","details":{"reason":"adaptive_generation_disabled"}}`。启用综合课堂后可提交：

```json
{"mode":"adaptive","prompt":"请你给我讲一下杨氏双缝干涉。"}
```

新生成的综合课有 4–8 关。`stage.description` 提供学生角色、情境和主任务，各场景标题写出具体行动目标。前两关讲原理和例子，中间安排 1–2 个不同类型的动手关，最后用至少两道附解析的测验题检验应用。动手关可使用可旋转的三维模型、带滑块和曲线的参数实验或可点击图示。适合项目实践的课可在测验前包含项目任务。AI 还可以视教学内容决定是否加入 0–2 个知识小游戏；它不是固定每页插入，通常放在讲完一个完整知识点之后、后续动手活动或正式测验之前，内容由模型给出知识点，服务端渲染为沙箱 HTML（见[AI 知识小游戏](response-contracts.md#adaptive-knowledge-game)）。服务端校验后生成既有沙箱内嵌页面，另在 `content.widgetConfig.challenge` 交付 [动手关验证题](response-contracts.md#综合课堂动手关)。

服务根据提交的学习内容自动选择 [学习世界外观](response-contracts.md#学习世界外观)，用既有的 `stage.style` 字段交付。首页独立知识点直接按学生输入生成。只有输入明确引用本课程、课程资料或章节时，授权课程上下文才作为可选参考传给模型。例如，在英语课程下输入欧姆定律仍可生成电学课堂，并将课件保存在已选课程的工作台。Web 首页轮询完成后读取产物指定的舞台，直达三维世界。讲解、实验、项目和测验成为世界里可进入的地点。学生可使用键盘移动，也可点击地面或地点，进入活动后返回原位置。浏览器无法加载三维场景时，地点列表仍可打开活动。没有外观字段的历史闯关课使用星空观测站。

提交返回 201 和异步任务，例如 `{"workspace_id":"ws_example","source":"provider","job":{"id":"job_example","mode":"adaptive","status":"queued","artifact_id":null}}`（首页的裁剪示例）。按课程 job 接口轮询。任务 `completed` 后，读取既有 JSON artifact，其中 `stage.id` 是该工作台里实际保存的舞台 ID。Web 使用该 ID 打开刚生成或重进的课堂。模型草稿格式错误或缺少有效场景时，服务会携带反馈重试一次，请求四关的同主题课堂，动手关可采用基于数据或观测证据的可点击图示。草稿仍不完整时任务状态为 `failed`，`error_code="provider_invalid_response"`。模型调用超时时返回失败码 `provider_timeout`。这两种失败均可显式调用 job retry，同 ID 重试。生成模型未配置返回 503 `MAGICCLASS_FUSION_UNAVAILABLE`。

首页的 `slide` 和 `adaptive` 生成使用同一 `Idempotency-Key` 和主题重提时，返回原任务的当前状态及原 `workspace_id`，课程资料刷新或更新了其他工作台的排序也可恢复。主题比较时忽略首尾及连续空白。一个键用于不同模式、主题或课程，返回 409 `MAGICCLASS_IDEMPOTENCY_CONFLICT`。空白主题返回 400 `MAGICCLASS_INVALID_REQUEST`。客户端使用响应里的工作台 ID 与完成产物里的 `stage.id` 配对打开新课件。旧幻灯片任务的产物若仍使用 `stage_` 开头的文档 ID，客户端按原方式打开工作台。

Web 动手关按验证题的答案下标判断通过。答错提示观察方法，可重试。首次答对后显示解析并发放 12 XP，浏览器记录通过状态。各关可自由浏览。最终测验至少含一道按答案键评分的选择题，提交后记为已完成。简答批阅未配置或不可用时，提交后展示参考解析供自评。答案及作答进度保存在当前浏览器，自评题记为 `correct=null` 和 `earned=0`，复习页的分数只统计已评分题。

新生成的参数实验可附带[预测与对照配置](response-contracts.md#parameter-experiment-comparison)。Web 学生先预测结果方向，再将一个变量调到目标值，查看两组计算读数和解释。此操作可重复，参与情况只保留在当前实验界面。关卡通过、XP 与测验仍由各自已有的提交流程处理。

学习世界在 Web 受管播放器接入。新版 Web 首页为世界匹配使用独立的幂等键，首次重提旧内容会生成一次新版世界，之后同内容可复用新版任务。iOS 受管客户端沿用同一响应中的 `workspace_id` 和原沙箱实验，`stage.style` 可按现有规则忽略，原生运行尚未验证。Android、HarmonyOS 和微信小程序当前未调用 `home-generate`。

经典课程和个人自主选题接口仍接受 `mode="adaptive"`，根据学生情况推荐既有学习方式。只有显式开启综合课堂并提供非空 `learning_objective` 时，才强制按讲解、动手和练习组织同一课堂。开关同时适用于这两类经典任务的重试。原 `mode`、`requested_mode` 和推荐理由仍描述学习重点，实际内容以 `composition` 或播放场景为准。Android 和 iOS 沿用现有生成和播放接口，真机兼容性需单独验收。HarmonyOS 与微信小程序当前没有接入这条主题生成流程。

<a id="assignment-practice-profile"></a>
## 从已截止作业进入自主练习

Web 在线课堂首页及学习空间侧栏分页读取 `GET /api/v1/tasks`，不传 status，筛选本人学习通未删除且 deadline 有效、已到期的 pending/completed 作业。点击 `POST /api/v1/chaoxing/assignments/{task_id}/classroom` 创建或复用受管工作台与 job，按课程 job GET/retry 接口等待 completed 后进入 `/courses/{course_id}/workspaces/{workspace_id}?mode=playback`。完整截止规则、请求响应、权限及错误见[外部连接模块](09-integrations.md#assignment-review-flow)。

作业采用独立的 quiz 生成策略：先做原题再做变式，至少三分之二场景为 quiz，每道原题均有重做与变式、变式总数至少 3 道，最多两页补救 slide；每题 2–3 条递进提示；变式会与原题做文本去重和相似度校验，不能复制原题或只替换数字/名称/标点。普通主题课堂仍按既有生成意图工作。课堂仍由 magicclass-service 生成并在本站播放器学习，不调用 iframe 独立应用的私有生成 API；iframe 不可用时作业侧栏仍能读取。

持久化的作业 quiz content 增加可选字段 `learningProfile="assignment_review"`（由受管服务写入），每个 question 增加 `sourceQuestionNumber:integer`（原题编号）、`exerciseRole:"retry"|"transfer"`、`hints:string[]`。这些是既有 DSL 的向后兼容补充，不新增表或改变 dslVersion。非作业 quiz 不需要这些字段；旧客户端可以忽略，Web 的主课堂和旧播放器均识别该标记并复用 QuizRuntimePanel 的学生主导交互。例：

```json
{"type":"quiz","learningProfile":"assignment_review","questions":[{"id":"q_demo","type":"single","question":"x=3时，x+1是多少？","options":[{"label":"4","value":"A"},{"label":"5","value":"B"}],"answer":["A"],"analysis":"AI参考解析：代入3后再加1得4。","points":1,"sourceQuestionNumber":1,"exerciseRole":"transfer","hints":["先找到x的取值。","将已知值代入表达式。"]}]}
```

学生自由选题、跳过、逐条展开提示，至少回答一题即可提交本轮。提交前不展示 analysis；提交后每题解析仍折叠，由学生主动展开。简答/证明题和跳过题的结果 `correct=null,earned=0`，不计入自动评分分母；简答题由学生对照参考解法自行核对，不调用未接通的简答批阅端点或虚构分数。选择题由已有答案键在浏览器计算，quiz-attempt 持久化的是学生练习状态/结果，不是教师正式成绩或服务端权威批阅。draft→submitted→reviewed、重做新 attempt、离线保留与重试协议不变。

作业场景不带自动语音/讨论动作；主动请求的题目朗读只读题干，不朗读隐藏解析。生成校验覆盖结构、题目覆盖标记及提示数量，不能证明答案正确或提示没有泄露答案，仍需真实模型验收。新 v2 工作台与旧讲解式课堂隔离，旧课件保留。Web 已适配；Android 已接入作业复习入口和原生 quiz 阅读器。iOS 已接入受管工作台原生播放器：读取 stage document 与 `/playback` 计划，原生渲染 slide 画布与讲义兜底、quiz、PBL、simulation 和受限 sandbox；讲解音频只在用户点击后请求合成，下载校验 audio 后用 `AVPlayer` 播放。白板原生只读（不提供编辑/导出/共享），AI 同学/教师对话动作仍由网页课堂承载；经典 `session_id` 课堂从「进入原生课堂」读取 `GET .../{session}/playback` 的 `scenes[].content`，并投影到同一原生播放器。经典讲解使用随课交付的成品音频，白板编辑与 AI 同学讨论使用可信的「网页兼容」入口。iOS 侧尚未在完整 Xcode 环境编译或真机验收，覆盖与缺口见 [`../native-classroom-ios.md`](../native-classroom-ios.md)。HarmonyOS/微信小程序尚未接入；移动端 App 构建与真机验收未完成。

## 测验并发保存与冲突

`GET` / `POST /api/v1/courses/{course_id}/workspaces/{workspace_id}/stages/{stage_id}/scenes/{scene_id}/quiz-attempt` 继续要求已登录且有课程访问权限。POST 对已有作答的课堂归属及 `draft → submitted → reviewed` 阶段进行校验；原子读写覆盖重试 ID 分配，并发重试不会相互覆盖。

状态回退或试图把已有作答移到另一课堂时返回 HTTP 409 `QUIZ_ATTEMPT_CONFLICT`，使用统一错误信封；原 `{detail: ...}` 冲突响应已替换。客户端应回读 GET 获取当前作答，不能把 409 当作成功保存。

```json
{"code":"QUIZ_ATTEMPT_CONFLICT","message":"测验状态不能回退或更改所属课堂","details":null,"request_id":"req_example"}
```

成功响应、`start_new_attempt` 和根作答 ID 规则保持兼容。Web 保存封装使用通用 HTTP 错误流程，源码已核对，无需修改成功字段；专门的冲突提示尚未验证，Android、HarmonyOS、微信小程序没有在本次运行测验流程或原生构建。

## 经典课堂提交与恢复

经典课堂 `generate` 对当前用户和课程复用有效预占。获取预占后立即开始续租，覆盖初始会话保存、上游能力探测和提交等待；发送上游请求前再次核验预占归属。此时复用请求可能返回尚无 `job_id` 的 queued 会话，进度轮询继续等待，不关闭活跃提交。已经有上游 `job_id` 的任务继续复用并轮询，不因提交预占到期重新生成，也不因本次请求在本地持久化期间被取消而重新提交。

进程退出后，尚无已记录 `job_id` 的过期预占可被后续请求接管；旧会话标记 `status=failed`、`terminal=true`、`retryable=true`、`error_code=SUBMISSION_OUTCOME_UNKNOWN`。提交请求在尚未取得 `job_id` 时被取消，保存失败会话并释放预占，错误码为 `SUBMISSION_CANCELLED`；已经取得 `job_id` 时继续保留可轮询任务。这些错误码出现在进度响应中，不能作为成功生成处理。

发送请求前发现续租失败或预占已被接管时，不再向上游提交，生成接口按既有 HTTP 502 `MAGICCLASS_PROTOCOL_ERROR` 处理。提交等待期间失去预占时停止本地等待；尚无已知 `job_id` 的会话记录 `SUBMISSION_OUTCOME_UNKNOWN`，不能据此断言上游未执行。清理只释放本会话拥有的预占，不删除后来接管的会话。请求取消与上游成功结果同时到达时，已完成提交中的有效 `job_id` 仍会保存，供后续查询。

上游已经接受提交但本地尚未保存 `job_id` 时，结果可能无法确认；后续重新提交或显式 retry 可能在上游产生重复课堂。客户端应提示用户确认后重试，不能宣称上游恰好执行一次。该经典接口未新增 `Idempotency-Key` 要求，成功字段保持兼容。Web 和 Android 已有经典课堂调用，HarmonyOS、微信小程序当前未接入该调用；本次未进行端侧构建或真机验收。

## 接口索引

| 方法 | 完整路径 | 用途 |
| --- | --- | --- |
| GET | `/api/v1/self-classroom/status` | 自主选题课堂状态 |
| POST | `/api/v1/self-classroom/generate` | 生成自主选题课堂 |
| POST | `/api/v1/self-classroom/materials` | 上传自主选题资料 |
| GET | `/api/v1/self-classroom/jobs/{session_id}` | 自主选题课堂进度 |
| GET | `/api/v1/self-classroom` | 本人自主选题课堂历史 |
| GET | `/api/v1/self-classroom/{session_id}/playback` | 自主选题课堂原生播放数据 |
| GET | `/api/v1/self-classroom/{session_id}/media/{media_path}` | 自主选题课堂媒体读取 |
| GET | `/api/v1/self-classroom/{session_id}/scenes/{scene_id}/quiz-attempt` | 自主选题课堂测验作答读取 |
| POST | `/api/v1/self-classroom/{session_id}/scenes/{scene_id}/quiz-attempt` | 自主选题课堂测验作答保存 |
| GET | `/api/v1/courses/{course_id}/interactive-classroom/status` | 读取状态 |
| GET | `/api/v1/courses/{course_id}/interactive-classroom/plan` | 生成**之前**给学生看的信息：课程、可选资料、推荐形态与理由 |
| POST | `/api/v1/courses/{course_id}/interactive-classroom/generate` | 生成课堂 |
| GET | `/api/v1/courses/{course_id}/interactive-classroom/jobs/{session_id}` | 读取进度 |
| GET | `/api/v1/courses/{course_id}/interactive-classroom/{session_id}/composition` | 回读这节课**真实**包含的内容（幻灯片/测验/交互/项目式学习 + widget 分布） |
| GET | `/api/v1/courses/{course_id}/interactive-classroom/{session_id}/playback` | 经典课堂原生播放数据（Android/iOS 共用） |
| GET | `/api/v1/courses/{course_id}/interactive-classroom/{session_id}/media/{media_path}` | 经典课堂媒体读取（图片/音频/视频，支持 Range） |
| GET | `/api/v1/courses/{course_id}/interactive-classroom/{session_id}/scenes/{scene_id}/quiz-attempt` | 经典课堂测验作答读取 |
| POST | `/api/v1/courses/{course_id}/interactive-classroom/{session_id}/scenes/{scene_id}/quiz-attempt` | 经典课堂测验作答保存 |
| GET | `/api/v1/courses/{course_id}/interactive-classroom` | 列出课堂 |
| GET | `/api/v1/magicclass/classmates/roster` | 课堂 AI 同学固定名单（人设由服务端提供） |
| GET | `/api/v1/magicclass/classmates/budget` | 同学预算口径（tokens/记忆条数/提问长度） |
| POST | `/api/v1/magicclass/classmates/respond` | 生成当前页 AI 同学发言（允许沉默） |
| POST | `/api/v1/magicclass/classmates/ask` | 点名一位 AI 同学回答学生提问 |
| POST | `/api/v1/courses/{course_id}/interactive-classroom/{session_id}/retry` | 重新生成一节课堂 |
| GET | `/api/v1/magicclass/fusion/status` | 受管课堂服务状态 |
| GET | `/api/v1/magicclass/fusion/recent` | 当前用户**所有可见课程**的最近学习内容（一次请求替代按课程轮询） |
| GET | `/api/v1/courses/{course_id}/workspaces` | 列出工作台 |
| POST | `/api/v1/courses/{course_id}/workspaces` | 创建工作台 |
| GET | `/api/v1/courses/{course_id}/workspaces/{workspace_id}` | 读取工作台 |
| PATCH | `/api/v1/courses/{course_id}/workspaces/{workspace_id}` | 更新工作台 |
| DELETE | `/api/v1/courses/{course_id}/workspaces/{workspace_id}` | 删除工作台 |
| GET | `/api/v1/courses/{course_id}/workspaces/{workspace_id}/stages` | 列出舞台 |
| POST | `/api/v1/courses/{course_id}/workspaces/{workspace_id}/stages` | 创建舞台 |
| GET | `/api/v1/courses/{course_id}/workspaces/{workspace_id}/stages/{stage_id}` | 读取舞台 |
| PUT | `/api/v1/courses/{course_id}/workspaces/{workspace_id}/stages/{stage_id}` | 替换舞台 |
| DELETE | `/api/v1/courses/{course_id}/workspaces/{workspace_id}/stages/{stage_id}` | 删除舞台 |
| GET | `/api/v1/courses/{course_id}/folders` | 列出文件夹 |
| POST | `/api/v1/courses/{course_id}/folders` | 创建文件夹 |
| GET | `/api/v1/courses/{course_id}/folders/{folder_id}` | 读取文件夹 |
| PATCH | `/api/v1/courses/{course_id}/folders/{folder_id}` | 更新文件夹 |
| DELETE | `/api/v1/courses/{course_id}/folders/{folder_id}` | 删除文件夹 |
| GET | `/api/v1/courses/{course_id}/search` | 搜索课程内容 |
| POST | `/api/v1/courses/{course_id}/workspaces/{workspace_id}/stages/{stage_id}/commands` | 应用舞台编辑命令 |
| GET | `/api/v1/courses/{course_id}/workspaces/{workspace_id}/stages/{stage_id}/outline` | 读取舞台目录 |
| GET | `/api/v1/courses/{course_id}/workspaces/{workspace_id}/stages/{stage_id}/playback` | 读取舞台播放计划 |
| GET | `/api/v1/courses/{course_id}/workspaces/{workspace_id}/stages/{stage_id}/scenes/{scene_id}` | 读取舞台场景 |
| GET | `/api/v1/courses/{course_id}/materials` | 列出资料 |
| POST | `/api/v1/courses/{course_id}/materials` | 上传资料 |
| POST | `/api/v1/courses/{course_id}/materials/resolve` | 处理资料 |
| GET | `/api/v1/courses/{course_id}/materials/{material_id}` | 读取资料 |
| DELETE | `/api/v1/courses/{course_id}/materials/{material_id}` | 删除资料 |
| GET | `/api/v1/courses/{course_id}/workspaces/{workspace_id}/stages/{stage_id}/export` | 导出舞台 |
| GET | `/api/v1/courses/{course_id}/workspaces/{workspace_id}/stages/{stage_id}/export/{format}` | 导出舞台指定格式 |
| POST | `/api/v1/courses/{course_id}/workspaces/{workspace_id}/stages/{stage_id}/export/video` | 导出舞台视频 |
| POST | `/api/v1/courses/{course_id}/workspaces/{workspace_id}/import` | 导入舞台 |
| POST | `/api/v1/courses/{course_id}/workspaces/{workspace_id}/import/pptx` | 导入PPTX舞台 |
| POST | `/api/v1/courses/{course_id}/workspaces/{workspace_id}/generate` | 生成舞台 |
| POST | `/api/v1/courses/{course_id}/home-generate` | 生成home |
| GET | `/api/v1/courses/{course_id}/jobs/{job_id}` | 读取任务 |
| GET | `/api/v1/courses/{course_id}/artifacts/{artifact_id}` | 读取产物 |
| POST | `/api/v1/courses/{course_id}/jobs/{job_id}/cancel` | 取消任务 |
| POST | `/api/v1/courses/{course_id}/jobs/{job_id}/retry` | 重试任务 |
| POST | `/api/v1/courses/{course_id}/tts` | 合成语音 |
| GET | `/api/v1/courses/{course_id}/workspaces/{workspace_id}/stages/{stage_id}/scenes/{scene_id}/narration` | 读取场景讲解 |
| POST | `/api/v1/courses/{course_id}/workspaces/{workspace_id}/stages/{stage_id}/scenes/{scene_id}/narration` | 合成场景讲解 |
| POST | `/api/v1/courses/{course_id}/workspaces/{workspace_id}/stages/{stage_id}/whiteboard` | 保存舞台白板 |
| GET | `/api/v1/courses/{course_id}/workspaces/{workspace_id}/stages/{stage_id}/scenes/{scene_id}/quiz-attempt` | 读取测验作答 |
| POST | `/api/v1/courses/{course_id}/workspaces/{workspace_id}/stages/{stage_id}/scenes/{scene_id}/quiz-attempt` | 保存测验作答 |
| POST | `/api/v1/courses/{course_id}/discussion` | 运行圆桌讨论 |
| GET | `/api/v1/magicclass/fusion/providers` | 提供方状态 |
| GET | `/api/v1/courses/{course_id}/magicclass-context` | 这门课已同步的知识点、章节与可用资料（脱敏，只含标题） |
| GET | `/api/v1/magicclass/learning-space/status` | 独立学习空间状态 |
| GET | `/api/v1/magicclass/learning-space/identity` | 当前账号 UID 与显示名 |
| GET | `/api/v1/magicclass/learning-space/students/{uid}` | 按 UID 校验邀请对象（仅 UID、显示名） |
| GET | `/api/v1/magicclass/learning-space/rooms` | 已加入的共同课堂 |
| POST | `/api/v1/magicclass/learning-space/rooms` | 上传完整课件并创建共同课堂 |
| GET | `/api/v1/magicclass/learning-space/invitations` | 待接受的邀请 |
| POST | `/api/v1/magicclass/learning-space/rooms/{room_id}/invitations` | 发起人按 UID 邀请同学 |
| POST | `/api/v1/magicclass/learning-space/invitations/{room_id}/accept` | 接受邀请 |
| POST | `/api/v1/magicclass/learning-space/invitations/{room_id}/decline` | 拒绝邀请 |
| GET | `/api/v1/magicclass/learning-space/rooms/{room_id}` | 成员、课程及共享页码 |
| GET | `/api/v1/magicclass/learning-space/rooms/{room_id}/archive` | 成员下载同一份课件 |
| PATCH | `/api/v1/magicclass/learning-space/rooms/{room_id}/cursor` | 发起人更新共享页码 |
| GET | `/api/v1/magicclass/learning-space/rooms/{room_id}/messages` | 按消息 ID 增量读取交流记录 |
| POST | `/api/v1/magicclass/learning-space/rooms/{room_id}/messages` | 发送文字消息 |
| PUT | `/api/v1/magicclass/learning-space/rooms/{room_id}/attention` | 上报课堂粗粒度专注状态 |
| GET | `/api/v1/magicclass/learning-space/rooms/{room_id}/supervision` | 读取本人状态、发起人名单与增量提醒 |
| POST | `/api/v1/magicclass/learning-space/rooms/{room_id}/nudges` | 发起人发送老师提醒 |
| POST | `/api/v1/magicclass/learning-space/rooms/{room_id}/leave` | 离开课堂；发起人操作时结束课堂 |
| GET | `/api/v1/magicclass/learning-space/rtc/status` | 音视频配置状态 |
| POST | `/api/v1/magicclass/learning-space/rooms/native` | 创建原生讨论课堂 |
| POST | `/api/v1/magicclass/learning-space/rooms/{room_id}/rtc-token` | 领取或续期本课堂音视频凭证 |

共同课堂接口均要求 Bearer 登录。UID 复用账号已有的唯一 `id`，注册、登录和个人信息响应同步提供 `uid` 字段。创建课堂用 multipart 的 `title`、`stage_id`、`file` 上传 `.maic.zip`（最多 64 MB）；邀请用 `{ "uid": "usr_…" }`。未接受邀请的用户不能读取课件、成员或消息。翻页用 `{ "scene_index": 0 }`；消息用 `{ "content": "一起讨论", "client_id": "客户端生成的唯一 ID" }`，同一成员在同一课堂重复提交同一个 `client_id` 不会重复写入。消息读取接受 `after`（默认 0），每次最多返回 100 条，按服务端 ID 升序排列。每位发起人最多保留 20 个活动课堂，每个课堂最多 8 位已加入或待接受的成员。专注监督用 `PUT .../attention` 上报 `FOCUSED`/`POSSIBLY_DISTRACTED`/`DISTRACTED`/`AWAY`/`UNKNOWN` 与来源，用 `GET .../supervision?after=上次提醒ID` 读取状态；监督只保存粗粒度状态，不接收画面、人脸或音频。

## 接口契约

### `GET /api/v1/courses/{course_id}/interactive-classroom/status`

用途：读取状态。

鉴权：Bearer access token；已登录用户（另有资源归属校验）。

实现：[backend/app/api/routes/magicclass_classroom.py](../../backend/app/api/routes/magicclass_classroom.py)，`get_status`。

Web 封装：`getInteractiveClassroomStatus`（[webreact/src/data/api.js](../../webreact/src/data/api.js)）

参数：

| 位置 | 名称 | 类型 | OpenAPI 必填 | 默认值 / 约束 | 说明 |
| --- | --- | --- | --- | --- | --- |
| path | `course_id` | string | 是 | — | — |

请求体：无。

响应：

| HTTP | Content-Type | 结构 |
| --- | --- | --- |
| 200 | application/json | [MagicClassStatusOut](schemas.md#schema-magicclassstatusout) |
| 422 | application/json | 运行时为 [统一错误结构](integration.md#errors)（默认 OpenAPI 的 HTTPValidationError 不反映全局处理器） |

200 响应顶层字段：

| 字段 | 类型 | 必须出现 | 默认值 / 约束 | 说明 |
| --- | --- | --- | --- | --- |
| `enabled` | boolean | 是 | — | 是否启用 |
| `configured` | boolean | 否 | default=false | — |
| `available` | boolean | 否 | default=false | 当前能力是否可用 |
| `incompatible` | boolean | 否 | default=false | — |
| `degraded` | boolean | 否 | default=false | — |
| `compatibility` | string | 否 | default="unknown" | — |
| `compatibility_reason` | string / null | 否 | — | — |
| `service` | string | 否 | default="magicclass" | — |
| `version` | string | 否 | default="" | — |
| `version_source` | string | 否 | default="unknown" | — |
| `version_out_of_range` | boolean | 否 | default=false | — |
| `capabilities` | map<string, boolean> | 否 | additionalProperties={"type": "boolean"} | — |
| `unavailable_capabilities` | array<string> | 否 | — | — |
| `unavailable` | boolean | 否 | default=false | — |
| `embed_origin` | string / null | 否 | — | — |
| `browser_embed_available` | boolean | 否 | default=false | — |
| `browser_embed_reason` | string / null | 否 | — | — |
| `external_3d_available` | boolean | 否 | default=true | — |
| `poll_interval_ms` | integer | 否 | default=5000 | — |
| `poll_max_seconds` | integer | 否 | default=1800 | — |
| `checked_at` | string | 否 | default="" | — |
| `reason` | string / null | 否 | — | 原因 |

异常：公共鉴权 / 校验错误及依赖服务错误，见 [接入约定](integration.md#errors)。

### `GET /api/v1/courses/{course_id}/interactive-classroom/plan`

用途：生成**之前**给学生看的信息：课程、可选资料、推荐形态与理由。

鉴权：Bearer access token；已登录用户（另有资源归属校验）。

实现：[backend/app/api/routes/magicclass_classroom.py](../../backend/app/api/routes/magicclass_classroom.py)，`get_plan`。

Web 封装：`getInteractiveClassroomPlan`（[webreact/src/data/api.js](../../webreact/src/data/api.js)）

生成**之前**给学生看的信息：课程、可选资料、推荐形态与理由。

这个接口不产生任何外部任务、不产生费用；学生确认后才调用 generate。

参数：

| 位置 | 名称 | 类型 | OpenAPI 必填 | 默认值 / 约束 | 说明 |
| --- | --- | --- | --- | --- | --- |
| path | `course_id` | string | 是 | — | — |
| query | `mode` | string | 否 | default="adaptive" | 生成意图 |

请求体：无。

响应：

| HTTP | Content-Type | 结构 |
| --- | --- | --- |
| 200 | application/json | [MagicClassPlanOut](schemas.md#schema-magicclassplanout) |
| 422 | application/json | 运行时为 [统一错误结构](integration.md#errors)（默认 OpenAPI 的 HTTPValidationError 不反映全局处理器） |

200 响应顶层字段：

| 字段 | 类型 | 必须出现 | 默认值 / 约束 | 说明 |
| --- | --- | --- | --- | --- |
| `course_id` | string | 是 | — | 关联课程标识 |
| `course_name` | string | 是 | — | — |
| `mode` | string | 是 | — | — |
| `mode_label` | string | 是 | — | — |
| `requested_mode` | string | 是 | — | — |
| `adaptive_reason` | string / null | 否 | — | — |
| `intent_note` | string | 否 | default="内容形态只是生成意图，最终包含哪些形式由生成器根据课程内容决定。" | — |
| `materials` | array<[MagicClassMaterialOut](schemas.md#schema-magicclassmaterialout)> | 否 | — | — |
| `selected_material_ids` | array<string> | 否 | — | — |
| `context_sources` | map<string, string> | 否 | additionalProperties={"type": "string"} | — |
| `context_updated_at` | map<string, string> | 否 | additionalProperties={"type": "string"} | — |
| `context_truncated` | boolean | 否 | default=false | — |
| `context_warnings` | array<string> | 否 | — | — |
| `capabilities` | map<string, boolean> | 否 | additionalProperties={"type": "boolean"} | — |
| `external_3d_available` | boolean | 否 | default=true | — |
| `can_generate` | boolean | 否 | default=false | — |
| `reason` | string / null | 否 | — | 原因 |

异常：公共鉴权 / 校验错误及依赖服务错误，见 [接入约定](integration.md#errors)。

### `POST /api/v1/courses/{course_id}/interactive-classroom/generate`

用途：生成课堂。

鉴权：Bearer access token；已登录用户（另有资源归属校验）。

实现：[backend/app/api/routes/magicclass_classroom.py](../../backend/app/api/routes/magicclass_classroom.py)，`generate_classroom`。

Web 封装：`generateInteractiveClassroom`（[webreact/src/data/api.js](../../webreact/src/data/api.js)）

参数：

| 位置 | 名称 | 类型 | OpenAPI 必填 | 默认值 / 约束 | 说明 |
| --- | --- | --- | --- | --- | --- |
| path | `course_id` | string | 是 | — | — |

请求体：`application/json`，必填；[MagicClassGenerateRequest](schemas.md#schema-magicclassgeneraterequest)。

| 字段 | 类型 | 必须出现 | 默认值 / 约束 | 说明 |
| --- | --- | --- | --- | --- |
| `mode` | string | 否 | default="adaptive" | 生成意图：adaptive/explain/quiz/simulation/visualization/mindmap/coding/pbl/review |
| `learning_objective` | string / null | 否 | string约束: maxLength=500 | 学生明确选择的学习目标(可选) |
| `current_difficulty` | string / null | 否 | string约束: maxLength=500 | 学生当前卡在哪里(可选) |
| `desired_duration_minutes` | integer / null | 否 | integer约束: minimum=5.0; maximum=180.0 | 期望学习时长(分钟，可选) |
| `difficulty_level` | string / null | 否 | — | 难度：beginner/standard/advanced(可选) |
| `wants_more_practice` | boolean | 否 | default=false | 是否需要更多练习 |
| `selected_material_ids` | array<string> | 否 | maxItems=20 | 希望使用的课程资料 ID 列表 |

请求结构示例（占位符需替换；业务约束见字段字典与流程）：

```json
{}
```

响应：

| HTTP | Content-Type | 结构 |
| --- | --- | --- |
| 202 | application/json | [MagicClassGenerateOut](schemas.md#schema-magicclassgenerateout) |
| 422 | application/json | 运行时为 [统一错误结构](integration.md#errors)（默认 OpenAPI 的 HTTPValidationError 不反映全局处理器） |

202 响应顶层字段：

| 字段 | 类型 | 必须出现 | 默认值 / 约束 | 说明 |
| --- | --- | --- | --- | --- |
| `accepted` | boolean | 否 | default=true | — |
| `session` | [MagicClassSessionOut](schemas.md#schema-magicclasssessionout) | 是 | — | — |
| `poll_interval_ms` | integer | 否 | default=5000 | — |
| `mode` | string | 是 | — | — |
| `requested_mode` | string / null | 否 | — | — |
| `adaptive_reason` | string / null | 否 | — | — |
| `materials` | array<[MagicClassMaterialOut](schemas.md#schema-magicclassmaterialout)> | 否 | — | — |
| `request_source` | string / null | 否 | — | — |
| `request_source_note` | string / null | 否 | — | — |
| `materials_unresolved` | array<string> | 否 | — | — |
| `materials_warning` | string / null | 否 | — | — |

异常：公共鉴权 / 校验错误及依赖服务错误，见 [接入约定](integration.md#errors)。

### `GET /api/v1/courses/{course_id}/interactive-classroom/jobs/{session_id}`

用途：读取进度。

鉴权：Bearer access token；已登录用户（另有资源归属校验）。

实现：[backend/app/api/routes/magicclass_classroom.py](../../backend/app/api/routes/magicclass_classroom.py)，`get_progress`。

Web 封装：`getInteractiveClassroomJob`（[webreact/src/data/api.js](../../webreact/src/data/api.js)）

参数：

| 位置 | 名称 | 类型 | OpenAPI 必填 | 默认值 / 约束 | 说明 |
| --- | --- | --- | --- | --- | --- |
| path | `course_id` | string | 是 | — | — |
| path | `session_id` | string | 是 | — | — |

请求体：无。

响应：

| HTTP | Content-Type | 结构 |
| --- | --- | --- |
| 200 | application/json | [MagicClassSessionOut](schemas.md#schema-magicclasssessionout) |
| 422 | application/json | 运行时为 [统一错误结构](integration.md#errors)（默认 OpenAPI 的 HTTPValidationError 不反映全局处理器） |

200 响应顶层字段：

| 字段 | 类型 | 必须出现 | 默认值 / 约束 | 说明 |
| --- | --- | --- | --- | --- |
| `session_id` | string | 是 | — | — |
| `course_id` | string | 是 | — | 关联课程标识 |
| `mode` | string | 是 | — | — |
| `requested_mode` | string / null | 否 | — | — |
| `adaptive_reason` | string / null | 否 | — | — |
| `job_id` | string / null | 否 | — | 任务标识 |
| `status` | string | 是 | — | 业务状态，合法取值和操作前置条件见枚举及流程 |
| `step` | string | 是 | — | — |
| `progress` | integer | 否 | default=0 | 进度；对象或数值范围按字段类型 |
| `message` | string | 否 | default="" | — |
| `error` | string / null | 否 | — | — |
| `classroom_id` | string / null | 否 | — | — |
| `url` | string / null | 否 | — | — |
| `url_unavailable_reason` | string / null | 否 | — | — |
| `scenes_count` | integer / null | 否 | — | — |
| `terminal` | boolean | 否 | default=false | — |
| `retryable` | boolean | 否 | default=false | — |
| `partial` | boolean | 否 | default=false | — |
| `error_code` | string / null | 否 | — | 失败码，可空 |
| `created_at` | string | 否 | default="" | 创建时间 |
| `updated_at` | string | 否 | default="" | 最近更新时间 |

路由及同模块辅助函数显式抛出的业务错误（鉴权、服务内部和依赖还可能产生公共错误）：

| HTTP / 分支 | code / 异常 | 原因或 message 表达式 |
| --- | --- | --- |
| 404 | NOT_FOUND | '课堂生成任务不存在' |

### `GET /api/v1/courses/{course_id}/interactive-classroom/{session_id}/composition`

用途：回读这节课**真实**包含的内容（幻灯片/测验/交互/项目式学习 + widget 分布）。

鉴权：Bearer access token；已登录用户（另有资源归属校验）。

实现：[backend/app/api/routes/magicclass_classroom.py](../../backend/app/api/routes/magicclass_classroom.py)，`get_composition`。

Web 封装：`getInteractiveClassroomComposition`（[webreact/src/data/api.js](../../webreact/src/data/api.js)）

回读这节课**真实**包含的内容（幻灯片/测验/交互/项目式学习 + widget 分布）。

只读、按需调用（不在历史列表里批量拉取上游）。请求 mode 只是意图，
这里返回的才是实际产出，UI 必须用这份数据向学生说明"已生成内容包含……"。

参数：

| 位置 | 名称 | 类型 | OpenAPI 必填 | 默认值 / 约束 | 说明 |
| --- | --- | --- | --- | --- | --- |
| path | `course_id` | string | 是 | — | — |
| path | `session_id` | string | 是 | — | — |

请求体：无。

响应：

| HTTP | Content-Type | 结构 |
| --- | --- | --- |
| 200 | application/json | [MagicClassCompositionOut](schemas.md#schema-magicclasscompositionout) |
| 422 | application/json | 运行时为 [统一错误结构](integration.md#errors)（默认 OpenAPI 的 HTTPValidationError 不反映全局处理器） |

200 响应顶层字段：

| 字段 | 类型 | 必须出现 | 默认值 / 约束 | 说明 |
| --- | --- | --- | --- | --- |
| `classroom_id` | string | 是 | — | — |
| `scene_total` | integer | 否 | default=0 | — |
| `scenes` | array<[MagicClassSceneCountOut](schemas.md#schema-magicclassscenecountout)> | 否 | — | — |
| `widget_types` | array<[MagicClassWidgetCountOut](schemas.md#schema-magicclasswidgetcountout)> | 否 | — | — |
| `has_whiteboard` | boolean | 否 | default=false | — |
| `has_tts` | boolean | 否 | default=false | — |
| `has_multi_agent` | boolean | 否 | default=false | — |
| `has_unknown_scene_type` | boolean | 否 | default=false | — |
| `has_unknown_widget_type` | boolean | 否 | default=false | — |
| `requires_external_3d` | boolean | 否 | default=false | — |
| `external_3d_available` | boolean | 否 | default=true | — |
| `degraded` | boolean | 否 | default=false | — |
| `read_at` | string | 否 | default="" | — |
| `error` | string / null | 否 | — | — |

路由及同模块辅助函数显式抛出的业务错误（鉴权、服务内部和依赖还可能产生公共错误）：

| HTTP / 分支 | code / 异常 | 原因或 message 表达式 |
| --- | --- | --- |
| 404 | NOT_FOUND | '课堂生成任务不存在' |

### `GET /api/v1/courses/{course_id}/interactive-classroom`

用途：列出课堂。

鉴权：Bearer access token；已登录用户（另有资源归属校验）。

实现：[backend/app/api/routes/magicclass_classroom.py](../../backend/app/api/routes/magicclass_classroom.py)，`list_classrooms`。

Web 封装：`listInteractiveClassrooms`（[webreact/src/data/api.js](../../webreact/src/data/api.js)）

参数：

| 位置 | 名称 | 类型 | OpenAPI 必填 | 默认值 / 约束 | 说明 |
| --- | --- | --- | --- | --- | --- |
| path | `course_id` | string | 是 | — | — |

请求体：无。

响应：

| HTTP | Content-Type | 结构 |
| --- | --- | --- |
| 200 | application/json | [MagicClassClassroomsOut](schemas.md#schema-magicclassclassroomsout) |
| 422 | application/json | 运行时为 [统一错误结构](integration.md#errors)（默认 OpenAPI 的 HTTPValidationError 不反映全局处理器） |

200 响应顶层字段：

| 字段 | 类型 | 必须出现 | 默认值 / 约束 | 说明 |
| --- | --- | --- | --- | --- |
| `enabled` | boolean | 是 | — | 是否启用 |
| `items` | array<[MagicClassClassroomOut](schemas.md#schema-magicclassclassroomout)> | 否 | — | 列表条目 |

异常：公共鉴权 / 校验错误及依赖服务错误，见 [接入约定](integration.md#errors)。

### `POST /api/v1/courses/{course_id}/interactive-classroom/{session_id}/retry`

用途：重新生成一节课堂。

鉴权：Bearer access token；已登录用户（另有资源归属校验）。

实现：[backend/app/api/routes/magicclass_classroom.py](../../backend/app/api/routes/magicclass_classroom.py)，`retry_session`。

Web 封装：`retryInteractiveClassroom`（[webreact/src/data/api.js](../../webreact/src/data/api.js)）

重新生成一节课堂。

magic class **没有**原生 retry：这里始终是"以原任务的学生输入重新提交一个新任务"。

- 个性化以原任务的 `request_snapshot` 为**权威**，绝不因为客户端没传就丢掉；
- 旧任务没有快照时，接受经过校验的请求体；
- 两者都没有时走明确记录、有测试覆盖的兼容降级（只沿用原形态）；
- 课程权限、资料授权、用户身份一律重新校验；
- 绝不篡改旧 session。

参数：

| 位置 | 名称 | 类型 | OpenAPI 必填 | 默认值 / 约束 | 说明 |
| --- | --- | --- | --- | --- | --- |
| path | `course_id` | string | 是 | — | — |
| path | `session_id` | string | 是 | — | — |

请求体：`application/json`，可省略；[MagicClassGenerateRequest](schemas.md#schema-magicclassgeneraterequest) / null。


请求结构示例（占位符需替换；业务约束见字段字典与流程）：

```json
{}
```

响应：

| HTTP | Content-Type | 结构 |
| --- | --- | --- |
| 202 | application/json | [MagicClassGenerateOut](schemas.md#schema-magicclassgenerateout) |
| 422 | application/json | 运行时为 [统一错误结构](integration.md#errors)（默认 OpenAPI 的 HTTPValidationError 不反映全局处理器） |

202 响应顶层字段：

| 字段 | 类型 | 必须出现 | 默认值 / 约束 | 说明 |
| --- | --- | --- | --- | --- |
| `accepted` | boolean | 否 | default=true | — |
| `session` | [MagicClassSessionOut](schemas.md#schema-magicclasssessionout) | 是 | — | — |
| `poll_interval_ms` | integer | 否 | default=5000 | — |
| `mode` | string | 是 | — | — |
| `requested_mode` | string / null | 否 | — | — |
| `adaptive_reason` | string / null | 否 | — | — |
| `materials` | array<[MagicClassMaterialOut](schemas.md#schema-magicclassmaterialout)> | 否 | — | — |
| `request_source` | string / null | 否 | — | — |
| `request_source_note` | string / null | 否 | — | — |
| `materials_unresolved` | array<string> | 否 | — | — |
| `materials_warning` | string / null | 否 | — | — |

路由及同模块辅助函数显式抛出的业务错误（鉴权、服务内部和依赖还可能产生公共错误）：

| HTTP / 分支 | code / 异常 | 原因或 message 表达式 |
| --- | --- | --- |
| 404 | NOT_FOUND | '课堂生成任务不存在' |

### `GET /api/v1/magicclass/fusion/status`

用途：受管课堂服务状态。

鉴权：Bearer access token；已登录用户（另有资源归属校验）。

实现：[backend/app/api/routes/magicclass_fusion.py](../../backend/app/api/routes/magicclass_fusion.py)，`fusion_status`。

Web 封装：`getMagicClassFusionStatus`（[webreact/src/data/api.js](../../webreact/src/data/api.js)）

参数：无 path / query / header 参数；Bearer 头按鉴权说明提供。

请求体：无。

响应：

| HTTP | Content-Type | 结构 |
| --- | --- | --- |
| 200 | application/json | [FusionStatus](schemas.md#schema-fusionstatus) |

200 响应顶层字段：

| 字段 | 类型 | 必须出现 | 默认值 / 约束 | 说明 |
| --- | --- | --- | --- | --- |
| `enabled` | boolean | 是 | — | 是否启用 |
| `available` | boolean | 是 | — | 当前能力是否可用 |
| `state` | [FusionState](schemas.md#schema-fusionstate) | 是 | — | — |
| `capabilities` | array<string> | 否 | — | 受管生成就绪且显式开启综合课堂时包含 `adaptive-generation` |
| `reason` | string | 是 | — | 原因 |

异常：公共鉴权 / 校验错误及依赖服务错误，见 [接入约定](integration.md#errors)。

### `GET /api/v1/magicclass/fusion/recent`

用途：当前用户**所有可见课程**的最近学习内容（一次请求替代按课程轮询）。

鉴权：Bearer access token；已登录用户（另有资源归属校验）。

实现：[backend/app/api/routes/magicclass_fusion.py](../../backend/app/api/routes/magicclass_fusion.py)，`fusion_recent`。

Web 封装：`getMagicClassRecent`（[webreact/src/data/api.js](../../webreact/src/data/api.js)）

当前用户**所有可见课程**的最近学习内容（一次请求替代按课程轮询）。

课程可见性走与课程详情/互动课堂完全相同的策略（`can_view_course`），
因此这里不会出现别的用户的记录，也不会出现该用户已失去访问权的课程。

参数：

| 位置 | 名称 | 类型 | OpenAPI 必填 | 默认值 / 约束 | 说明 |
| --- | --- | --- | --- | --- | --- |
| query | `limit` | integer | 否 | default=20; minimum=1; maximum=50 | — |

请求体：无。

响应：

| HTTP | Content-Type | 结构 |
| --- | --- | --- |
| 200 | application/json | [FusionRecentOut](schemas.md#schema-fusionrecentout) |
| 422 | application/json | 运行时为 [统一错误结构](integration.md#errors)（默认 OpenAPI 的 HTTPValidationError 不反映全局处理器） |

200 响应顶层字段：

| 字段 | 类型 | 必须出现 | 默认值 / 约束 | 说明 |
| --- | --- | --- | --- | --- |
| `items` | array<[FusionRecentItem](schemas.md#schema-fusionrecentitem)> | 否 | — | 列表条目 |
| `limit` | integer | 是 | — | 本次读取上限 |
| `has_more` | boolean | 否 | default=false | 是否还有下一页 |

异常：公共鉴权 / 校验错误及依赖服务错误，见 [接入约定](integration.md#errors)。

### `GET /api/v1/courses/{course_id}/workspaces`

用途：列出工作台。

鉴权：Bearer access token；已登录用户（另有资源归属校验）。

实现：[backend/app/api/routes/magicclass_workspaces.py](../../backend/app/api/routes/magicclass_workspaces.py)，`list_workspaces`。

Web 封装：`listMagicClassWorkspaces`（[webreact/src/data/api.js](../../webreact/src/data/api.js)）

参数：

| 位置 | 名称 | 类型 | OpenAPI 必填 | 默认值 / 约束 | 说明 |
| --- | --- | --- | --- | --- | --- |
| path | `course_id` | string | 是 | — | — |
| query | `limit` | integer | 否 | default=20; minimum=1; maximum=50 | — |
| query | `cursor` | string / null | 否 | string约束: maxLength=512 | — |

请求体：无。

响应：

| HTTP | Content-Type | 结构 |
| --- | --- | --- |
| 200 | application/json | [WorkspaceListOut](schemas.md#schema-workspacelistout) |
| 422 | application/json | 运行时为 [统一错误结构](integration.md#errors)（默认 OpenAPI 的 HTTPValidationError 不反映全局处理器） |

200 响应顶层字段：

| 字段 | 类型 | 必须出现 | 默认值 / 约束 | 说明 |
| --- | --- | --- | --- | --- |
| `items` | array<[WorkspaceOut](schemas.md#schema-workspaceout)> | 否 | — | 列表条目 |
| `next_cursor` | string / null | 否 | — | 下一页游标，为空表示没有后续页 |

路由及同模块辅助函数显式抛出的业务错误（鉴权、服务内部和依赖还可能产生公共错误）：

| HTTP / 分支 | code / 异常 | 原因或 message 表达式 |
| --- | --- | --- |
| 503 | MAGICCLASS_FUSION_UNAVAILABLE | '受管 magic class 服务未启用' |

### `POST /api/v1/courses/{course_id}/workspaces`

用途：创建工作台。

鉴权：Bearer access token；已登录用户（另有资源归属校验）。

实现：[backend/app/api/routes/magicclass_workspaces.py](../../backend/app/api/routes/magicclass_workspaces.py)，`create_workspace`。

Web 封装：`createMagicClassWorkspace`（[webreact/src/data/api.js](../../webreact/src/data/api.js)）

参数：

| 位置 | 名称 | 类型 | OpenAPI 必填 | 默认值 / 约束 | 说明 |
| --- | --- | --- | --- | --- | --- |
| path | `course_id` | string | 是 | — | — |
| header | `Idempotency-Key` | string / null | 否 | — | — |

请求体：`application/json`，必填；[WorkspaceCreateIn](schemas.md#schema-workspacecreatein)。

| 字段 | 类型 | 必须出现 | 默认值 / 约束 | 说明 |
| --- | --- | --- | --- | --- |
| `name` | string | 是 | minLength=1; maxLength=120 | 名称 |
| `description` | string | 否 | default=""; maxLength=4000 | 说明 |
| `folder_id` | string / null | 否 | string约束: minLength=1; maxLength=120 | — |

请求结构示例（占位符需替换；业务约束见字段字典与流程）：

```json
{
  "name": "<name>"
}
```

响应：

| HTTP | Content-Type | 结构 |
| --- | --- | --- |
| 201 | application/json | [WorkspaceOut](schemas.md#schema-workspaceout) |
| 422 | application/json | 运行时为 [统一错误结构](integration.md#errors)（默认 OpenAPI 的 HTTPValidationError 不反映全局处理器） |

201 响应顶层字段：

| 字段 | 类型 | 必须出现 | 默认值 / 约束 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | string | 是 | — | 当前资源标识 |
| `course_id` | string | 是 | — | 关联课程标识 |
| `name` | string | 是 | — | 名称 |
| `description` | string | 否 | default="" | 说明 |
| `folder_id` | string / null | 否 | — | — |
| `revision` | integer | 是 | — | 当前版本号，条件写入回传 If-Match |
| `created_at` | string | 否 | default="" | 创建时间 |
| `updated_at` | string | 否 | default="" | 最近更新时间 |

路由及同模块辅助函数显式抛出的业务错误（鉴权、服务内部和依赖还可能产生公共错误）：

| HTTP / 分支 | code / 异常 | 原因或 message 表达式 |
| --- | --- | --- |
| 503 | MAGICCLASS_FUSION_UNAVAILABLE | '受管 magic class 服务未启用' |
| 400 | MAGICCLASS_INVALID_REQUEST | '创建请求必须携带 Idempotency-Key' |
| 400 | MAGICCLASS_INVALID_REQUEST | 'Idempotency-Key 过长' |

### `GET /api/v1/courses/{course_id}/workspaces/{workspace_id}`

用途：读取工作台。

鉴权：Bearer access token；已登录用户（另有资源归属校验）。

实现：[backend/app/api/routes/magicclass_workspaces.py](../../backend/app/api/routes/magicclass_workspaces.py)，`get_workspace`。

Web 封装：`getMagicClassWorkspace`（[webreact/src/data/api.js](../../webreact/src/data/api.js)）

参数：

| 位置 | 名称 | 类型 | OpenAPI 必填 | 默认值 / 约束 | 说明 |
| --- | --- | --- | --- | --- | --- |
| path | `course_id` | string | 是 | — | — |
| path | `workspace_id` | string | 是 | — | — |

请求体：无。

响应：

| HTTP | Content-Type | 结构 |
| --- | --- | --- |
| 200 | application/json | [WorkspaceOut](schemas.md#schema-workspaceout) |
| 422 | application/json | 运行时为 [统一错误结构](integration.md#errors)（默认 OpenAPI 的 HTTPValidationError 不反映全局处理器） |

200 响应顶层字段：

| 字段 | 类型 | 必须出现 | 默认值 / 约束 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | string | 是 | — | 当前资源标识 |
| `course_id` | string | 是 | — | 关联课程标识 |
| `name` | string | 是 | — | 名称 |
| `description` | string | 否 | default="" | 说明 |
| `folder_id` | string / null | 否 | — | — |
| `revision` | integer | 是 | — | 当前版本号，条件写入回传 If-Match |
| `created_at` | string | 否 | default="" | 创建时间 |
| `updated_at` | string | 否 | default="" | 最近更新时间 |

路由及同模块辅助函数显式抛出的业务错误（鉴权、服务内部和依赖还可能产生公共错误）：

| HTTP / 分支 | code / 异常 | 原因或 message 表达式 |
| --- | --- | --- |
| 503 | MAGICCLASS_FUSION_UNAVAILABLE | '受管 magic class 服务未启用' |

### `PATCH /api/v1/courses/{course_id}/workspaces/{workspace_id}`

用途：更新工作台。

鉴权：Bearer access token；已登录用户（另有资源归属校验）。

实现：[backend/app/api/routes/magicclass_workspaces.py](../../backend/app/api/routes/magicclass_workspaces.py)，`update_workspace`。

Web 封装：`updateMagicClassWorkspace`（[webreact/src/data/api.js](../../webreact/src/data/api.js)）

参数：

| 位置 | 名称 | 类型 | OpenAPI 必填 | 默认值 / 约束 | 说明 |
| --- | --- | --- | --- | --- | --- |
| path | `course_id` | string | 是 | — | — |
| path | `workspace_id` | string | 是 | — | — |
| header | `If-Match` | string / null | 否 | — | — |

请求体：`application/json`，必填；[WorkspaceUpdateIn](schemas.md#schema-workspaceupdatein)。

| 字段 | 类型 | 必须出现 | 默认值 / 约束 | 说明 |
| --- | --- | --- | --- | --- |
| `name` | string / null | 否 | string约束: minLength=1; maxLength=120 | 名称 |
| `description` | string / null | 否 | string约束: maxLength=4000 | 说明 |
| `folder_id` | string / null | 否 | string约束: minLength=1; maxLength=120 | — |

请求结构示例（占位符需替换；业务约束见字段字典与流程）：

```json
{}
```

响应：

| HTTP | Content-Type | 结构 |
| --- | --- | --- |
| 200 | application/json | [WorkspaceOut](schemas.md#schema-workspaceout) |
| 422 | application/json | 运行时为 [统一错误结构](integration.md#errors)（默认 OpenAPI 的 HTTPValidationError 不反映全局处理器） |

200 响应顶层字段：

| 字段 | 类型 | 必须出现 | 默认值 / 约束 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | string | 是 | — | 当前资源标识 |
| `course_id` | string | 是 | — | 关联课程标识 |
| `name` | string | 是 | — | 名称 |
| `description` | string | 否 | default="" | 说明 |
| `folder_id` | string / null | 否 | — | — |
| `revision` | integer | 是 | — | 当前版本号，条件写入回传 If-Match |
| `created_at` | string | 否 | default="" | 创建时间 |
| `updated_at` | string | 否 | default="" | 最近更新时间 |

路由及同模块辅助函数显式抛出的业务错误（鉴权、服务内部和依赖还可能产生公共错误）：

| HTTP / 分支 | code / 异常 | 原因或 message 表达式 |
| --- | --- | --- |
| 400 | MAGICCLASS_INVALID_REQUEST | '没有需要更新的字段' |
| 503 | MAGICCLASS_FUSION_UNAVAILABLE | '受管 magic class 服务未启用' |
| 400 | MAGICCLASS_INVALID_REQUEST | '写入请求必须携带 If-Match（当前 revision）' |
| 400 | MAGICCLASS_INVALID_REQUEST | 'If-Match 不接受 *，请传回你读到的 revision' |
| 400 | MAGICCLASS_INVALID_REQUEST | 'If-Match 必须是正整数 revision' |

### `DELETE /api/v1/courses/{course_id}/workspaces/{workspace_id}`

用途：删除工作台。

鉴权：Bearer access token；已登录用户（另有资源归属校验）。

实现：[backend/app/api/routes/magicclass_workspaces.py](../../backend/app/api/routes/magicclass_workspaces.py)，`delete_workspace`。

Web 封装：`deleteMagicClassWorkspace`（[webreact/src/data/api.js](../../webreact/src/data/api.js)）

参数：

| 位置 | 名称 | 类型 | OpenAPI 必填 | 默认值 / 约束 | 说明 |
| --- | --- | --- | --- | --- | --- |
| path | `course_id` | string | 是 | — | — |
| path | `workspace_id` | string | 是 | — | — |
| header | `If-Match` | string / null | 否 | — | — |

请求体：无。

响应：

| HTTP | Content-Type | 结构 |
| --- | --- | --- |
| 200 | application/json | 动态响应；见下方补充与 response-contracts.md |
| 422 | application/json | 运行时为 [统一错误结构](integration.md#errors)（默认 OpenAPI 的 HTTPValidationError 不反映全局处理器） |

路由及同模块辅助函数显式抛出的业务错误（鉴权、服务内部和依赖还可能产生公共错误）：

| HTTP / 分支 | code / 异常 | 原因或 message 表达式 |
| --- | --- | --- |
| 503 | MAGICCLASS_FUSION_UNAVAILABLE | '受管 magic class 服务未启用' |
| 400 | MAGICCLASS_INVALID_REQUEST | '写入请求必须携带 If-Match（当前 revision）' |
| 400 | MAGICCLASS_INVALID_REQUEST | 'If-Match 不接受 *，请传回你读到的 revision' |
| 400 | MAGICCLASS_INVALID_REQUEST | 'If-Match 必须是正整数 revision' |

### `GET /api/v1/courses/{course_id}/workspaces/{workspace_id}/stages`

用途：列出舞台。

鉴权：Bearer access token；已登录用户（另有资源归属校验）。

实现：[backend/app/api/routes/magicclass_workspaces.py](../../backend/app/api/routes/magicclass_workspaces.py)，`list_stages`。

Web 封装：`listMagicClassStages`（[webreact/src/data/api.js](../../webreact/src/data/api.js)）

参数：

| 位置 | 名称 | 类型 | OpenAPI 必填 | 默认值 / 约束 | 说明 |
| --- | --- | --- | --- | --- | --- |
| path | `course_id` | string | 是 | — | — |
| path | `workspace_id` | string | 是 | — | — |
| query | `limit` | integer | 否 | default=20; minimum=1; maximum=50 | — |
| query | `cursor` | string / null | 否 | string约束: maxLength=512 | — |

请求体：无。

响应：

| HTTP | Content-Type | 结构 |
| --- | --- | --- |
| 200 | application/json | [StageListOut](schemas.md#schema-stagelistout) |
| 422 | application/json | 运行时为 [统一错误结构](integration.md#errors)（默认 OpenAPI 的 HTTPValidationError 不反映全局处理器） |

200 响应顶层字段：

| 字段 | 类型 | 必须出现 | 默认值 / 约束 | 说明 |
| --- | --- | --- | --- | --- |
| `items` | array<[StageSummaryOut](schemas.md#schema-stagesummaryout)> | 否 | — | 列表条目 |
| `next_cursor` | string / null | 否 | — | 下一页游标，为空表示没有后续页 |

路由及同模块辅助函数显式抛出的业务错误（鉴权、服务内部和依赖还可能产生公共错误）：

| HTTP / 分支 | code / 异常 | 原因或 message 表达式 |
| --- | --- | --- |
| 503 | MAGICCLASS_FUSION_UNAVAILABLE | '受管 magic class 服务未启用' |

### `POST /api/v1/courses/{course_id}/workspaces/{workspace_id}/stages`

用途：创建舞台。

鉴权：Bearer access token；已登录用户（另有资源归属校验）。

实现：[backend/app/api/routes/magicclass_workspaces.py](../../backend/app/api/routes/magicclass_workspaces.py)，`create_stage`。

Web 封装：`createMagicClassStage`（[webreact/src/data/api.js](../../webreact/src/data/api.js)）

参数：

| 位置 | 名称 | 类型 | OpenAPI 必填 | 默认值 / 约束 | 说明 |
| --- | --- | --- | --- | --- | --- |
| path | `course_id` | string | 是 | — | — |
| path | `workspace_id` | string | 是 | — | — |
| header | `Idempotency-Key` | string / null | 否 | — | — |

请求体：`application/json`，必填；[StageCreateIn](schemas.md#schema-stagecreatein)。

| 字段 | 类型 | 必须出现 | 默认值 / 约束 | 说明 |
| --- | --- | --- | --- | --- |
| `title` | string | 是 | minLength=1; maxLength=200 | 标题 |
| `document` | object / null | 否 | — | — |

请求结构示例（占位符需替换；业务约束见字段字典与流程）：

```json
{
  "title": "<title>"
}
```

响应：

| HTTP | Content-Type | 结构 |
| --- | --- | --- |
| 201 | application/json | [StageOut](schemas.md#schema-stageout) |
| 422 | application/json | 运行时为 [统一错误结构](integration.md#errors)（默认 OpenAPI 的 HTTPValidationError 不反映全局处理器） |

201 响应顶层字段：

| 字段 | 类型 | 必须出现 | 默认值 / 约束 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | string | 是 | — | 当前资源标识 |
| `workspace_id` | string | 是 | — | 工作台标识 |
| `course_id` | string | 是 | — | 关联课程标识 |
| `title` | string | 是 | — | 标题 |
| `revision` | integer | 是 | — | 当前版本号，条件写入回传 If-Match |
| `dsl_version` | string | 否 | default="" | — |
| `created_at` | string | 否 | default="" | 创建时间 |
| `updated_at` | string | 否 | default="" | 最近更新时间 |
| `document` | object | 否 | — | — |

路由及同模块辅助函数显式抛出的业务错误（鉴权、服务内部和依赖还可能产生公共错误）：

| HTTP / 分支 | code / 异常 | 原因或 message 表达式 |
| --- | --- | --- |
| 503 | MAGICCLASS_FUSION_UNAVAILABLE | '受管 magic class 服务未启用' |
| 400 | MAGICCLASS_INVALID_REQUEST | '创建请求必须携带 Idempotency-Key' |
| 400 | MAGICCLASS_INVALID_REQUEST | 'Idempotency-Key 过长' |

### `GET /api/v1/courses/{course_id}/workspaces/{workspace_id}/stages/{stage_id}`

用途：读取舞台。

鉴权：Bearer access token；已登录用户（另有资源归属校验）。

实现：[backend/app/api/routes/magicclass_workspaces.py](../../backend/app/api/routes/magicclass_workspaces.py)，`get_stage`。

Web 封装：`getMagicClassStage`（[webreact/src/data/api.js](../../webreact/src/data/api.js)）

参数：

| 位置 | 名称 | 类型 | OpenAPI 必填 | 默认值 / 约束 | 说明 |
| --- | --- | --- | --- | --- | --- |
| path | `course_id` | string | 是 | — | — |
| path | `workspace_id` | string | 是 | — | — |
| path | `stage_id` | string | 是 | — | — |

请求体：无。

响应：

| HTTP | Content-Type | 结构 |
| --- | --- | --- |
| 200 | application/json | [StageOut](schemas.md#schema-stageout) |
| 422 | application/json | 运行时为 [统一错误结构](integration.md#errors)（默认 OpenAPI 的 HTTPValidationError 不反映全局处理器） |

200 响应顶层字段：

| 字段 | 类型 | 必须出现 | 默认值 / 约束 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | string | 是 | — | 当前资源标识 |
| `workspace_id` | string | 是 | — | 工作台标识 |
| `course_id` | string | 是 | — | 关联课程标识 |
| `title` | string | 是 | — | 标题 |
| `revision` | integer | 是 | — | 当前版本号，条件写入回传 If-Match |
| `dsl_version` | string | 否 | default="" | — |
| `created_at` | string | 否 | default="" | 创建时间 |
| `updated_at` | string | 否 | default="" | 最近更新时间 |
| `document` | object | 否 | — | — |

路由及同模块辅助函数显式抛出的业务错误（鉴权、服务内部和依赖还可能产生公共错误）：

| HTTP / 分支 | code / 异常 | 原因或 message 表达式 |
| --- | --- | --- |
| 503 | MAGICCLASS_FUSION_UNAVAILABLE | '受管 magic class 服务未启用' |

### `PUT /api/v1/courses/{course_id}/workspaces/{workspace_id}/stages/{stage_id}`

用途：替换舞台。

鉴权：Bearer access token；已登录用户（另有资源归属校验）。

实现：[backend/app/api/routes/magicclass_workspaces.py](../../backend/app/api/routes/magicclass_workspaces.py)，`replace_stage`。

Web 封装：`replaceMagicClassStage`（[webreact/src/data/api.js](../../webreact/src/data/api.js)）

参数：

| 位置 | 名称 | 类型 | OpenAPI 必填 | 默认值 / 约束 | 说明 |
| --- | --- | --- | --- | --- | --- |
| path | `course_id` | string | 是 | — | — |
| path | `workspace_id` | string | 是 | — | — |
| path | `stage_id` | string | 是 | — | — |
| header | `If-Match` | string / null | 否 | — | — |

请求体：`application/json`，必填；[StageReplaceIn](schemas.md#schema-stagereplacein)。

| 字段 | 类型 | 必须出现 | 默认值 / 约束 | 说明 |
| --- | --- | --- | --- | --- |
| `document` | object | 是 | — | — |
| `title` | string / null | 否 | string约束: minLength=1; maxLength=200 | 标题 |

请求结构示例（占位符需替换；业务约束见字段字典与流程）：

```json
{
  "document": {}
}
```

响应：

| HTTP | Content-Type | 结构 |
| --- | --- | --- |
| 200 | application/json | [StageOut](schemas.md#schema-stageout) |
| 422 | application/json | 运行时为 [统一错误结构](integration.md#errors)（默认 OpenAPI 的 HTTPValidationError 不反映全局处理器） |

200 响应顶层字段：

| 字段 | 类型 | 必须出现 | 默认值 / 约束 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | string | 是 | — | 当前资源标识 |
| `workspace_id` | string | 是 | — | 工作台标识 |
| `course_id` | string | 是 | — | 关联课程标识 |
| `title` | string | 是 | — | 标题 |
| `revision` | integer | 是 | — | 当前版本号，条件写入回传 If-Match |
| `dsl_version` | string | 否 | default="" | — |
| `created_at` | string | 否 | default="" | 创建时间 |
| `updated_at` | string | 否 | default="" | 最近更新时间 |
| `document` | object | 否 | — | — |

路由及同模块辅助函数显式抛出的业务错误（鉴权、服务内部和依赖还可能产生公共错误）：

| HTTP / 分支 | code / 异常 | 原因或 message 表达式 |
| --- | --- | --- |
| 503 | MAGICCLASS_FUSION_UNAVAILABLE | '受管 magic class 服务未启用' |
| 400 | MAGICCLASS_INVALID_REQUEST | '写入请求必须携带 If-Match（当前 revision）' |
| 400 | MAGICCLASS_INVALID_REQUEST | 'If-Match 不接受 *，请传回你读到的 revision' |
| 400 | MAGICCLASS_INVALID_REQUEST | 'If-Match 必须是正整数 revision' |

### `DELETE /api/v1/courses/{course_id}/workspaces/{workspace_id}/stages/{stage_id}`

用途：删除舞台。

鉴权：Bearer access token；已登录用户（另有资源归属校验）。

实现：[backend/app/api/routes/magicclass_workspaces.py](../../backend/app/api/routes/magicclass_workspaces.py)，`delete_stage`。

Web 封装：当前无封装；按本节后端契约调用。

参数：

| 位置 | 名称 | 类型 | OpenAPI 必填 | 默认值 / 约束 | 说明 |
| --- | --- | --- | --- | --- | --- |
| path | `course_id` | string | 是 | — | — |
| path | `workspace_id` | string | 是 | — | — |
| path | `stage_id` | string | 是 | — | — |
| header | `If-Match` | string / null | 否 | — | — |

请求体：无。

响应：

| HTTP | Content-Type | 结构 |
| --- | --- | --- |
| 200 | application/json | 动态响应；见下方补充与 response-contracts.md |
| 422 | application/json | 运行时为 [统一错误结构](integration.md#errors)（默认 OpenAPI 的 HTTPValidationError 不反映全局处理器） |

路由及同模块辅助函数显式抛出的业务错误（鉴权、服务内部和依赖还可能产生公共错误）：

| HTTP / 分支 | code / 异常 | 原因或 message 表达式 |
| --- | --- | --- |
| 503 | MAGICCLASS_FUSION_UNAVAILABLE | '受管 magic class 服务未启用' |
| 400 | MAGICCLASS_INVALID_REQUEST | '写入请求必须携带 If-Match（当前 revision）' |
| 400 | MAGICCLASS_INVALID_REQUEST | 'If-Match 不接受 *，请传回你读到的 revision' |
| 400 | MAGICCLASS_INVALID_REQUEST | 'If-Match 必须是正整数 revision' |

### `GET /api/v1/courses/{course_id}/folders`

用途：列出文件夹。

鉴权：Bearer access token；已登录用户（另有资源归属校验）。

实现：[backend/app/api/routes/magicclass_discovery.py](../../backend/app/api/routes/magicclass_discovery.py)，`list_folders`。

Web 封装：`listMagicClassFolders`（[webreact/src/data/api.js](../../webreact/src/data/api.js)）

参数：

| 位置 | 名称 | 类型 | OpenAPI 必填 | 默认值 / 约束 | 说明 |
| --- | --- | --- | --- | --- | --- |
| path | `course_id` | string | 是 | — | — |
| query | `limit` | integer | 否 | default=20; minimum=1; maximum=50 | — |
| query | `cursor` | string / null | 否 | string约束: maxLength=512 | — |

请求体：无。

响应：

| HTTP | Content-Type | 结构 |
| --- | --- | --- |
| 200 | application/json | [FolderListOut](schemas.md#schema-folderlistout) |
| 422 | application/json | 运行时为 [统一错误结构](integration.md#errors)（默认 OpenAPI 的 HTTPValidationError 不反映全局处理器） |

200 响应顶层字段：

| 字段 | 类型 | 必须出现 | 默认值 / 约束 | 说明 |
| --- | --- | --- | --- | --- |
| `items` | array<[FolderOut](schemas.md#schema-folderout)> | 否 | — | 列表条目 |
| `next_cursor` | string / null | 否 | — | 下一页游标，为空表示没有后续页 |

路由及同模块辅助函数显式抛出的业务错误（鉴权、服务内部和依赖还可能产生公共错误）：

| HTTP / 分支 | code / 异常 | 原因或 message 表达式 |
| --- | --- | --- |
| 503 | MAGICCLASS_FUSION_UNAVAILABLE | '受管 magic class 服务未启用' |

### `POST /api/v1/courses/{course_id}/folders`

用途：创建文件夹。

鉴权：Bearer access token；已登录用户（另有资源归属校验）。

实现：[backend/app/api/routes/magicclass_discovery.py](../../backend/app/api/routes/magicclass_discovery.py)，`create_folder`。

Web 封装：`createMagicClassFolder`（[webreact/src/data/api.js](../../webreact/src/data/api.js)）

参数：

| 位置 | 名称 | 类型 | OpenAPI 必填 | 默认值 / 约束 | 说明 |
| --- | --- | --- | --- | --- | --- |
| path | `course_id` | string | 是 | — | — |
| header | `Idempotency-Key` | string / null | 否 | — | — |

请求体：`application/json`，必填；[FolderCreateIn](schemas.md#schema-foldercreatein)。

| 字段 | 类型 | 必须出现 | 默认值 / 约束 | 说明 |
| --- | --- | --- | --- | --- |
| `name` | string | 是 | minLength=1; maxLength=120 | 名称 |
| `parent_id` | string / null | 否 | string约束: minLength=1; maxLength=120 | — |

请求结构示例（占位符需替换；业务约束见字段字典与流程）：

```json
{
  "name": "<name>"
}
```

响应：

| HTTP | Content-Type | 结构 |
| --- | --- | --- |
| 201 | application/json | [FolderOut](schemas.md#schema-folderout) |
| 422 | application/json | 运行时为 [统一错误结构](integration.md#errors)（默认 OpenAPI 的 HTTPValidationError 不反映全局处理器） |

201 响应顶层字段：

| 字段 | 类型 | 必须出现 | 默认值 / 约束 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | string | 是 | — | 当前资源标识 |
| `course_id` | string | 是 | — | 关联课程标识 |
| `parent_id` | string / null | 否 | — | — |
| `name` | string | 是 | — | 名称 |
| `revision` | integer | 是 | — | 当前版本号，条件写入回传 If-Match |
| `created_at` | string | 否 | default="" | 创建时间 |
| `updated_at` | string | 否 | default="" | 最近更新时间 |
| `workspace_count` | integer / null | 否 | — | — |

路由及同模块辅助函数显式抛出的业务错误（鉴权、服务内部和依赖还可能产生公共错误）：

| HTTP / 分支 | code / 异常 | 原因或 message 表达式 |
| --- | --- | --- |
| 503 | MAGICCLASS_FUSION_UNAVAILABLE | '受管 magic class 服务未启用' |
| 400 | MAGICCLASS_INVALID_REQUEST | '创建请求必须携带 Idempotency-Key' |
| 400 | MAGICCLASS_INVALID_REQUEST | 'Idempotency-Key 过长' |

### `GET /api/v1/courses/{course_id}/folders/{folder_id}`

用途：读取文件夹。

鉴权：Bearer access token；已登录用户（另有资源归属校验）。

实现：[backend/app/api/routes/magicclass_discovery.py](../../backend/app/api/routes/magicclass_discovery.py)，`get_folder`。

Web 封装：当前无封装；按本节后端契约调用。

参数：

| 位置 | 名称 | 类型 | OpenAPI 必填 | 默认值 / 约束 | 说明 |
| --- | --- | --- | --- | --- | --- |
| path | `course_id` | string | 是 | — | — |
| path | `folder_id` | string | 是 | — | — |

请求体：无。

响应：

| HTTP | Content-Type | 结构 |
| --- | --- | --- |
| 200 | application/json | [FolderOut](schemas.md#schema-folderout) |
| 422 | application/json | 运行时为 [统一错误结构](integration.md#errors)（默认 OpenAPI 的 HTTPValidationError 不反映全局处理器） |

200 响应顶层字段：

| 字段 | 类型 | 必须出现 | 默认值 / 约束 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | string | 是 | — | 当前资源标识 |
| `course_id` | string | 是 | — | 关联课程标识 |
| `parent_id` | string / null | 否 | — | — |
| `name` | string | 是 | — | 名称 |
| `revision` | integer | 是 | — | 当前版本号，条件写入回传 If-Match |
| `created_at` | string | 否 | default="" | 创建时间 |
| `updated_at` | string | 否 | default="" | 最近更新时间 |
| `workspace_count` | integer / null | 否 | — | — |

路由及同模块辅助函数显式抛出的业务错误（鉴权、服务内部和依赖还可能产生公共错误）：

| HTTP / 分支 | code / 异常 | 原因或 message 表达式 |
| --- | --- | --- |
| 503 | MAGICCLASS_FUSION_UNAVAILABLE | '受管 magic class 服务未启用' |

### `PATCH /api/v1/courses/{course_id}/folders/{folder_id}`

用途：更新文件夹。

鉴权：Bearer access token；已登录用户（另有资源归属校验）。

实现：[backend/app/api/routes/magicclass_discovery.py](../../backend/app/api/routes/magicclass_discovery.py)，`update_folder`。

Web 封装：`updateMagicClassFolder`（[webreact/src/data/api.js](../../webreact/src/data/api.js)）

参数：

| 位置 | 名称 | 类型 | OpenAPI 必填 | 默认值 / 约束 | 说明 |
| --- | --- | --- | --- | --- | --- |
| path | `course_id` | string | 是 | — | — |
| path | `folder_id` | string | 是 | — | — |
| header | `If-Match` | string / null | 否 | — | — |

请求体：`application/json`，必填；[FolderUpdateIn](schemas.md#schema-folderupdatein)。

| 字段 | 类型 | 必须出现 | 默认值 / 约束 | 说明 |
| --- | --- | --- | --- | --- |
| `name` | string / null | 否 | string约束: minLength=1; maxLength=120 | 名称 |
| `parent_id` | string / null | 否 | string约束: minLength=1; maxLength=120 | — |

请求结构示例（占位符需替换；业务约束见字段字典与流程）：

```json
{}
```

响应：

| HTTP | Content-Type | 结构 |
| --- | --- | --- |
| 200 | application/json | [FolderOut](schemas.md#schema-folderout) |
| 422 | application/json | 运行时为 [统一错误结构](integration.md#errors)（默认 OpenAPI 的 HTTPValidationError 不反映全局处理器） |

200 响应顶层字段：

| 字段 | 类型 | 必须出现 | 默认值 / 约束 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | string | 是 | — | 当前资源标识 |
| `course_id` | string | 是 | — | 关联课程标识 |
| `parent_id` | string / null | 否 | — | — |
| `name` | string | 是 | — | 名称 |
| `revision` | integer | 是 | — | 当前版本号，条件写入回传 If-Match |
| `created_at` | string | 否 | default="" | 创建时间 |
| `updated_at` | string | 否 | default="" | 最近更新时间 |
| `workspace_count` | integer / null | 否 | — | — |

路由及同模块辅助函数显式抛出的业务错误（鉴权、服务内部和依赖还可能产生公共错误）：

| HTTP / 分支 | code / 异常 | 原因或 message 表达式 |
| --- | --- | --- |
| 400 | MAGICCLASS_INVALID_REQUEST | '没有需要更新的字段' |
| 503 | MAGICCLASS_FUSION_UNAVAILABLE | '受管 magic class 服务未启用' |
| 400 | MAGICCLASS_INVALID_REQUEST | '写入请求必须携带 If-Match（当前 revision）' |
| 400 | MAGICCLASS_INVALID_REQUEST | 'If-Match 不接受 *，请传回你读到的 revision' |
| 400 | MAGICCLASS_INVALID_REQUEST | 'If-Match 必须是正整数 revision' |

### `DELETE /api/v1/courses/{course_id}/folders/{folder_id}`

用途：删除文件夹。

鉴权：Bearer access token；已登录用户（另有资源归属校验）。

实现：[backend/app/api/routes/magicclass_discovery.py](../../backend/app/api/routes/magicclass_discovery.py)，`delete_folder`。

Web 封装：`deleteMagicClassFolder`（[webreact/src/data/api.js](../../webreact/src/data/api.js)）

参数：

| 位置 | 名称 | 类型 | OpenAPI 必填 | 默认值 / 约束 | 说明 |
| --- | --- | --- | --- | --- | --- |
| path | `course_id` | string | 是 | — | — |
| path | `folder_id` | string | 是 | — | — |
| header | `If-Match` | string / null | 否 | — | — |

请求体：无。

响应：

| HTTP | Content-Type | 结构 |
| --- | --- | --- |
| 200 | application/json | 动态响应；见下方补充与 response-contracts.md |
| 422 | application/json | 运行时为 [统一错误结构](integration.md#errors)（默认 OpenAPI 的 HTTPValidationError 不反映全局处理器） |

路由及同模块辅助函数显式抛出的业务错误（鉴权、服务内部和依赖还可能产生公共错误）：

| HTTP / 分支 | code / 异常 | 原因或 message 表达式 |
| --- | --- | --- |
| 503 | MAGICCLASS_FUSION_UNAVAILABLE | '受管 magic class 服务未启用' |
| 400 | MAGICCLASS_INVALID_REQUEST | '写入请求必须携带 If-Match（当前 revision）' |
| 400 | MAGICCLASS_INVALID_REQUEST | 'If-Match 不接受 *，请传回你读到的 revision' |
| 400 | MAGICCLASS_INVALID_REQUEST | 'If-Match 必须是正整数 revision' |

### `GET /api/v1/courses/{course_id}/search`

用途：搜索课程内容。

鉴权：Bearer access token；已登录用户（另有资源归属校验）。

实现：[backend/app/api/routes/magicclass_discovery.py](../../backend/app/api/routes/magicclass_discovery.py)，`search_course_content`。

Web 封装：`searchMagicClassContent`（[webreact/src/data/api.js](../../webreact/src/data/api.js)）

参数：

| 位置 | 名称 | 类型 | OpenAPI 必填 | 默认值 / 约束 | 说明 |
| --- | --- | --- | --- | --- | --- |
| path | `course_id` | string | 是 | — | — |
| query | `q` | string / null | 否 | string约束: maxLength=400 | — |
| query | `limit` | integer | 否 | default=20; minimum=1; maximum=50 | — |
| query | `cursor` | string / null | 否 | string约束: maxLength=512 | — |

请求体：无。

响应：

| HTTP | Content-Type | 结构 |
| --- | --- | --- |
| 200 | application/json | [SearchListOut](schemas.md#schema-searchlistout) |
| 422 | application/json | 运行时为 [统一错误结构](integration.md#errors)（默认 OpenAPI 的 HTTPValidationError 不反映全局处理器） |

200 响应顶层字段：

| 字段 | 类型 | 必须出现 | 默认值 / 约束 | 说明 |
| --- | --- | --- | --- | --- |
| `items` | array<[SearchHitOut](schemas.md#schema-searchhitout)> | 否 | — | 列表条目 |
| `next_cursor` | string / null | 否 | — | 下一页游标，为空表示没有后续页 |
| `query` | string | 是 | — | 查询内容 |

路由及同模块辅助函数显式抛出的业务错误（鉴权、服务内部和依赖还可能产生公共错误）：

| HTTP / 分支 | code / 异常 | 原因或 message 表达式 |
| --- | --- | --- |
| 503 | MAGICCLASS_FUSION_UNAVAILABLE | '受管 magic class 服务未启用' |
| 400 | MAGICCLASS_INVALID_REQUEST | '搜索关键词不能为空' |
| 400 | MAGICCLASS_INVALID_REQUEST | f'搜索关键词不能超过 {MAX_QUERY_LENGTH} 个字符' |

### `POST /api/v1/courses/{course_id}/workspaces/{workspace_id}/stages/{stage_id}/commands`

用途：应用舞台编辑命令。

鉴权：Bearer access token；已登录用户（另有资源归属校验）。

实现：[backend/app/api/routes/magicclass_editor.py](../../backend/app/api/routes/magicclass_editor.py)，`apply_stage_commands`。

Web 封装：`applyMagicClassStageCommands`（[webreact/src/data/api.js](../../webreact/src/data/api.js)）

编辑 commands 必须同时带 If-Match 与 Idempotency-Key。头字段在 OpenAPI 可选，但业务校验强制要求。详见 [接入流程](integration.md#magicclass)。

参数：

| 位置 | 名称 | 类型 | OpenAPI 必填 | 默认值 / 约束 | 说明 |
| --- | --- | --- | --- | --- | --- |
| path | `course_id` | string | 是 | — | — |
| path | `workspace_id` | string | 是 | — | — |
| path | `stage_id` | string | 是 | — | — |
| header | `If-Match` | string / null | 否 | — | — |
| header | `Idempotency-Key` | string / null | 否 | — | — |

请求体：`application/json`，必填；[StageCommandsIn](schemas.md#schema-stagecommandsin)。

| 字段 | 类型 | 必须出现 | 默认值 / 约束 | 说明 |
| --- | --- | --- | --- | --- |
| `commands` | array<object> | 是 | minItems=1; maxItems=50 | — |

请求结构示例（占位符需替换；业务约束见字段字典与流程）：

```json
{
  "commands": [
    {}
  ]
}
```

响应：

| HTTP | Content-Type | 结构 |
| --- | --- | --- |
| 200 | application/json | [StageCommandResultOut](schemas.md#schema-stagecommandresultout) |
| 422 | application/json | 运行时为 [统一错误结构](integration.md#errors)（默认 OpenAPI 的 HTTPValidationError 不反映全局处理器） |

200 响应顶层字段：

| 字段 | 类型 | 必须出现 | 默认值 / 约束 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | string | 是 | — | 当前资源标识 |
| `workspace_id` | string | 是 | — | 工作台标识 |
| `course_id` | string | 是 | — | 关联课程标识 |
| `title` | string | 是 | — | 标题 |
| `revision` | integer | 是 | — | 当前版本号，条件写入回传 If-Match |
| `dsl_version` | string | 否 | default="" | — |
| `created_at` | string | 否 | default="" | 创建时间 |
| `updated_at` | string | 否 | default="" | 最近更新时间 |
| `document` | object | 否 | — | — |
| `applied_commands` | integer | 否 | default=0 | — |
| `migrated` | boolean | 否 | default=false | — |

路由及同模块辅助函数显式抛出的业务错误（鉴权、服务内部和依赖还可能产生公共错误）：

| HTTP / 分支 | code / 异常 | 原因或 message 表达式 |
| --- | --- | --- |
| 400 | MAGICCLASS_INVALID_REQUEST | '至少需要一条命令' |
| 400 | MAGICCLASS_INVALID_REQUEST | f'一次最多提交 {MAX_COMMANDS_PER_REQUEST} 条命令' |
| 503 | MAGICCLASS_FUSION_UNAVAILABLE | '受管 magic class 服务未启用' |
| 400 | MAGICCLASS_INVALID_REQUEST | '编辑请求必须携带 If-Match（当前 revision）' |
| 400 | MAGICCLASS_INVALID_REQUEST | 'If-Match 不接受 *，请传回你读到的 revision' |
| 400 | MAGICCLASS_INVALID_REQUEST | 'If-Match 必须是正整数 revision' |
| 400 | MAGICCLASS_INVALID_REQUEST | '编辑请求必须携带 Idempotency-Key' |
| 400 | MAGICCLASS_INVALID_REQUEST | 'Idempotency-Key 过长' |

### `GET /api/v1/courses/{course_id}/workspaces/{workspace_id}/stages/{stage_id}/outline`

用途：读取舞台目录。

鉴权：Bearer access token；已登录用户（另有资源归属校验）。

实现：[backend/app/api/routes/magicclass_editor.py](../../backend/app/api/routes/magicclass_editor.py)，`get_stage_outline`。

Web 封装：`getMagicClassStageOutline`（[webreact/src/data/api.js](../../webreact/src/data/api.js)）

编辑 commands 必须同时带 If-Match 与 Idempotency-Key。头字段在 OpenAPI 可选，但业务校验强制要求。详见 [接入流程](integration.md#magicclass)。

参数：

| 位置 | 名称 | 类型 | OpenAPI 必填 | 默认值 / 约束 | 说明 |
| --- | --- | --- | --- | --- | --- |
| path | `course_id` | string | 是 | — | — |
| path | `workspace_id` | string | 是 | — | — |
| path | `stage_id` | string | 是 | — | — |

请求体：无。

响应：

| HTTP | Content-Type | 结构 |
| --- | --- | --- |
| 200 | application/json | [StageOutlineOut](schemas.md#schema-stageoutlineout) |
| 422 | application/json | 运行时为 [统一错误结构](integration.md#errors)（默认 OpenAPI 的 HTTPValidationError 不反映全局处理器） |

200 响应顶层字段：

| 字段 | 类型 | 必须出现 | 默认值 / 约束 | 说明 |
| --- | --- | --- | --- | --- |
| `stage_id` | string | 是 | — | 舞台标识 |
| `workspace_id` | string | 是 | — | 工作台标识 |
| `title` | string | 是 | — | 标题 |
| `revision` | integer | 是 | — | 当前版本号，条件写入回传 If-Match |
| `dsl_version` | string | 否 | default="" | — |
| `scenes` | array<[SceneOutlineOut](schemas.md#schema-sceneoutlineout)> | 否 | — | — |

路由及同模块辅助函数显式抛出的业务错误（鉴权、服务内部和依赖还可能产生公共错误）：

| HTTP / 分支 | code / 异常 | 原因或 message 表达式 |
| --- | --- | --- |
| 503 | MAGICCLASS_FUSION_UNAVAILABLE | '受管 magic class 服务未启用' |

### `GET /api/v1/courses/{course_id}/workspaces/{workspace_id}/stages/{stage_id}/playback`

用途：读取舞台播放计划。

鉴权：Bearer access token；已登录用户（另有资源归属校验）。

实现：[backend/app/api/routes/magicclass_editor.py](../../backend/app/api/routes/magicclass_editor.py)，`get_stage_playback`。

Web 封装：`getMagicClassStagePlayback`（[webreact/src/data/api.js](../../webreact/src/data/api.js)）

Playback plan. `scene_id` carries the resume position from the URL.

编辑 commands 必须同时带 If-Match 与 Idempotency-Key。头字段在 OpenAPI 可选，但业务校验强制要求。详见 [接入流程](integration.md#magicclass)。

参数：

| 位置 | 名称 | 类型 | OpenAPI 必填 | 默认值 / 约束 | 说明 |
| --- | --- | --- | --- | --- | --- |
| path | `course_id` | string | 是 | — | — |
| path | `workspace_id` | string | 是 | — | — |
| path | `stage_id` | string | 是 | — | — |
| query | `scene_id` | string / null | 否 | — | — |

请求体：无。

响应：

| HTTP | Content-Type | 结构 |
| --- | --- | --- |
| 200 | application/json | [StagePlaybackOut](schemas.md#schema-stageplaybackout) |
| 422 | application/json | 运行时为 [统一错误结构](integration.md#errors)（默认 OpenAPI 的 HTTPValidationError 不反映全局处理器） |

200 响应顶层字段：

| 字段 | 类型 | 必须出现 | 默认值 / 约束 | 说明 |
| --- | --- | --- | --- | --- |
| `stage_id` | string | 是 | — | 舞台标识 |
| `workspace_id` | string | 是 | — | 工作台标识 |
| `title` | string | 是 | — | 标题 |
| `revision` | integer | 是 | — | 当前版本号，条件写入回传 If-Match |
| `dsl_version` | string | 否 | default="" | — |
| `start_index` | integer | 否 | default=0 | — |
| `scenes` | array<[ScenePlaybackOut](schemas.md#schema-sceneplaybackout)> | 否 | — | — |
| `degraded` | array<object> | 否 | — | — |

路由及同模块辅助函数显式抛出的业务错误（鉴权、服务内部和依赖还可能产生公共错误）：

| HTTP / 分支 | code / 异常 | 原因或 message 表达式 |
| --- | --- | --- |
| 503 | MAGICCLASS_FUSION_UNAVAILABLE | '受管 magic class 服务未启用' |

### `GET /api/v1/courses/{course_id}/workspaces/{workspace_id}/stages/{stage_id}/scenes/{scene_id}`

用途：读取舞台场景。

鉴权：Bearer access token；已登录用户（另有资源归属校验）。

实现：[backend/app/api/routes/magicclass_editor.py](../../backend/app/api/routes/magicclass_editor.py)，`get_stage_scene`。

Web 封装：`getMagicClassStageScene`（[webreact/src/data/api.js](../../webreact/src/data/api.js)）

编辑 commands 必须同时带 If-Match 与 Idempotency-Key。头字段在 OpenAPI 可选，但业务校验强制要求。详见 [接入流程](integration.md#magicclass)。

参数：

| 位置 | 名称 | 类型 | OpenAPI 必填 | 默认值 / 约束 | 说明 |
| --- | --- | --- | --- | --- | --- |
| path | `course_id` | string | 是 | — | — |
| path | `workspace_id` | string | 是 | — | — |
| path | `stage_id` | string | 是 | — | — |
| path | `scene_id` | string | 是 | — | — |

请求体：无。

响应：

| HTTP | Content-Type | 结构 |
| --- | --- | --- |
| 200 | application/json | 动态响应；见下方补充与 response-contracts.md |
| 422 | application/json | 运行时为 [统一错误结构](integration.md#errors)（默认 OpenAPI 的 HTTPValidationError 不反映全局处理器） |

路由及同模块辅助函数显式抛出的业务错误（鉴权、服务内部和依赖还可能产生公共错误）：

| HTTP / 分支 | code / 异常 | 原因或 message 表达式 |
| --- | --- | --- |
| 503 | MAGICCLASS_FUSION_UNAVAILABLE | '受管 magic class 服务未启用' |

### `GET /api/v1/courses/{course_id}/materials`

用途：列出资料。

鉴权：Bearer access token；已登录用户（另有资源归属校验）。

实现：[backend/app/api/routes/magicclass_materials.py](../../backend/app/api/routes/magicclass_materials.py)，`list_materials`。

Web 封装：`listMagicClassMaterials`（[webreact/src/data/api.js](../../webreact/src/data/api.js)）

参数：

| 位置 | 名称 | 类型 | OpenAPI 必填 | 默认值 / 约束 | 说明 |
| --- | --- | --- | --- | --- | --- |
| path | `course_id` | string | 是 | — | — |
| query | `limit` | integer | 否 | default=20; minimum=1; maximum=50 | — |
| query | `cursor` | string / null | 否 | string约束: maxLength=512 | — |

请求体：无。

响应：

| HTTP | Content-Type | 结构 |
| --- | --- | --- |
| 200 | application/json | [MaterialListOut](schemas.md#schema-materiallistout) |
| 422 | application/json | 运行时为 [统一错误结构](integration.md#errors)（默认 OpenAPI 的 HTTPValidationError 不反映全局处理器） |

200 响应顶层字段：

| 字段 | 类型 | 必须出现 | 默认值 / 约束 | 说明 |
| --- | --- | --- | --- | --- |
| `items` | array<[MaterialOut](schemas.md#schema-materialout)> | 否 | — | 列表条目 |
| `next_cursor` | string / null | 否 | — | 下一页游标，为空表示没有后续页 |

路由及同模块辅助函数显式抛出的业务错误（鉴权、服务内部和依赖还可能产生公共错误）：

| HTTP / 分支 | code / 异常 | 原因或 message 表达式 |
| --- | --- | --- |
| 503 | MAGICCLASS_FUSION_UNAVAILABLE | '受管 magic class 服务未启用' |

### `POST /api/v1/courses/{course_id}/materials`

用途：上传资料。

鉴权：Bearer access token；已登录用户（另有资源归属校验）。

实现：[backend/app/api/routes/magicclass_materials.py](../../backend/app/api/routes/magicclass_materials.py)，`upload_material`。

Web 封装：`uploadMagicClassMaterial`（[webreact/src/data/api.js](../../webreact/src/data/api.js)）

参数：

| 位置 | 名称 | 类型 | OpenAPI 必填 | 默认值 / 约束 | 说明 |
| --- | --- | --- | --- | --- | --- |
| path | `course_id` | string | 是 | — | — |
| header | `Idempotency-Key` | string / null | 否 | — | — |

请求体：`multipart/form-data`，必填；[Body_upload_material_api_v1_courses__course_id__materials_post](schemas.md#schema-body_upload_material_api_v1_courses__course_id__materials_post)。

| 字段 | 类型 | 必须出现 | 默认值 / 约束 | 说明 |
| --- | --- | --- | --- | --- |
| `file` | string (binary) | 是 | format="binary" | — |

上传使用 FormData；字段名按上表；浏览器由运行时生成 multipart boundary。

响应：

| HTTP | Content-Type | 结构 |
| --- | --- | --- |
| 201 | application/json | [MaterialOut](schemas.md#schema-materialout) |
| 422 | application/json | 运行时为 [统一错误结构](integration.md#errors)（默认 OpenAPI 的 HTTPValidationError 不反映全局处理器） |

201 响应顶层字段：

| 字段 | 类型 | 必须出现 | 默认值 / 约束 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | string | 是 | — | 当前资源标识 |
| `course_id` | string | 是 | — | 关联课程标识 |
| `filename` | string | 是 | — | 文件名 |
| `media_type` | string | 否 | default="application/octet-stream" | — |
| `byte_size` | integer | 否 | default=0 | 字节大小 |
| `sha256` | string | 否 | default="" | 内容 SHA256 |
| `extraction_status` | string | 否 | default="unsupported" | — |
| `text_chars` | integer | 否 | default=0 | — |
| `revision` | integer | 否 | default=1 | 当前版本号，条件写入回传 If-Match |
| `created_at` | string / null | 否 | — | 创建时间 |
| `updated_at` | string / null | 否 | — | 最近更新时间 |
| `deduplicated` | boolean | 否 | default=false | — |

路由及同模块辅助函数显式抛出的业务错误（鉴权、服务内部和依赖还可能产生公共错误）：

| HTTP / 分支 | code / 异常 | 原因或 message 表达式 |
| --- | --- | --- |
| 503 | MAGICCLASS_FUSION_UNAVAILABLE | '受管 magic class 服务未启用' |
| 400 | MAGICCLASS_INVALID_REQUEST | '上传请求必须携带 Idempotency-Key' |
| 400 | MAGICCLASS_INVALID_REQUEST | 'Idempotency-Key 过长' |

### `POST /api/v1/courses/{course_id}/materials/resolve`

用途：处理资料。

鉴权：Bearer access token；已登录用户（另有资源归属校验）。

实现：[backend/app/api/routes/magicclass_materials.py](../../backend/app/api/routes/magicclass_materials.py)，`resolve_materials`。

Web 封装：`resolveMagicClassMaterials`（[webreact/src/data/api.js](../../webreact/src/data/api.js)）

参数：

| 位置 | 名称 | 类型 | OpenAPI 必填 | 默认值 / 约束 | 说明 |
| --- | --- | --- | --- | --- | --- |
| path | `course_id` | string | 是 | — | — |

请求体：`application/json`，必填；[MaterialResolveIn](schemas.md#schema-materialresolvein)。

| 字段 | 类型 | 必须出现 | 默认值 / 约束 | 说明 |
| --- | --- | --- | --- | --- |
| `material_ids` | array<string> | 否 | maxItems=50 | — |

请求结构示例（占位符需替换；业务约束见字段字典与流程）：

```json
{}
```

响应：

| HTTP | Content-Type | 结构 |
| --- | --- | --- |
| 200 | application/json | [MaterialResolveOut](schemas.md#schema-materialresolveout) |
| 422 | application/json | 运行时为 [统一错误结构](integration.md#errors)（默认 OpenAPI 的 HTTPValidationError 不反映全局处理器） |

200 响应顶层字段：

| 字段 | 类型 | 必须出现 | 默认值 / 约束 | 说明 |
| --- | --- | --- | --- | --- |
| `resolved` | array<[MaterialReferenceOut](schemas.md#schema-materialreferenceout)> | 否 | — | — |
| `unresolved` | array<string> | 否 | — | — |

路由及同模块辅助函数显式抛出的业务错误（鉴权、服务内部和依赖还可能产生公共错误）：

| HTTP / 分支 | code / 异常 | 原因或 message 表达式 |
| --- | --- | --- |
| 400 | MAGICCLASS_INVALID_REQUEST | 'material_ids 只能包含非空字符串' |
| 400 | MAGICCLASS_INVALID_REQUEST | f'material_ids 最多 {MAX_REFERENCE_COUNT} 项' |
| 503 | MAGICCLASS_FUSION_UNAVAILABLE | '受管 magic class 服务未启用' |

### `GET /api/v1/courses/{course_id}/materials/{material_id}`

用途：读取资料。

鉴权：Bearer access token；已登录用户（另有资源归属校验）。

实现：[backend/app/api/routes/magicclass_materials.py](../../backend/app/api/routes/magicclass_materials.py)，`get_material`。

Web 封装：`getMagicClassMaterial`（[webreact/src/data/api.js](../../webreact/src/data/api.js)）

The one material route that returns the extracted text.

参数：

| 位置 | 名称 | 类型 | OpenAPI 必填 | 默认值 / 约束 | 说明 |
| --- | --- | --- | --- | --- | --- |
| path | `course_id` | string | 是 | — | — |
| path | `material_id` | string | 是 | — | — |

请求体：无。

响应：

| HTTP | Content-Type | 结构 |
| --- | --- | --- |
| 200 | application/json | [MaterialDetailOut](schemas.md#schema-materialdetailout) |
| 422 | application/json | 运行时为 [统一错误结构](integration.md#errors)（默认 OpenAPI 的 HTTPValidationError 不反映全局处理器） |

200 响应顶层字段：

| 字段 | 类型 | 必须出现 | 默认值 / 约束 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | string | 是 | — | 当前资源标识 |
| `course_id` | string | 是 | — | 关联课程标识 |
| `filename` | string | 是 | — | 文件名 |
| `media_type` | string | 否 | default="application/octet-stream" | — |
| `byte_size` | integer | 否 | default=0 | 字节大小 |
| `sha256` | string | 否 | default="" | 内容 SHA256 |
| `extraction_status` | string | 否 | default="unsupported" | — |
| `text_chars` | integer | 否 | default=0 | — |
| `revision` | integer | 否 | default=1 | 当前版本号，条件写入回传 If-Match |
| `created_at` | string / null | 否 | — | 创建时间 |
| `updated_at` | string / null | 否 | — | 最近更新时间 |
| `deduplicated` | boolean | 否 | default=false | — |
| `text` | string | 否 | default="" | 文本 |

路由及同模块辅助函数显式抛出的业务错误（鉴权、服务内部和依赖还可能产生公共错误）：

| HTTP / 分支 | code / 异常 | 原因或 message 表达式 |
| --- | --- | --- |
| 503 | MAGICCLASS_FUSION_UNAVAILABLE | '受管 magic class 服务未启用' |

### `DELETE /api/v1/courses/{course_id}/materials/{material_id}`

用途：删除资料。

鉴权：Bearer access token；已登录用户（另有资源归属校验）。

实现：[backend/app/api/routes/magicclass_materials.py](../../backend/app/api/routes/magicclass_materials.py)，`delete_material`。

Web 封装：`deleteMagicClassMaterial`（[webreact/src/data/api.js](../../webreact/src/data/api.js)）

参数：

| 位置 | 名称 | 类型 | OpenAPI 必填 | 默认值 / 约束 | 说明 |
| --- | --- | --- | --- | --- | --- |
| path | `course_id` | string | 是 | — | — |
| path | `material_id` | string | 是 | — | — |
| header | `If-Match` | string / null | 否 | — | — |

请求体：无。

响应：

| HTTP | Content-Type | 结构 |
| --- | --- | --- |
| 200 | application/json | 动态响应；见下方补充与 response-contracts.md |
| 422 | application/json | 运行时为 [统一错误结构](integration.md#errors)（默认 OpenAPI 的 HTTPValidationError 不反映全局处理器） |

路由及同模块辅助函数显式抛出的业务错误（鉴权、服务内部和依赖还可能产生公共错误）：

| HTTP / 分支 | code / 异常 | 原因或 message 表达式 |
| --- | --- | --- |
| 503 | MAGICCLASS_FUSION_UNAVAILABLE | '受管 magic class 服务未启用' |
| 400 | MAGICCLASS_INVALID_REQUEST | '写入请求必须携带 If-Match（当前 revision）' |
| 400 | MAGICCLASS_INVALID_REQUEST | 'If-Match 不接受 *，请传回你读到的 revision' |
| 400 | MAGICCLASS_INVALID_REQUEST | 'If-Match 必须是正整数 revision' |

### `GET /api/v1/courses/{course_id}/workspaces/{workspace_id}/stages/{stage_id}/export`

用途：导出舞台。

鉴权：Bearer access token；已登录用户（另有资源归属校验）。

实现：[backend/app/api/routes/magicclass_archive.py](../../backend/app/api/routes/magicclass_archive.py)，`export_stage`。

Web 封装：`exportMagicClassStage`（[webreact/src/data/api.js](../../webreact/src/data/api.js)）

参数：

| 位置 | 名称 | 类型 | OpenAPI 必填 | 默认值 / 约束 | 说明 |
| --- | --- | --- | --- | --- | --- |
| path | `course_id` | string | 是 | — | — |
| path | `workspace_id` | string | 是 | — | — |
| path | `stage_id` | string | 是 | — | — |

请求体：无。

响应：

| HTTP | Content-Type | 结构 |
| --- | --- | --- |
| 200 | application/zip | .maic.zip 文件及 X-Archive-* 头 |
| 422 | application/json | 运行时为 [统一错误结构](integration.md#errors)（默认 OpenAPI 的 HTTPValidationError 不反映全局处理器） |

实际响应补充：动态对象、透传、文件和流式返回不能由默认 OpenAPI 完整表达；业务字段说明在 [响应补充](response-contracts.md)。下面列出实现中的返回构造式，变量代表运行时值，并非 JSON 示例。

```python
Response(content=archive, media_type='application/zip', headers={'Content-Disposition': content_disposition(filename), 'Cache-Control': 'no-store', 'X-Archive-Sha256': str(payload.get('sha256') or ''), 'X-Archive-Format-Version': str(payload.get('format_version') or '')})
```

路由及同模块辅助函数显式抛出的业务错误（鉴权、服务内部和依赖还可能产生公共错误）：

| HTTP / 分支 | code / 异常 | 原因或 message 表达式 |
| --- | --- | --- |
| 503 | MAGICCLASS_FUSION_UNAVAILABLE | '受管服务未返回可用档案' |
| 503 | MAGICCLASS_FUSION_UNAVAILABLE | '受管服务返回的档案无法解码' |
| 503 | MAGICCLASS_FUSION_UNAVAILABLE | '受管 magic class 服务未启用' |

### `GET /api/v1/courses/{course_id}/workspaces/{workspace_id}/stages/{stage_id}/export/{format}`

用途：导出舞台指定格式。

鉴权：Bearer access token；已登录用户（另有资源归属校验）。

实现：[backend/app/api/routes/magicclass_archive.py](../../backend/app/api/routes/magicclass_archive.py)，`export_stage_format`。

Web 封装：`exportMagicClassStageFormat`（[webreact/src/data/api.js](../../webreact/src/data/api.js)）

参数：

| 位置 | 名称 | 类型 | OpenAPI 必填 | 默认值 / 约束 | 说明 |
| --- | --- | --- | --- | --- | --- |
| path | `course_id` | string | 是 | — | — |
| path | `workspace_id` | string | 是 | — | — |
| path | `stage_id` | string | 是 | — | — |
| path | `format` | string | 是 | — | — |

请求体：无。

响应：

| HTTP | Content-Type | 结构 |
| --- | --- | --- |
| 200 | 对应导出文件媒体类型 | Markdown / DOCX / PPTX 二进制文件 |
| 422 | application/json | 运行时为 [统一错误结构](integration.md#errors)（默认 OpenAPI 的 HTTPValidationError 不反映全局处理器） |

实际响应补充：动态对象、透传、文件和流式返回不能由默认 OpenAPI 完整表达；业务字段说明在 [响应补充](response-contracts.md)。下面列出实现中的返回构造式，变量代表运行时值，并非 JSON 示例。

```python
Response(content=content, media_type=media_type, headers={'Content-Disposition': content_disposition(filename), 'Cache-Control': 'no-store', 'X-Archive-Sha256': str(payload.get('sha256') or '')})
```

路由及同模块辅助函数显式抛出的业务错误（鉴权、服务内部和依赖还可能产生公共错误）：

| HTTP / 分支 | code / 异常 | 原因或 message 表达式 |
| --- | --- | --- |
| 400 | MAGICCLASS_INVALID_REQUEST | '暂不支持该导出格式' |
| 503 | MAGICCLASS_FUSION_UNAVAILABLE | '受管服务未返回可用导出文件' |
| 503 | MAGICCLASS_FUSION_UNAVAILABLE | '受管服务返回了不匹配的文件类型' |
| 503 | MAGICCLASS_FUSION_UNAVAILABLE | '受管服务返回的文件无法解码' |
| 503 | MAGICCLASS_FUSION_UNAVAILABLE | '受管 magic class 服务未启用' |

### `POST /api/v1/courses/{course_id}/workspaces/{workspace_id}/stages/{stage_id}/export/video`

用途：导出舞台视频。

鉴权：Bearer access token；已登录用户（另有资源归属校验）。

实现：[backend/app/api/routes/magicclass_archive.py](../../backend/app/api/routes/magicclass_archive.py)，`export_stage_video`。

Web 封装：`enqueueMagicClassStageVideo`（[webreact/src/data/api.js](../../webreact/src/data/api.js)）

参数：

| 位置 | 名称 | 类型 | OpenAPI 必填 | 默认值 / 约束 | 说明 |
| --- | --- | --- | --- | --- | --- |
| path | `course_id` | string | 是 | — | — |
| path | `workspace_id` | string | 是 | — | — |
| path | `stage_id` | string | 是 | — | — |
| header | `Idempotency-Key` | string / null | 否 | — | — |

请求体：无。

响应：

| HTTP | Content-Type | 结构 |
| --- | --- | --- |
| 202 | application/json | 动态响应；见下方补充与 response-contracts.md |
| 422 | application/json | 运行时为 [统一错误结构](integration.md#errors)（默认 OpenAPI 的 HTTPValidationError 不反映全局处理器） |

实际响应补充：动态对象、透传、文件和流式返回不能由默认 OpenAPI 完整表达；业务字段说明在 [响应补充](response-contracts.md)。下面列出实现中的返回构造式，变量代表运行时值，并非 JSON 示例。

```python
payload
```

路由及同模块辅助函数显式抛出的业务错误（鉴权、服务内部和依赖还可能产生公共错误）：

| HTTP / 分支 | code / 异常 | 原因或 message 表达式 |
| --- | --- | --- |
| 503 | MAGICCLASS_FUSION_UNAVAILABLE | '受管服务未返回视频导出任务' |
| 503 | MAGICCLASS_FUSION_UNAVAILABLE | '受管 magic class 服务未启用' |
| 400 | MAGICCLASS_INVALID_REQUEST | '导入请求必须携带 Idempotency-Key' |
| 400 | MAGICCLASS_INVALID_REQUEST | 'Idempotency-Key 过长' |

### `POST /api/v1/courses/{course_id}/workspaces/{workspace_id}/import`

用途：导入舞台。

鉴权：Bearer access token；已登录用户（另有资源归属校验）。

实现：[backend/app/api/routes/magicclass_archive.py](../../backend/app/api/routes/magicclass_archive.py)，`import_stage`。

Web 封装：`importMagicClassStage`（[webreact/src/data/api.js](../../webreact/src/data/api.js)）

参数：

| 位置 | 名称 | 类型 | OpenAPI 必填 | 默认值 / 约束 | 说明 |
| --- | --- | --- | --- | --- | --- |
| path | `course_id` | string | 是 | — | — |
| path | `workspace_id` | string | 是 | — | — |
| header | `Idempotency-Key` | string / null | 否 | — | — |

请求体：`multipart/form-data`，必填；[Body_import_stage_api_v1_courses__course_id__workspaces__workspace_id__import_post](schemas.md#schema-body_import_stage_api_v1_courses__course_id__workspaces__workspace_id__import_post)。

| 字段 | 类型 | 必须出现 | 默认值 / 约束 | 说明 |
| --- | --- | --- | --- | --- |
| `file` | string (binary) | 是 | format="binary" | — |

上传使用 FormData；字段名按上表；浏览器由运行时生成 multipart boundary。

响应：

| HTTP | Content-Type | 结构 |
| --- | --- | --- |
| 201 | application/json | [StageOut](schemas.md#schema-stageout) |
| 422 | application/json | 运行时为 [统一错误结构](integration.md#errors)（默认 OpenAPI 的 HTTPValidationError 不反映全局处理器） |

201 响应顶层字段：

| 字段 | 类型 | 必须出现 | 默认值 / 约束 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | string | 是 | — | 当前资源标识 |
| `workspace_id` | string | 是 | — | 工作台标识 |
| `course_id` | string | 是 | — | 关联课程标识 |
| `title` | string | 是 | — | 标题 |
| `revision` | integer | 是 | — | 当前版本号，条件写入回传 If-Match |
| `dsl_version` | string | 否 | default="" | — |
| `created_at` | string | 否 | default="" | 创建时间 |
| `updated_at` | string | 否 | default="" | 最近更新时间 |
| `document` | object | 否 | — | — |

路由及同模块辅助函数显式抛出的业务错误（鉴权、服务内部和依赖还可能产生公共错误）：

| HTTP / 分支 | code / 异常 | 原因或 message 表达式 |
| --- | --- | --- |
| 400 | MAGICCLASS_INVALID_REQUEST | f'档案不能超过 {MAX_ARCHIVE_BYTES} 字节' |
| 400 | MAGICCLASS_INVALID_REQUEST | '档案为空' |
| 503 | MAGICCLASS_FUSION_UNAVAILABLE | '受管服务未返回导入结果' |
| 503 | MAGICCLASS_FUSION_UNAVAILABLE | '受管 magic class 服务未启用' |
| 400 | MAGICCLASS_INVALID_REQUEST | '导入请求必须携带 Idempotency-Key' |
| 400 | MAGICCLASS_INVALID_REQUEST | 'Idempotency-Key 过长' |

### `POST /api/v1/courses/{course_id}/workspaces/{workspace_id}/import/pptx`

用途：导入PPTX舞台。

鉴权：Bearer access token；已登录用户（另有资源归属校验）。

实现：[backend/app/api/routes/magicclass_archive.py](../../backend/app/api/routes/magicclass_archive.py)，`import_pptx_stage`。

Web 封装：`importMagicClassPptx`（[webreact/src/data/api.js](../../webreact/src/data/api.js)）

参数：

| 位置 | 名称 | 类型 | OpenAPI 必填 | 默认值 / 约束 | 说明 |
| --- | --- | --- | --- | --- | --- |
| path | `course_id` | string | 是 | — | — |
| path | `workspace_id` | string | 是 | — | — |
| header | `Idempotency-Key` | string / null | 否 | — | — |

请求体：`multipart/form-data`，必填；[Body_import_pptx_stage_api_v1_courses__course_id__workspaces__workspace_id__import_pptx_post](schemas.md#schema-body_import_pptx_stage_api_v1_courses__course_id__workspaces__workspace_id__import_pptx_post)。

| 字段 | 类型 | 必须出现 | 默认值 / 约束 | 说明 |
| --- | --- | --- | --- | --- |
| `file` | string (binary) | 是 | format="binary" | — |

上传使用 FormData；字段名按上表；浏览器由运行时生成 multipart boundary。

响应：

| HTTP | Content-Type | 结构 |
| --- | --- | --- |
| 201 | application/json | [StageOut](schemas.md#schema-stageout) |
| 422 | application/json | 运行时为 [统一错误结构](integration.md#errors)（默认 OpenAPI 的 HTTPValidationError 不反映全局处理器） |

201 响应顶层字段：

| 字段 | 类型 | 必须出现 | 默认值 / 约束 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | string | 是 | — | 当前资源标识 |
| `workspace_id` | string | 是 | — | 工作台标识 |
| `course_id` | string | 是 | — | 关联课程标识 |
| `title` | string | 是 | — | 标题 |
| `revision` | integer | 是 | — | 当前版本号，条件写入回传 If-Match |
| `dsl_version` | string | 否 | default="" | — |
| `created_at` | string | 否 | default="" | 创建时间 |
| `updated_at` | string | 否 | default="" | 最近更新时间 |
| `document` | object | 否 | — | — |

路由及同模块辅助函数显式抛出的业务错误（鉴权、服务内部和依赖还可能产生公共错误）：

| HTTP / 分支 | code / 异常 | 原因或 message 表达式 |
| --- | --- | --- |
| 400 | MAGICCLASS_INVALID_REQUEST | f'PPTX 不能超过 {MAX_PPTX_BYTES} 字节' |
| 400 | MAGICCLASS_INVALID_REQUEST | 'PPTX 文件为空' |
| 503 | MAGICCLASS_FUSION_UNAVAILABLE | '受管服务未返回导入结果' |
| 503 | MAGICCLASS_FUSION_UNAVAILABLE | '受管 magic class 服务未启用' |
| 400 | MAGICCLASS_INVALID_REQUEST | '导入请求必须携带 Idempotency-Key' |
| 400 | MAGICCLASS_INVALID_REQUEST | 'Idempotency-Key 过长' |

### `POST /api/v1/courses/{course_id}/workspaces/{workspace_id}/generate`

用途：生成舞台。

鉴权：Bearer access token；已登录用户（另有资源归属校验）。

实现：[backend/app/api/routes/magicclass_generation.py](../../backend/app/api/routes/magicclass_generation.py)，`generate_stage`。

Web 封装：`generateMagicClassStage`（[webreact/src/data/api.js](../../webreact/src/data/api.js)）

参数：

| 位置 | 名称 | 类型 | OpenAPI 必填 | 默认值 / 约束 | 说明 |
| --- | --- | --- | --- | --- | --- |
| path | `course_id` | string | 是 | — | — |
| path | `workspace_id` | string | 是 | — | — |
| header | `Idempotency-Key` | string / null | 否 | — | — |

请求体：`application/json`，必填；[GenerationIn](schemas.md#schema-generationin)。

| 字段 | 类型 | 必须出现 | 默认值 / 约束 | 说明 |
| --- | --- | --- | --- | --- |
| `mode` | string | 是 | minLength=1; maxLength=80 | `adaptive` 按主题生成闯关综合课堂，默认暂停 |
| `prompt` | string | 是 | minLength=1; maxLength=2000 | — |
| `role_mode` | string | 否 | default="preset"; pattern="^(preset\|auto)$" | — |
| `selected_role_ids` | array<string> | 否 | maxItems=7 | — |

请求结构示例（占位符需替换；业务约束见字段字典与流程）：

```json
{
  "mode": "<mode>",
  "prompt": "<prompt>"
}
```

响应：

| HTTP | Content-Type | 结构 |
| --- | --- | --- |
| 201 | application/json | 动态响应；见下方补充与 response-contracts.md |
| 422 | application/json | 运行时为 [统一错误结构](integration.md#errors)（默认 OpenAPI 的 HTTPValidationError 不反映全局处理器） |

路由及同模块辅助函数显式抛出的业务错误（鉴权、服务内部和依赖还可能产生公共错误）：

| HTTP / 分支 | code / 异常 | 原因或 message 表达式 |
| --- | --- | --- |
| 503 | MAGICCLASS_FUSION_UNAVAILABLE | '课程生成模型当前不可用' |
| 503 | MAGICCLASS_FUSION_UNAVAILABLE | '受管 magic class 服务未启用' |
| 400 | MAGICCLASS_INVALID_REQUEST | '生成请求必须携带有效的 Idempotency-Key' |
| 400 | MAGICCLASS_INVALID_REQUEST | `details.reason="adaptive_generation_disabled"` |

### `POST /api/v1/courses/{course_id}/home-generate`

用途：生成home。

鉴权：Bearer access token；已登录用户（另有资源归属校验）。

实现：[backend/app/api/routes/magicclass_generation.py](../../backend/app/api/routes/magicclass_generation.py)，`generate_home`。

Web 封装：`generateMagicClassHome`（[webreact/src/data/api.js](../../webreact/src/data/api.js)）

Resolve one course homepage submission into one workspace/job pair.

参数：

| 位置 | 名称 | 类型 | OpenAPI 必填 | 默认值 / 约束 | 说明 |
| --- | --- | --- | --- | --- | --- |
| path | `course_id` | string | 是 | — | — |
| header | `Idempotency-Key` | string / null | 否 | — | — |

请求体：`application/json`，必填；[HomeGenerationIn](schemas.md#schema-homegenerationin)。

| 字段 | 类型 | 必须出现 | 默认值 / 约束 | 说明 |
| --- | --- | --- | --- | --- |
| `mode` | string | 否 | default="slide"; minLength=1; maxLength=80 | 受管状态公布 `adaptive-generation` 时 Web 可发送 `adaptive` |
| `prompt` | string | 是 | minLength=1; maxLength=750 | — |

请求结构示例（占位符需替换；业务约束见字段字典与流程）：

```json
{
  "prompt": "<prompt>"
}
```

响应：

| HTTP | Content-Type | 结构 |
| --- | --- | --- |
| 201 | application/json | 动态响应；见下方补充与 response-contracts.md |
| 422 | application/json | 运行时为 [统一错误结构](integration.md#errors)（默认 OpenAPI 的 HTTPValidationError 不反映全局处理器） |

路由及同模块辅助函数显式抛出的业务错误（鉴权、服务内部和依赖还可能产生公共错误）：

| HTTP / 分支 | code / 异常 | 原因或 message 表达式 |
| --- | --- | --- |
| 503 | MAGICCLASS_FUSION_UNAVAILABLE | '课程生成模型当前不可用' |
| 503 | MAGICCLASS_FUSION_UNAVAILABLE | '受管服务未返回工作台标识' |
| 503 | MAGICCLASS_FUSION_UNAVAILABLE | '受管 magic class 服务未启用' |
| 400 | MAGICCLASS_INVALID_REQUEST | '生成请求必须携带有效的 Idempotency-Key' |
| 400 | MAGICCLASS_INVALID_REQUEST | '请输入学习主题' |
| 400 | MAGICCLASS_INVALID_REQUEST | `details.reason="adaptive_generation_disabled"` |
| 409 | MAGICCLASS_IDEMPOTENCY_CONFLICT | 同一幂等键已用于其他模式、主题或课程 |

### `GET /api/v1/courses/{course_id}/jobs/{job_id}`

用途：读取任务。

鉴权：Bearer access token；已登录用户（另有资源归属校验）。

实现：[backend/app/api/routes/magicclass_generation.py](../../backend/app/api/routes/magicclass_generation.py)，`get_job`。

Web 封装：`getMagicClassJob`（[webreact/src/data/api.js](../../webreact/src/data/api.js)）

参数：

| 位置 | 名称 | 类型 | OpenAPI 必填 | 默认值 / 约束 | 说明 |
| --- | --- | --- | --- | --- | --- |
| path | `course_id` | string | 是 | — | — |
| path | `job_id` | string | 是 | — | — |

请求体：无。

响应：

| HTTP | Content-Type | 结构 |
| --- | --- | --- |
| 200 | application/json | 动态响应；见下方补充与 response-contracts.md |
| 422 | application/json | 运行时为 [统一错误结构](integration.md#errors)（默认 OpenAPI 的 HTTPValidationError 不反映全局处理器） |

路由及同模块辅助函数显式抛出的业务错误（鉴权、服务内部和依赖还可能产生公共错误）：

| HTTP / 分支 | code / 异常 | 原因或 message 表达式 |
| --- | --- | --- |
| 503 | MAGICCLASS_FUSION_UNAVAILABLE | '受管 magic class 服务未启用' |

### `GET /api/v1/courses/{course_id}/artifacts/{artifact_id}`

用途：读取产物。

鉴权：Bearer access token；已登录用户（另有资源归属校验）。

实现：[backend/app/api/routes/magicclass_generation.py](../../backend/app/api/routes/magicclass_generation.py)，`get_artifact`。

Web 封装：`getMagicClassArtifact`（[webreact/src/data/api.js](../../webreact/src/data/api.js)）

参数：

| 位置 | 名称 | 类型 | OpenAPI 必填 | 默认值 / 约束 | 说明 |
| --- | --- | --- | --- | --- | --- |
| path | `course_id` | string | 是 | — | — |
| path | `artifact_id` | string | 是 | — | — |

请求体：无。

响应：

| HTTP | Content-Type | 结构 |
| --- | --- | --- |
| 200 | 实际产物媒体类型 | 文件及 X-Artifact-Sha256 头 |
| 422 | application/json | 运行时为 [统一错误结构](integration.md#errors)（默认 OpenAPI 的 HTTPValidationError 不反映全局处理器） |

实际响应补充：动态对象、透传、文件和流式返回不能由默认 OpenAPI 完整表达；业务字段说明在 [响应补充](response-contracts.md)。下面列出实现中的返回构造式，变量代表运行时值，并非 JSON 示例。

```python
Response(content=content, media_type=media_type, headers={'Content-Disposition': content_disposition(filename, ascii_fallback=ascii_fallback, fallback=fallback), 'Cache-Control': 'no-store', 'X-Artifact-Sha256': str(payload.get('sha256') or '')})
```

路由及同模块辅助函数显式抛出的业务错误（鉴权、服务内部和依赖还可能产生公共错误）：

| HTTP / 分支 | code / 异常 | 原因或 message 表达式 |
| --- | --- | --- |
| 503 | MAGICCLASS_FUSION_UNAVAILABLE | '受管服务未返回可用产物' |
| 503 | MAGICCLASS_FUSION_UNAVAILABLE | '受管服务返回了不受支持的产物类型' |
| 503 | MAGICCLASS_FUSION_UNAVAILABLE | '受管服务返回的产物无法解码' |
| 503 | MAGICCLASS_FUSION_UNAVAILABLE | '受管 magic class 服务未启用' |

### `POST /api/v1/courses/{course_id}/jobs/{job_id}/cancel`

用途：取消任务。

鉴权：Bearer access token；已登录用户（另有资源归属校验）。

实现：[backend/app/api/routes/magicclass_generation.py](../../backend/app/api/routes/magicclass_generation.py)，`cancel_job`。

Web 封装：`cancelMagicClassJob`（[webreact/src/data/api.js](../../webreact/src/data/api.js)）

参数：

| 位置 | 名称 | 类型 | OpenAPI 必填 | 默认值 / 约束 | 说明 |
| --- | --- | --- | --- | --- | --- |
| path | `course_id` | string | 是 | — | — |
| path | `job_id` | string | 是 | — | — |

请求体：无。

响应：

| HTTP | Content-Type | 结构 |
| --- | --- | --- |
| 200 | application/json | 动态响应；见下方补充与 response-contracts.md |
| 422 | application/json | 运行时为 [统一错误结构](integration.md#errors)（默认 OpenAPI 的 HTTPValidationError 不反映全局处理器） |

路由及同模块辅助函数显式抛出的业务错误（鉴权、服务内部和依赖还可能产生公共错误）：

| HTTP / 分支 | code / 异常 | 原因或 message 表达式 |
| --- | --- | --- |
| 503 | MAGICCLASS_FUSION_UNAVAILABLE | '受管 magic class 服务未启用' |

### `POST /api/v1/courses/{course_id}/jobs/{job_id}/retry`

用途：重试任务。

鉴权：Bearer access token；已登录用户（另有资源归属校验）。

实现：[backend/app/api/routes/magicclass_generation.py](../../backend/app/api/routes/magicclass_generation.py)，`retry_job`。

Web 封装：`retryMagicClassJob`（[webreact/src/data/api.js](../../webreact/src/data/api.js)）

参数：

| 位置 | 名称 | 类型 | OpenAPI 必填 | 默认值 / 约束 | 说明 |
| --- | --- | --- | --- | --- | --- |
| path | `course_id` | string | 是 | — | — |
| path | `job_id` | string | 是 | — | — |

请求体：无。

响应：

| HTTP | Content-Type | 结构 |
| --- | --- | --- |
| 200 | application/json | 动态响应；见下方补充与 response-contracts.md |
| 422 | application/json | 运行时为 [统一错误结构](integration.md#errors)（默认 OpenAPI 的 HTTPValidationError 不反映全局处理器） |

路由及同模块辅助函数显式抛出的业务错误（鉴权、服务内部和依赖还可能产生公共错误）：

| HTTP / 分支 | code / 异常 | 原因或 message 表达式 |
| --- | --- | --- |
| 503 | MAGICCLASS_FUSION_UNAVAILABLE | '受管 magic class 服务未启用' |
| 400 | MAGICCLASS_INVALID_REQUEST | `details.reason="adaptive_generation_disabled"` |

### `POST /api/v1/courses/{course_id}/tts`

用途：合成语音。

鉴权：Bearer access token；已登录用户（另有资源归属校验）。

实现：[backend/app/api/routes/magicclass_tts.py](../../backend/app/api/routes/magicclass_tts.py)，`synthesize_speech`。

Web 封装：`synthesizeMagicClassTts`（[webreact/src/data/api.js](../../webreact/src/data/api.js)）

参数：

| 位置 | 名称 | 类型 | OpenAPI 必填 | 默认值 / 约束 | 说明 |
| --- | --- | --- | --- | --- | --- |
| path | `course_id` | string | 是 | — | — |
| header | `Idempotency-Key` | string / null | 否 | — | — |

请求体：`application/json`，必填；[TtsIn](schemas.md#schema-ttsin)。

| 字段 | 类型 | 必须出现 | 默认值 / 约束 | 说明 |
| --- | --- | --- | --- | --- |
| `text` | string | 是 | minLength=1; maxLength=20000 | 文本 |
| `instruction` | string / null | 否 | string约束: minLength=1; maxLength=2000 | — |
| `voice` | string / null | 否 | string约束: minLength=1; maxLength=80 | — |

请求结构示例（占位符需替换；业务约束见字段字典与流程）：

```json
{
  "text": "<text>"
}
```

响应：

| HTTP | Content-Type | 结构 |
| --- | --- | --- |
| 202 | application/json | 动态响应；见下方补充与 response-contracts.md |
| 422 | application/json | 运行时为 [统一错误结构](integration.md#errors)（默认 OpenAPI 的 HTTPValidationError 不反映全局处理器） |

路由及同模块辅助函数显式抛出的业务错误（鉴权、服务内部和依赖还可能产生公共错误）：

| HTTP / 分支 | code / 异常 | 原因或 message 表达式 |
| --- | --- | --- |
| 503 | MAGICCLASS_FUSION_UNAVAILABLE | '受管 magic class 服务未启用' |
| 400 | MAGICCLASS_INVALID_REQUEST | '语音合成请求必须携带有效的 Idempotency-Key' |

### `GET /api/v1/courses/{course_id}/workspaces/{workspace_id}/stages/{stage_id}/scenes/{scene_id}/narration`

用途：读取场景讲解。

鉴权：Bearer access token；已登录用户（另有资源归属校验）。

实现：[backend/app/api/routes/magicclass_narration.py](../../backend/app/api/routes/magicclass_narration.py)，`get_scene_narration`。

Web 封装：`getMagicClassSceneNarration`（[webreact/src/data/api.js](../../webreact/src/data/api.js)）

Report whether this scene already has narration, and which job owns it.

参数：

| 位置 | 名称 | 类型 | OpenAPI 必填 | 默认值 / 约束 | 说明 |
| --- | --- | --- | --- | --- | --- |
| path | `course_id` | string | 是 | — | — |
| path | `workspace_id` | string | 是 | — | — |
| path | `stage_id` | string | 是 | — | — |
| path | `scene_id` | string | 是 | — | — |

请求体：无。

响应：

| HTTP | Content-Type | 结构 |
| --- | --- | --- |
| 200 | application/json | 动态响应；见下方补充与 response-contracts.md |
| 422 | application/json | 运行时为 [统一错误结构](integration.md#errors)（默认 OpenAPI 的 HTTPValidationError 不反映全局处理器） |

路由及同模块辅助函数显式抛出的业务错误（鉴权、服务内部和依赖还可能产生公共错误）：

| HTTP / 分支 | code / 异常 | 原因或 message 表达式 |
| --- | --- | --- |
| 503 | MAGICCLASS_FUSION_UNAVAILABLE | '受管 magic class 服务未启用' |

### `POST /api/v1/courses/{course_id}/workspaces/{workspace_id}/stages/{stage_id}/scenes/{scene_id}/narration`

用途：合成场景讲解。

鉴权：Bearer access token；已登录用户（另有资源归属校验）。

实现：[backend/app/api/routes/magicclass_narration.py](../../backend/app/api/routes/magicclass_narration.py)，`synthesize_scene_narration`。

Web 封装：`synthesizeMagicClassSceneNarration`（[webreact/src/data/api.js](../../webreact/src/data/api.js)）

Enqueue narration for one scene; the audio arrives as an artifact.

Answers 202 with a job reference because synthesis is queued, not inline.
Repeated calls for the same scene reuse the existing job rather than paying
for a second synthesis.

参数：

| 位置 | 名称 | 类型 | OpenAPI 必填 | 默认值 / 约束 | 说明 |
| --- | --- | --- | --- | --- | --- |
| path | `course_id` | string | 是 | — | — |
| path | `workspace_id` | string | 是 | — | — |
| path | `stage_id` | string | 是 | — | — |
| path | `scene_id` | string | 是 | — | — |
| header | `Idempotency-Key` | string / null | 否 | — | — |

请求体：`application/json`，必填；[NarrationIn](schemas.md#schema-narrationin)。

| 字段 | 类型 | 必须出现 | 默认值 / 约束 | 说明 |
| --- | --- | --- | --- | --- |
| `scene_id` | string | 是 | minLength=1; maxLength=192 | 场景标识 |
| `stage_id` | string | 是 | minLength=1; maxLength=192 | 舞台标识 |

请求结构示例（占位符需替换；业务约束见字段字典与流程）：

```json
{
  "scene_id": "<scene_id>",
  "stage_id": "<stage_id>"
}
```

响应：

| HTTP | Content-Type | 结构 |
| --- | --- | --- |
| 202 | application/json | 动态响应；见下方补充与 response-contracts.md |
| 422 | application/json | 运行时为 [统一错误结构](integration.md#errors)（默认 OpenAPI 的 HTTPValidationError 不反映全局处理器） |

路由及同模块辅助函数显式抛出的业务错误（鉴权、服务内部和依赖还可能产生公共错误）：

| HTTP / 分支 | code / 异常 | 原因或 message 表达式 |
| --- | --- | --- |
| 400 | MAGICCLASS_INVALID_REQUEST | '请求体中的场景标识与路径不一致' |
| 503 | MAGICCLASS_FUSION_UNAVAILABLE | '受管 magic class 服务未启用' |
| 400 | MAGICCLASS_INVALID_REQUEST | '讲解生成请求必须携带有效的 Idempotency-Key' |

### `POST /api/v1/courses/{course_id}/workspaces/{workspace_id}/stages/{stage_id}/whiteboard`

用途：按当前舞台 revision 保存完整白板快照。白板是舞台文档的一部分，不是浏览器本地草稿；读回通过 `GET /api/v1/courses/{course_id}/workspaces/{workspace_id}/stages/{stage_id}` 的 `document.stage.whiteboard[0]`。

鉴权：Bearer access token；已登录用户（另有资源归属校验）。

实现：[backend/app/api/routes/magicclass_whiteboard.py](../../backend/app/api/routes/magicclass_whiteboard.py)，`save_stage_whiteboard`。

Web 封装：`addMagicClassWhiteboard`（[webreact/src/data/api.js](../../webreact/src/data/api.js)），课堂组件 `NativeWhiteboard` 调用。

参数：

| 位置 | 名称 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- | --- |
| path | `course_id` | string | 是 | 课程 ID |
| path | `workspace_id` | string | 是 | 工作台 ID |
| path | `stage_id` | string | 是 | 舞台 ID |
| header | `Idempotency-Key` | string | 是 | 1–200 字符；重试必须复用同一个 key |
| header | `If-Match` | string | 是 | 当前 stage revision；接受 `7`、`"7"` 或 `W/"7"`，网关规范化后转发给受管服务 |

请求体（`application/json`，必填）：

```json
{
  "board": {
    "id": "<whiteboard_id>",
    "viewportSize": 1000,
    "viewportRatio": 0.5625,
    "background": {"type": "solid", "color": "#F7F3E8"},
    "elements": [
      {
        "id": "<element_id>",
        "type": "text",
        "left": 80,
        "top": 80,
        "width": 420,
        "height": 88,
        "rotate": 0,
        "content": "<p>极限存在的条件</p>",
        "defaultFontName": "PingFang SC",
        "defaultColor": "#153B34"
      }
    ]
  }
}
```

约束：

- 必须是**完整快照**；不支持只提交单个元素增量。
- `board.id` 非空字符串且不超过 192 字符；`viewportSize`、`viewportRatio` 必须为正数；`elements` 必须是数组，最多 2000 个元素。
- 元素结构由受管服务按 DSL 校验；网关只提前拒绝结构性不可能的请求，避免无效 payload 进入受管服务。
- 并发写入依赖 `If-Match`；revision 过期时返回 409，客户端应重新读取舞台后再保存，不得静默覆盖。

响应：

| HTTP | Content-Type | 结构 |
| --- | --- | --- |
| 200 | application/json | 受管服务返回的最新 `revision` 与 `board` 快照；字段可能随受管服务扩展，客户端应原样保存并回填 |
| 409 | application/json | [统一错误结构](integration.md#errors)，`code=MAGICCLASS_REVISION_CONFLICT` |
| 422 | application/json | 运行时为 [统一错误结构](integration.md#errors)（默认 OpenAPI 的 HTTPValidationError 不反映全局处理器） |

成功响应示例：

```json
{
  "revision": 8,
  "board": {
    "id": "<whiteboard_id>",
    "viewportSize": 1000,
    "viewportRatio": 0.5625,
    "elements": []
  }
}
```

路由及同模块辅助函数显式抛出的业务错误（鉴权、服务内部和依赖还可能产生公共错误）：

| HTTP / 分支 | code / 异常 | 原因或 message 表达式 |
| --- | --- | --- |
| 400 | MAGICCLASS_INVALID_REQUEST | '白板必须包含合法的 id' / '白板 viewportSize 必须是正数' / '白板 viewportRatio 必须是正数' / '白板 elements 必须是数组' / '白板元素过多' |
| 400 | MAGICCLASS_INVALID_REQUEST | '白板保存请求必须携带 If-Match（当前 revision）' / '白板保存请求必须携带 Idempotency-Key' |
| 409 | MAGICCLASS_REVISION_CONFLICT | 受管服务 revision 不匹配 |
| 503 | MAGICCLASS_FUSION_UNAVAILABLE | '受管 magic class 服务未启用' |

### `GET /api/v1/courses/{course_id}/workspaces/{workspace_id}/stages/{stage_id}/scenes/{scene_id}/quiz-attempt`

用途：读取测验作答。

鉴权：Bearer access token；已登录用户（另有资源归属校验）。

实现：[backend/app/api/routes/magicclass_quiz.py](../../backend/app/api/routes/magicclass_quiz.py)，`get_quiz_attempt`。

Web 封装：`getMagicClassQuizAttempt`（[webreact/src/data/api.js](../../webreact/src/data/api.js)）

参数：

| 位置 | 名称 | 类型 | OpenAPI 必填 | 默认值 / 约束 | 说明 |
| --- | --- | --- | --- | --- | --- |
| path | `course_id` | string | 是 | — | — |
| path | `workspace_id` | string | 是 | — | — |
| path | `stage_id` | string | 是 | — | — |
| path | `scene_id` | string | 是 | — | — |

请求体：无。

响应：

| HTTP | Content-Type | 结构 |
| --- | --- | --- |
| 200 | application/json | [QuizAttemptStateOut](schemas.md#schema-quizattemptstateout) |
| 422 | application/json | 运行时为 [统一错误结构](integration.md#errors)（默认 OpenAPI 的 HTTPValidationError 不反映全局处理器） |

200 响应顶层字段：

| 字段 | 类型 | 必须出现 | 默认值 / 约束 | 说明 |
| --- | --- | --- | --- | --- |
| `attempt_id` | string | 是 | — | — |
| `state` | object / null | 否 | — | — |

异常：公共鉴权 / 校验错误及依赖服务错误，见 [接入约定](integration.md#errors)。

### `POST /api/v1/courses/{course_id}/workspaces/{workspace_id}/stages/{stage_id}/scenes/{scene_id}/quiz-attempt`

用途：保存测验作答。

鉴权：Bearer access token；已登录用户（另有资源归属校验）。

实现：[backend/app/api/routes/magicclass_quiz.py](../../backend/app/api/routes/magicclass_quiz.py)，`save_quiz_attempt`。

Web 封装：`saveMagicClassQuizAttempt`（[webreact/src/data/api.js](../../webreact/src/data/api.js)）

参数：

| 位置 | 名称 | 类型 | OpenAPI 必填 | 默认值 / 约束 | 说明 |
| --- | --- | --- | --- | --- | --- |
| path | `course_id` | string | 是 | — | — |
| path | `workspace_id` | string | 是 | — | — |
| path | `stage_id` | string | 是 | — | — |
| path | `scene_id` | string | 是 | — | — |

请求体：`application/json`，必填；[QuizAttemptIn](schemas.md#schema-quizattemptin)。

| 字段 | 类型 | 必须出现 | 默认值 / 约束 | 说明 |
| --- | --- | --- | --- | --- |
| `attempt_id` | string | 是 | minLength=1; maxLength=128 | — |
| `phase` | enum ["draft", "submitted", "reviewed"] | 是 | — | — |
| `answers` | map<string, string / array<string>> | 否 | additionalProperties={"anyOf": [{"type": "string"}, {"items": {"type": "string"}, "type": "array"}]} | — |
| `results` | array<object> | 否 | — | — |
| `start_new_attempt` | boolean | 否 | default=false | — |

请求结构示例（占位符需替换；业务约束见字段字典与流程）：

```json
{
  "attempt_id": "<attempt_id>",
  "phase": "draft"
}
```

响应：

| HTTP | Content-Type | 结构 |
| --- | --- | --- |
| 200 | application/json | [QuizAttemptStateOut](schemas.md#schema-quizattemptstateout) |
| 409 | application/json | `QUIZ_ATTEMPT_CONFLICT`；测验状态回退或课堂归属冲突，回读当前作答后再决定操作 |
| 422 | application/json | 运行时为 [统一错误结构](integration.md#errors)（默认 OpenAPI 的 HTTPValidationError 不反映全局处理器） |

200 响应顶层字段：

| 字段 | 类型 | 必须出现 | 默认值 / 约束 | 说明 |
| --- | --- | --- | --- | --- |
| `attempt_id` | string | 是 | — | — |
| `state` | object / null | 否 | — | — |

异常：公共鉴权 / 校验错误及依赖服务错误，见 [接入约定](integration.md#errors)。

### `POST /api/v1/courses/{course_id}/discussion`

用途：运行圆桌讨论。

鉴权：Bearer access token；已登录用户（另有资源归属校验）。

实现：[backend/app/api/routes/magicclass_discussion.py](../../backend/app/api/routes/magicclass_discussion.py)，`run_discussion`。

Web 封装：`runMagicClassDiscussion`（[webreact/src/data/api.js](../../webreact/src/data/api.js)）

参数：

| 位置 | 名称 | 类型 | OpenAPI 必填 | 默认值 / 约束 | 说明 |
| --- | --- | --- | --- | --- | --- |
| path | `course_id` | string | 是 | — | — |
| header | `Idempotency-Key` | string / null | 否 | — | — |

请求体：`application/json`，必填；[DiscussionIn](schemas.md#schema-discussionin)。

| 字段 | 类型 | 必须出现 | 默认值 / 约束 | 说明 |
| --- | --- | --- | --- | --- |
| `prompt` | string | 是 | minLength=1; maxLength=4000 | — |

请求结构示例（占位符需替换；业务约束见字段字典与流程）：

```json
{
  "prompt": "<prompt>"
}
```

响应：

| HTTP | Content-Type | 结构 |
| --- | --- | --- |
| 202 | application/json | 动态响应；见下方补充与 response-contracts.md |
| 422 | application/json | 运行时为 [统一错误结构](integration.md#errors)（默认 OpenAPI 的 HTTPValidationError 不反映全局处理器） |

路由及同模块辅助函数显式抛出的业务错误（鉴权、服务内部和依赖还可能产生公共错误）：

| HTTP / 分支 | code / 异常 | 原因或 message 表达式 |
| --- | --- | --- |
| 503 | MAGICCLASS_FUSION_UNAVAILABLE | '受管 magic class 服务未启用' |
| 400 | MAGICCLASS_INVALID_REQUEST | '圆桌讨论请求必须携带有效的 Idempotency-Key' |

### `GET /api/v1/magicclass/fusion/providers`

用途：提供方状态。

鉴权：Bearer access token；已登录用户（另有资源归属校验）。

实现：[backend/app/api/routes/magicclass_provider.py](../../backend/app/api/routes/magicclass_provider.py)，`provider_status`。

Web 封装：`getMagicClassProviderStatus`（[webreact/src/data/api.js](../../webreact/src/data/api.js)）

参数：无 path / query / header 参数；Bearer 头按鉴权说明提供。

请求体：无。

响应：

| HTTP | Content-Type | 结构 |
| --- | --- | --- |
| 200 | application/json | 动态响应；见下方补充与 response-contracts.md |

异常：公共鉴权 / 校验错误及依赖服务错误，见 [接入约定](integration.md#errors)。

### `GET /api/v1/courses/{course_id}/magicclass-context`

用途：这门课已同步的知识点、章节与可用资料（脱敏，只含标题）。

鉴权：Bearer access token；已登录用户（另有资源归属校验）。

实现：[backend/app/api/routes/magicclass_course_context.py](../../backend/app/api/routes/magicclass_course_context.py)，`get_course_context`。

Web 封装：`getMagicClassCourseContext`（[webreact/src/data/api.js](../../webreact/src/data/api.js)）

这门课已同步的知识点、章节与可用资料（脱敏，只含标题）。

参数：

| 位置 | 名称 | 类型 | OpenAPI 必填 | 默认值 / 约束 | 说明 |
| --- | --- | --- | --- | --- | --- |
| path | `course_id` | string | 是 | — | — |

请求体：无。

响应：

| HTTP | Content-Type | 结构 |
| --- | --- | --- |
| 200 | application/json | [CourseContextOut](schemas.md#schema-coursecontextout) |
| 422 | application/json | 运行时为 [统一错误结构](integration.md#errors)（默认 OpenAPI 的 HTTPValidationError 不反映全局处理器） |

200 响应顶层字段：

| 字段 | 类型 | 必须出现 | 默认值 / 约束 | 说明 |
| --- | --- | --- | --- | --- |
| `course_id` | string | 是 | — | 关联课程标识 |
| `name` | string | 是 | — | 名称 |
| `code` | string | 否 | default="" | — |
| `semester` | string | 否 | default="" | — |
| `description` | string | 否 | default="" | 说明 |
| `knowledge_points` | array<[CourseKnowledgePointOut](schemas.md#schema-courseknowledgepointout)> | 否 | — | — |
| `chapters` | array<string> | 否 | — | — |
| `materials` | array<map<string, string>> | 否 | — | — |
| `sources` | map<string, string> | 否 | additionalProperties={"type": "string"} | — |
| `warnings` | array<string> | 否 | — | 警告列表；成功也需展示降级或缺失数据 |
| `synced` | boolean | 否 | default=false | — |
| `updated_at` | string | 否 | default="" | 最近更新时间 |

异常：公共鉴权 / 校验错误及依赖服务错误，见 [接入约定](integration.md#errors)。

### `GET /api/v1/magicclass/learning-space/status`

用途：独立学习空间状态。

鉴权：Bearer access token；已登录用户（另有资源归属校验）。

实现：[backend/app/api/routes/magicclass_learning_space.py](../../backend/app/api/routes/magicclass_learning_space.py)，`learning_space_status`。

Web 封装：`getLearningSpaceStatus`（[webreact/src/data/learningSpaceApi.js](../../webreact/src/data/learningSpaceApi.js)）

参数：无 path / query / header 参数；Bearer 头按鉴权说明提供。

请求体：无。

响应：

| HTTP | Content-Type | 结构 |
| --- | --- | --- |
| 200 | application/json | [MagicClassStatusOut](schemas.md#schema-magicclassstatusout) |

200 响应顶层字段：

| 字段 | 类型 | 必须出现 | 默认值 / 约束 | 说明 |
| --- | --- | --- | --- | --- |
| `enabled` | boolean | 是 | — | 是否启用 |
| `configured` | boolean | 否 | default=false | — |
| `available` | boolean | 否 | default=false | 当前能力是否可用 |
| `incompatible` | boolean | 否 | default=false | — |
| `degraded` | boolean | 否 | default=false | — |
| `compatibility` | string | 否 | default="unknown" | — |
| `compatibility_reason` | string / null | 否 | — | — |
| `service` | string | 否 | default="magicclass" | — |
| `version` | string | 否 | default="" | — |
| `version_source` | string | 否 | default="unknown" | — |
| `version_out_of_range` | boolean | 否 | default=false | — |
| `capabilities` | map<string, boolean> | 否 | additionalProperties={"type": "boolean"} | — |
| `unavailable_capabilities` | array<string> | 否 | — | — |
| `unavailable` | boolean | 否 | default=false | — |
| `embed_origin` | string / null | 否 | — | — |
| `browser_embed_available` | boolean | 否 | default=false | — |
| `browser_embed_reason` | string / null | 否 | — | — |
| `external_3d_available` | boolean | 否 | default=true | — |
| `poll_interval_ms` | integer | 否 | default=5000 | — |
| `poll_max_seconds` | integer | 否 | default=1800 | — |
| `checked_at` | string | 否 | default="" | — |
| `reason` | string / null | 否 | — | 原因 |

异常：公共鉴权 / 校验错误及依赖服务错误，见 [接入约定](integration.md#errors)。

## 课堂 AI 同学

原生课堂的同学发言与点名回答走本组接口。浏览器只提交**当前页正文**与连续性记忆，同学人设、模型与供应商凭据都由服务端补齐；响应中的 `usage.tokens` 由客户端累计预算。

| 方法 | 完整路径 | 用途 |
| --- | --- | --- |
| GET | `/api/v1/magicclass/classmates/roster` | 固定同学名单 |
| GET | `/api/v1/magicclass/classmates/budget` | 预算与长度口径 |
| POST | `/api/v1/magicclass/classmates/respond` | 当前页发言（可能返回空数组＝这次没人说话） |
| POST | `/api/v1/magicclass/classmates/ask` | 点名同学回答问题 |

鉴权与课程归属：需要 Bearer access token；`course_id` 必须对当前账号可见，否则 403 `FORBIDDEN`。受管课堂服务未启用时 503 `MAGICCLASS_NOT_ENABLED`，上游超时/失败按 503/502 返回，不泄漏内部地址或凭据。`roster`/`budget` 只要求登录；`respond`/`ask` 只接受真实课程，自主选题的 `__self_study__` 不是课程记录，调用会 403，需另补 session 级共享入口。

### `GET /api/v1/magicclass/classmates/roster`

返回服务端固定的四位同学：

```json
{"items":[{"id":"cm-xiaoyuan","name":"小圆","role":"peer","persona":"严谨的复习搭子…"}]}
```

`role` 目前恒为 `peer`；客户端不得自行添加或替换同学。

### `GET /api/v1/magicclass/classmates/budget`

```json
{"token_budget":240000,"memory_pages":8,"memory_lines":12,"question_chars":600,"answer_chars":2000}
```

服务端不记账，只给同一套口径；预算由客户端按课堂累计，超限时停止自动发言并关闭提问入口。

### `POST /api/v1/magicclass/classmates/respond`

```json
{
  "course_id": "course_db_2025",
  "scene": {"id":"scene-3","title":"关系模型","type":"slide","content":{"type":"slide","text":"…"},"actions":[]},
  "memory": {"pages":["实体关系"],"lines":[{"agentId":"cm-xiaoyuan","text":"上次说过主键。"}],"recentAgentIds":["cm-xiaoyuan"]},
  "language": "zh-CN"
}
```

- `scene.content.type` 必须等于 `scene.type`（`slide/quiz/interactive/pbl`），`content` 序列化后 ≤ 40000 字节，`actions` ≤ 20 条。
- `memory.pages` ≤ 8 条且每条 ≤ 200 字；`lines` ≤ 12 条且每条 ≤ 400 字；`recentAgentIds` ≤ 7 个；引用名单外的同学会被丢弃。
- 成功响应：

```json
{"success":true,"messages":[{"agentId":"cm-xiaoyuan","text":"这一页的关键是主键约束。"}],"routed":{"by":"llm","selected":["cm-xiaoyuan"]},"usage":{"tokens":120}}
```

`messages` 为空表示这一页没有同学开口；客户端不得自行补台词。

### `POST /api/v1/magicclass/classmates/ask`

在 `respond` 的字段基础上增加：

```json
{"agentId":"cm-xiaoman","question":"这里的第一个前提是什么？"}
```

- `agentId` 必须在名单内，否则 502 `MAGICCLASS_PROTOCOL_ERROR`，且不会请求上游。
- `question` 去除首尾空白后 1–600 字。
- 成功响应：

```json
{"success":true,"message":{"agentId":"cm-xiaoman","text":"前提是关系满足第一范式。"},"usage":{"tokens":88}}
```

客户端应把答案写回同一份记忆，避免下一位同学重复。测验页仍由上游拒绝直接给答案，客户端不得提示模型绕过。

### 客户端覆盖

| 平台 | 同学互动 | 游戏化进度 |
| --- | --- | --- |
| Web 原生课堂 | 调用上组后端网关：换页发言、允许沉默、点名、记忆与预算 | 原生 XP/等级/连击/成就/关卡地图 |
| Android | 上游课堂的 `ClassmatePanes` 内置发言、点名与预算；本次补齐课堂内 XP HUD | WebView 注入；首次访问页面 +12 XP，重复翻页不再加分 |
| iOS | 同上，`TrustedWebView` 注入同样的进度 HUD | 与 Android 相同的 WebView HUD；存储在课堂 WebView 内，独立于 Web 原生课堂，不跨设备同步 |
| HarmonyOS / 微信小程序 | 未接入课堂播放器，不涉及 | 未接入 |

Android/iOS 的课堂播放仍是受管课堂 WebView，同学回复由上游课堂内部路由；它们不直接调用本组 `/classmates/*`，因此浏览器/客户端都不需要模型凭据。Web 原生课堂是唯一使用本组网关的客户端。

<a id="learning-rooms"></a>
## 共同课堂协议与接入

以下 20 个接口属于 CampusMate 后端，统一使用 Bearer access token；路径不能改为 iframe 独立 Origin 的 /api。实现为 [learning_rooms.py](../../backend/app/api/routes/learning_rooms.py) 与 [LearningRoomRepository](../../backend/app/repositories/learning_room_repository.py)，Web 封装见 [learningRoomApi.js](../../webreact/src/data/learningRoomApi.js)。

权限按账号 UID 与课堂成员关系校验，不要求与发起人同校或预先选择学校；历史 teacher/admin 账号按普通学生身份参与。发起人创建后自动成为 accepted 成员；待接受邀请的用户不能读取课堂、课件或消息。每位发起人最多保留 20 个活动课堂；每个课堂的 pending 与 accepted 成员合计最多 8 人，包含发起人。

所有动态成功对象的完整字段、列表顺序和数据类型见[共同课堂响应](response-contracts.md#learning-rooms)。共同错误包括认证失败 401 `UNAUTHORIZED`、请求模型校验失败 422 `VALIDATION_FAILED`，及以下成员/状态错误：

| HTTP | code | 触发条件与处理 |
| --- | --- | --- |
| 404 | LEARNING_ROOM_ERROR | 课堂不存在、不是 accepted 成员，或邀请失效；回到课堂/邀请列表 |
| 403 | LEARNING_ROOM_ERROR | 已接受邀请的成员执行发起人专用操作 |
| 409 | LEARNING_ROOM_ERROR | 活动课堂数或成员数达到上限；已加入后尝试拒绝邀请；同一 client_id 改正文重发 |
| 410 | LEARNING_ROOM_ERROR | 成员仍为 accepted，但课堂已结束；停止轮询 |
| 422 | LEARNING_ROOM_ERROR | 邀请自己或场景索引超出课件范围 |

发起人结束课堂会同时清空归档并将所有成员置为 left，因此后续访问通常返回 404；客户端不能只处理 410。其余接口特有错误列在各节，body.request_id 可用于问题追踪。

接入顺序：读取本人 identity → 上传完整课件创建课堂 → 按 UID 校验并邀请同学 → 对方读取 invitations 并接受 → 双方读取课堂与 archive → 发起人更新 cursor、成员轮询 room/messages → 主动 leave。客户端保存自己已读取的最大消息 id 作为 after；满 100 条时继续读取，避免遗漏后续消息。课件/文字协议使用 HTTP 轮询，没有 SSE 或 WebSocket；新增音视频使用独立 RTC 媒体通道，见下文。消息重试复用 client_id，新的消息必须使用新的 client_id；创建课堂没有幂等键，重复提交会创建新课堂。

Web 已有课件、邀请、翻页及文字消息封装，尚未接入 RTC。Android 已接入共同课堂身份、原生讨论课堂、邀请、成员、消息、页码及 RTC 音视频，完整课件播放器未接入。HarmonyOS、微信小程序尚未适配共同课堂。本次原生构建与真机流程未验证。

### `GET /api/v1/magicclass/learning-space/identity`

用途：取得本人 UID 与显示名；只要求登录，没有额外参数或请求体。成功返回 200 Identity。

Web 封装：`getLearningIdentity`（[webreact/src/data/learningRoomApi.js](../../webreact/src/data/learningRoomApi.js)）

脱敏响应：`{"uid":"usr_host_example","name":"同学甲"}`。

### `GET /api/v1/magicclass/learning-space/students/{uid}`

用途：校验邀请对象。path 参数 uid 为账号唯一 ID，服务端去除首尾空白；没有请求体。目标必须存在且启用，历史角色按普通学生处理。成功返回 200 Identity，只暴露 UID 和显示名。

Web 封装：`findLearningStudent`（[webreact/src/data/learningRoomApi.js](../../webreact/src/data/learningRoomApi.js)）

例如读取 /students/usr_guest_example，响应 `{"uid":"usr_guest_example","name":"同学乙"}`。目标不存在或停用返回 404 `STUDENT_UID_NOT_FOUND`；本人 UID 返回 422 `INVALID_INVITATION`。该预检不替代邀请时的权限和有效性校验。

### `GET /api/v1/magicclass/learning-space/rooms`

用途：取得本人已加入且活动的课堂。没有 query 参数或请求体，不包含仅收到邀请的课堂。成功返回 200 `{items:RoomSummary[]}`，最多 100 条，按创建时间降序，无分页参数。

Web 封装：`listLearningRooms`（[webreact/src/data/learningRoomApi.js](../../webreact/src/data/learningRoomApi.js)）

脱敏响应：`{"items":[{"id":"room_example","title":"共同复习","host_uid":"usr_host_example","created_at":"2026-10-05T00:00:00+00:00"}]}`。

### `POST /api/v1/magicclass/learning-space/rooms`

用途：上传完整课件并创建课堂。`multipart/form-data` 请求的 title、stage_id、file 均必填，见[创建表单](schemas.md#schema-body-create-room-api-v1-magicclass-learning-space-rooms-post)。title 长度 1–200，stage_id 长度 1–128；服务端去除首尾空白。file 最大 64 MB，文件名与 MIME 不是验证依据。

归档必须包含 JSON manifest.json，其 stage 为对象、scenes 为 1–1000 个对象，且每个场景的 content 为对象。归档最多 10000 个条目，声明的解压后大小合计最多 256 MB，manifest.json 最多 4 MB。客户端应在课件完整生成后上传已有 .maic.zip。

Web 封装：`createLearningRoom`（[webreact/src/data/learningRoomApi.js](../../webreact/src/data/learningRoomApi.js)）

示例表单：title=共同复习、stage_id=stage_example、file=完整课堂.maic.zip 的二进制文件。成功返回 201 RoomRecord，例如：

```json
{"id":"room_example","title":"共同复习","stage_id":"stage_example","host_uid":"usr_host_example","scene_index":0,"scene_count":2,"active":1,"created_at":"2026-10-05T00:00:00+00:00","members":[{"uid":"usr_host_example","name":"同学甲","status":"accepted"}]}
```

上传超限返回 413 `CLASSROOM_ARCHIVE_TOO_LARGE`；无效或解压后过大的归档返回 422 `INVALID_CLASSROOM_ARCHIVE`；全空白 title/stage_id 返回 422 `INTERNAL_ERROR`（现有实现的错误码）；20 个活动课堂上限返回 409 `LEARNING_ROOM_ERROR`。没有 Idempotency-Key 语义，超时后应先回读 rooms 确认，再决定重试。

### `GET /api/v1/magicclass/learning-space/invitations`

用途：读取本人待接受邀请。没有参数或请求体；只列出活动课堂且发起人账号启用的邀请。成功返回 200 `{items:InvitationRecord[]}`，最多 100 条，按更新时间降序，不提供分页参数。

Web 封装：`listLearningInvitations`（[webreact/src/data/learningRoomApi.js](../../webreact/src/data/learningRoomApi.js)）

脱敏响应：`{"items":[{"room_id":"room_example","title":"共同复习","host_uid":"usr_host_example","host_name":"同学甲","updated_at":"2026-10-05T00:00:00+00:00"}]}`。

### `POST /api/v1/magicclass/learning-space/rooms/{room_id}/invitations`

用途：发起人邀请同学。path 参数 room_id 为课堂 ID；JSON body 见 [InvitationIn](schemas.md#schema-invitationin)，例如 `{"uid":"usr_guest_example"}`。uid 必填，长度 1–128，去除首尾空白后不能为空。

Web 封装：`inviteLearningStudent`（[webreact/src/data/learningRoomApi.js](../../webreact/src/data/learningRoomApi.js)）

目标必须存在、启用且不是本人。成功返回 200，例如 `{"uid":"usr_guest_example","status":"pending"}`。重复邀请 pending/accepted 成员返回原状态，不占新名额；declined/left 成员可重新邀请。不存在的目标使用 404 `LEARNING_ROOM_ERROR`，与 students 预检的错误码不同；本人 UID 使用 422 `LEARNING_ROOM_ERROR`。其他权限与 8 人上限见共同错误表。

### `POST /api/v1/magicclass/learning-space/invitations/{room_id}/accept`

用途：本人接受有效邀请。path 参数 room_id 必填，没有请求体；仅本人 pending/accepted 成员关系可操作。成功返回 200 RoomRecord，字段与创建课堂的示例一致。

Web 封装：`acceptLearningInvitation`（[webreact/src/data/learningRoomApi.js](../../webreact/src/data/learningRoomApi.js)）

重复接受已加入的活动课堂可返回同一课堂；拒绝后或发起人结束后再接受返回 404 `LEARNING_ROOM_ERROR`，不能据此进入归档下载流程。

### `POST /api/v1/magicclass/learning-space/invitations/{room_id}/decline`

用途：本人拒绝待接受邀请。path 参数 room_id 必填，没有请求体。成功返回 204，无响应体。

Web 封装：`declineLearningInvitation`（[webreact/src/data/learningRoomApi.js](../../webreact/src/data/learningRoomApi.js)）

邀请不存在、已拒绝或失效返回 404 `LEARNING_ROOM_ERROR`；已经 accepted 时返回 409 `LEARNING_ROOM_ERROR`，须使用 leave。客户端不能将此接口当作可重复成功的删除操作。

### `GET /api/v1/magicclass/learning-space/rooms/{room_id}`

用途：accepted 成员读取活动课堂、共享页码和成员。path 参数 room_id 必填，没有请求体。成功返回 200 RoomRecord，字段与创建示例一致；members 只包含 pending/accepted 成员。

Web 封装：`getLearningRoom`（[webreact/src/data/learningRoomApi.js](../../webreact/src/data/learningRoomApi.js)）

成员可轮询 scene_index 决定是否跟随发起人翻页，pending 邀请不能读取本接口。成员状态与结束错误见共同错误表。

权限、课堂字段与成员列表在同一个读取快照中取得，避免并发结束课堂时返回 active=1 却无成员的半更新结果。

### `GET /api/v1/magicclass/learning-space/rooms/{room_id}/archive`

用途：accepted 成员下载创建时的完整课件。path 参数 room_id 必填，没有请求体。成功为 200 `application/zip` 和 `Cache-Control: no-store`，响应体是二进制归档，未设置 Content-Disposition。

Web 封装：`getLearningArchive`（[webreact/src/data/learningRoomApi.js](../../webreact/src/data/learningRoomApi.js)）

客户端按 Blob/二进制读取 .maic.zip，不可用 JSON 解析；失败时仍按统一 JSON 错误信封处理。无成员权限或已离开通常返回 404 `LEARNING_ROOM_ERROR`。

权限检查与归档读取共用同一个 SQLite WAL 读取快照。已获授权的在途读取与结束课堂交错时仍返回完整 ZIP，后续新请求拒绝访问；不能以 200 空文件表示课堂结束。

### `PATCH /api/v1/magicclass/learning-space/rooms/{room_id}/cursor`

用途：发起人更新共享场景索引。path 参数 room_id 必填；JSON body 见 [CursorIn](schemas.md#schema-cursorin)，例如 `{"scene_index":1}`。scene_index 必须是 0 起的非负整数，并小于当前 scene_count。成功返回 204，无响应体；重复写同一索引保持同一值。

Web 封装：`setLearningCursor`（[webreact/src/data/learningRoomApi.js](../../webreact/src/data/learningRoomApi.js)）

普通 accepted 成员返回 403 `LEARNING_ROOM_ERROR`；索引超过课件范围返回 422 `LEARNING_ROOM_ERROR`，模型类型或非负约束不合法则是 422 `VALIDATION_FAILED`。

### `GET /api/v1/magicclass/learning-space/rooms/{room_id}/messages`

用途：accepted 成员增量读取消息。path 参数 room_id 必填；query after 为 0–9223372036854775807 的整数，默认 0，仅返回消息 id > after 的记录。超出范围返回 422 `VALIDATION_FAILED`。成功返回 200 `{items:MessageRecord[]}`，按 id 升序最多 100 条。

Web 封装：`getLearningMessages`（[webreact/src/data/learningRoomApi.js](../../webreact/src/data/learningRoomApi.js)）

脱敏响应：`{"items":[{"id":1,"uid":"usr_guest_example","name":"同学乙","content":"一起看第二页","created_at":"2026-10-05T00:00:00+00:00"}]}`。下一次将 after 设为最大已收 id；客户端按 id 去重。空列表仅表示暂无更新，没有实时通道或总量字段。

权限检查与消息列表共用同一个读取快照；结束后的新请求继续使用共同错误表中的 404/410。

### `POST /api/v1/magicclass/learning-space/rooms/{room_id}/messages`

用途：accepted 成员发送文字消息。path 参数 room_id 必填；JSON body 见 [MessageIn](schemas.md#schema-messagein)，例如 `{"content":"一起看第二页","client_id":"msg_example"}`。content 长度 1–2000，去除首尾空白后不能为空；client_id 长度 1–128，不做自动 trim。

Web 封装：`sendLearningMessage`（[webreact/src/data/learningRoomApi.js](../../webreact/src/data/learningRoomApi.js)）

成功返回 201，例如 `{"id":1,"content":"一起看第二页","created_at":"2026-10-05T00:00:00+00:00"}`。同一成员、同一课堂的 client_id 去重；同一 ID 与相同正文重试返回原消息；同一 ID 改正文返回 409 `LEARNING_ROOM_ERROR`，避免误报发送成功。新消息使用新 ID。空白或超长正文返回 422 `VALIDATION_FAILED`。Web 现有重试已按正文生成 ID；Android 按课堂及正文保留重试 ID，其余两端待适配。

<a id="classroom-supervision"></a>
## 共同课堂专注监督

共同课堂的专注监督只同步粗粒度状态，不建立第二条音视频或人脸通道。端侧有能力的客户端（当前为 Android）进入课堂后每 15 秒上报一次在线心跳；只有用户明确开启且摄像头已授权时才做本机识别，并把状态升级为端侧观察结果。Web 在共同课件打开期间按页面可见性与交互间隔上报，交互包括外层页面和学习空间播放器里的点击、按键与滚动。页面可见性和操作间隔只提供活动线索。离开共同课件或关闭观察后，Web 停止上报，最后一条状态按服务端超时规则失效。iOS、HarmonyOS、微信小程序未接入时不上报，发起人看到“状态超时”。服务端不接收画面、人脸、音频、逐帧结果或专注度评分。

状态枚举：

| state | 含义 | 客户端展示 |
| --- | --- | --- |
| `FOCUSED` | 可观察到学习行为，或页面可见且近期有交互 | 专注听课 |
| `POSSIBLY_DISTRACTED` | 短时切走、长时间无操作、停止学习行为 | 可能分心 |
| `DISTRACTED` | 持续手机交互、明显低头/困倦 | 明显分心 |
| `AWAY` | 不在座位、页面隐藏超过 1 分钟、App 退到后台 | 暂时离开 |
| `UNKNOWN` | 未开启观察、模型不可用或尚无稳定信号 | 状态未知 |

`source` 只能为 `ON_DEVICE`、`PAGE_VISIBILITY` 或 `HEARTBEAT`。超过 45 秒没有新上报，监督接口把成员标为 `online=false`，不继续展示旧状态；客户端应继续上报或主动把状态改为 `AWAY`。

### `PUT /api/v1/magicclass/learning-space/rooms/{room_id}/attention`

用途：accepted 成员上报自己的状态。path 参数 `room_id` 必填；JSON body 为 `{"state":"POSSIBLY_DISTRACTED","source":"ON_DEVICE"}`。成功 200 [AttentionReportOut](schemas.md#schema-attentionreportout)：

```json
{"state":"POSSIBLY_DISTRACTED","updated_at":"2026-11-15T02:00:00+00:00","teacher_reminder":null}
```

持续异常达到阈值时，服务端在同一响应返回老师提醒，客户端可直接展示并朗读，无需额外轮询：

```json
{"state":"DISTRACTED","updated_at":"2026-11-15T02:00:00+00:00","teacher_reminder":{"id":12,"from_uid":null,"target_uid":"usr_guest_example","kind":"TEACHER","content":"同学，老师看到你分心了。课堂还在继续，把注意力放回这一页。","created_at":"2026-11-15T02:00:00+00:00"}}
```

自动提醒规则：`DISTRACTED` 持续 30 秒、`POSSIBLY_DISTRACTED` 持续 60 秒、`AWAY` 持续 45 秒后各生成一条；同一同学两次自动提醒至少间隔 240 秒，每堂最多 4 条。状态恢复到 `FOCUSED` 会清空持续计时，不会在下一轮立即重复提醒。该时间是服务端根据上报时间计算的辅助阈值，不是对学生心理或学习效果的判断。

错误：未登录 401 `UNAUTHORIZED`；课堂不存在、不是 accepted 成员 404 `LEARNING_ROOM_ERROR`；课堂已结束 410；状态/来源不在枚举或长度不符 422 `VALIDATION_FAILED`。

Web 封装：`reportLearningAttention`（[learningRoomApi.js](../../webreact/src/data/learningRoomApi.js)）；Android 封装：`LearningRoomApi.reportAttention`。

### `GET /api/v1/magicclass/learning-space/rooms/{room_id}/supervision`

用途：读取监督快照。query `after` 为上次已读提醒 ID（默认 0）。所有 accepted 成员都能读取自己的状态和发给自己的提醒；只有发起人返回其他成员名单、课堂统计与全部提醒。响应 [SupervisionOut](schemas.md#schema-supervisionout)：

```json
{
  "me": {"uid":"usr_guest_example","name":"同学乙","is_host":false,"state":"FOCUSED","source":"PAGE_VISIBILITY","updated_at":"2026-11-15T02:00:00+00:00","online":true,"attention_age_seconds":8},
  "members": [],
  "stats": null,
  "teacher_summary": null,
  "teacher_name": "小伴老师",
  "nudges": []
}
```

发起人的 `members` 包含全部 accepted 成员（包括自己），`stats` 只统计除发起人外的成员，字段为 `total`、`online`、`focused`、`needs_attention`；`teacher_summary` 为一句中文摘要，含专注、需提醒、状态未知和状态超时人数，同样不含发起人。非发起人的 `members` 恒为空数组，`stats`/`teacher_summary` 为 `null`，`nudges` 只含发给自己的或全班的提醒。提醒按 ID 升序，`after` 用于增量拉取，首次同步建议先记录最大 ID 再展示新提醒，避免把历史提醒当成实时打断。

错误：403/404/410 同其他共同课堂成员接口；`after` 超出范围返回 422。

Web 封装：`getLearningSupervision`；Android：`LearningRoomApi.supervision`。

### `POST /api/v1/magicclass/learning-space/rooms/{room_id}/nudges`

用途：发起人向一位同学或全班发送老师提醒。JSON body `{"target_uid":"usr_guest_example","content":"看回第三页，老师等你。"}`；`target_uid` 为空表示全班广播，`content` 为空时由服务端按目标状态生成默认话术，最长 200 字，去除首尾空白后不能为空。成功 201 [NudgeOut](schemas.md#schema-nudgeout)：

```json
{"id":13,"from_uid":"usr_host_example","target_uid":"usr_guest_example","kind":"HOST","content":"看回第三页，老师等你。","created_at":"2026-11-15T02:00:00+00:00"}
```

普通成员调用返回 403；目标不是当前课堂 accepted 成员返回 404；不能通过 UID 给课堂外的人发提醒。提醒只写入课堂轮询数据，不走 RTC 媒体通道；Web/Android 学生端会在轮询监督接口时收到并显示，Android 同时用系统 TTS 朗读。发起人自己不会收到发给别人的私人提醒。

Web 封装：`sendLearningNudge`；Android：`LearningRoomApi.nudge`。

**隐私边界**：服务端和数据库只保存状态枚举、来源、时间与提醒文本；不保存画面、人脸特征、音频或逐帧置信度。端侧观察默认关闭，必须由用户主动开启；关闭后应立即上报 `AWAY` 或停止写入。浏览器端不使用摄像头，只按页面可见性和最近交互推断状态，不能等同于端侧视觉识别。

**客户端覆盖**：Android 已接入在线心跳、端侧观察、发起人名单、提醒与朗读；课堂麦克风开启时不自动朗读私人提醒，避免经 RTC 传给其他同学。Web 已接入页面级上报、发起人名单与文字/语音提醒；iOS 当前只有文字课堂，尚未接入 RTC 与专注观察；HarmonyOS、微信小程序未接入共同课堂。Android 原生编译、真机摄像头与 TTS、Web 语音提醒在真实浏览器的手势策略仍需验收，不能据此宣称全端完成。

### `POST /api/v1/magicclass/learning-space/rooms/{room_id}/leave`

用途：accepted 成员主动离开。path 参数 room_id 必填，没有请求体。成功返回 204，无响应体。普通成员离开后不能再读取课件或消息，但发起人可重新邀请；发起人离开会结束整个课堂、清空共享归档、将全部成员置为 left。

Web 封装：`leaveLearningRoom`（[webreact/src/data/learningRoomApi.js](../../webreact/src/data/learningRoomApi.js)）

其他成员随后应停止轮询。重复离开通常返回 404 `LEARNING_ROOM_ERROR`；邀请列表与活动课堂列表不再包含已结束课堂。

<a id="classroom-rtc"></a>
## Android 多人实时音视频

音视频使用火山 RTC SDK 3.60.104.300 的 `RTCEngine`，所有 accepted 同学都有发布/订阅权限，分别决定是否开启麦克风与摄像头。课堂及成员继续使用上述数据库记录，没有第二套成员表。媒体经过 RTC 传输，不通过本站 HTTP 轮询或 FastAPI 转发。文字/页码仍为 HTTP 增量轮询，音视频流及开关变化由 RTC 事件通知其他同学。

服务端配置 `VOLC_RTC_APP_ID`（24 位字母数字）与 `VOLC_RTC_APP_KEY`，必须来自已开通 RTC 的同一个应用；AppKey 不下发、不写入日志。普通多人通话不依赖 Focus AI VoiceChat、Seeduplex 或 AK/SK。`available=true` 只表示配置格式满足要求，不保证云服务开通/余额、设备或网络可用。

配置修改后需重启后端。`VOLC_RTC_TOKEN_TTL_SECONDS`、`VOLC_RTC_AGENT_USER_ID` 属于 Focus AI 语音配置项，共同课堂不读取它们，固定使用 120 秒凭证、60 秒续期及本人 UID。原生讨论课堂的创建、邀请和文字不要求 RTC 配置，也不依赖 `magicclass-service`、独立 `magicclass-app` 或课堂生成模型；只有进入音视频需要可用 RTC 配置及云服务。

Android 入口为“课程 → 同学一起学”，支持创建讨论课堂及进入 Web 已有课堂的通话；Web 本轮未实现 RTC 客户端，不能与 Android 做音视频互通。HarmonyOS、微信小程序未接入共同课堂。Android 完整课件播放器仍待接入，本轮显示已有课堂的共享页码，支持发起人翻页。原生编译及真机音视频未验证，不能声称已达到某个实测延迟。

接入顺序：Bearer 登录 → identity、rtc/status、rooms、invitations → 创建 native 或接受邀请 → 请求 rtc-token → 按返回 app_id、room_id、user_id、token 入 RTC 房 → SDK 成功回调后显示通话中 → 单独授权并开启所需设备 → 60 秒后再次请求 rtc-token 并 `updateToken` → 断开 RTC 或主动 leave。`joinRoom` 返回 0 仅表示请求已接受，不能代替成功回调。严禁用本地任意 UID、通配房间或 URL query Token 替代服务端给定身份。

RTC Token 有效期及全部发布/订阅权限均为 120 秒；提前 60 秒续期，SDK 的入房/发布/订阅权限到期提醒也触发去重续期。每次签发重新验证 accepted 成员与活动课堂，未接受/已离开/已结束返回 404，旧 accepted 结束态可为 410。官方 Android 每 3 秒完成一轮非重叠状态轮询（另加请求耗时），发现权限失效立即销毁 RTC；暂时断网续期采用 1/2/4/8 秒退避，凭证到期前停止通话。

**撤销边界**：leave 不调用云端封禁 API，已签发 Token 不能被本站即时收回；不遵循官方客户端状态检查的 SDK 使用方最多仍可使用剩余 120 秒。安全要求必须即时撤销时，另接云端房间/用户封禁并验证重入限制，不能只依赖客户端按钮或停止续期。签发不写进程内会话表，可由多个后端 worker 使用同一配置签发；人数/课堂数检查和写入通过 SQLite `BEGIN IMMEDIATE` 保持原子性。

客户端默认关闭音频和视频采集，不因拒绝摄像头权限禁止开麦，也不因拒绝麦克风权限禁止开摄像头。后台通过前台服务与持续通知保持语音，停止摄像头，回到前台不自动重新开启摄像头；通知提供断开动作。视频发送 640×360、15fps、最高 500kbps；小画面订阅 320×180、15fps，按需多路编码并允许弱网回退为音频。网络 RTT 只是 SDK 网络诊断，不是端到端音频/视频延迟。

Android 在服务就绪后才入会/开麦；旧页面和旧服务回调不能停止新通话。初次连接及重连均以房间成功回调为准，不能把传输连接恢复当作入会；重连中允许立即关闭现有采集，设备授权结果还须匹配本次通话代次。独立 Token 到期看门狗与网络请求并行，超时即停止并取消续期，不等待重试请求返回。

### `GET /api/v1/magicclass/learning-space/rtc/status`

要求 Bearer 登录；无额外参数或请求体。成功 200 [ClassroomRtcStatusOut](schemas.md#schema-classroomrtcstatusout)。例如 `{"available":true,"provider":"volcengine","max_members":8,"reason":null}`；未配置时仍返回 200，available=false，reason 为提示文本。此接口不返回 AppKey、Token 或 AK/SK；认证错误 401 `UNAUTHORIZED`。

### `POST /api/v1/magicclass/learning-space/rooms/native`

要求 Bearer 登录；无需绑定课程或配置 RTC。JSON body 为 [NativeRoomIn](schemas.md#schema-nativeroomin)，例如 `{"title":"期末复习讨论"}`。title 必填，长度 1–200，去除首尾空白后不能为空。成功 201 返回与创建课件课堂相同的 RoomRecord：

```json
{"id":"room_example","host_uid":"usr_host_example","title":"期末复习讨论","stage_id":"native-discussion","scene_index":0,"scene_count":1,"active":1,"created_at":"2026-10-15T00:00:00+00:00","members":[{"uid":"usr_host_example","name":"同学甲","status":"accepted"}]}
```

创建一个包含单场景的占位课件归档，复用 archive、邀请、成员、消息、leave 等既有协议。20 堂活动上限返回 409 `LEARNING_ROOM_ERROR`，无效标题返回 422 `VALIDATION_FAILED`，未登录 401。创建没有幂等键；网络超时先回读 rooms，不盲目重复创建。

### `POST /api/v1/magicclass/learning-space/rooms/{room_id}/rtc-token`

要求 Bearer 登录与当前课堂 accepted 成员关系；path room_id 必填，无请求体或 query 参数。客户端不能指定 RTC 身份。相同接口用于初次入会与续期，成功 200 [ClassroomRtcTokenOut](schemas.md#schema-classroomrtctokenout)，响应 `Cache-Control: no-store`：

```json
{"provider":"volcengine","app_id":"0123456789abcdef01234567","room_id":"class_example_hash","user_id":"usr_host_example","token":"<short-lived-rtc-token>","expires_at":1800000120,"refresh_after_seconds":60}
```

expires_at 为 UTC Unix 秒，不是有效时长。room_id 由本站课堂 ID 的 SHA-256 摘要加 `class_` 命名空间生成，与 Focus AI 房间隔离；user_id 固定为当前账号 UID。不同成员进入同一 RTC 房间但各持有本人 Token；不要持久化或共享 Token。同 UID 在多个设备进同房可能导致先前设备被挤出，客户端显示断开并让用户重新选择设备。

错误：401 `UNAUTHORIZED`；404 `LEARNING_ROOM_ERROR`（包括 pending、非成员、已离开及通常的结束态）；410 `LEARNING_ROOM_ERROR`（课堂结束但仍保留 accepted 关系）；503 `CLASSROOM_RTC_UNAVAILABLE`（RTC AppId/AppKey 缺失或格式无效）。配置错误示例 `{"code":"CLASSROOM_RTC_UNAVAILABLE","message":"课堂音视频尚未配置，请联系服务维护者","details":null,"request_id":"req_example"}`。网络暂时失败可以在凭证到期前有界重试；权限错误应停止通话，不能继续拿旧 Token 自动重入。

<a id="classroom-rtc-handoff"></a>
### 双账号联调与故障定位

准备两个不同的本站账号 A（发起人）、B（受邀同学），分别持有本人的 Bearer access token。下表所有路径均以 `/api/v1/magicclass/learning-space` 为前缀；JSON 请求带 `Content-Type: application/json`，无请求体的 POST 不需要构造空字段。示例 ID 必须替换为实际响应，不能复制其他成员的 RTC Token。

| 顺序 | 调用者与请求 | 预期结果与下一步 |
| --- | --- | --- |
| 1 | A、B 各自 `GET /identity`；任一账号 `GET /rtc/status` | 保存各自 uid；available=false 时先修复后端 RTC 配置，仍可测试文字功能 |
| 2 | A `POST /rooms/native`，body 为 `{"title":"双人联调"}` | 201 RoomRecord；保存顶层 id 作为业务课堂 ID R，A 已是 accepted |
| 3 | A `POST /rooms/R/invitations`，body 为 `{"uid":"<B的uid>"}` | 200，B 的状态 pending；此时 B 请求课堂详情或 rtc-token 应为 404 |
| 4 | B `GET /invitations`，再 `POST /invitations/R/accept` | 200 RoomRecord，B 成为 accepted；双方 `GET /rooms/R` 可见 accepted 成员 |
| 5 | A、B 各自 `POST /rooms/R/rtc-token` | 各返回 200、no-store；两份响应的 app_id/room_id 相同，user_id 各为本人，token 分别绑定本人 |
| 6 | 两台 Android 使用各自响应加入 RTC，等待 SDK 成功回调 | 初始不采集；分别测试只开麦、只开摄像头、双开及全部关闭，核对对方接收状态 |
| 7 | 双方在 60 秒后重新 `POST /rooms/R/rtc-token`，更新 SDK Token | 200 新凭证；持续通话跨越多次 120 秒有效期，不能只验证首次签发 |
| 8 | B `POST /rooms/R/leave`；A 最后执行同路径 | 各成功操作为 204；B 离开后续期 404；A 离开结束整堂课，原成员的新读取/续期通常为 404 |

业务 classroom ID（RoomRecord.id）用于 HTTP 路径；SDK room_id 必须取 rtc-token 响应的 room_id。本站 Bearer access token 用于 HTTP 鉴权，RTC Token 只交给 SDK；两者不能互换。不要自行推算房间名，也不要让受邀者复用发起人的 user_id 或 token。

仅断开 RTC、通知栏停止通话或离开通话页面会释放本机媒体资源，不会自动调用业务 leave；仍可保留 accepted 课堂关系、读取消息及稍后重新入会。显式“离开课堂”才调用 leave；发起人的此操作会结束全体成员的课堂。断开后须取消本次通话续期，防止旧任务覆盖后续新通话。

| 现象 | 核对与处理 |
| --- | --- |
| status 为 false 或 rtc-token 为 503 CLASSROOM_RTC_UNAVAILABLE | 检查后端运行环境中的 AppId/AppKey、格式及配置修改后是否重启；不要把密钥写进客户端 |
| status 为 true、签发成功，但 SDK 入房失败 | 配置状态不验证 AppKey 正确性；核对同一 RTC 应用、云服务状态、后端系统时间、响应的 room_id/user_id 和 SDK 错误码；HTTP 200 不能代表云端入会成功 |
| B 收到邀请后 rtc-token 为 404 | 确认 B 已接受邀请、请求使用 B 的 Bearer、路径为 RoomRecord.id，并确认课堂仍活动；pending 没有入会权限 |
| 401，或续期返回 404/410 | 401 处理本站登录失效；404/410 停止采集、续期及状态轮询，返回课堂列表，不用旧凭证自动重入 |
| 一两分钟后断开 | 检查续期 HTTP、SDK updateToken 与到期提醒是否处理，区分登录失效、成员退出和网络失败；不要通过调大 Focus AI 的 TTL 掩盖问题 |
| 能看到成员但没有声音/画面 | 成员列表只代表业务加入；检查 SDK 入会回调、本人及对方采集开关、系统权限、订阅事件和媒体网络；Android 默认关闭两项采集，后台关闭摄像头 |
| 同账号另一设备入会后原设备断开 | 同 UID 同房存在设备冲突；用两个不同账号验证双向通话，原设备停止自动重入以免反复互踢 |
| API 正常但通话延迟/卡顿 | 分别记录 SDK 网络/丢包诊断和实测端到端延迟；媒体不经本站 API，提高 HTTP 轮询频率不能改善媒体延迟 |

排查 HTTP 问题时保留错误 code、request_id、时间及脱敏的业务课堂 ID；RTC 问题记录 SDK 错误码、网络类型、端系统与 SDK 版本。不要采集 AppKey、Bearer、RTC Token 或含这些字段的完整请求/响应日志。

### 发布验收与验证边界

至少两台 Android 真机核对声音/画面双向互通、只开麦/只开摄像头/全部关闭、权限拒绝、回声、前后摄像头、锁屏与通知断开；随后进行 8 人持续 30 分钟、跨 Wi-Fi/蜂窝切网、丢包、至少两轮 Token 续期、离开与发起人结束测试。应单独测量端到端语音/视频延迟、卡顿与恢复时间；后端单元测试不提供这些指标。

后端相关自动化测试覆盖配置检查、鉴权与成员隔离、Token 格式/签名/范围/有效期、人数并发上限、消息幂等冲突及并发结束时读取的一致性，运行命令见[后端说明](../../backend/README.md#android-多人音视频共同课堂)。这不代表整套后端或云端链路已经没有问题；当前 Android 原生编译、真实云端签名接受情况、真机音视频、8 人容量与弱网质量仍待验收，不能承诺实测低延迟或绝对稳定。

<a id="self-classroom"></a>
## 自主选题与个人资料

新增五个自主选题接口，均要求 Bearer access token 且 role=student，其他角色403；不要求课程选课关系。服务端以当前 user_id 和内部范围 `__self_study__` 隔离资料与课堂。鉴权失败401，参数校验422，错误均使用[统一错误信封](integration.md#errors)；经典生成服务、受管资料服务的不可用/超时错误沿用对应服务处理，客户端不要无限自动重试。

课程经典生成前计划也加入本人在该课程上传并已提取、text_chars>0 的资料（最多读取前50条）；资料服务读取失败会加入 warnings。generate/retry 对 selected_material_ids 中未由课程源解析的 ID 再通过受管服务鉴权解析，正文按上下文预算截断后合并；未解析项通过 materials_unresolved/materials_warning 回传。自主选题对未解析资料直接拒绝生成，避免把未读资料当成已使用。

Android 已有自主选题、上传和 WebView 调用源码；Web、HarmonyOS、微信小程序尚未接入自主选题五个接口。课程/个人待办新增可空字段兼容已有调用；本次未进行 Android 原生编译或真机验收。

### `GET /api/v1/self-classroom/status`

用途：自主选题课堂状态。

鉴权与前置条件：已登录学生，按本人自主选题范围隔离，见上节。

无请求体。返回 MagicClassStatusOut；enabled/configured/available 与可展示 URL 的能力应分别判断，配置要求沿用经典课堂。

响应：

| HTTP | Content-Type | 结构 |
| --- | --- | --- |
| 200 | application/json | [MagicClassStatusOut](schemas.md#schema-magicclassstatusout) |

### `POST /api/v1/self-classroom/generate`

用途：生成自主选题课堂。

鉴权与前置条件：已登录学生，按本人自主选题范围隔离，见上节。

请求体：JSON [MagicClassGenerateRequest](schemas.md#schema-magicclassgeneraterequest)。learning_objective 去空白后必须非空，否则 HTTP400「请先输入想学的内容」。mode、current_difficulty、desired_duration_minutes、difficulty_level、wants_more_practice、selected_material_ids 等字段及约束见模型。传入资料必须已完成提取且属于本人自主选题范围；资料服务关闭返回503，资料不存在、未完成提取或归属不符返回400。无资料时可只按主题生成。

返回202 [MagicClassGenerateOut](schemas.md#schema-magicclassgenerateout)，accepted=true，session.course_id 为 __self_study__。使用 session.session_id 轮询下述 jobs 接口，按 poll_interval_ms 等待并遵守终态；succeeded 后才使用 URL，URL 可能为空，须展示 url_unavailable_reason。session_id 不是受管工作台 job_id，不可调用 /courses/{course_id}/jobs。生成接口不要求 Idempotency-Key，复用经典提交预占及恢复语义，不能承诺上游只执行一次。

请求示例：`{"mode":"explain","learning_objective":"理解 Linux 文件权限","wants_more_practice":true,"selected_material_ids":[]}`。响应关键字段示例：`{"accepted":true,"session":{"session_id":"sess_example","course_id":"__self_study__","status":"queued","terminal":false},"poll_interval_ms":5000}`；这是裁剪示例，完整字段见模型。

响应：

| HTTP | Content-Type | 结构 |
| --- | --- | --- |
| 202 | application/json | [MagicClassGenerateOut](schemas.md#schema-magicclassgenerateout) |
| 422 | application/json | [统一错误结构](integration.md#errors)；OpenAPI 默认校验模型仅为声明 |

### `POST /api/v1/self-classroom/materials`

用途：上传自主选题资料。

鉴权与前置条件：已登录学生，按本人自主选题范围隔离，见上节。

请求体：multipart/form-data，唯一文件字段 file 必填；Header Idempotency-Key 必填且不能全为空白，最长200字符。相同逻辑上传重试复用原 key，换文件使用新 key，沿用受管资料服务的幂等/冲突规则。无效 key 返回400，缺少 header/file 返回422。

文件最多2 MiB，文件名最长255字符且不能包含路径分隔符；提取文本最多512 KiB，超过上限拒绝而不静默截断。扩展名决定格式，可提取 txt/md/markdown/pdf/docx，其余格式可能保存为 unsupported，空内容为 empty，不得将上传成功等同于可用于生成。非法文件名返回400 MAGICCLASS_INVALID_REQUEST；文件/文本超限返回422 MAGICCLASS_DOCUMENT_REJECTED，并在 details 中说明 limit；幂等键冲突返回409 MAGICCLASS_IDEMPOTENCY_CONFLICT，受管服务不可用返回503 MAGICCLASS_FUSION_UNAVAILABLE。必须启用 magicclass_fusion_enabled 并配置受管资料服务；关闭返回503。

成功201 [MaterialOut](schemas.md#schema-materialout)，含 id/course_id/filename/extraction_status/text_chars 等，course_id=__self_study__；仅 extraction_status=extracted 且有正文的本人资料可放入生成请求 selected_material_ids。服务器注入 user_id 与隔离范围，客户端不能覆盖。上传示例：FormData.append("file", file)，请求头 Idempotency-Key: self-notes-example；重试时复用同一个 key，Content-Type 的 boundary 由客户端运行时生成。

响应：

| HTTP | Content-Type | 结构 |
| --- | --- | --- |
| 201 | application/json | [MaterialOut](schemas.md#schema-materialout) |
| 422 | application/json | [统一错误结构](integration.md#errors)；OpenAPI 默认校验模型仅为声明 |

### `GET /api/v1/self-classroom/jobs/{session_id}`

用途：自主选题课堂进度。

鉴权与前置条件：已登录学生，按本人自主选题范围隔离，见上节。

路径参数 session_id（string，必填）。无请求体；仅读取当前学生自主选题范围的会话，其他账号、其他课程或不存在的任务统一404「课堂生成任务不存在」。服务端按需向上游轮询；成功200 [MagicClassSessionOut](schemas.md#schema-magicclasssessionout)。queued/running 时继续有界轮询，terminal=true 后停止；失败展示 error_code/message，不把 partial 当作完整成功。

响应：

| HTTP | Content-Type | 结构 |
| --- | --- | --- |
| 200 | application/json | [MagicClassSessionOut](schemas.md#schema-magicclasssessionout) |
| 422 | application/json | [统一错误结构](integration.md#errors)；OpenAPI 默认校验模型仅为声明 |

### `GET /api/v1/self-classroom`

用途：本人自主选题课堂历史。

鉴权与前置条件：已登录学生，按本人自主选题范围隔离，见上节。

无参数和请求体，返回200 [MagicClassClassroomsOut](schemas.md#schema-magicclassclassroomsout)：enabled 与 items，仅含本人 __self_study__ 范围内已生成课堂，不混入课程课堂或其他学生内容。当前接口没有分页、重试或内容组成查询；不得将 __self_study__ 当作真实课程调用受管工作台接口。

响应：

| HTTP | Content-Type | 结构 |
| --- | --- | --- |
| 200 | application/json | [MagicClassClassroomsOut](schemas.md#schema-magicclassclassroomsout) |

## 经典课堂原生播放与媒体（Android/iOS 共用）

本组接口为普通经典课堂（课程课堂与自主选题课堂）提供同一套原生播放契约，Android/iOS 共用。客户端只持课程上下文与 `session_id`；`classroom_id`、场景正文与媒体地址由服务端按已保存会话查得，客户端不得拼接或直连上游。播放响应固定 `contract_version="classroom-playback/1"`，后续只做向后兼容增量。

经典课堂没有 `workspace_id/stage_id` 映射，受管工作台的 `/workspaces/.../playback` 不适用于这里；`scenes[].id` 是上游原场景 ID，旧课件缺 ID 时服务端生成稳定回退 ID，`source_index` 仅用于排序。`compat.browser_embed_available` 仍只描述旧网页入口，原生读取只看授权、会话状态与正文能力。

### `GET /api/v1/courses/{course_id}/interactive-classroom/{session_id}/playback`

用途：读取课程经典课堂的原生播放数据（会话/课件标识、内容版本、有序场景、动作、媒体引用、降级与兼容建议）。

鉴权：Bearer access token；`current_user` + `assert_course_access` + 当前用户在该课程下的会话归属。跨账号或跨课程统一 404，不泄露资源存在性。

实现：[backend/app/api/routes/magicclass_playback.py](../../backend/app/api/routes/magicclass_playback.py)，`get_course_classroom_playback`；数据构建在 [backend/app/services/magicclass/playback.py](../../backend/app/services/magicclass/playback.py)。

参数：

| 位置 | 名称 | 类型 | OpenAPI 必填 | 默认值 / 约束 | 说明 |
| --- | --- | --- | --- | --- | --- |
| path | `course_id` | string | 是 | — | 课程 ID |
| path | `session_id` | string | 是 | — | 生成接口或历史列表返回的会话 ID |
| query | `scene_id` | string | 否 | — | 只播放从该场景开始；必须是播放响应中的 `scenes[].id`，未知场景返回 404 |

请求体：无。

响应：

| HTTP | Content-Type | 结构 |
| --- | --- | --- |
| 200 | application/json | [ClassroomPlaybackOut](schemas.md#schema-classroomplaybackout) |
| 401 | application/json | 未携带或失效的 access token，统一错误结构 |
| 403 | application/json | `FORBIDDEN`：非学生或当前账号无权访问该课程 |
| 404 | application/json | 统一错误结构；会话不存在 / 不属于当前用户 / 不属于该课程 / 未知 `scene_id` |
| 409 | application/json | `CLASSROOM_NOT_READY` 或 `CLASSROOM_GENERATION_FAILED` |
| 410 | application/json | `CLASSROOM_CONTENT_MISSING` |
| 422 | application/json | 运行时为 [统一错误结构](integration.md#errors)（默认 OpenAPI 的 HTTPValidationError 不反映全局处理器） |
| 429 | application/json | `MAGICCLASS_RATE_LIMITED` |
| 502 | application/json | `CLASSROOM_CONTENT_INVALID` 或 `MAGICCLASS_SERVER_ERROR` / `MAGICCLASS_PROTOCOL_ERROR` |
| 503 | application/json | `MAGICCLASS_NOT_ENABLED` / `MAGICCLASS_UNAVAILABLE`（上游不可达；5xx 见 502） |

200 响应顶层字段：

| 字段 | 类型 | 必须出现 | 默认值 / 约束 | 说明 |
| --- | --- | --- | --- | --- |
| `contract_version` | string | 是 | — | — |
| `course_id` | string | 是 | — | — |
| `session_id` | string | 是 | — | — |
| `classroom_id` | string | 是 | — | — |
| `content_version` | string | 是 | — | — |
| `document_updated_at` | string / null | 否 | — | — |
| `generated_at` | string | 是 | — | — |
| `title` | string | 是 | — | — |
| `mode` | string | 是 | — | — |
| `partial` | boolean | 是 | — | — |
| `scenes_count` | integer | 是 | — | — |
| `source_scenes_count` | integer | 是 | — | — |
| `start_index` | integer | 是 | — | — |
| `scenes` | array<[ClassroomPlaybackSceneOut](schemas.md#schema-classroomplaybacksceneout)> | 是 | — | — |
| `degraded` | array<[ClassroomPlaybackDegradedOut](schemas.md#schema-classroomplaybackdegradedout)> | 是 | — | — |
| `warnings` | array<[ClassroomPlaybackWarningOut](schemas.md#schema-classroomplaybackwarningout)> | 是 | — | — |
| `native` | [ClassroomPlaybackNativeOut](schemas.md#schema-classroomplaybacknativeout) | 是 | — | — |
| `compat` | [ClassroomPlaybackCompatOut](schemas.md#schema-classroomplaybackcompatout) | 是 | — | — |

异常：

| HTTP / 分支 | code / 异常 | 原因或 message 表达式 |
| --- | --- | --- |
| 404 | NOT_FOUND | '课堂会话不存在' / 请求的 `scene_id` 不存在 |
| 409 | CLASSROOM_NOT_READY | 生成中或已成功但没有 `classroom_id`；`details` 带 `status`、`step`、`progress`、`poll_after_seconds`、`recovery=poll_job` |
| 409 | CLASSROOM_GENERATION_FAILED | 会话失败；`details` 带 `error_code`、脱敏后的 `error`、`retryable`、`recovery=retry_generation` |
| 410 | CLASSROOM_CONTENT_MISSING | 上游课堂文档 404/410；`details.recovery=retry_generation_or_use_compat` |
| 502 | CLASSROOM_CONTENT_INVALID | 上游正文结构损坏（缺 `classroom` 或 `scenes` 非数组） |
| 502 | MAGICCLASS_SERVER_ERROR | 上游 5xx；`MAGICCLASS_PROTOCOL_ERROR` 为返回结构损坏 |
| 429 | MAGICCLASS_RATE_LIMITED | 上游限流；按 `Retry-After` 或现有轮询退避重试 |

说明：`scenes[].render.kind` 为 `native`（slide/quiz）、`sandbox-html`、`sandbox-url`、`unsupported`；`pbl` 标 `pbl_requires_compat_runtime`，未知类型标 `scene_type_unsupported`。`steps` 只含同步动作，`spotlight`/`laser` 等 fire-and-forget 动作不进入 `steps`；不支持的动作进入 `dropped_actions`，`actions[].supported=false` 且带 `reason`。`media[].url` 是本站相对地址，客户端用 API Base 拼接；`available=false` 时只按 `reason` 降级，不猜外部地址。

`render.sandbox` 的类型固定为 `string | null`，不是布尔值：`sandbox-html` / `sandbox-url` 当前为 `"allow-scripts"`；`native` / `unsupported` 为 `null`。它是受限 WebView 的 iframe sandbox 属性，不是页面正文；HTML 从 `scene.content.html` 读取，URL 从 `scene.content.url` 读取，不能把 `sandbox` 当内容或真假值。示例：

```json
{
  "id": "sc_int",
  "type": "interactive",
  "content": {"type": "interactive", "widgetType": "simulation", "html": "<div>...</div>"},
  "render": {"kind": "sandbox-html", "sandbox": "allow-scripts", "widget_type": "simulation", "reason": null}
}
```
`native.available=true` 只说明至少存在一个可原生播放计划（`slide`/`quiz`，或受限 `sandbox-html`/`sandbox-url`），不代表老师问答、PBL、白板写入、讨论或 AI 同学全部原生可用；逐场景按 `render.kind` 与 `actions[].supported` 判断。

`speech` 动作的 `payload.audioUrl` 指向同场景的鉴权讲解音频。用相同 URL 在 `role=narration` 的媒体条目里核对可用状态，`media[].element_id` 可辅助关联动作。`content_version` 用于判断课堂 JSON 是否变更。音频关联示例与媒体缓存规则见[实际响应契约](response-contracts.md#经典课堂原生播放与媒体)。

适合立体观察的实验交付[结构化三维模型](response-contracts.md#三维实验配置)，适合调节数值的实验交付[普通参数实验配置](response-contracts.md#普通参数实验配置)，均在 `content.widgetConfig` 中。Android 按同一播放接口自动选择原生控件，兼容运行时读取下发的 HTML。

### `GET /api/v1/courses/{course_id}/interactive-classroom/{session_id}/media/{media_path}`

用途：按已保存会话读取经典课堂的图片、音频、视频及其他上游媒体。

鉴权：Bearer access token；每次请求重新校验账号、课程、会话归属与课堂归属，缓存命中也不能绕过。`media_path` 只接受 `(media|audio)/文件名`，拒绝 `..`、绝对路径和跨课堂路径。

实现：[backend/app/api/routes/magicclass_playback.py](../../backend/app/api/routes/magicclass_playback.py)，`get_course_classroom_media`；上游流式读取在 [backend/app/services/magicclass/client.py](../../backend/app/services/magicclass/client.py)，`open_classroom_media`。

参数：

| 位置 | 名称 | 类型 | OpenAPI 必填 | 默认值 / 约束 | 说明 |
| --- | --- | --- | --- | --- | --- |
| path | `course_id` | string | 是 | — | 课程 ID |
| path | `session_id` | string | 是 | — | 会话 ID |
| path | `media_path` | string | 是 | — | `media/<file>` 或 `audio/<file>`；文件名 ≤128 字 |
| header | `Range` | string | 否 | — | 单段字节范围；音视频需要拖动时使用 |

请求体：无。

响应：

| HTTP | Content-Type | 结构 |
| --- | --- | --- |
| 200 | 上游 `Content-Type` | 完整媒体字节；`Accept-Ranges: bytes`、`Cache-Control: private, no-cache`、`X-Content-Type-Options: nosniff`，透传 `ETag` / `Last-Modified` / `Content-Length` |
| 206 | 上游 `Content-Type` | 单段 Range；带 `Content-Range: bytes start-end/total` |
| 404 | application/json | `MEDIA_NOT_FOUND`（路径非法、上游 404/410、媒体不属于该课堂） |
| 409 | application/json | `CLASSROOM_NOT_READY` / `CLASSROOM_GENERATION_FAILED` |
| 416 | 上游 `Content-Type` | `Content-Range: bytes */*`；Range 越界 |
| 422 | application/json | 运行时统一错误结构 |
| 502 | application/json | `MEDIA_UPSTREAM_ERROR`（上游 5xx/401/403）或 `MAGICCLASS_PROTOCOL_ERROR` |
| 503 | application/json | `MAGICCLASS_NOT_ENABLED` / `MAGICCLASS_UNAVAILABLE` |

说明：多段 Range 按上游行为忽略并返回 200；客户端不要依赖多段。媒体按需加载，服务端不预取全部资源；URL 过期或上游暂时不可用时重新调用播放接口获取仍然有效的本站地址，不缓存上游内部地址。`Content-Type` 为 `audio/*` 或 `video/*` 时，手机端播放器可直接使用 Range 拖动。返回的 URL 形如 `.../media/media/img_1.png` 或 `.../media/audio/tts.mp3`：第一段 `media` 是路由前缀，后一段 `media|audio` 是资源相对路径，客户端必须原样拼接，不要去掉重复段。

### `GET /api/v1/courses/{course_id}/interactive-classroom/{session_id}/scenes/{scene_id}/quiz-attempt`

用途：读取当前学生对经典课堂某个 quiz 场景的作答状态。

鉴权：Bearer access token；课程访问权限 + 会话归属 + `scene_id` 必须是该课堂的 `quiz` 场景。

实现：[backend/app/api/routes/magicclass_playback.py](../../backend/app/api/routes/magicclass_playback.py)，`get_course_classroom_quiz_attempt`；作答持久化复用 `quiz_attempt_store`，以 `classroom_id` 作为 stage 归属、`scene_id` 作为场景键，不伪造 workspace 映射。

参数：

| 位置 | 名称 | 类型 | OpenAPI 必填 | 默认值 / 约束 | 说明 |
| --- | --- | --- | --- | --- | --- |
| path | `course_id` | string | 是 | — | 课程 ID |
| path | `session_id` | string | 是 | — | 会话 ID |
| path | `scene_id` | string | 是 | — | 播放响应中的 quiz 场景 ID |

请求体：无。

响应：

| HTTP | Content-Type | 结构 |
| --- | --- | --- |
| 200 | application/json | [QuizAttemptStateOut](schemas.md#schema-quizattemptstateout) |
| 404 | application/json | `NOT_FOUND`（会话不存在/不属于本人）或 `SCENE_NOT_FOUND` |
| 400 | application/json | `SCENE_NOT_QUIZ` |
| 409 | application/json | `CLASSROOM_NOT_READY` / `CLASSROOM_GENERATION_FAILED` |
| 422 | application/json | 运行时统一错误结构 |

200 响应顶层字段：

| 字段 | 类型 | 必须出现 | 默认值 / 约束 | 说明 |
| --- | --- | --- | --- | --- |
| `attempt_id` | string | 是 | — | — |
| `state` | object / null | 否 | — | — |

异常：

| HTTP / 分支 | code / 异常 | 原因或 message 表达式 |
| --- | --- | --- |
| 404 | SCENE_NOT_FOUND | 场景不存在于该课堂 |
| 400 | SCENE_NOT_QUIZ | 场景类型不是 quiz |
| 409 | CLASSROOM_NOT_READY | 会话尚未成功或缺少 `classroom_id` |

### `POST /api/v1/courses/{course_id}/interactive-classroom/{session_id}/scenes/{scene_id}/quiz-attempt`

用途：保存当前学生对经典课堂 quiz 场景的作答（draft/submitted/reviewed），并支持滚动新 attempt。

鉴权：同 GET；`start_new_attempt=true` 时分配新根作答 ID。

实现：同 GET，`save_course_classroom_quiz_attempt`。

参数：

| 位置 | 名称 | 类型 | OpenAPI 必填 | 默认值 / 约束 | 说明 |
| --- | --- | --- | --- | --- | --- |
| path | `course_id` | string | 是 | — | 课程 ID |
| path | `session_id` | string | 是 | — | 会话 ID |
| path | `scene_id` | string | 是 | — | quiz 场景 ID |

请求体：[QuizAttemptIn](schemas.md#schema-quizattemptin)

| 字段 | 类型 | 必须出现 | 默认值 / 约束 | 说明 |
| --- | --- | --- | --- | --- |
| `attempt_id` | string | 是 | minLength=1; maxLength=128 | — |
| `phase` | string | 是 | — | — |
| `answers` | object | 否 | — | — |
| `results` | array<object> | 否 | — | — |
| `start_new_attempt` | boolean | 否 | default=false | — |

响应：

| HTTP | Content-Type | 结构 |
| --- | --- | --- |
| 200 | application/json | [QuizAttemptStateOut](schemas.md#schema-quizattemptstateout) |
| 400 | application/json | `SCENE_NOT_QUIZ` |
| 404 | application/json | `NOT_FOUND` / `SCENE_NOT_FOUND` |
| 409 | application/json | `CLASSROOM_NOT_READY` / `QUIZ_ATTEMPT_CONFLICT` |
| 422 | application/json | 运行时统一错误结构 |

200 响应顶层字段：

| 字段 | 类型 | 必须出现 | 默认值 / 约束 | 说明 |
| --- | --- | --- | --- | --- |
| `attempt_id` | string | 是 | — | — |
| `state` | object / null | 否 | — | — |

说明：`answers` 的值为字符串或字符串数组；经典课堂的 quiz 结果只保存学生练习状态，不作为教师正式成绩。`draft → submitted → reviewed` 顺序、冲突 409 回读语义与受管工作台一致。

### `GET /api/v1/self-classroom/{session_id}/playback`

用途：读取自主选题课堂的原生播放数据；响应结构与课程课堂完全一致，`course_id` 固定为 `__self_study__`。

鉴权：Bearer access token；仅 `student` 角色 + 本人会话。跨账号统一 404。

实现：[backend/app/api/routes/magicclass_playback.py](../../backend/app/api/routes/magicclass_playback.py)，`get_self_classroom_playback`。

参数：

| 位置 | 名称 | 类型 | OpenAPI 必填 | 默认值 / 约束 | 说明 |
| --- | --- | --- | --- | --- | --- |
| path | `session_id` | string | 是 | — | 自主选题生成接口或历史列表返回的会话 ID |
| query | `scene_id` | string | 否 | — | 从该场景开始播放 |

请求体：无。

响应：

| HTTP | Content-Type | 结构 |
| --- | --- | --- |
| 200 | application/json | [ClassroomPlaybackOut](schemas.md#schema-classroomplaybackout) |
| 403 | application/json | `FORBIDDEN`（非学生） |
| 404 | application/json | 会话不存在或不属于本人 |
| 409 | application/json | `CLASSROOM_NOT_READY` / `CLASSROOM_GENERATION_FAILED` |
| 410 | application/json | `CLASSROOM_CONTENT_MISSING` |
| 422 | application/json | 运行时统一错误结构 |
| 502 | application/json | `CLASSROOM_CONTENT_INVALID` / `MAGICCLASS_SERVER_ERROR` |
| 503 | application/json | `MAGICCLASS_NOT_ENABLED` / `MAGICCLASS_UNAVAILABLE` |

200 响应顶层字段：同课程课堂播放接口的 [ClassroomPlaybackOut](schemas.md#schema-classroomplaybackout)。

### `GET /api/v1/self-classroom/{session_id}/media/{media_path}`

用途：读取自主选题课堂媒体；鉴权、Range、Content-Type 与课程课堂媒体接口一致。

鉴权：学生角色 + 本人会话；每次请求重新校验。

实现：`get_self_classroom_media`。

参数：

| 位置 | 名称 | 类型 | OpenAPI 必填 | 默认值 / 约束 | 说明 |
| --- | --- | --- | --- | --- | --- |
| path | `session_id` | string | 是 | — | 会话 ID |
| path | `media_path` | string | 是 | — | `media/<file>` 或 `audio/<file>` |
| header | `Range` | string | 否 | — | 单段字节范围 |

请求体：无。

响应：200 / 206 / 416 为媒体字节，404 `MEDIA_NOT_FOUND`，409 `CLASSROOM_NOT_READY`，422 统一错误结构，502 `MEDIA_UPSTREAM_ERROR`，503 `MAGICCLASS_*`；头与课程课堂媒体一致。

### `GET /api/v1/self-classroom/{session_id}/scenes/{scene_id}/quiz-attempt`

用途：读取自主选题课堂 quiz 场景的本人作答状态。

鉴权：学生角色 + 本人会话 + quiz 场景。

实现：`get_self_classroom_quiz_attempt`。

参数：

| 位置 | 名称 | 类型 | OpenAPI 必填 | 默认值 / 约束 | 说明 |
| --- | --- | --- | --- | --- | --- |
| path | `session_id` | string | 是 | — | 会话 ID |
| path | `scene_id` | string | 是 | — | quiz 场景 ID |

请求体：无。

响应：200 [QuizAttemptStateOut](schemas.md#schema-quizattemptstateout)；404 `SCENE_NOT_FOUND` / 会话不存在；400 `SCENE_NOT_QUIZ`；409 `CLASSROOM_NOT_READY`；422 统一错误结构。

200 响应顶层字段：同课程课堂 quiz GET 的字段表。

### `POST /api/v1/self-classroom/{session_id}/scenes/{scene_id}/quiz-attempt`

用途：保存自主选题课堂 quiz 作答。

鉴权：同 GET。

实现：`save_self_classroom_quiz_attempt`。

参数：

| 位置 | 名称 | 类型 | OpenAPI 必填 | 默认值 / 约束 | 说明 |
| --- | --- | --- | --- | --- | --- |
| path | `session_id` | string | 是 | — | 会话 ID |
| path | `scene_id` | string | 是 | — | quiz 场景 ID |

请求体：[QuizAttemptIn](schemas.md#schema-quizattemptin)；字段同上表。

响应：200 [QuizAttemptStateOut](schemas.md#schema-quizattemptstateout)；400 `SCENE_NOT_QUIZ`；404 `SCENE_NOT_FOUND` / 会话不存在；409 `CLASSROOM_NOT_READY` / `QUIZ_ATTEMPT_CONFLICT`；422 统一错误结构。

说明：自主选题与课程课堂共用同一套播放/媒体/quiz 实现；客户端不需要为两者维护不同字段解析，只需按入口区分 `course_id` 是否固定为 `__self_study__`。
