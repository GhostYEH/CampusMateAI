// Adapted from Visualize 5.0.0 src/parts/rail.ts (MIT, see LICENSE).
// The classroom uses the unlabelled rail. Keep the original box marks and slot
// anchors in Visualize coordinates (z up), without cable ports or text marks.
export function railAssembly({slots,cell=[28,24,17],pitch=42}) {
  if(!Number.isInteger(slots)||slots<1||slots>16)throw RangeError('A rail needs 1–16 slots')
  const [w,d]=cell
  if(w<16||d<12||pitch<w+6)throw RangeError('Invalid rail spacing')
  const length=(slots-1)*pitch+w
  const marks=[]
  const box=(key,at,size,tone='structure')=>marks.push({kind:'box',key,at,size,tone})
  for(const [i,x,y] of [[0,-5,-5],[1,length-3,-5],[2,-5,d+1],[3,length-3,d+1]]) {
    box('foot-'+i,[x,y,-10],[8,8,3])
  }
  box('base',[-10,-9,-7],[length+20,d+18,5],'base')
  box('rail',[-6,-5,-2],[length+12,d+10,2])
  box('guide-back',[-4,-4,0],[length+8,2,3])
  box('guide-front',[-4,d+2,0],[length+8,2,3])
  box('stop-left',[-6,-4,0],[2,d+8,3])
  box('stop-right',[length+4,-4,0],[2,d+8,3])
  for(let i=0;i<slots;i++) {
    const x=i*pitch
    box('tray-'+i,[x-2,-1,0],[w+4,d+2,3],'muted')
    box('tray-'+i+'-back',[x-1,-1,3],[w+2,1,1.3])
    box('tray-'+i+'-front',[x-1,d,3],[w+2,1,1.3])
  }
  function slot(i) {
    if(!Number.isInteger(i)||i<0||i>=slots)throw RangeError('Slot index outside the rail')
    return [i*pitch,0,3]
  }
  return {marks,slot,length,cell}
}
