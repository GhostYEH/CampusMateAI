# 河湾学苑联机课堂

[文档导航](README.md) · [认证](01-auth.md) · [Web 接入](integration.md#河湾学苑物联网课堂)

## 连接和范围

| 方法 | 完整路径 | 用途 |
| --- | --- | --- |
| WS | `/api/v1/hewan/live` | 在学生打开在线课堂期间按账号 UID 申请入席，共享当前题面和互动 |

Web 主站的 `/classroom/live` 和 `/courses/:courseId/classroom/live` 共用这一条 WebSocket 连接处理入席、同步题面和课堂讨论。登录沿用校园账号。课堂不依赖旧讨论接口，也不新增 HTTP 操作、OpenAPI 模型或数据表。Android、HarmonyOS 和 iOS 通过系统浏览器打开河湾学苑，浏览器登录后可进入同步课堂。三端均未实现原生联机协议，微信小程序尚未接入。

- 各端使用**同一个后端应用进程**。课堂和申请存放在进程内存中，多进程之间不共享，重启后需重新加入。反向代理需支持 WebSocket 升级，HTTPS 页面使用 WSS。访问自己机器的独立后端无法发现另一机器上的用户。
- 主站用当前访问令牌认证。握手没有查询参数，8 秒内发送首个 UTF-8 JSON 文本帧 `{"type":"auth","access_token":"<已脱敏>"}`。禁止把令牌写入 URL 或发送给本地实验台。服务端校验签名、类型、有效期、学生身份和在用状态，以账号 UID 确定发件人。成功即收到个人 `state`。
- 同一 UID 只拥有一个席位。后打开的有效连接接管原席位，旧连接关闭。服务端每 15 秒复查账号状态，访问令牌到期时关闭。客户端每 12 秒发 `ping`，无上行帧 45 秒或发送等待超过 8 秒会关闭连接。每帧最多 16 KiB，每连接 5 秒内至多 60 条认证后指令。
- 断网、刷新、心跳超时、令牌到期时最多保留席位 15 秒。期间成员标记为离线，无法被申请加入。同一账号在期限内重连恢复原状态。离开页面用 `exit` 主动清席，`leave` 仅结束当前联机并保留在线状态。
- 只与批准加入的成员共享题面、成员名单、举手、投票和最近 50 条文字消息。新获批成员也能看见本组已有讨论。发起人结束或最后一位加入者离开时重置课堂 ID 和全部共享内容。其他成员退出时只移除该成员和其投票。虚拟同学不占席位，不发送投票或消息。

## 客户端指令

每帧一个对象，`type` 为下表字符串，字段全部必填，只有明确标注的值可为 `null`。严格校验类型，多余字段会被拒绝。字符串去掉首尾空白，标识符均为 1 至 128 个字符的字符串。UID 取自登录账号的 `user.uid`，兼容同值的 `user.id`。其余标识符按服务端快照原样回传。

| type | 其他字段与类型 | 条件和结果 |
| --- | --- | --- |
| `ping` | 无 | 返回当前个人快照 |
| `apply` | `uid: string` | 仅个人课堂，目标为另一位正在课堂的学生。可填同组任一在线成员的 UID，由该组发起人处理。每账号 30 秒最多尝试 6 次 |
| `withdraw` | `request_id: string` | 申请者撤回自己的未决申请 |
| `decide` | `request_id: string`、`accept: boolean` | 只有收到该申请的发起人可处理。`true` 同意，`false` 拒绝。批准时校验申请人和目标仍在线且目标仍在原组 |
| `availability` | `room_id: string`、`enabled: boolean` | 发起人开关接收申请，初始开启。关闭时撤销尚未处理的申请 |
| `lesson` | `room_id: string`、`lesson: Lesson 或 null` | 仅联机发起人发布当前已显示的题面，`null` 表示暂未就绪。内容相同时忽略，发生变化时清除上题投票 |
| `vote` | `room_id: string`、`question_id: string`、`index: integer 或 null` | 仅当前开放题目，按 `choices` 从 0 开始，范围 0 至 11 且小于选项数。重复选择会覆盖个人票，`null` 撤票 |
| `hand` | `room_id: string`、`raised: boolean` | 设置本人的举手状态 |
| `message` | `room_id: string`、`text: string` | 1 至 500 个字符的纯文本，每席位 10 秒最多 8 条，重复发送算多条消息 |
| `remove` | `room_id: string`、`uid: string` | 仅发起人移出另一成员 |
| `leave` | `room_id: string` | 成员退出，发起人执行时结束全组联机 |
| `exit` | 无 | 立即退出页面、撤回申请并断开连接 |

一人同时最多发出一条申请，重复申请同一目标会返回原申请。申请 60 秒过期，发起人最多保留 8 条待审申请。课堂最多 8 人，含发起人。互相申请时先被批准的一方加入，冲突申请自动取消。申请人只看到自己输入的目标 UID 和申请 ID，审批前不会收到对方的资料、题面或讨论。未在线、账号不存在和暂停接收申请共用同一个提示。

## 快照字段

服务端仅发送 `type="state"` 全量快照。变动可合并，客户端按最新快照替换当前视图，禁止凭本地发送成功直接推断已加入。`notices` 是接收者个人提示，按顺序消费。断线重连后以快照为准，不自动重发聊天、批准或投票。

| 字段 | 类型和含义 |
| --- | --- |
| `me` | `{uid:string,name:string}`，当前 UID 和账号显示名，缺省回退用户名 |
| `accepting` | boolean，自己的接收申请设置，任发起人时生效 |
| `outgoing` | `null` 或 `{id:string,uid:string}`，未决申请 ID 和目标 UID |
| `requests` | `{id:string,uid:string,name:string,via:string}[]`，申请 ID、申请人 UID、姓名和申请时填写的目标 UID。仅发起人收到 |
| `room.id`、`room.host_uid` | string，当前课堂 ID 和发起人 UID，单人状态下也有值 |
| `room.members` | `{uid:string,name:string,online:boolean,raised:boolean}[]` |
| `room.lesson` | 当前 `Lesson` 或 `null`，单人时始终为 `null` |
| `room.question_id` | string 或 `null`。仅当题面未通过且存在选项时可投票，题面切换生成新 ID |
| `room.votes` | `Record<string,integer>`，键为已投票人的 UID，值为选项索引，全组可见 |
| `room.messages` | `{id:string,uid:string,name:string,text:string,at:integer}[]`，从旧到新，`at` 为 Unix 秒。按纯文本展示 |
| `notices` | `{code:string,message:string}[]`，至多 6 条，空列表表示没有新提示 |

`Lesson` 字段取自发起人当前面板。`rev` 和 `actions` 为 0 至 2147483647 的整数，分别表示课程版本和已确认操作数。`passed` 为布尔值。`title` 为非空标题，`task` 为题干，均至多 120 字符。以上字段必填。其他字段可省略，传入时均不可为 `null`，快照中始终补全。

| 可选字段 | 默认值 | 限制 |
| --- | --- | --- |
| `mode`、`progress` | 空字符串 | 活动类型 40 字符，进度 80 字符 |
| `context`、`detail` | 空字符串 | 题目背景和当前观察记录各 240 字符 |
| `feedback` | 空字符串 | 当前反馈 180 字符 |
| `choices` | `[]` | 最多 12 个非空选项，每项 120 字符 |

## 交互示例

以下均为脱敏示例。申请人发出一帧，发起人从自己的 `requests` 取到申请 ID 并处理，随后发布题目。三帧由各自账号通过认证后的连接分别发送。

```json
{"type":"apply","uid":"usr_a"}
{"type":"decide","request_id":"req_1","accept":true}
{"type":"lesson","room_id":"room_1","lesson":{"rev":1,"title":"升序查找","task":"目标 13，中点 8，保留哪半边？","actions":0,"passed":false,"choices":["左半边","右半边"]}}
```

申请人收到题面后的快照示例。

```json
{
  "type": "state",
  "me": {"uid": "usr_b", "name": "乙同学"},
  "accepting": true,
  "outgoing": null,
  "requests": [],
  "room": {
    "id": "room_1", "host_uid": "usr_a",
    "members": [
      {"uid": "usr_a", "name": "甲同学", "online": true, "raised": false},
      {"uid": "usr_b", "name": "乙同学", "online": true, "raised": false}
    ],
    "lesson": {
      "rev": 1, "title": "升序查找", "task": "目标 13，中点 8，保留哪半边？",
      "actions": 0, "passed": false, "choices": ["左半边", "右半边"],
      "mode": "", "progress": "", "context": "", "detail": "", "feedback": ""
    },
    "question_id": "q_1", "votes": {}, "messages": []
  },
  "notices": []
}
```

申请人可发送 `{"type":"vote","room_id":"room_1","question_id":"q_1","index":1}`，全组下一个快照的 `room.votes` 包含 `{"usr_b":1}`。建议只供讨论，无法控制设备、提交答案或影响成绩。

## 错误与关闭码

业务错误仍返回快照，例如 `"notices":[{"code":"unavailable","message":"对方不在在线课堂或已暂停接收申请"}]`。按 `code` 处理，`message` 用于展示。

- `self` 申请自己，`busy` 已在联机或另有申请，`unavailable` 目标不可加入，`full` 席位或申请已满，`limited` 操作过频。先处理现有状态，稍后再试。
- `stale` 申请、成员、课堂或题目已经变化，重新读取快照。`invalid` 字段或选项错误，`forbidden` 没有发起人权限，`solo` 尚未组队。
- `accepted`、`declined`、`expired`、`withdrawn` 分别表示同意、拒绝、超时和撤回。`joined`、`left`、`removed`、`ended` 分别表示成员加入、退出、被移出和发起人结束联机。
- `1000` 主动退出，`4009` 同账号新连接接管，`4403` 会话期间账号停用或身份失效，均停止自动重试。`4401` 首帧缺失、认证失败或令牌到期，使用既有登录/刷新流程获取有效访问令牌后再连接。
- `1003` 二进制帧，`1009` 帧过大，`1008` 发送频率过高，修正请求后再试。`4008` 空闲或发送超时，允许退避重连。网络异常也可重连，`1011` 服务异常时记录错误并稍后重试。
