// A public invitation is built only from a playable published bundle.
// Leave course material, answer keys and personal progress out of this list.
export function invitationFor(bundle) {
  const spec = bundle?.worldSpec;
  const worldId = bundle?.worldId;
  const {shell,teaching} = spec?.extensions || {};
  if (!/^world\.[a-z0-9._-]+$/i.test(worldId) || spec?.worldId !== worldId ||
      shell?.shellId !== 'shell.hewang.archipelago' || !Array.isArray(teaching?.studio?.itinerary)) return null;
  const lessonIds = [];
  let first;
  for (const stop of teaching.studio.itinerary) {
    if (!stop?.npcId || !stop.lessonId || !stop.teacher || !stop.start ||
        !teaching.lessons?.some(l=>l.npcId===stop.npcId && l.lessonId===stop.lessonId) ||
        !shell.npcAnchors?.some(a=>a.anchorId===stop.npcId) ||
        !shell.facilities?.some(f=>f.facilityId===stop.facilityId && f.unlock?.state==='unlocked')) continue;
    first ??= stop;
    lessonIds.push(stop.lessonId);
  }
  if (!first || first !== teaching.studio.itinerary[0]) return null;
  return {
    worldId, lessonIds, title:String(spec.title || first.title).replace(/\s*·\s*河湾学苑$/,'').slice(0,120),
    teacher:String(first.teacher), start:String(first.start), question:String(first.question || '').slice(0,95),
  };
}
