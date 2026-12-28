import { useState } from "react";
import { BookOpenText, ChevronDown, Copy, Download, Hand, Lightbulb, MessageCircle, NotebookPen } from "lucide-react";
import { classmates, explain, formatNotes, noteCaption } from "./classmates.js";

export function Portrait({ id, size = 38 }) {
  const jumper = id === "answer", writer = id === "notes";
  const hair = jumper ? "#834330" : writer ? "#493146" : "#233f55";
  const shirt = jumper ? "#e87538" : writer ? "#8576bc" : "#26867e";
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 48 48" className="hw-face">
    <circle cx="24" cy="24" r="24" fill={jumper ? "#ffe4b6" : writer ? "#eee3fe" : "#cbeee9"} />
    {writer && <path d="M9 36Q5 30 9 16Q10 6 24 6Q40 6 40 22L42 35Q38 41 9 36" fill={hair} />}
    <path d="M7 48Q9 35 24 35Q39 35 41 48" fill={shirt} />
    <path d="M16 37L24 43L32 37" fill="#fff8e2" />
    <ellipse cx="24" cy="23" rx="14" ry="14.5" fill="#ffdbb9" />
    <path fill={hair} d={jumper ? "M10 25L5 14L12 15L10 7L18 10L25 3L29 7Q42 6 38 25L32 16L26 19L27 14L20 19L20 15Z"
      : writer ? "M10 23Q8 6 24 6Q41 6 38 23L33 18L29 14L29 19H16L17 14Z"
      : "M10 25Q4 12 13 10Q21 2 30 7Q44 8 38 24L32 15Q24 21 14 18Z"} />
    <g fill="#342b32"><ellipse cx="18" cy="24" rx="1.5" ry="2.2" /><ellipse cx="30" cy="24" rx="1.5" ry="2.2" /></g>
    <g fill="#f19478" opacity=".75"><ellipse cx="14" cy="28" rx="2.7" ry="1.3"/><ellipse cx="34" cy="28" rx="2.7" ry="1.3"/></g>
    {writer && <g fill="none" stroke={hair} strokeWidth="1.35"><circle cx="17.5" cy="24" r="5"/><circle cx="30.5" cy="24" r="5"/><path d="M22.5 24h3"/></g>}
    {jumper ? <path d="M20 29h8q-4 8-8 0" fill="#a7443d" /> : <path d="M21 30q3 3 6 0" stroke="#a7443d" fill="none" strokeWidth="1.5" strokeLinecap="round" />}
    {writer && <path d="M34 11l4 4m-4-1 3 3" stroke="#ffce65" strokeWidth="2" strokeLinecap="round" />}
  </svg>;
}

export function VirtualClassmates({ lesson, muted, toggle, seeNotes, count, discuss }) {
  const [answerKey, reveal] = useState("");
  const key = JSON.stringify(lesson);
  const words = explain(lesson);
  return <section className="hw-peers" aria-label="虚拟同学">
    <div className="hw-label"><span>仅在本机陪学，可分别暂停</span></div>
    {classmates.map(({ id, name, trait, intro }) => <article key={id} className="hw-peer">
      <div className="hw-line">
        <Portrait id={id} />
        <strong>{name}</strong><span className="hw-trait">{trait}</span>
        <button type="button" role="switch" aria-label={name + "参与课堂"} aria-checked={!muted[id]}
          className="hw-switch" onClick={() => toggle(id)}><span /></button>
      </div>
      {muted[id] ? <p>已暂停</p> : <>
        <p>{!words ? intro : id === "answer" ? words.hint : id === "ask" ? words.question :
          count ? `本次已记下 ${count} 条笔记，离开页面前可以导出。` : intro}</p>
        {id === "answer" && words && <>
          <button className="hw-link" type="button" aria-expanded={answerKey === key} onClick={() => reveal(answerKey === key ? "" : key)}>
            <Hand size={14} />{answerKey === key ? "收起思路" : "请小跃回答"}<ChevronDown size={14} />
          </button>
          {answerKey === key && <div className="hw-explain"><Lightbulb size={16} /><span>{words.answer}</span></div>}
        </>}
        {id === "notes" && <button className="hw-link" type="button" onClick={seeNotes}><BookOpenText size={14} />查看笔记</button>}
        {id === "ask" && words && discuss && <button className="hw-link" type="button" onClick={() => discuss(words.question)}>
          <MessageCircle size={14} />带到讨论区
        </button>}
      </>}
    </article>)}
  </section>;
}

export function Notebook({ notes, paused, toggle, copy }) {
  function download() {
    const url = URL.createObjectURL(new Blob([formatNotes(notes)], { type: "text/plain;charset=utf-8" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "河湾学苑-课堂笔记.txt";
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 3000);
  }
  return <section className="hw-book" aria-label="随堂笔记">
    <div className="hw-line"><Portrait id="notes" /><strong>小笺的笔记</strong>
      <button className="hw-link" type="button" onClick={toggle}>{paused ? "继续记录" : "暂停记录"}</button>
    </div>
    <p>{paused ? "记录已暂停。" : "跟随题目自动记录。"}本页保留最近 80 条，离开前请导出。</p>
    <div className="hw-line">
      <button className="hw-button" type="button" disabled={!notes.length} onClick={() => copy(formatNotes(notes), "笔记已复制")}><Copy size={14} />复制笔记</button>
      <button className="hw-primary" type="button" disabled={!notes.length} onClick={download}><Download size={14} />导出笔记</button>
    </div>
    {!notes.length && <div className="hw-empty"><NotebookPen />等题目出现，小笺就能开始记笔记。</div>}
    <ol>{[...notes].reverse().map((note, i) => <li key={notes.length - i}>
      <strong>{note.title}</strong>
      <small>{noteCaption(note)}</small>
      {note.lines.map((line) => <p key={line}>{line}</p>)}
    </li>)}</ol>
  </section>;
}
