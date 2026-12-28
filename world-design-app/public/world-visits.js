export function travelUrl(id,meet=false) {
  return /^world\.[a-z0-9._-]+$/i.test(id)
    ? '/play/index.html?world='+encodeURIComponent(id)+(meet?'&meet=1':'') : '';
}

// Only use saves belonging to the current browser profile. This hint is
// purely for choosing the landing point. Godot restores the real snapshot.
export function localVisit({worldId,lessonIds}, storage) {
  try {
    const guest=storage.getItem('river-guest-v1');
    if (!guest || !travelUrl(worldId) || !Array.isArray(lessonIds) || !lessonIds.length) return '';
    const record=JSON.parse(storage.getItem('godot-save-'+worldId));
    if (record?.worldId!==worldId || record.saveId!=='save-'+worldId+'-'+guest) return '';
    const progress=record.learning?.summary?.lessons || {};
    if (lessonIds.every(id=>progress[id]?.completed===true)) return '已回访';
    if (lessonIds.some(id=>progress[id]?.applicationDone && !progress[id].completed)) return '待回访';
    return lessonIds.some(id=>progress[id]) ? '接着探索' : '到访过';
  } catch { return ''; }
}
