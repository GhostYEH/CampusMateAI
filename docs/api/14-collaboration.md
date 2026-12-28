# 协作讨论与实时音视频

成员须先接受邀请才能读取消息。接口使用主站账号，返回对象见[响应补充](response-contracts.md#learning-rooms)。

| 方法 | 路径 | 用途 |
| --- | --- | --- |
| GET | `/api/v1/collaboration/identity` | 读取协作讨论身份 |
| GET | `/api/v1/collaboration/rtc/status` | 读取课堂音视频配置状态 |
| POST | `/api/v1/collaboration/rooms/native` | 创建原生讨论课堂 |
| POST | `/api/v1/collaboration/rooms/{room_id}/rtc-token` | 签发或续期课堂音视频凭证 |
| GET | `/api/v1/collaboration/rooms` | 列出共同课堂 |
| GET | `/api/v1/collaboration/students/{uid}` | 校验邀请对象 |
| GET | `/api/v1/collaboration/invitations` | 列出待接受邀请 |
| POST | `/api/v1/collaboration/rooms/{room_id}/invitations` | 邀请同学加入 |
| POST | `/api/v1/collaboration/invitations/{room_id}/accept` | 接受课堂邀请 |
| POST | `/api/v1/collaboration/invitations/{room_id}/decline` | 拒绝课堂邀请 |
| GET | `/api/v1/collaboration/rooms/{room_id}` | 读取课堂详情 |
| GET | `/api/v1/collaboration/rooms/{room_id}/messages` | 读取交流记录 |
| POST | `/api/v1/collaboration/rooms/{room_id}/messages` | 发送文字消息 |
| PUT | `/api/v1/collaboration/rooms/{room_id}/attention` | 上报课堂专注状态 |
| GET | `/api/v1/collaboration/rooms/{room_id}/supervision` | 读取课堂专注监督 |
| POST | `/api/v1/collaboration/rooms/{room_id}/nudges` | 发送课堂老师提醒 |
| POST | `/api/v1/collaboration/rooms/{room_id}/leave` | 离开共同课堂 |

<a id="learning-rooms"></a>
## 共同课堂协议与接入

这 17 个接口均要求 CampusMate Bearer access token。服务端在 [learning_rooms.py](../../backend/app/api/routes/learning_rooms.py) 校验请求，使用 [LearningRoomRepository](../../backend/app/repositories/learning_room_repository.py) 保存成员和讨论记录。

权限按账号 UID 与课堂成员关系校验，不要求与发起人同校或预先选择学校；历史 teacher/admin 账号按普通学生身份参与。发起人创建后自动成为 accepted 成员；待接受邀请的用户不能读取课堂或消息。每位发起人最多保留 20 个活动课堂；每个课堂的 pending 与 accepted 成员合计最多 8 人，包含发起人。

所有动态成功对象的完整字段、列表顺序和数据类型见[共同课堂响应](response-contracts.md#learning-rooms)。共同错误包括认证失败 401 `UNAUTHORIZED`、请求模型校验失败 422 `VALIDATION_FAILED`，及以下成员/状态错误：

| HTTP | code | 触发条件与处理 |
| --- | --- | --- |
| 404 | LEARNING_ROOM_ERROR | 课堂不存在、不是 accepted 成员，或邀请失效；回到课堂/邀请列表 |
| 403 | LEARNING_ROOM_ERROR | 已接受邀请的成员执行发起人专用操作 |
| 409 | LEARNING_ROOM_ERROR | 活动课堂数或成员数达到上限；已加入后尝试拒绝邀请；同一 client_id 改正文重发 |
| 410 | LEARNING_ROOM_ERROR | 成员仍为 accepted，但课堂已结束；停止轮询 |
| 422 | LEARNING_ROOM_ERROR | 邀请自己 |

发起人结束课堂会同时将所有成员置为 left，因此后续访问通常返回 404；客户端不能只处理 410。其余接口特有错误列在各节，body.request_id 可用于问题追踪。

先读取本人 identity，再通过 rooms/native 创建讨论室。发起人查询对方 UID 并发送邀请，受邀者接受后可读取成员列表、发送文字消息及申请 RTC 凭证。客户端离开时调用 leave。

Android 使用 [LearningRoomApi](../../android/app/src/main/java/com/example/campusai/data/remote/LearningRoomApi.kt)。Web 在线课堂使用[河湾联机协议](response-contracts.md#河湾学苑联机课堂)。

### `GET /api/v1/collaboration/identity`

用途：取得本人 UID 与显示名；只要求登录，没有额外参数或请求体。成功返回 200 Identity。

脱敏响应：`{"uid":"usr_host_example","name":"同学甲"}`。

### `GET /api/v1/collaboration/students/{uid}`

用途：校验邀请对象。path 参数 uid 为账号唯一 ID，服务端去除首尾空白；没有请求体。目标必须存在且启用，历史角色按普通学生处理。成功返回 200 Identity，只暴露 UID 和显示名。

例如读取 /students/usr_guest_example，响应 `{"uid":"usr_guest_example","name":"同学乙"}`。目标不存在或停用返回 404 `STUDENT_UID_NOT_FOUND`；本人 UID 返回 422 `INVALID_INVITATION`。该预检不替代邀请时的权限和有效性校验。

### `GET /api/v1/collaboration/rooms`

用途：取得本人已加入且活动的课堂。没有 query 参数或请求体，不包含仅收到邀请的课堂。成功返回 200 `{items:RoomSummary[]}`，最多 100 条，按创建时间降序，无分页参数。

脱敏响应：`{"items":[{"id":"room_example","title":"共同复习","host_uid":"usr_host_example","created_at":"2026-10-05T00:00:00+00:00"}]}`。

### `GET /api/v1/collaboration/invitations`

用途：读取本人待接受邀请。没有参数或请求体；只列出活动课堂且发起人账号启用的邀请。成功返回 200 `{items:InvitationRecord[]}`，最多 100 条，按更新时间降序，不提供分页参数。

脱敏响应：`{"items":[{"room_id":"room_example","title":"共同复习","host_uid":"usr_host_example","host_name":"同学甲","updated_at":"2026-10-05T00:00:00+00:00"}]}`。

### `POST /api/v1/collaboration/rooms/{room_id}/invitations`

用途：发起人邀请同学。path 参数 room_id 为课堂 ID；JSON body 见 [InvitationIn](schemas.md#schema-invitationin)，例如 `{"uid":"usr_guest_example"}`。uid 必填，长度 1–128，去除首尾空白后不能为空。

目标必须存在、启用且不是本人。成功返回 200，例如 `{"uid":"usr_guest_example","status":"pending"}`。重复邀请 pending/accepted 成员返回原状态，不占新名额；declined/left 成员可重新邀请。不存在的目标使用 404 `LEARNING_ROOM_ERROR`，与 students 预检的错误码不同；本人 UID 使用 422 `LEARNING_ROOM_ERROR`。其他权限与 8 人上限见共同错误表。

### `POST /api/v1/collaboration/invitations/{room_id}/accept`

用途：本人接受有效邀请。path 参数 room_id 必填，没有请求体；仅本人 pending/accepted 成员关系可操作。成功返回 200 RoomRecord，字段与创建课堂的示例一致。

重复接受已加入的活动课堂可返回同一课堂；拒绝后或发起人结束后再接受返回 404 `LEARNING_ROOM_ERROR`。

### `POST /api/v1/collaboration/invitations/{room_id}/decline`

用途：本人拒绝待接受邀请。path 参数 room_id 必填，没有请求体。成功返回 204，无响应体。

邀请不存在、已拒绝或失效返回 404 `LEARNING_ROOM_ERROR`；已经 accepted 时返回 409 `LEARNING_ROOM_ERROR`，须使用 leave。客户端不能将此接口当作可重复成功的删除操作。

### `GET /api/v1/collaboration/rooms/{room_id}`

用途：accepted 成员读取活动课堂和成员。path 参数 room_id 必填，没有请求体。成功返回 200 RoomRecord，字段与创建示例一致；members 只包含 pending/accepted 成员。

pending 状态不能读取本接口。成员状态与结束错误见共同错误表。

权限、课堂字段与成员列表在同一个读取快照中取得，避免并发结束课堂时返回 active=1 却无成员的半更新结果。

### `GET /api/v1/collaboration/rooms/{room_id}/messages`

用途：accepted 成员增量读取消息。path 参数 room_id 必填；query after 为 0–9223372036854775807 的整数，默认 0，仅返回消息 id > after 的记录。超出范围返回 422 `VALIDATION_FAILED`。成功返回 200 `{items:MessageRecord[]}`，按 id 升序最多 100 条。

脱敏响应：`{"items":[{"id":1,"uid":"usr_guest_example","name":"同学乙","content":"一起看第二页","created_at":"2026-10-05T00:00:00+00:00"}]}`。下一次将 after 设为最大已收 id；客户端按 id 去重。空列表仅表示暂无更新，没有实时通道或总量字段。

权限检查与消息列表共用同一个读取快照；结束后的新请求继续使用共同错误表中的 404/410。

### `POST /api/v1/collaboration/rooms/{room_id}/messages`

用途：accepted 成员发送文字消息。path 参数 room_id 必填；JSON body 见 [MessageIn](schemas.md#schema-messagein)，例如 `{"content":"一起看第二页","client_id":"msg_example"}`。content 长度 1–2000，去除首尾空白后不能为空；client_id 长度 1–128，不做自动 trim。

成功返回 201，例如 `{"id":1,"content":"一起看第二页","created_at":"2026-10-05T00:00:00+00:00"}`。同一成员、同一课堂的 client_id 去重；同一 ID 与相同正文重试返回原消息；同一 ID 改正文返回 409 `LEARNING_ROOM_ERROR`，避免误报发送成功。新消息使用新 ID。空白或超长正文返回 422 `VALIDATION_FAILED`。Android 按课堂及正文保留重试 ID，其余两端待适配。

<a id="classroom-supervision"></a>
## 共同课堂专注监督

共同课堂的专注监督只同步粗粒度状态。Android 客户端进入讨论后每 15 秒上报在线心跳。摄像头观察需用户授权并启用，服务端不接收画面、人脸、音频、逐帧结果或专注度评分。未上报或停止上报的成员将显示状态超时。

状态枚举：

| state | 含义 | 客户端展示 |
| --- | --- | --- |
| `FOCUSED` | 可观察到学习行为，或页面可见且近期有交互 | 专注听课 |
| `POSSIBLY_DISTRACTED` | 短时切走、长时间无操作、停止学习行为 | 可能分心 |
| `DISTRACTED` | 持续手机交互、明显低头/困倦 | 明显分心 |
| `AWAY` | 不在座位、页面隐藏超过 1 分钟、App 退到后台 | 暂时离开 |
| `UNKNOWN` | 未开启观察、模型不可用或尚无稳定信号 | 状态未知 |

`source` 只能为 `ON_DEVICE`、`PAGE_VISIBILITY` 或 `HEARTBEAT`。超过 45 秒没有新上报，监督接口把成员标为 `online=false`，不继续展示旧状态；客户端应继续上报或主动把状态改为 `AWAY`。

### `PUT /api/v1/collaboration/rooms/{room_id}/attention`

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

### `GET /api/v1/collaboration/rooms/{room_id}/supervision`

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

### `POST /api/v1/collaboration/rooms/{room_id}/nudges`

用途：发起人向一位同学或全班发送老师提醒。JSON body `{"target_uid":"usr_guest_example","content":"看回第三页，老师等你。"}`；`target_uid` 为空表示全班广播，`content` 为空时由服务端按目标状态生成默认话术，最长 200 字，去除首尾空白后不能为空。成功 201 [NudgeOut](schemas.md#schema-nudgeout)：

```json
{"id":13,"from_uid":"usr_host_example","target_uid":"usr_guest_example","kind":"HOST","content":"看回第三页，老师等你。","created_at":"2026-11-15T02:00:00+00:00"}
```

普通成员调用返回 403；目标不是当前课堂 accepted 成员返回 404；不能通过 UID 给课堂外的人发提醒。提醒只写入课堂轮询数据，不走 RTC 媒体通道；Android 学生端会在轮询监督接口时收到并显示，Android 同时用系统 TTS 朗读。发起人自己不会收到发给别人的私人提醒。

**隐私边界**：服务端和数据库只保存状态枚举、来源、时间与提醒文本；不保存画面、人脸特征、音频或逐帧置信度。端侧观察默认关闭，必须由用户主动开启；关闭后应立即上报 `AWAY` 或停止写入。浏览器端不使用摄像头，只按页面可见性和最近交互推断状态，不能等同于端侧视觉识别。

**客户端覆盖**：Android 已接入在线心跳、端侧观察、发起人名单、提醒与朗读；课堂麦克风开启时不自动朗读私人提醒，避免经 RTC 传给其他同学。

### `POST /api/v1/collaboration/rooms/{room_id}/leave`

用途：accepted 成员主动离开。path 参数 room_id 必填，没有请求体。成功返回 204，无响应体。普通成员离开后不能再读取成员或消息，但发起人可重新邀请；发起人离开会结束整个课堂、将全部成员置为 left。

其他成员随后应停止轮询。重复离开通常返回 404 `LEARNING_ROOM_ERROR`；邀请列表与活动课堂列表不再包含已结束课堂。

<a id="classroom-rtc"></a>
## Android 多人实时音视频

音视频使用火山 RTC SDK 3.60.104.300 的 `RTCEngine`，所有 accepted 同学都有发布/订阅权限，分别决定是否开启麦克风与摄像头。课堂及成员继续使用上述数据库记录，没有第二套成员表。媒体经过 RTC 传输，不通过本站 HTTP 轮询或 FastAPI 转发。文字/页码仍为 HTTP 增量轮询，音视频流及开关变化由 RTC 事件通知其他同学。

服务端配置 `VOLC_RTC_APP_ID`（24 位字母数字）与 `VOLC_RTC_APP_KEY`，必须来自已开通 RTC 的同一个应用；AppKey 不下发、不写入日志。普通多人通话不依赖 Focus AI VoiceChat、Seeduplex 或 AK/SK。`available=true` 只表示配置格式满足要求，不保证云服务开通/余额、设备或网络可用。

配置修改后需重启后端。`VOLC_RTC_TOKEN_TTL_SECONDS`、`VOLC_RTC_AGENT_USER_ID` 属于 Focus AI 语音配置项，共同课堂不读取它们，固定使用 120 秒凭证、60 秒续期及本人 UID。原生讨论课堂的创建、邀请和文字不要求 RTC 配置。只有进入音视频需要可用 RTC 配置及云服务。

Android 通过“同学一起学”创建讨论课堂或接受邀请。入会时应按需请求麦克风和摄像头权限。

接入顺序：Bearer 登录 → identity、rtc/status、rooms、invitations → 创建 native 或接受邀请 → 请求 rtc-token → 按返回 app_id、room_id、user_id、token 入 RTC 房 → SDK 成功回调后显示通话中 → 单独授权并开启所需设备 → 60 秒后再次请求 rtc-token 并 `updateToken` → 断开 RTC 或主动 leave。`joinRoom` 返回 0 仅表示请求已接受，不能代替成功回调。严禁用本地任意 UID、通配房间或 URL query Token 替代服务端给定身份。

RTC Token 有效期及全部发布/订阅权限均为 120 秒；提前 60 秒续期，SDK 的入房/发布/订阅权限到期提醒也触发去重续期。每次签发重新验证 accepted 成员与活动课堂，未接受/已离开/已结束返回 404，旧 accepted 结束态可为 410。官方 Android 每 3 秒完成一轮非重叠状态轮询（另加请求耗时），发现权限失效立即销毁 RTC；暂时断网续期采用 1/2/4/8 秒退避，凭证到期前停止通话。

**撤销边界**：leave 不调用云端封禁 API，已签发 Token 不能被本站即时收回；不遵循官方客户端状态检查的 SDK 使用方最多仍可使用剩余 120 秒。安全要求必须即时撤销时，另接云端房间/用户封禁并验证重入限制，不能只依赖客户端按钮或停止续期。签发不写进程内会话表，可由多个后端 worker 使用同一配置签发；人数/课堂数检查和写入通过 SQLite `BEGIN IMMEDIATE` 保持原子性。

客户端默认关闭音频和视频采集，不因拒绝摄像头权限禁止开麦，也不因拒绝麦克风权限禁止开摄像头。后台通过前台服务与持续通知保持语音，停止摄像头，回到前台不自动重新开启摄像头；通知提供断开动作。视频发送 640×360、15fps、最高 500kbps；小画面订阅 320×180、15fps，按需多路编码并允许弱网回退为音频。网络 RTT 只是 SDK 网络诊断，不是端到端音频/视频延迟。

Android 在服务就绪后才入会/开麦；旧页面和旧服务回调不能停止新通话。初次连接及重连均以房间成功回调为准，不能把传输连接恢复当作入会；重连中允许立即关闭现有采集，设备授权结果还须匹配本次通话代次。独立 Token 到期看门狗与网络请求并行，超时即停止并取消续期，不等待重试请求返回。

### `GET /api/v1/collaboration/rtc/status`

要求 Bearer 登录；无额外参数或请求体。成功 200 [ClassroomRtcStatusOut](schemas.md#schema-classroomrtcstatusout)。例如 `{"available":true,"provider":"volcengine","max_members":8,"reason":null}`；未配置时仍返回 200，available=false，reason 为提示文本。此接口不返回 AppKey、Token 或 AK/SK；认证错误 401 `UNAUTHORIZED`。

### `POST /api/v1/collaboration/rooms/native`

要求 Bearer 登录；无需绑定课程或配置 RTC。JSON body 为 [NativeRoomIn](schemas.md#schema-nativeroomin)，例如 `{"title":"期末复习讨论"}`。title 必填，长度 1–200，去除首尾空白后不能为空。成功 201 返回 RoomRecord。

```json
{"id":"room_example","host_uid":"usr_host_example","title":"期末复习讨论","active":1,"created_at":"2026-10-15T00:00:00+00:00","members":[{"uid":"usr_host_example","name":"同学甲","status":"accepted"}]}
```

发起人自动加入新讨论室。20 堂活动上限返回 409 `LEARNING_ROOM_ERROR`，无效标题返回 422 `VALIDATION_FAILED`，未登录返回 401。创建操作没有幂等键，网络超时先回读 rooms，再决定是否重试。

### `POST /api/v1/collaboration/rooms/{room_id}/rtc-token`

要求 Bearer 登录与当前课堂 accepted 成员关系；path room_id 必填，无请求体或 query 参数。客户端不能指定 RTC 身份。相同接口用于初次入会与续期，成功 200 [ClassroomRtcTokenOut](schemas.md#schema-classroomrtctokenout)，响应 `Cache-Control: no-store`：

```json
{"provider":"volcengine","app_id":"0123456789abcdef01234567","room_id":"class_example_hash","user_id":"usr_host_example","token":"<short-lived-rtc-token>","expires_at":1800000120,"refresh_after_seconds":60}
```

expires_at 为 UTC Unix 秒，不是有效时长。room_id 由本站课堂 ID 的 SHA-256 摘要加 `class_` 命名空间生成，与 Focus AI 房间隔离；user_id 固定为当前账号 UID。不同成员进入同一 RTC 房间但各持有本人 Token；不要持久化或共享 Token。同 UID 在多个设备进同房可能导致先前设备被挤出，客户端显示断开并让用户重新选择设备。

错误：401 `UNAUTHORIZED`；404 `LEARNING_ROOM_ERROR`（包括 pending、非成员、已离开及通常的结束态）；410 `LEARNING_ROOM_ERROR`（课堂结束但仍保留 accepted 关系）；503 `CLASSROOM_RTC_UNAVAILABLE`（RTC AppId/AppKey 缺失或格式无效）。配置错误示例 `{"code":"CLASSROOM_RTC_UNAVAILABLE","message":"课堂音视频尚未配置，请联系服务维护者","details":null,"request_id":"req_example"}`。网络暂时失败可以在凭证到期前有界重试；权限错误应停止通话，不能继续拿旧 Token 自动重入。

<a id="classroom-rtc-handoff"></a>
### 双账号联调与故障定位

准备两个不同的本站账号 A（发起人）、B（受邀同学），分别持有本人的 Bearer access token。下表所有路径均以 `/api/v1/collaboration` 为前缀；JSON 请求带 `Content-Type: application/json`，无请求体的 POST 不需要构造空字段。示例 ID 必须替换为实际响应，不能复制其他成员的 RTC Token。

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
