// Shared by the full course studio and the in-campus voyage. Only retry reads:
// repeating a generation request could publish the same lesson twice.
export async function fetchJSON(url, options) {
  const resp = await fetch(url, options);
  const body = await resp.json().catch(() => null);
  if (!resp.ok || !body) {
    const error = new Error(body?.error?.message || body?.error || body?.message || `HTTP ${resp.status}`);
    error.status = resp.status;
    error.body = body;
    throw error;
  }
  return body;
}

export async function submitCourse(body) {
  const { jobId } = await fetchJSON('/api/ai-course/generate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!jobId) throw new Error('未收到生成任务编号，请到工作台查看。');
  return jobId;
}

// The local build and publish steps are short. Once the model has finished,
// avoid leaving a ready world waiting for a full authoring poll interval.
export function voyagePollInterval(job) {
  if (job.mode === 'deterministic') return 350;
  if (job.stages?.some(stage => stage.name === 'course-parse' && stage.status === 'done')) return 250;
  return job.notebook?.draft === false ? 1200 : 600;
}

export async function followCourse(jobId, onProgress, onRetry, pollInterval = () => 1200) {
  let retries = 0;
  while (true) {
    let data;
    try {
      data = await fetchJSON('/api/ai-course/jobs/' + encodeURIComponent(jobId), {
        signal: AbortSignal.timeout(15000),
      });
    } catch (error) {
      if ((error.status && error.status < 500) || ++retries > 4) throw error;
      onRetry(retries);
    }
    if (data) {
      const job = data.job || data;
      onProgress(job, retries > 0);
      if (job.status === 'done' || job.status === 'failed') return job;
      retries = 0;
    }
    const delay = retries ? 1200 * retries : pollInterval(data.job || data);
    await new Promise(resolve => setTimeout(resolve, delay));
  }
}
