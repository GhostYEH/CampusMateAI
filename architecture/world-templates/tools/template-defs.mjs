export { academy } from "./academy.mjs";
export { laboratory } from "./laboratory.mjs";
export { workshop } from "./workshop.mjs";
export { historic } from "./historic.mjs";
export { nature } from "./nature.mjs";
export { nexus } from "./nexus.mjs";

import { academy } from "./academy.mjs";
import { laboratory } from "./laboratory.mjs";
import { workshop } from "./workshop.mjs";
import { historic } from "./historic.mjs";
import { nature } from "./nature.mjs";
import { nexus } from "./nexus.mjs";

export const TEMPLATES = [academy, laboratory, workshop, historic, nature, nexus];
export const TEMPLATE_BY_ID = Object.fromEntries(TEMPLATES.map((item) => [item.templateId, item]));
