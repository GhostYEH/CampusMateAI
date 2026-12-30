import { identifySpecialty } from './learning-fields.js';
import { topicFamily } from './lesson-paths.js';
import { bay, sketches } from './atlas-art.js';

// Use the same topic-first matching as the lesson studio. A specific
// experiment wins over the more general illustration for its discipline.
const experiments = {
  'mechanics-pendulum': 'pendulum', 'mechanics-lever': 'balance',
  'mechanics-motion': 'motion', 'mechanics-friction': 'motion',
  'mechanics-fall': 'fall',
  'physics-waves': 'wave', 'higher-trig': 'wave',
  'physics-circuit': 'circuit',
  'physics-optics': 'prism', 'physics-evaporation': 'breeze',
  'physics-condensation': 'weather', 'sky-cloud': 'weather', 'sky-weather': 'weather',
  'code-binary': 'binary', 'speech-directions': 'directions',
  'craft-garden': 'plant', 'life-plant': 'plant', 'life-ecosystem': 'plant',
  'number-linear': 'linear', 'number-quadratic': 'quadratic', 'number-graph': 'graph',
};
const subjects = {
  sky: 'orbit', earth: 'globe', history: 'scroll', language: 'scroll', writing: 'scroll',
  chem: 'chemistry', number: 'counting', geometry: 'geometry', higher: 'graph', music: 'wave',
  code: 'code', digital: 'code', speech: 'dialogue', data: 'chart', economics: 'chart',
  inquiry: 'lens', life: 'lens', engineering: 'gears', art: 'palette',
};
const activities = {
  debugging: 'code', conversation: 'dialogue', reasoning: 'geometry',
  experiment: 'lens', evidence: 'scroll',
};

export function atlasTheme(topic, headings = []) {
  const field = identifySpecialty(topic, headings);
  const activity = field?.basis === 'topic' ? undefined : topicFamily(topic);
  // A broad programming or speaking prompt can mention a different subject
  // as its example. Keep the activity unless a more precise exercise fits.
  if ((activity === 'debugging' || activity === 'conversation') &&
      !field?.path.startsWith(activity + '-')) return activities[activity];
  const id = field?.id;
  return experiments[id] || subjects[id?.split('-')[0]] || activities[activity] || 'journal';
}

export function createAtlas(host, still) {
  const layer = document.createElement('div');
  layer.className = 'course-atlas' + (still ? ' atlas-still' : '');
  layer.setAttribute('aria-hidden', 'true');
  layer.innerHTML = bay;
  host.prepend(layer);
  const figure = layer.querySelector('.atlas-figure');
  const legend = layer.querySelector('.atlas-legend');
  let last;
  function update(topic, items = [], focus) {
    const headings = items.map(item => item?.title);
    const key = JSON.stringify([topic, headings, focus]);
    if (last === key) return;
    last = key;
    layer.toggleAttribute('data-has-topic', Boolean(topic));
    const theme = atlasTheme(topic, headings);
    if (layer.dataset.theme !== theme) {
      layer.dataset.theme = theme;
      // Only static authored paths go into the SVG. Never parse a teacher's
      // notes or a student's topic as markup, even on a corrected outline.
      figure.innerHTML = sketches[theme];
    }
    const label = (headings.includes(focus) && focus) || headings.at(-1) || topic || '';
    if (legend.textContent !== label) {
      const name = document.createElement('span');
      name.textContent = label;
      legend.replaceChildren(name);
    }
  }
  return { update, remove: () => layer.remove() };
}
