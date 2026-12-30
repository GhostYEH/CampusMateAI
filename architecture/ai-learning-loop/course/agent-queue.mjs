// One queue per lesson, shared by authors, reviewers, batches and retries.
// Only the actual request holds a slot. A role waiting for another role never
// holds one, so a single-stream gateway can run the same dependency graph.
export function createAgentQueue() {
  const configured=Number(process.env.COURSE_AGENT_CONCURRENCY);
  let limit=Number.isFinite(configured) && configured
    ? Math.max(1,Math.min(6,Math.trunc(configured))) : 4;
  let active=0, resumeAt=0, timer;
  const waiting=[];
  const controller=new AbortController();

  function drain() {
    if(!waiting.length || active>=limit || timer) return;
    const delay=resumeAt-Date.now();
    if(delay>0) {
      timer=setTimeout(()=>{timer=null;drain();},delay);
      return;
    }
    while(active<limit && waiting.length) {
      active++;
      waiting.shift()(release);
    }
  }
  function release() {
    active--;
    drain();
  }
  return {
    signal:controller.signal,
    acquire:()=>controller.signal.aborted ? null : new Promise(resolve=>{waiting.push(resolve);drain();}),
    cancel() {
      controller.abort();
      clearTimeout(timer);
      for(const resolve of waiting.splice(0)) resolve(null);
    },
    // One cooldown for the lesson. Retry-After may be seconds or an HTTP
    // date. For long waits let the job report the refusal without retrying.
    throttle(retryAfter) {
      const requested=/^\d+$/.test(retryAfter) ? Number(retryAfter)*1000 : Date.parse(retryAfter)-Date.now();
      if(requested>10000) return false;
      const delay=Number.isFinite(requested) ? Math.max(250,requested) : 1000;
      limit=Math.max(1,Math.floor(limit/2));
      resumeAt=Math.max(resumeAt,Date.now()+delay);
      return true;
    },
  };
}
