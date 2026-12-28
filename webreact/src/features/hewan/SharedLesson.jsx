import { Check, ChartNoAxesColumn, CircleCheck, Radio, RotateCcw } from "lucide-react";

export function Votes({ live }) {
  const { room, state, act, online } = live;
  if (!room.question_id || !room.lesson?.choices.length) return null;
  const votes = Object.values(room.votes);
  const selected = room.votes[state.me.uid];
  const vote = (index) => act("vote", { question_id: room.question_id, index });
  return <section className="hw-votes" aria-label="随堂投票">
    <div className="hw-card-title">
      <span><ChartNoAxesColumn size={17} />随堂投票</span>
      <small>{votes.length} / {room.members.length} 人已选</small>
    </div>
    {room.lesson.choices.map((label, index) => {
      const count = votes.filter((value) => value === index).length;
      return <button key={index} className="hw-vote" type="button" disabled={!online}
        aria-pressed={selected === index} onClick={() => vote(index)}>
        <span className="hw-fill" style={{ width: (100 * count / (votes.length || 1)) + "%" }} />
        <b>{selected === index ? <Check size={16} /> : String.fromCharCode(65 + index)}</b>
        <span>{label}</span><small>{count} 票</small>
      </button>;
    })}
    <div className="hw-line">
      <small>仅供讨论，由发起人在交互台提交。</small>
      {selected !== undefined && <button type="button" className="hw-link" disabled={!online} onClick={() => vote(null)}>
        <RotateCcw size={13} />撤票
      </button>}
    </div>
  </section>;
}

export function SharedLesson({ live }) {
  const { room, online } = live;
  const { lesson } = room;
  const host = room.members.find((member) => member.uid === room.host_uid);
  return <section className="hw-board" aria-label="共享题面">
    <div className="hw-board-head">
      <Radio size={18} />
      <strong>{host.name} 的课堂</strong>
      <span>{!online ? "正在重连" : host.online ? "同步中" : "等待发起人重连"}</span>
    </div>
    {!lesson ? <div className="hw-board-wait" role="status">
      <Radio size={36} />
      <h2>等待发起人打开题目</h2>
      <p>题目会自动出现在这里。现在可以举手、讨论，或切到个人练习。</p>
    </div> : <div className="hw-paper">
      <div className="hw-label"><span>{lesson.mode || "在线探究"}</span><span>{lesson.progress || `已操作 ${lesson.actions} 步`}</span></div>
      <h2>{lesson.title}</h2>
      {lesson.context && lesson.context !== lesson.task && <p>{lesson.context}</p>}
      <div className="hw-task" aria-live="polite">{lesson.task || "正在准备题目…"}</div>
      {lesson.detail && ![lesson.context, lesson.task].includes(lesson.detail) && <p className="hw-observation">{lesson.detail}</p>}
      {lesson.feedback && <p>{lesson.feedback}</p>}
      {lesson.passed && <strong className="hw-passed"><CircleCheck size={18} />探究已通过</strong>}
      <Votes live={live} />
    </div>}
  </section>;
}
