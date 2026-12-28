// Narrow check for recurring mistakes in generated prose, never applied to
// a student's upload or the deliberately incorrect distractors in a quiz.
export function unsoundOhmExplanation(value) {
  if(!value) return false;
  if(typeof value==='object') return Object.values(value).some(unsoundOhmExplanation);
  const claims=String(value).split(/[。！？\n]/).map(v=>v.replace(/\s/g,''));
  return claims.some(text=>{
    if(/并非|不需要|无需|不必|不要求|不是只有/.test(text)) return false;
    return /(?:只有|才|还需|必须|要求|只在|需要).{0,28}(?:连续取值|连续可调|任意连续|连续变化)/.test(text) ||
      /(?:多[个只]电阻|串联|串起来|并联|串接).{0,26}(?:不再|不适用|失效|不成立|不能用)/.test(text) ||
      /(?:仅在|只在|只有|必须).{0,22}(?:6V|六伏|单个电阻|单[个只]理想电阻).{0,22}(?:才成立|才适用|才成反比|时成立)/i.test(text);
  });
}
