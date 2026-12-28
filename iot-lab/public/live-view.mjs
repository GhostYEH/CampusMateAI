// Project only what is already visible on the current interaction panel.
// In particular, do not serialize interaction.params, device packets or records.
const text = (value, max) => [...String(value ?? '').replace(/\s+/g, ' ').trim()].slice(0, max).join('')

export function liveView(session) {
  const screen = session.screen
  const activity = session.activity
  if (!screen || !activity || screen.rev !== session.rev) return null
  const params = activity.interaction.params
  const exploring = screen.stage === 'explore'
  const context = text(exploring ? params.exploration.context : params.prompt, 240)
  const detail = text(screen.detail, 240)
  const labels = (screen.buttons || [])
    .filter(button => (button.act === 'pick' || button.act === 'predict') &&
      !(activity.interaction.validator === 'field.rhythm' && button.i === params.beats.length))
    .map(button => text(button.label, 120))
  const choices = !screen.busy && screen.ok !== true && labels.length <= 12 &&
    labels.every(Boolean) && new Set(labels).size === labels.length ? labels : []
  return {
    rev: session.rev, title: text(activity.title, 120), task: text(screen.head, 120),
    actions: session.record.total, passed: screen.ok === true, mode: text(screen.mode, 40),
    context, progress: text(screen.progress, 80),
    detail: detail === context ? '' : detail, feedback: text(screen.feedback, 180), choices
  }
}
