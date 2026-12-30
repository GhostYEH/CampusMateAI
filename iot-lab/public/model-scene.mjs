import * as THREE from 'three'
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js'
import {railAssembly} from './visualize/rail.mjs'
import {createClayMaterial,createLighting,createOrbitControls} from './visualize/spatial.mjs'
import {simulate} from './model-spec.mjs'
import {instrumentKit} from './instruments.mjs'

const ink=0x183d41,teal=0x11887b,mint=0x88d6bf,gold=0xffb332,cream=0xfff8df
const half=Math.PI/2

// All dimensions are in scene units. Model parameters and readouts stay in SI.
function group(parent,x=0,y=0,z=0) {
  const object=new THREE.Group()
  object.position.set(x,y,z)
  parent.add(object)
  return object
}
function part(parent,geometry,color,x,y,z) {
  const mesh=new THREE.Mesh(geometry,createClayMaterial(color))
  mesh.position.set(x,y,z)
  mesh.castShadow=mesh.receiveShadow=true
  parent.add(mesh)
  return mesh
}
function box(parent,w,h,d,x,y,z,color,r=0) {
  return part(parent,r?new RoundedBoxGeometry(w,h,d,2,r):new THREE.BoxGeometry(w,h,d),color,x,y,z)
}
function cylinder(parent,r,h,x,y,z,color,axis='y') {
  const mesh=part(parent,new THREE.CylinderGeometry(r,r,h,32),color,x,y,z)
  if(axis==='x')mesh.rotation.z=half
  if(axis==='z')mesh.rotation.x=half
  return mesh
}
function sphere(parent,r,x,y,z,color) {
  return part(parent,new THREE.SphereGeometry(r,28,18),color,x,y,z)
}
function texture(width,height,draw) {
  const c=document.createElement('canvas')
  c.width=width
  c.height=height
  draw(c.getContext('2d'),width,height)
  const map=new THREE.CanvasTexture(c)
  map.colorSpace=THREE.SRGBColorSpace
  return map
}

function label(parent,caption,x,y,z,w,h,bg='#183d41',fg='#fffcec') {
  const canvas=document.createElement('canvas')
  canvas.width=Math.round(128*w/h)
  canvas.height=128
  const ctx=canvas.getContext('2d')
  const map=new THREE.CanvasTexture(canvas)
  map.colorSpace=THREE.SRGBColorSpace
  const face=new THREE.Mesh(new THREE.PlaneGeometry(w,h),new THREE.MeshBasicMaterial({map,transparent:true}))
  face.position.set(x,y,z)
  parent.add(face)
  let last
  face.write=text=>{
    if(text===last)return
    last=text
    ctx.clearRect(0,0,canvas.width,128)
    ctx.fillStyle=bg
    ctx.beginPath()
    ctx.roundRect(0,0,canvas.width,128,24)
    ctx.fill()
    ctx.textBaseline='middle'
    ctx.textAlign='center'
    ctx.font='bold 100px Arial, sans-serif'
    ctx.fillStyle=fg
    ctx.fillText(text,canvas.width/2,69,canvas.width-12)
    map.needsUpdate=true
  }
  face.write(caption)
  return face
}

// Reuse the rig for both passes, but cache each changing readout separately.
// Otherwise two different values would repaint and upload a texture every frame.
function readout(parent,...options) {
  const current=label(parent,'',...options)
  let pinned
  return (text,isA)=>{
    if(isA&&!pinned)pinned=label(parent,'',...options)
    current.visible=!isA
    if(pinned)pinned.visible=isA
    const face=isA?pinned:current
    face.write(text)
  }
}

function robots(root) {
  const rail=railAssembly({slots:5})
  const bots=[]
  const middle=new THREE.Vector3()
  const scale=.036
  for(let row=0;row<3;row++) {
    const y=(2-row)*.86
    const tray=group(root,0,y,(row-1)*1.85)
    box(tray,7.93,.43+y,1.92,0,-.5-y/2,0,ink,.12)
    for(const [tone,color] of [['base',teal],['muted',ink],['structure',0xdba958]]) {
      const marks=rail.marks.filter(m=>m.tone===tone)
      const rack=new THREE.InstancedMesh(new THREE.BoxGeometry(),createClayMaterial(color),marks.length)
      marks.forEach(({at:[x,z,h],size:[w,d,b]},i)=>{
        rack.setMatrixAt(i,new THREE.Matrix4().makeScale(w*scale,b*scale,d*scale).setPosition(
          (x+w/2-rail.length/2)*scale,(h+b/2)*scale,(z+d/2-rail.cell[1]/2)*scale))
      })
      rack.receiveShadow=true
      tray.add(rack)
    }
    for(let i=0;i<5;i++) {
      const n=bots.length+1
      const [x,,height]=rail.slot(i)
      const at=(x+(rail.cell[0]-rail.length)/2)*scale
      const robot=group(tray,at,height*scale,0)
      robot.userData.number=n
      const shell=box(robot,1.04,.86,.82,0,.57,0,cream,.19)
      const visor=box(robot,.88,.435,.132,0,.677,.39,0x102d34,.064)
      for(const side of [-1,1]) {
        cylinder(robot,.151,.127,side*.528,.58,0,0xdda34c,'x')
        cylinder(robot,.093,.041,side*.596,.58,0,ink,'x')
        sphere(visor,.071,side*.197,.012,.063,0x9bffdf).material.emissive.setHex(0x45dcb9)
      }
      const stem=cylinder(robot,.025,.17,.319,1.06,0,ink)
      const lamp=sphere(robot,.079,.319,1.17,0,mint)
      const tag=label(tray,String(n),at,.274,.668,.83,.45)
      tag.rotation.x=-.61
      tag.userData.number=n
      bots.push({n,robot,shell,stem,visor,lamp,tag})
    }
  }
  return {
    camera:[1.35,12.6,16],target:[0,1.17,0],size:[9.3,7.05],
    angles:{
      rack:{title:'编号阵列',target:[0,1.17,0],eye:[0,11,17]},
      middle:{title:'中点特写',target:[0,1.17,0],track:middle,eye:[2.8,7.4,17],zoom:2.92}
    },
    update({span:[lo,hi,mid],complete}) {
      for(const {n,robot,shell,visor,stem,lamp,tag} of bots) {
        const active=n>=lo&&n<=hi
        const marked=n===mid
        if(marked){
          middle.copy(robot.parent.position).add(robot.position)
          middle.y+=.604
        }
        const color=marked?(complete?mint:gold):active?cream:0x73938e
        robot.scale.y=marked?1.13:active?1:.23
        shell.material.color.setHex(color)
        lamp.material.color.setHex(marked?gold:mint)
        visor.visible=stem.visible=lamp.visible=active
        tag.material.opacity=active?1:.48
      }
    }
  }
}

function carTrack(root) {
  const kit=instrumentKit('sliding-friction')
  const {start,metre,lane}=kit
  const assemble=assembleInstrument(root,kit)
  const display=readout(root,0,kit.displayY,kit.displayZ+.15,3.15,.537,'transparent','#a1f7d4')
  for(let i=0;i<=3;i++)label(root,i+' m',start+metre*i,.018,1.694,.652,.275,'transparent','#ffebb8').rotation.x=-half
  const car=group(root,start,.045,lane)
  assemble(car,kit.car)
  // A pointer aligned with the centre of the chassis makes the distance
  // readable against the fixed scale, even when a wheel hides a mark.
  box(car,.049,.033,.97,0,.21,.935,gold)
  cylinder(car,.07,.134,0,.159,1.413,gold)
  for(const s of [-1,1])label(car,'07',.045,.466,s*.54,.313,.229,'transparent','#ffedc6').rotation.y=s===1?0:Math.PI
  const trail=box(root,1,.031,.105,0,.065,.597,gold)
  const pin=group(root)
  box(pin,.05,.028,2.12,0,.058,lane,mint)
  cylinder(pin,.036,.81,0,.463,-1.363,teal)
  label(pin,'A',0,1.02,-1.363,.55,.44,'#0a796f')
  // Locked wheels: the cart translates without rolling.
  return {
    camera:[3.4,8.7,15],target:[0,.681,0],size:[12.36,6.15],
    angles:{
      road:{title:'俯看跑道',target:[0,.681,-.221],eye:[0,16,6]},
      cart:{title:'跟随小车',target:[0,.55,lane],track:car.position,lift:.505,eye:[6.2,4.2,12],zoom:3.25}
    },
    update({state,baseline,showResult,isA}) {
      const d=metre*state.distance
      display(showResult?state.distance.toFixed(2)+' m':'3 m/s',isA)
      car.position.x=start+d
      trail.visible=d>.001
      trail.position.x=start+d/2
      trail.scale.x=d
      pin.visible=!!baseline&&baseline.t>=baseline.duration
      if(pin.visible)pin.position.x=start+metre*baseline.result
    }
  }
}

function pendulum(root) {
  const kit=instrumentKit('pendulum-period')
  const {top,metre,plane}=kit
  const assemble=assembleInstrument(root,kit)
  for(const cm of [25,50,75,100,110]){
    label(root,String(cm),1.647,top-cm*metre/100,-.189,.41,.209,'transparent','#fff0c0')
  }
  label(root,'cm',1.553,top+.303,.151,.489,.257,'transparent','#ffdfa2')
  const degrees=texture(768,240,(ctx,w)=>{
    ctx.translate(w/2,-174)
    ctx.textAlign='center'
    ctx.font='bold 25px Arial'
    ctx.lineWidth=5
    ctx.strokeStyle='#ffdb84'
    ctx.fillStyle='#15454b'
    ctx.beginPath()
    const extent=35*Math.PI/180
    ctx.arc(0,0,387,half-extent,half+extent)
    ctx.arc(0,0,271,half+extent,half-extent,true)
    ctx.closePath()
    ctx.fill()
    ctx.stroke()
    for(let i=-30;i<=30;i++){
      ctx.save()
      ctx.rotate(i*Math.PI/180)
      ctx.fillStyle=i%5===0?'#ffe69e':'#d0fff4'
      ctx.fillRect(-1.5,275,3,i%5===0?36:17)
      if(i%10===0)ctx.fillText(Math.abs(i)+'°',0,357)
      ctx.restore()
    }
  })
  const arc=new THREE.Mesh(new THREE.PlaneGeometry(2.8,.875),
    new THREE.MeshBasicMaterial({map:degrees,transparent:true,depthWrite:false}))
  arc.position.set(0,top-1.072,.125)
  root.add(arc)
  const pivot=group(root,0,top,plane)
  const line=cylinder(pivot,.019,1,0,0,0,ink)
  // The radial indicator follows the string even when a short bob would
  // otherwise stop above the protractor.
  box(pivot,.023,.903,.018,0,-.587,.158-plane,0xd75029)
  cylinder(pivot,.039,.034,0,-1.037,.165-plane,gold,'z')
  const bob=group(pivot)
  assemble(bob,kit.bob)
  const pin=group(root)
  box(pin,2.45,.028,.044,0,0,-.29,teal)
  label(pin,'A',-1.39,0,-.29,.35,.31,'#0a796f')
  return {
    camera:[3.3,5.4,16],target:[0,2.365,0],size:[6.76,6.73],
    angles:{
      ruler:{title:'正面读数',target:[0,2.365,0],eye:[0,.57,16]},
      arc:{title:'摆角特写',target:[-.245,top-.687,0],eye:[0,.49,15],zoom:3.28}
    },
    update({state,baseline}) {
      const len=state.x*metre
      pivot.rotation.z=state.angle
      line.position.y=-len/2
      line.scale.y=len
      bob.position.y=-len
      pin.visible=!!baseline
      if(baseline)pin.position.y=top-baseline.x*metre
    }
  }
}

// The island's ring marks describe a single continuous resistance wire.
// Keep both contacts in place when exposing the ceramic former. The cut is
// through the insulator only, so the indicated path is never an open circuit.
function woundResistor(root,kit) {
  const [,y,z]=kit.paths[0].at(-1)
  const core=kit.frame.find(p=>p.type==='pin'&&p.z===z&&p.x===0)
  const turns=kit.frame.filter(p=>p.type==='ring'&&p.z===z)
  const plate=kit.frame.filter(p=>p.type==='box'&&p.z>z&&p.y>core.y)
  const detail=new Set([core,...turns,...plate])
  const assemble=assembleInstrument(root,{...kit,frame:kit.frame.filter(p=>!detail.has(p))})
  const closed=group(root),cut=group(root)
  assemble(closed,[core,...plate])
  const ceramic=kit.finish[core.tone]
  cylinder(cut,core.r,core.h/2,-core.h/4,y,z,ceramic,'x')
  const section=new THREE.Shape()
  section.moveTo(0,0)
  section.absarc(0,0,core.r,1.07*Math.PI,2.52*Math.PI)
  section.closePath()
  const slice=new THREE.ExtrudeGeometry(section,{depth:core.h/2,bevelEnabled:false,curveSegments:26})
  part(cut,slice,ceramic,0,y,z).rotation.y=half

  const {r,t,tone}=turns[0]
  const end=turns.at(-1).x+(turns[1].x-turns[0].x)*.8
  const coil=new THREE.Curve()
  coil.getPoint=(u,v=new THREE.Vector3())=>{
    const turn=u*turns.length,a=turn*Math.PI*2
    // A wider pitch on the back of one turn opens a sight line to the cut.
    const along=.72*(2*u-1)+.28*Math.tanh((turn-8.75)*4)
    const radius=r-.006
    return v.set(along*end,y+radius*Math.cos(a),z+radius*Math.sin(a))
  }
  const winding=part(root,new THREE.TubeGeometry(coil,turns.length*32,t,10),kit.finish[tone],0,0,0)
  winding.material.roughness=.35
  winding.material.metalness=.18
  const ohms=readout(closed,0,.496,1.958,1.309,.402,'transparent','#fff4cc')
  return {
    coil,wire:coil.getPoint(4.125/turns.length),core:new THREE.Vector3(.12,y+.02,z+.24),
    show(open,state,isA) {
      closed.visible=!open
      cut.visible=open
      if(!open)ohms(state.x+' Ω',isA)
    }
  }
}

function circuit(root,host) {
  const kit=instrumentKit('ohm-current')
  const {meterX,meterY,faceZ,sweep,batteryX}=kit
  const resistor=woundResistor(root,kit)
  label(root,'6 V',batteryX,.812,.816,1.09,.508,'transparent','#fff4cc')
  const dial=group(root,meterX,meterY,faceZ+.017)
  for(const a of [0,.5,1,1.5,2]){
    const angle=(a-1)*sweep
    label(dial,String(a),.754*Math.sin(angle),.754*Math.cos(angle),0,.281,.179,'transparent','#16383e')
  }
  label(dial,'A',0,-.368,0,.362,.285,'transparent','#16383e')
  label(dial,'HEWAN',0,-.617,0,.713,.138,'transparent','#765028')
  const needle=group(dial,0,0,.025)
  box(needle,.034,.742,.027,0,.22,0,0xde341d).castShadow=false
  cylinder(dial,.104,.068,0,0,.043,ink,'z')
  cylinder(dial,.063,.022,0,0,.088,gold,'z')
  const pending=label(dial,'待测',0,.23,.02,.564,.25)
  const light=new THREE.MeshPhongMaterial({color:0xffce47,emissive:0x996323,specular:0xffefbf,shininess:18})
  function lights(curve,radius,spacing) {
    const length=curve.getLength()
    const beads=new THREE.InstancedMesh(new THREE.SphereGeometry(radius,16,12),light,Math.ceil(length/spacing))
    beads.frustumCulled=false
    root.add(beads)
    return {curve,beads,length}
  }
  const paths=kit.paths.map((path,i)=>{
    const curve=new THREE.CatmullRomCurve3(path.map(p=>new THREE.Vector3(...p)))
    part(root,new THREE.TubeGeometry(curve,path.length*9,.057,10,false),i===2?ink:0xdf5031,0,0,0)
    return lights(curve,.087,.852)
  })
  paths.push(lights(resistor.coil,.047,2.94))
  const matrix=new THREE.Matrix4(),pos=new THREE.Vector3()
  const callouts=resistorCallouts(host,resistor)
  return {
    staticShadows:true,
    camera:[-3.84,9.5,15],target:[0,.861,0],size:[10.9,6.28],
    angles:{
      leads:{title:'俯看接线',target:[0,.86,0],eye:[0,15,5]},
      meter:{title:'电表读数',target:[meterX,meterY-.129,faceZ],eye:[0,.61,16],zoom:2.12},
      load:{title:'电阻剖视',target:[0,.54,1.48],eye:[7,5.8,13],zoom:3.2,
        caption:'绕线电阻剖视示意 · 电阻丝绕在绝缘陶瓷芯上'}
    },
    update({state,showResult,angle,isA}) {
      const open=angle==='load'
      resistor.show(open,state,isA)
      pending.visible=!showResult
      needle.visible=showResult
      if(showResult)needle.rotation.z=sweep*(1-state.result)
      for(const {curve,beads,length} of paths) {
        beads.visible=showResult&&(open||curve!==resistor.coil)
        if(!beads.visible)continue
        for(let i=0;i<beads.count;i++){
          curve.getPointAt((i/beads.count+state.phase*6/length)%1,pos)
          beads.setMatrixAt(i,matrix.setPosition(pos))
        }
        beads.instanceMatrix.needsUpdate=true
      }
    },
    annotate:callouts.draw,
    dispose:callouts.dispose
  }
}

// Project the two pointers from the real wire and cut. Hide them when an
// orbit would put a label behind the winding or beyond the edge of the crop.
function resistorCallouts(host,resistor) {
  const point=new THREE.Vector3()
  const notes=[['电阻丝',resistor.wire,-1],['陶瓷芯',resistor.core,1]].map(([name,at,side])=>{
    const tag=document.createElement('div')
    tag.textContent=name
    tag.className='scene-badge'
    const leader=document.createElement('i')
    leader.className='scene-split'
    Object.assign(leader.style,{height:'2px',background:'#123d40',boxShadow:'0 0 0 1px #fff0b9',transformOrigin:'left'})
    tag.hidden=leader.hidden=true
    host.append(tag,leader)
    return {tag,leader,at,side}
  })
  return {
    draw(camera,{width,height,left,top},angle) {
      const basis=camera.matrixWorld.elements
      const visible=angle==='load'&&left===0&&top===0&&basis[10]>.67&&basis[8]>.12&&basis[9]>.1
      for(const {tag,leader,at,side} of notes) {
        point.copy(at).project(camera)
        const x=(1+point.x)*width/2,y=(1-point.y)*height/2
        const length=Math.min(width*.16,height*.33)
        const tx=x+length*side*.6,ty=y+length*side*.8
        tag.hidden=leader.hidden=!visible||tx<32||tx>width-32||ty<14||ty>height-14
        if(tag.hidden)continue
        Object.assign(tag.style,{left:tx-26+'px',top:ty-11+'px'})
        Object.assign(leader.style,{left:x+'px',top:y+'px',width:length+'px',
          transform:'rotate('+Math.atan2(side*.8,side*.6)+'rad)'})
      }
    },
    dispose(){for(const {tag,leader} of notes){tag.remove();leader.remove()}}
  }
}

// The instrument is assembled from the same local dimensions as the Godot rig.
// A small reflection texture keeps the turned brass legible without an HDR file.
function assembleInstrument(root,kit) {
  const paint=new Map()
  const metal=texture(256,256,(ctx,w,h)=>{
    const bands=ctx.createLinearGradient(0,0,15,h)
    for(const [stop,tone] of [[0,'#fffbe0'],[.15,'#ad6a24'],[.33,'#ffdd89'],[.405,'#fff6cd'],
      [.445,'#eeb252'],[.56,'#905027'],[.64,'#67311e'],[.81,'#ffcb69'],[1,'#ffe49d']])bands.addColorStop(stop,tone)
    ctx.fillStyle=bands
    ctx.fillRect(0,0,w,h)
    const softbox=ctx.createLinearGradient(0,20,w,0)
    for(const [stop,tone] of [[0,'#3d231792'],[.12,'#ad661932'],[.21,'#fff9d3ea'],[.29,'#ffeab400'],
      [.62,'#73431312'],[.7,'#67320a88'],[.81,'#fffceedd'],[.89,'#fff9d300'],[1,'#fff8c7']])softbox.addColorStop(stop,tone)
    ctx.fillStyle=softbox
    ctx.fillRect(0,0,w,h)
  })
  // A fired enamel band with the island's wave crest. The texture wraps once
  // around the barrel, with its seam at the back.
  function enamel(color) {
    return texture(1024,176,(ctx,w,h)=>{
      ctx.fillStyle=color
      ctx.fillRect(0,0,w,h)
      const sheen=ctx.createLinearGradient(0,0,w,0)
      for(const [stop,tone] of [[0,'#000c1740'],[.2,'#000c1700'],[.36,'#111a254d'],[.432,'#fff4c954'],
        [.482,'#fff4c908'],[.6,'#fff4c900'],[.66,'#111a2547'],[.78,'#fff5cc50'],[1,'#000c1740']])sheen.addColorStop(stop,tone)
      ctx.fillStyle=sheen
      ctx.fillRect(0,0,w,h)
      ctx.translate(w/2,h/2)
      ctx.lineWidth=5
      ctx.strokeStyle='#ffebae'
      ctx.lineCap=ctx.lineJoin='round'
      ctx.beginPath()
      ctx.moveTo(-33,-11)
      ctx.lineTo(-11,-40)
      ctx.lineTo(3,-22)
      ctx.lineTo(15,-36)
      ctx.lineTo(35,-11)
      for(const y of [7,27]){
        ctx.moveTo(-44,y)
        ctx.bezierCurveTo(-10,y-32,10,y+32,44,y)
      }
      ctx.stroke()
    })
  }
  function coating(name,load) {
    const key=load??name
    if(paint.has(key))return paint.get(key)
    const color=kit.finish[key]
    let material
    if(name==='brass')material=new THREE.MeshMatcapMaterial({matcap:metal})
    else if(name==='glass'){
      const map=texture(256,128,(ctx,w,h)=>{
        const sky=ctx.createLinearGradient(0,0,0,h)
        sky.addColorStop(0,'#6dbac1')
        sky.addColorStop(.52,'#2c6b78')
        sky.addColorStop(1,'#173d4d')
        ctx.fillStyle=sky
        ctx.fillRect(0,0,w,h)
        ctx.transform(1,0,-.33,1,0,0)
        ctx.fillStyle='#d9fffa42'
        for(const x of [59,179]){
          ctx.fillRect(x,0,18,h)
          ctx.fillRect(x+24,0,6,h)
        }
      })
      material=new THREE.MeshPhongMaterial({map,shininess:55,specular:0xbeded8})
    }
    else if(name==='load')material=new THREE.MeshPhongMaterial({map:enamel(color),shininess:38,specular:0x88795c})
    else material=new THREE.MeshStandardMaterial({
      color,roughness:name==='foot'? .81 : .33,metalness:name==='bronze'? .36 : .12
    })
    paint.set(key,material)
    return material
  }
  // Repeated screws, trim and rails share a draw call per shape and finish.
  function assemble(parent,parts,load) {
    const batches=new Map()
    for(const {type,tone,x,y,z,w,h,d,r,t,axis,top,tilt} of parts) {
      const key=[type,tone,w,h,d,r,t,top].join('/')
      if(!batches.has(key)){
        const geometry=type==='box'?(r?new RoundedBoxGeometry(w,h,d,2,r):new THREE.BoxGeometry(w,h,d)):
          type==='pin'?new THREE.CylinderGeometry(top,r,h,r>.75?80:40):
          type==='ball'?new THREE.SphereGeometry(r,40,32):new THREE.TorusGeometry(r,t,10,r>.75?80:40)
        batches.set(key,{geometry,material:coating(tone,tone==='load'?load:undefined),matrices:[]})
      }
      const matrix=new THREE.Matrix4()
      if(tone==='load')matrix.makeRotationY(Math.PI)
      if(type==='box')matrix.makeRotationZ(tilt)
      if(type==='pin'&&axis==='z')matrix.makeRotationX(half)
      if(type==='pin'&&axis==='x')matrix.makeRotationZ(half)
      if(type==='ring'&&axis==='y')matrix.makeRotationX(half)
      if(type==='ring'&&axis==='x')matrix.makeRotationY(half)
      batches.get(key).matrices.push(matrix.setPosition(x,y,z))
    }
    for(const {geometry,material,matrices} of batches.values()) {
      const mesh=new THREE.InstancedMesh(geometry,material,matrices.length)
      matrices.forEach((m,i)=>mesh.setMatrixAt(i,m))
      mesh.castShadow=mesh.receiveShadow=true
      parent.add(mesh)
    }
  }
  assemble(root,kit.frame)
  const shade=texture(256,128,(ctx,w,h)=>{
    ctx.filter='blur(9px)'
    ctx.fillStyle='rgba(10,40,40,.38)'
    ctx.fillRect(24,30,w-48,h-60)
  })
  const contact=new THREE.Mesh(new THREE.PlaneGeometry(kit.width*1.18,kit.depth*1.8),
    new THREE.MeshBasicMaterial({map:shade,transparent:true,depthWrite:false}))
  contact.rotation.x=-half
  contact.position.y=kit.baseY-.012
  root.add(contact)
  return assemble
}

function lever(root,host) {
  const kit=instrumentKit('lever')
  const {pitch,pivot,axle,drop}=kit
  const assemble=assembleInstrument(root,kit)
  // Centre bearing with an etched compass rose.
  const bearing=texture(384,384,(ctx,w,h)=>{
    ctx.translate(w/2,h/2)
    ctx.strokeStyle='#fcdb93'
    for(let i=0;i<32;i++){
      ctx.lineWidth=i%4===0?5:2
      ctx.beginPath()
      ctx.moveTo(0,-148)
      ctx.lineTo(0,i%4===0?-105:-134)
      ctx.stroke()
      if(i%4===0){
        ctx.fillStyle='#ffe7ae'
        ctx.beginPath()
        ctx.moveTo(-14,-82)
        ctx.lineTo(0,-119)
        ctx.lineTo(14,-82)
        ctx.fill()
      }
      ctx.rotate(Math.PI/16)
    }
  })
  // The graduations are printed on both faces. The origin goes through the axle,
  // including when the scale is read from the reverse side of the instrument.
  for(const side of [-1,1]){
    const dial=new THREE.Mesh(new THREE.PlaneGeometry(.509,.509),
      new THREE.MeshBasicMaterial({map:bearing,transparent:true,depthWrite:false}))
    dial.position.set(pivot,axle,side*.816)
    dial.rotation.y=side>0?0:Math.PI
    root.add(dial)
    const width=7.82
    const ruler=texture(2048,128,(ctx,w,h)=>{
      const fill=ctx.createLinearGradient(0,0,0,h)
      fill.addColorStop(0,'#1e8178')
      fill.addColorStop(1,'#094544')
      ctx.fillStyle=fill
      ctx.fillRect(0,0,w,h)
      ctx.textAlign='center'
      ctx.font='bold 49px Arial, sans-serif'
      for(let i=-14;i<=41;i++){
        const px=(.5+side*(pivot+i*pitch)/width)*w
        const major=i%5===0
        ctx.fillStyle=major?'#ffdda1':'#e4f4da'
        ctx.fillRect(px-(major?4:2),2,major?8:4,major?57:31)
        if(i%5===0&&i!==0)ctx.fillText(String(Math.abs(i)),px,112)
      }
    })
    const face=new THREE.Mesh(new THREE.PlaneGeometry(width,.46),new THREE.MeshBasicMaterial({map:ruler}))
    face.position.set(0,axle,side*.214)
    face.rotation.y=side>0?0:Math.PI
    root.add(face)
  }
  const plaque=label(root,'H E W A N',0,.252,1.31,1.72,.18,'transparent','#ffdf9e')
  plaque.material.depthWrite=false

  function hanger(x,load) {
    const saddle=group(root,x,axle)
    assemble(saddle,kit.hanger)
    const grooves=new THREE.InstancedMesh(new THREE.BoxGeometry(.012,.062,.009),createClayMaterial(0x824a26),12)
    for(let i=0;i<12;i++){
      const a=i*Math.PI/6
      grooves.setMatrixAt(i,new THREE.Matrix4().makeRotationY(a).setPosition(Math.sin(a)*.118,.47,Math.cos(a)*.118))
    }
    saddle.add(grooves)
    const weight=group(saddle,0,-drop)
    assemble(weight,kit.weight,load)
    return {saddle,weight}
  }
  const fixed=hanger(pivot-10*pitch,'blue')
  const moving=hanger(pivot+5*pitch,'red')
  const reference=box(root,.066,.026,1.92,0,.528,0,gold,.01)
  // Screen-space readouts stay sharp at any device pixel ratio. At a grazing
  // angle or close crop, hide a colliding pair instead of covering the rig.
  const tags=document.createElement('div')
  tags.className='lever-tags'
  tags.setAttribute('aria-hidden','true')
  host.append(tags)
  const panels=['10 cm','','2 N',''].map((text,i)=>{
    const tag=document.createElement('span')
    tag.className=i%2?'moving':'fixed'
    tag.textContent=text
    tags.append(tag)
    return tag
  })
  const dimensions=['fixed','moving'].map(side=>{
    const line=document.createElement('i')
    line.className='lever-dimension '+side
    tags.append(line)
    return line
  })
  // Capture a one-finger slide over the red hanger in the measurement view.
  // OrbitControls still owns the rest of the canvas, including the other views.
  const grip=document.createElement('div')
  grip.className='lever-grip'
  grip.hidden=true
  tags.append(grip)
  let grab,adjust,pxPerCm
  grip.onpointerdown=e=>{
    if(!e.isPrimary||e.button!==0||!adjust)return
    grip.setPointerCapture(e.pointerId)
    grab={id:e.pointerId,start:e.clientX,length:(moving.saddle.position.x-pivot)/pitch}
  }
  grip.onpointermove=e=>{
    if(grab?.id===e.pointerId)adjust?.(grab.length+(e.clientX-grab.start)/pxPerCm)
  }
  grip.onlostpointercapture=()=>{grab=null}
  const point=new THREE.Vector3()
  return {
    camera:[2.9,6.85,17],target:[0,2.13,0],size:[9.85,5.82],
    angles:{
      scale:{title:'正面刻度',target:[0,2.29,0],eye:[0,.65,17]},
      pivot:{title:'支点特写',target:[pivot,axle-.23,0],eye:[-5,4.5,14],zoom:2.8},
      weight:{title:'砝码特写',target:[0,axle-.89,0],track:moving.saddle.position,lift:-.89,eye:[6,3.2,16],zoom:1.99}
    },
    update({state,showResult,baseline,adjustLength,isA}) {
      moving.saddle.position.x=pivot+pitch*state.x
      moving.weight.scale.setScalar(showResult?Math.cbrt(state.result/2):1)
      reference.visible=!!baseline
      if(baseline)reference.position.x=pivot+pitch*baseline.x
      if(isA)return
      adjust=adjustLength
      const length=state.x+' cm',force=showResult?Number(state.result.toFixed(3))+' N':'? N'
      if(panels[1].textContent!==length)panels[1].textContent=length
      if(panels[3].textContent!==force)panels[3].textContent=force
    },
    annotate(camera,{left,top,width,height},angle) {
      Object.assign(tags.style,{left:left+'px',top:top+'px',width:width+'px',height:height+'px'})
      const basis=camera.matrixWorld.elements
      const scale=width*camera.zoom/(camera.right-camera.left)
      const gap=Math.abs(basis[0])*(moving.saddle.position.x-fixed.saddle.position.x)*scale
      const font=THREE.MathUtils.clamp(Math.min(width*.028,height*.0515),11,19)
      tags.hidden=Math.abs(basis[10])<.62||camera.zoom>1.32
      if(tags.hidden){grip.hidden=true;grab=null;return}
      // Use the actual projected axle and hanging points. Keep full-width
      // distance labels clear of each other even at the 5 cm stop.
      const measure=angle==='scale'&&basis[10]>.996&&camera.zoom<=1.08
      const origin=(point.set(pivot,axle,0).project(camera).x+1)*width/2
      grip.hidden=!adjust||!measure
      if(!grip.hidden){
        pxPerCm=pitch*scale*basis[0]
        point.set(moving.saddle.position.x,axle+.56,0).project(camera)
        grip.style.left=(point.x+1)*width/2+'px'
        grip.style.top=(1-point.y)*height/2+'px'
        grip.style.width=Math.max(46,scale)+'px'
        grip.style.height=3.3*scale+'px'
      }else grab=null
      for(const [i,node] of [fixed,moving].entries()) {
        const line=dimensions[i]
        line.hidden=!measure
        for(const [j,y] of [axle+(measure ? .78 : .99),.94].entries()){
          const tag=panels[j*2+i]
          point.set(node.saddle.position.x,y,0).project(camera)
          let x=(point.x+1)*width/2,top=(1-point.y)*height/2
          if(measure&&j===0) {
            const length=Math.abs(x-origin)
            line.style.left=Math.min(x,origin)+'px'
            line.style.width=length+'px'
            line.style.top=top+'px'
            x=origin+Math.sign(x-origin)*Math.max(Math.min(56,width*.109),length/2)
            top-=width>505?28:21
          }
          tag.hidden=gap<font*5.5||x<6||x>width-6||top<font||top>height-font
          const margin=font*3.2
          tag.style.left=THREE.MathUtils.clamp(x,margin,width-margin)+'px'
          tag.style.top=top+'px'
        }
      }
    },
    dispose(){tags.remove()}
  }
}

const scenes={'binary':robots,'sliding-friction':carTrack,'pendulum-period':pendulum,'ohm-current':circuit,lever}

// Decide between rows and columns by the scale of the instrument, not the
// browser width. Both halves use the same units per pixel, even on a phone.
function comparison(host,spec,[width,height]) {
  function overlay(className) {
    const node=document.createElement('div')
    node.className=className
    node.hidden=true
    node.setAttribute('aria-hidden','true')
    host.append(node)
    return node
  }
  const a=overlay('scene-badge'),b=overlay('scene-badge current')
  const split=overlay('scene-split'),note=overlay('scene-section')
  function pane(w,h,left,top,badge) {
    const header=badge?28:0
    if(badge)Object.assign(badge.style,{left:left+7+'px',top:top+4+'px'})
    return {left,top:top+header,width:w,height:Math.max(1,h-header)}
  }
  function caption(node,letter,state) {
    const variable=spec.unit?state.x+' '+spec.unit:'μ '+state.x
    const result=state.distance!==undefined?state.distance.toFixed(2):Number(state.result.toFixed(3))
    const text=letter+'　'+variable+' · '+result+' '+spec.resultUnit
    if(node.textContent!==text)node.textContent=text
  }
  return {
    layout(w,h,paired,message) {
      note.hidden=!message
      if(message){
        note.textContent=message
        h=Math.max(1,h-26)
        Object.assign(note.style,{left:'0',top:h+'px',width:'100%',textAlign:'center'})
      }
      a.hidden=b.hidden=split.hidden=!paired
      if(!paired) {
        a.textContent=b.textContent=''
        return {current:pane(w,h,0,0)}
      }
      const side=Math.min(w/(2*width),(h-28)/height)>=Math.min(w/width,(h/2-28)/height)
      const dx=side?Math.floor(w/2):0,dy=side?0:Math.floor(h/2)
      Object.assign(split.style,{left:dx+'px',top:dy+'px',width:(side?1:w)+'px',height:(side?h:1)+'px'})
      return {pinned:pane(dx||w,dy||h,0,0,a),current:pane(dx||w,dy||h,dx,dy,b)}
    },
    label(pinned,current) {
      caption(a,'A',pinned)
      caption(b,'B',current)
    },
    dispose(){for(const node of [a,b,split,note])node.remove()}
  }
}

export function mountScene(host,spec,{selectNumber,telemetry,finished,failed}) {
  const canvas=document.createElement('canvas')
  const context=canvas.getContext('webgl2',{alpha:true,antialias:true})
  if(!context)throw Error('WebGL 2 unavailable')
  const renderer=new THREE.WebGLRenderer({canvas,context,alpha:true,antialias:true})
  renderer.setPixelRatio(document.body.classList.contains('terminal')?1:THREE.MathUtils.clamp(window.devicePixelRatio,1.5,2))
  renderer.shadowMap.enabled=true
  renderer.shadowMap.type=THREE.PCFShadowMap
  const scene=new THREE.Scene()
  const key=createLighting(scene)
  const camera=new THREE.OrthographicCamera(-1,1,1,-1,.2,120)
  const controls=createOrbitControls(camera,canvas)
  const root=group(scene)
  const model=scenes[spec.id](root,host)
  const compare=comparison(host,spec,model.size)
  const [width,height]=model.size
  let frame,raf=0,time=0,prev=0,lastMeter=0,disposed=false,visible=true,angle,views,canvasHeight,stopTime
  // Clear the shared buffer once. Each pass projects into its own viewport.
  renderer.autoClear=false
  renderer.shadowMap.autoUpdate=!model.staticShadows
  controls.maxZoom=4
  const shift=new THREE.Vector3()

  function follow(preset) {
    if(!preset?.track)return
    shift.copy(preset.track).sub(controls.target)
    shift.y+=preset.lift??0
    camera.position.add(shift)
    controls.target.add(shift)
  }

  function renderView(view,state,isA,baseline) {
    model.update({...frame,state,angle,isA,baseline})
    follow(model.angles?.[angle])
    renderer.setViewport(view.left,canvasHeight-view.top-view.height,view.width,view.height)
    renderer.render(scene,camera)
  }
  function draw() {
    if(!frame||!views||disposed)return
    const state=spec.id==='binary'?null:simulate(spec,frame.value,time)
    const pinned=views.pinned?simulate(spec,frame.baseline.x,time):null
    renderer.clear()
    if(pinned){
      renderView(views.pinned,pinned,true,null)
      compare.label(pinned,state)
    }
    // Leave the shared rig at B so orbit, dragging and telemetry target the
    // student's current model. Do not duplicate a coincident reference mark.
    renderView(views.current,state,false,pinned&&state.x!==pinned.x?pinned:null)
    model.annotate?.(camera,views.current,angle)
    if(frame.showResult&&(time===0||time-lastMeter>=.1||!frame.playing)) {
      telemetry(state,pinned)
      lastMeter=time
    }
  }
  const paired=()=>spec.id!=='binary'&&!!frame?.showResult&&!!frame.baseline
  function layout(w=host.clientWidth,h=host.clientHeight) {
    if(!w||!h)return
    canvasHeight=h
    views=compare.layout(w,h,paired(),model.angles?.[angle]?.caption)
    const aspect=views.current.width/views.current.height
    const halfHeight=Math.max(height,width/aspect)/2
    camera.top=halfHeight
    camera.bottom=-halfHeight
    camera.right=halfHeight*aspect
    camera.left=-camera.right
    camera.updateProjectionMatrix()
  }
  function fit() {
    const w=host.clientWidth,h=host.clientHeight
    if(!w||!h||disposed)return
    layout(w,h)
    // The static scale is legible even in the small dock. Bound the number of
    // shaded pixels at full screen and keep animated models at their old cost.
    if(spec.id==='lever') {
      const ratio=THREE.MathUtils.clamp(Math.sqrt(1450000/(w*h)),1,2)
      if(renderer.getPixelRatio()!==ratio)renderer.setPixelRatio(ratio)
    }
    renderer.setSize(w,h,false)
    draw()
  }
  function home(name) {
    angle=name
    const preset=model.angles?.[name]
    if(preset){
      controls.target.set(...preset.target)
      camera.position.set(...preset.eye).add(controls.target)
      follow(preset)
    }else{
      controls.target.set(...model.target)
      camera.position.set(...model.camera)
    }
    camera.zoom=preset?.zoom??1
    layout()
    renderer.shadowMap.needsUpdate=true
    controls.update()
    draw()
  }
  function animate(now) {
    if(!frame.playing||disposed)return
    if(!prev||now-prev>=1000/32) {
      time+=prev?(now-prev)/1000:0
      prev=now
      draw()
      if(time>=stopTime) {
        finished()
        return
      }
    }
    raf=requestAnimationFrame(animate)
  }
  function set(next,restart=false) {
    cancelAnimationFrame(raf)
    const reset=restart||frame?.value!==next.value
    frame=next
    if(!!views?.pinned!==paired())layout()
    stopTime=spec.id==='sliding-friction'?Math.max(simulate(spec,next.value).duration,
      paired()?simulate(spec,next.baseline.x).duration:0):Infinity
    if(next.ended&&Number.isFinite(stopTime))time=stopTime
    else if(reset)time=0
    prev=0
    draw()
    if(frame.playing&&visible)raf=requestAnimationFrame(animate)
  }
  const resize=new ResizeObserver(fit)
  // The world also uses WebGL. Stop animation when the student scrolls to the dial.
  const visibility=new IntersectionObserver(([entry])=>{
    if(disposed||visible===entry.isIntersecting)return
    visible=entry.isIntersecting
    cancelAnimationFrame(raf)
    prev=0
    if(visible&&frame?.playing)raf=requestAnimationFrame(animate)
  })
  const lost=()=>{if(!disposed)failed()}
  function dispose() {
    if(disposed)return
    disposed=true
    cancelAnimationFrame(raf)
    resize.disconnect()
    visibility.disconnect()
    controls.dispose()
    model.dispose?.()
    compare.dispose()
    canvas.removeEventListener('webglcontextlost',lost)
    const resources=new Set()
    scene.traverse(object=>{
      if(object.isInstancedMesh)object.dispose()
      resources.add(object.geometry)
      resources.add(object.material?.map)
      resources.add(object.material?.matcap)
      resources.add(object.material)
    })
    for(const resource of resources)resource?.dispose()
    key.shadow.dispose()
    renderer.dispose()
    renderer.forceContextLoss()
    canvas.remove()
  }

  if(spec.id==='binary') {
    const ray=new THREE.Raycaster()
    let start
    canvas.addEventListener('pointerdown',e=>{start=e.isPrimary?e:null})
    canvas.addEventListener('pointercancel',()=>{start=null})
    canvas.addEventListener('pointermove',e=>{
      if(start&&Math.hypot(e.clientX-start.clientX,e.clientY-start.clientY)>5)start=null
    })
    canvas.addEventListener('pointerup',e=>{
      if(!start||e.button!==0||e.pointerId!==start.pointerId||Math.hypot(e.clientX-start.clientX,e.clientY-start.clientY)>5)return
      start=null
      const rect=canvas.getBoundingClientRect()
      ray.setFromCamera({x:2*(e.clientX-rect.left)/rect.width-1,y:1-2*(e.clientY-rect.top)/rect.height},camera)
      let part=ray.intersectObject(root)[0]?.object
      while(part&&!part.userData.number)part=part.parent
      if(part)selectNumber(part.userData.number)
    })
  }
  canvas.setAttribute('aria-hidden','true')
  canvas.addEventListener('webglcontextlost',lost)
  host.append(canvas)
  home()
  fit()
  resize.observe(host)
  visibility.observe(host)
  controls.addEventListener('change',draw)
  return {set,home,dispose,angles:model.angles,get time(){return time}}
}
