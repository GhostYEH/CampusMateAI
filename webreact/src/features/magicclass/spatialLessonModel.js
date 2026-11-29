import { normalizeQuizQuestions } from "./sceneRuntimeModel.js";

const text = (value) => typeof value === "string" ? value.trim() : "";

export function spatialLessonFor(scene, challenge, readText, readMarkdown = readText) {
  const content = scene?.content;
  if (!content) return null;
  const config = content.widgetConfig;
  if (content.type === "slide") {
    const elements = Array.isArray(content.canvas?.elements) ? content.canvas.elements : [];
    const supported = new Set(["text", "shape", "line"]);
    if (elements.some((element) => !supported.has(element?.type))) return null;
    const blocks = elements.filter((element) => element?.type === "text").sort((a, b) =>
      Math.abs(Number(a.left) - Number(b.left)) > 120 ? Number(a.left) - Number(b.left) : Number(a.top) - Number(b.top)
    ).map((element) => ({ id: element.id, text: readText(element.content || ""), heading: /font-weight\s*:\s*(700|bold)/i.test(element.content) }));
    const title = text(content.title) || text(scene.title);
    const body = text(content.body);
    if (elements.length && !blocks.some((block) => block.text)) return null;
    return { kind: "slide", title, titleId: blocks.find((block) => block.text === title)?.id,
      blocks: body ? [{ text: readMarkdown(body) }] : blocks.filter((block) => block.text && block.text !== title) };
  }
  if (content.type === "interactive" && content.widgetType === "diagram" && Array.isArray(config?.nodes)) {
    const nodes = config.nodes.filter((node) => text(node?.label || node?.title))
      .map((node) => ({ title: text(node.label || node.title), detail: text(node.detail || node.description || node.content) }));
    if (!nodes.length || nodes.length !== config.nodes.length) return null;
    return { kind: "diagram", title: scene.title, description: text(config.description), nodes, challenge };
  }
  if (content.type === "interactive" && content.widgetType === "simulation" && config?.nativeRenderer === "classroom-parameter-experiment/1") {
    const controls = config.controls;
    if (!Array.isArray(controls) || !controls.length || controls.length > 6 || !controls.every((control) =>
      control?.id && [control.min, control.max, control.value, control.step].every(Number.isFinite) && control.min < control.max && control.step > 0)) return null;
    if (!Array.isArray(config.expression) || !config.expression.length || config.expression.length > 32) return null;
    return { kind: "simulation", title: scene.title, config, challenge };
  }
  if (content.type === "quiz" && content.learningProfile !== "assignment_review") {
    const questions = normalizeQuizQuestions(content);
    if (questions.length && questions.every((question) => question.type !== "short" && question.options.length)) {
      return { kind: "quiz", title: scene.title, questions };
    }
  }
  return null;
}

const binary = { "+": (a, b) => a + b, "-": (a, b) => a - b, "*": (a, b) => a * b, "/": (a, b) => a / b, "^": (a, b) => a ** b };
const unary = { sqrt: Math.sqrt, abs: Math.abs, sin: Math.sin, cos: Math.cos };

export function spatialExperimentResult(expression, values) {
  const stack = [];
  for (const token of expression) {
    if (typeof token === "number" || (typeof token === "string" && Object.hasOwn(values, token))) {
      stack.push(typeof token === "number" ? token : values[token]);
    } else if (typeof token === "string" && Object.hasOwn(unary, token)) {
      stack.push(unary[token](stack.pop()));
    } else if (typeof token === "string" && Object.hasOwn(binary, token)) {
      const right = stack.pop();
      stack.push(binary[token](stack.pop(), right));
    } else return null;
    if (!Number.isFinite(stack.at(-1))) return null;
  }
  return stack.length === 1 ? stack[0] : null;
}
