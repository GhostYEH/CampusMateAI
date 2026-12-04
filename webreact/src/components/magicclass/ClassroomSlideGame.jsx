import { useRef, useState } from "react";
import { Button } from "../Primitives.jsx";
import "../../styles/classroom-slide-game.css";

const MAX_ENERGY = 3;
const initialRun = { index: 0, energy: MAX_ENERGY, misses: [], cleared: false };

export default function ClassroomSlideGame({ rounds }) {
  const dialog = useRef(null);
  const [runId, setRunId] = useState(0);

  return <>
    <Button type="button" variant="secondary" icon="PhGameController" onClick={() => dialog.current.showModal()}>
      知识闯关
    </Button>
    <dialog ref={dialog} className="classroom-slide-game" aria-label="知识闯关"
      onClose={() => setRunId((previous) => previous + 1)} onKeyDown={(event) => event.stopPropagation()}>
      <header className="classroom-slide-game__header">
        <h2>知识闯关</h2>
        <form method="dialog"><Button type="submit" variant="secondary">返回课件</Button></form>
      </header>
      <GameRounds key={runId} rounds={rounds} />
    </dialog>
  </>;
}

function GameRounds({ rounds }) {
  const [{ index, energy, misses, cleared }, setRun] = useState(initialRun);
  const round = rounds[index];
  const finished = !round || energy === 0;

  function answer(value) {
    setRun((run) => {
      if (run.index !== index || run.energy === 0 || run.cleared || run.misses.includes(value)) return run;
      if (value === round.answer) return { ...run, cleared: true };
      return { ...run, energy: run.energy - 1, misses: [...run.misses, value] };
    });
  }

  return <div className="classroom-slide-game__body">
    <div className="classroom-slide-game__progress">
      <span>已通过 {index + Number(cleared)} / {rounds.length} 关</span>
      <span>能量 {energy} / {MAX_ENERGY}</span>
    </div>
    <progress value={index + Number(cleared)} max={rounds.length} aria-label="闯关进度" />
    {finished ? <>
      <h3 role="status">{round ? "能量耗尽" : "全部通关！"}</h3>
      <Button type="button" onClick={() => setRun(initialRun)}>再玩一次</Button>
    </> : <>
      <p className="classroom-slide-game__rules">答对解锁下一关，答错扣 1 点能量。</p>
      <h3>第 {index + 1} 关 · {round.prompt}</h3>
      <div className="classroom-slide-game__options" role="group" aria-label="闯关选项">
        {round.options.map(({ value, label }) => <Button type="button" key={value} variant="secondary"
          disabled={cleared || misses.includes(value)} onClick={() => answer(value)}>{label}</Button>)}
      </div>
      <p role="status">{cleared ? `过关！${round.explanation}` : misses.length ? "再试一个选项。" : ""}</p>
      {cleared ? <Button type="button" onClick={() => setRun({ index: index + 1, energy, misses: [], cleared: false })}>
        {index + 1 === rounds.length ? "查看结果" : "下一关"}
      </Button> : null}
    </>}
  </div>;
}
