// Local instrument dimensions, shared by the island table and the orbit view.
// Parts are authored here, never supplied by a generated lesson or a course file.
const finish={
  ink:'#123744',foot:'#142d32',jade:'#15817a',ivory:'#fff3cb',glass:'#245364',road:'#35645f',
  brass:'#eab24f',edge:'#ffe19a',bronze:'#97532b',blue:'#217699',red:'#e45332'
}

export function instrumentKit(id) {
  switch(id) {
    case 'lever':return leverKit()
    case 'sliding-friction':return carKit()
    case 'pendulum-period':return pendulumKit()
    case 'ohm-current':return circuitKit()
    default:return null
  }
}

function shapes() {
  let parts
  const group=()=>parts=[]
  const box=(tone,x,y,z,w,h,d,r=0,tilt=0)=>parts.push({type:'box',tone,x,y,z,w,h,d,r,tilt})
  const pin=(tone,x,y,z,r,h,axis='y',top=r)=>parts.push({type:'pin',tone,x,y,z,r,h,axis,top})
  const ring=(tone,x,y,z,r,t,axis='z')=>parts.push({type:'ring',tone,x,y,z,r,t,axis})
  const ball=(tone,x,y,z,r)=>parts.push({type:'ball',tone,x,y,z,r})
  return {group,box,pin,ring,ball}
}

// The top of each bench is y=0. Scaling the complete assembly preserves the
// distance between marks, the moving part and the origin on the island table.
function bench({group,box,pin},width,depth,deskScale) {
  const frame=group()
  box('ink',0,-.246,0,width,.306,depth,.1)
  box('brass',0,-.131,0,width-.022,.053,depth-.022,.025)
  box('jade',0,-.066,0,width-.107,.132,depth-.107,.054)
  for(const sx of [-1,1])for(const sz of [-1,1]){
    const x=sx*(width/2-.223),z=sz*(depth/2-.225)
    pin('foot',x,-.415,z,.178,.112)
    pin('brass',x,-.398,z,.185,.036)
    pin('brass',x,.002,z,.097,.034)
    box('bronze',x,.021,z,.126,.009,.024)
  }
  return {frame,finish,width,depth,deskScale,baseY:-.471}
}

function leverKit() {
  const pitch=.138, pivot=-1.9, axle=3.52, drop=1.08
  const {box,pin,ring,group}=shapes()
  const frame=group()

  // Lacquered plinth, rubber levelling feet, recessed bed and slotted screws.
  for(const side of [-1,1])for(const face of [-1,1]){
    pin('foot',side*3.85,.074,face*.86,.255,.148)
    pin('brass',side*3.85,.138,face*.86,.23,.057)
  }
  box('ink',0,.256,0,8.82,.26,2.6,.124)
  box('brass',0,.367,0,8.78,.057,2.56,.027)
  box('jade',0,.426,0,8.68,.108,2.48,.052)
  box('ink',0,.483,0,8.18,.023,2.12,.011)
  box('jade',0,.501,0,8.08,.025,2.02,.012)
  for(const side of [-1,1]){
    box('brass',side*4.02,.502,0,.3,.072,2.18,.036)
    for(const face of [-1,1]){
      pin('bronze',side*4.02,.54,face*.827,.095,.019)
      pin('edge',side*4.02,.555,face*.827,.077,.025)
      box('bronze',side*4.02,.569,face*.827,.101,.009,.018)
    }
    box('brass',side*2.55,.252,1.299,2.93,.028,.018,.009)
  }

  // The axle goes through both sides of the open A-frame. The hangers run
  // between them, with clearance for the largest load at the 5 cm stop.
  box('ink',pivot,.58,0,1.41,.14,1.65,.058)
  box('brass',pivot,.65,0,1.34,.055,1.58,.024)
  for(const face of [-1,1]){
    const z=face*.58
    for(const side of [-1,1]){
      const x=pivot+side*.265
      const tilt=side*Math.atan(.53/(axle-.73))
      box('ink',x,2.125,z,.208,2.885,.208,.049,tilt)
      box('jade',x,2.125,z+face*.09,.155,2.87,.064,.024,tilt)
      box('brass',x,2.125,z+face*.126,.039,2.68,.018,.008,tilt)
      box('brass',pivot+side*.53,.747,z,.294,.166,.347,.045)
    }
    box('jade',pivot,1.088,z,.925,.15,.17,.046)
    pin('ink',pivot,axle,z,.392,.31,'z')
    pin('brass',pivot,axle,face*.727,.342,.096,'z')
    ring('edge',pivot,axle,face*.763,.333,.012)
    pin('ink',pivot,axle,face*.786,.26,.053,'z')
    ring('edge',pivot,axle,face*.817,.209,.014)
    pin('brass',pivot,axle,face*.83,.122,.075,'z')
    box('foot',pivot,axle,face*.871,.155,.03,.012,.004,.62)
  }
  pin('bronze',pivot,axle,0,.206,1.19,'z')
  box('jade',0,axle,0,8.23,.565,.424,.074)
  for(const side of [-1,1]){
    box('brass',0,axle+side*.259,0,8.18,.061,.45,.026)
    box('brass',side*4.083,axle,0,.162,.638,.518,.047)
    box('bronze',side*3.958,axle,0,.055,.581,.453,.021)
    pin('ink',side*4.085,axle,0,.051,.53,'z')
  }
  // Sliding brass saddle with a pointer, an eye, a suspension and a swivel.
  const hanger=group()
  box('brass',0,0,0,.191,.669,.571,.049)
  box('bronze',0,.319,0,.292,.084,.638,.027)
  box('edge',0,.362,0,.251,.046,.596,.02)
  pin('bronze',0,.411,0,.081,.06)
  pin('brass',0,.47,0,.118,.084)
  pin('edge',0,.516,0,.093,.012)
  box('bronze',0,.524,0,.12,.008,.019)
  pin('ink',0,0,0,.074,.593,'z')
  pin('edge',0,0,0,.039,.609,'z')
  ring('brass',0,-.409,0,.098,.032)
  pin('ink',0,-.692,0,.025,.376)
  for(const y of [-.541,-.84]){
    pin('bronze',0,y,0,.05,.117)
    pin('edge',0,y,0,.052,.028)
  }
  ring('brass',0,-.974,0,.098,.032)

  // Turned weights. The local origin is the hanging point so scaling the
  // whole profile changes volume proportionally to force without opening gaps.
  const weight=group()
  pin('brass',0,-.047,0,.086,.11)
  pin('bronze',0,-.123,0,.15,.067)
  pin('brass',0,-.205,0,.322,.111,'y',.148)
  pin('edge',0,-.265,0,.354,.047)
  pin('brass',0,-.316,0,.368,.067)
  pin('load',0,-.537,0,.362,.395)
  pin('bronze',0,-.395,0,.365,.019)
  pin('bronze',0,-.686,0,.365,.019)
  pin('brass',0,-.754,0,.371,.065)
  pin('edge',0,-.794,0,.352,.032)
  pin('ink',0,-.835,0,.293,.067,'y',.341)
  return {frame,hanger,weight,pivot,pitch,axle,drop,finish,width:8.82,depth:2.6,deskScale:.35,baseY:0}
}

function carKit() {
  const parts=shapes()
  const {group,box,pin,ring}=parts
  const kit=bench(parts,10.96,3.86,.285)
  const start=-3.91,metre=2.55,lane=-.24
  const displayY=2.033,displayZ=-1.532
  for(const s of [-1,1]){
    pin('ink',s*1.43,.893,displayZ,.067,1.786)
    pin('brass',s*1.43,.101,displayZ,.136,.202)
  }
  box('brass',0,displayY,displayZ,3.56,.749,.193,.084)
  box('ink',0,displayY,displayZ+.092,3.43,.624,.099,.043)
  box('road',0,.016,lane,10.48,.032,2.14,.013)
  for(const s of [-1,1]){
    box('ivory',0,.039,lane+s*.986,10.37,.013,.051)
    box('ink',0,.055,lane+s*1.118,10.12,.111,.13,.021)
    box('brass',0,.111,lane+s*1.118,10.05,.024,.106,.011)
    box('foot',s*5.17,.172,lane,.213,.344,2.31,.049)
    for(let i=-2;i<=2;i++)box('edge',s*5.17,.346,lane+i*.42,.186,.022,.204)
  }
  for(let i=0;i<32;i++){
    const major=i%10===0
    box(major?'edge':'ivory',start+metre*i/10,.016,1.277,.031,.032,major ? .48 : i%5===0 ? .34 : .19)
  }
  for(let i=0;i<10;i++)for(let j=0;j<2;j++)
    box((i+j)%2?'foot':'ivory',start+(j-.5)*.116,.039,lane-.855+i*.19,.116,.013,.19)
  for(let i=0;i<15;i++)box('ivory',-3.49+i*.557,.037,lane,.262,.009,.036)

  // Locking hubs, twin lamps, window pillars, grille and a two-tone coach body.
  const car=group()
  box('foot',0,.254,0,1.82,.156,.95,.066)
  box('red',0,.468,0,1.94,.431,1.029,.122)
  box('ivory',0,.468,0,1.958,.074,1.038,.035)
  box('ivory',-.095,.832,0,1.216,.527,.935,.129)
  box('glass',-.095,.881,0,1.239,.364,.947,.093)
  box('jade',-.095,1.098,0,1.262,.124,.986,.061)
  for(const s of [-1,1]){
    box('ivory',-.095,1.16,s*.211,1.074,.015,.061,.006)
    box('brass',-.18,.88,s*.475,.046,.362,.032,.014)
    box('ivory',-.624,.88,s*.463,.078,.373,.056,.026,-.13)
    box('ivory',.435,.88,s*.463,.078,.373,.056,.026,.13)
    box('ivory',-.095+s*.619,.88,0,.032,.364,.055,.015)
    box('foot',.523,.753,s*.218,.022,.023,.247,.009)
    box('brass',.414,.764,s*.536,.046,.047,.153,.021)
    box('jade',.414,.8,s*.61,.099,.109,.144,.043)
    box('edge',-.264,.608,s*.499,.16,.032,.044,.015)
    box('ink',.045,.466,s*.523,.343,.243,.023,.011)
    box('foot',s*.951,.321,0,.119,.117,1.044,.052)
    box('brass',s*1.009,.336,0,.028,.044,.779,.012)
    pin('brass',.958,.545,s*.341,.111,.095,'x')
    pin('ivory',1.008,.545,s*.341,.083,.027,'x')
    ring('edge',1.015,.545,s*.341,.091,.009,'x')
    pin('bronze',-.965,.534,s*.323,.086,.066,'x')
    pin('red',-.999,.534,s*.323,.063,.024,'x')
    for(const x of [-.599,.599]){
      pin('foot',x,.285,s*.506,.285,.208,'z')
      ring('ink',x,.285,s*.604,.246,.018)
      pin('ivory',x,.285,s*.607,.206,.034,'z')
      pin('jade',x,.285,s*.627,.151,.032,'z')
      pin('brass',x,.285,s*.653,.083,.037,'z')
      for(let n=0;n<4;n++){
        const a=Math.PI*n/2
        pin('edge',x+Math.sin(a)*.113,.285+Math.cos(a)*.113,s*.648,.016,.017,'z')
      }
      box('bronze',x,.285,s*.674,.106,.019,.01,.004,.72)
    }
  }
  box('ink',.971,.531,0,.036,.215,.393,.017)
  for(let i=-2;i<=2;i++)box('brass',.996,.531,i*.067,.016,.157,.024)
  return {...kit,start,metre,lane,car,displayY,displayZ}
}

function pendulumKit() {
  const parts=shapes()
  const {group,box,pin,ring,ball}=parts
  const kit=bench(parts,5.71,2.76,.327)
  const top=4.85,metre=3.8,plane=.52
  box('ink',0,.012,0,4.842,.032,2.038,.015)
  box('jade',0,.031,0,4.766,.022,1.958,.01)
  for(const s of [-1,1]){
    const x=s*2.218
    pin('ink',x,.147,0,.349,.224)
    pin('brass',x,.219,0,.358,.048)
    pin('jade',x,.335,0,.276,.188,'y',.162)
    pin('brass',x,top/2,0,.109,top)
    pin('ink',x,1.578,0,.134,2.308)
    for(const y of [.445,.677,2.656,4.487,top+.188])pin('brass',x,y,0,.167,.081)
    pin('jade',x,top,0,.181,.408)
    pin('edge',x,top,.17,.063,.044,'z')
    box('ink',s*1.814,top,0,.061,.268,.329,.023)
  }
  box('jade',0,top,0,4.89,.291,.34,.081)
  box('brass',0,top+.134,0,4.772,.055,.354,.025)
  pin('ink',0,top,0,.288,.462,'z')
  pin('brass',0,top,.235,.202,.089,'z')
  ring('edge',0,top,.277,.161,.013)
  pin('foot',0,top,.412,.081,.332,'z')
  pin('brass',0,top,plane+.079,.092,.053,'z')
  box('bronze',0,top,plane+.111,.121,.022,.012,.004,-.65)
  // Back the engraved arc with a curved rail suspended from the beam.
  for(const s of [-1,1]){
    box('brass',s*.529,top-.507,.059,.053,1.013,.052,.022)
    pin('edge',s*.529,top,.178,.045,.031,'z')
  }
  for(let i=-7;i<=7;i++){
    const a=i*Math.PI/36
    box('ink',Math.sin(a)*1.196,top-Math.cos(a)*1.196,.056,.109,.424,.081,.012,a)
    box('edge',Math.sin(a)*1.096,top-Math.cos(a)*1.096,.101,.023,.165,.014,0,a)
  }
  // Graduations are measured to the bob's centre at rest.
  box('brass',1.553,top+.303,.024,.64,.33,.205,.058)
  box('ink',1.553,top+.303,.13,.574,.275,.026,.012)
  box('ink',1.562,top-2.138,-.267,.732,4.63,.092,.045)
  for(const x of [1.22,1.907])box('brass',x,top-2.138,-.215,.032,4.541,.038,.015)
  for(let i=0;i<=22;i++){
    const major=i%5===0||i===22
    box(major?'edge':'ivory',major?1.317:1.279,top-i*metre/20,-.21,major ? .163 : .076,major ? .032 : .017,.039)
  }
  // A fine centre line behind the string identifies the equilibrium position.
  for(let i=0;i<19;i++)box('brass',0,top-.39-i*.207,-.093,.017,.102,.023)
  const bob=group()
  ball('brass',0,0,0,.247)
  pin('jade',0,0,0,.25,.092)
  for(const s of [-1,1])ring('edge',0,s*.047,0,.244,.011,'y')
  pin('bronze',0,.232,0,.093,.071)
  pin('edge',0,.261,0,.082,.025)
  return {...kit,top,metre,plane,bob}
}

function circuitKit() {
  const parts=shapes()
  const {box,pin,ring}=parts
  const kit=bench(parts,9.12,4.79,.341)
  const meterX=2.152,meterY=1.451,faceZ=.066,sweep=1.08
  const batteryX=-2.71,batteryZ=-.325
  // Battery terminals, carry strap and a raised voltage plate.
  box('foot',batteryX,.118,batteryZ,1.708,.236,2.236,.088)
  box('ink',batteryX,.81,batteryZ,1.597,1.456,2.117,.142)
  box('brass',batteryX,1.391,batteryZ,1.628,.077,2.144,.036)
  box('jade',batteryX,1.532,batteryZ,1.674,.222,2.183,.092)
  box('brass',batteryX,.812,.731,1.321,.722,.082,.041)
  box('ink',batteryX,.812,.781,1.254,.652,.063,.027)
  box('foot',batteryX,1.678,batteryZ,1.42,.088,.175,.04)
  for(const s of [-1,1]){
    const x=batteryX+s*.237,z=batteryZ+s*.658
    pin('brass',x,1.665,z,.226,.062)
    pin(s>0?'red':'foot',x,1.782,z,.177,.246)
    pin('brass',x,1.911,z,.139,.042)
    box('ivory',x,1.938,z,.194,.014,.04)
    if(s>0)box('ivory',x,1.938,z,.04,.014,.194)
  }
  // Two binding posts, a graduated 0–2 A dial and a moving pointer.
  box('foot',meterX,.137,-.604,2.782,.274,1.486,.117)
  box('jade',meterX,1.354,-.626,2.606,2.438,1.112,.164)
  box('ink',meterX,1.354,-.086,2.359,2.263,.113,.055)
  pin('brass',meterX,meterY,-.027,1.053,.117,'z')
  pin('ink',meterX,meterY,.031,.968,.061,'z')
  pin('ivory',meterX,meterY,.045,.903,.042,'z')
  ring('edge',meterX,meterY,.062,.93,.018)
  for(const s of [-1,1]){
    const x=meterX+s*.973
    pin('brass',x,2.326,-.023,.061,.054,'z')
    box('bronze',x,2.326,.007,.082,.019,.009,.004,.7)
    pin('brass',x,.451,.043,.181,.146,'z')
    pin(s<0?'red':'foot',x,.451,.171,.145,.24,'z')
    pin('brass',x,.451,.298,.119,.074,'z')
    box('ivory',x,.741,-.012,.192,.033,.055)
    if(s<0)box('ivory',x,.741,-.012,.033,.192,.055)
  }
  for(let i=0;i<=20;i++){
    const a=(1-i/10)*sweep,major=i%5===0
    const radius=major ? .552 : .589
    box(i===20?'red':'ink',meterX-Math.sin(a)*radius,meterY+Math.cos(a)*radius,
      faceZ+.007,major ? .032 : .017,major ? .162 : .088,.012,0,a)
  }
  // A ceramic load with visible winding and a live resistance plate, so
  // changing its value never leaves a contradictory colour code on the body.
  const resistorZ=1.481
  pin('ivory',0,.48,resistorZ,.352,1.973,'x')
  for(let i=-7;i<=7;i++)ring('bronze',i*.109,.48,resistorZ,.363,.031,'x')
  for(const s of [-1,1]){
    pin('brass',s*.919,.48,resistorZ,.392,.168,'x')
    pin('ink',s*1.042,.48,resistorZ,.174,.115,'x')
    box('ink',s*.919,.09,resistorZ,.232,.18,.45,.065)
  }
  box('brass',0,.496,1.882,1.472,.582,.098,.048)
  box('ink',0,.496,1.934,1.414,.521,.035,.017)
  const paths=[
    [[-2.473,1.82,.333],[-2.105,1.777,.811],[-1.638,.663,1.347],[-1.41,.49,resistorZ],[-1.084,.48,resistorZ]],
    [[1.084,.48,resistorZ],[1.464,.469,1.198],[1.18,.451,.672],[meterX-.973,.451,.294]],
    [[meterX+.973,.451,.294],[3.583,.438,.715],[3.927,.31,-.13],[3.57,.25,-1.82],[2.13,.203,-1.94],
      [-1.72,.212,-1.954],[-2.684,.454,-1.906],[-2.947,1.653,-1.613],[-2.947,1.82,-.983]]
  ]
  return {...kit,meterX,meterY,faceZ,sweep,paths,batteryX}
}
