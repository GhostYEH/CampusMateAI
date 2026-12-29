import * as THREE from 'three'
import {RoundedBoxGeometry} from '/three/RoundedBoxGeometry.js'
import {railAssembly} from './visualize/rail.mjs'
import {createClayMaterial,addArchitecturalEdges,createLighting,createOrbitControls} from './visualize/spatial.mjs'
import {simulate} from './model-spec.mjs'

const ink=0x183d41,teal=0x11887b,mint=0x88d6bf,gold=0xffb332,cream=0xfff8df,brass=0xc68736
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
function torus(parent,r,t,x,y,z,color,axis='x') {
  const mesh=part(parent,new THREE.TorusGeometry(r,t,12,32),color,x,y,z)
  if(axis==='x')mesh.rotation.x=half
  if(axis==='y')mesh.rotation.y=half
  return mesh
}
function sphere(parent,r,x,y,z,color) {
  return part(parent,new THREE.SphereGeometry(r,28,18),color,x,y,z)
}
function rod(parent,a,b,r,color) {
  const start=new THREE.Vector3(...a),end=new THREE.Vector3(...b)
  const mid=start.clone().lerp(end,.5)
  const bar=cylinder(parent,r,start.distanceTo(end),mid.x,mid.y,mid.z,color)
  bar.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),end.sub(start).normalize())
  return bar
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

function robots(root) {
  const rail=railAssembly({slots:5})
  const bots=[]
  const scale=.036
  for(let row=0;row<3;row++) {
    const y=(2-row)*.86
    const tray=group(root,0,y,(row-1)*1.85)
    box(tray,7.93,.43+y,1.92,0,-.5-y/2,0,ink,.12)
    for(const {at:[x,z,h],size:[w,d,b],tone} of rail.marks) {
      box(tray,w*scale,b*scale,d*scale,(x+w/2-rail.length/2)*scale,(h+b/2)*scale,
        (z+d/2-rail.cell[1]/2)*scale,tone==='base'?teal:tone==='muted'?ink:'clayMid')
    }
    for(let i=0;i<5;i++) {
      const n=bots.length+1
      const [x,,height]=rail.slot(i)
      const at=(x+(rail.cell[0]-rail.length)/2)*scale
      const robot=group(tray,at,height*scale,0)
      robot.userData.number=n
      const shell=box(robot,1.04,.86,.82,0,.57,0,cream,.19)
      const visor=box(robot,.88,.45,.13,0,.63,.382,ink,.09)
      for(const side of [-1,1]) {
        cylinder(robot,.128,.13,side*.53,.54,0,teal,'x')
        box(visor,.096,.19,.04,side*.186,.015,.07,0x9bffdf,.019).material.emissive.setHex(0x45dcb9)
      }
      const stem=cylinder(robot,.025,.17,0,1.06,0,ink)
      const lamp=sphere(robot,.079,0,1.17,0,teal)
      const tag=label(tray,String(n),at,.23,.668,.83,.45)
      tag.rotation.x=-.61
      tag.userData.number=n
      bots.push({n,robot,shell,stem,visor,lamp,tag})
    }
  }
  return {
    camera:[1.35,12.6,16],target:[0,1.17,0],size:[9.3,7.05],
    update({span:[lo,hi,mid],complete}) {
      for(const {n,robot,shell,visor,stem,lamp,tag} of bots) {
        const active=n>=lo&&n<=hi
        const marked=n===mid
        const color=marked?(complete?mint:gold):active?cream:0x73938e
        robot.scale.y=marked?1.13:active?1:.23
        shell.material.color.setHex(color)
        lamp.material.color.setHex(marked?gold:teal)
        visor.visible=stem.visible=lamp.visible=active
        tag.material.opacity=active?1:.48
      }
    }
  }
}

function carTrack(root) {
  const x0=-4, metres=2.55
  addArchitecturalEdges(box(root,10.8,.51,3.3,0,-.36,0,'clayLight',.15))
  box(root,10.6,.18,3.08,0,-.04,0,ink,.07)
  box(root,10.38,.04,2.2,0,.065,-.19,0x477371)
  for(const z of [-1.35,.94])box(root,10.3,.04,.075,0,.09,z,cream)
  for(let i=0;i<=32;i++) {
    const x=x0+metres*i/10
    box(root,.026,.024,i%5===0?.3:.14,x,.072,1.12,i%10===0?gold:cream)
    if(i%10===0)label(root,i/10+' m',x,-.15,1.66,.87,.39)
  }
  for(let i=0;i<10;i++)box(root,.115,.029,.21,x0,.098,-1.14+i*.21,i%2?ink:cream)
  for(const x of [-5.12,5.12]) {
    box(root,.18,.35,2.6,x,.18,-.2,teal,.04)
    for(let i=0;i<6;i++)box(root,.18,.04,.2,x,.36,-1.25+i*.42,gold)
  }
  const trail=box(root,1,.035,.18,0,.12,.66,gold)
  const pin=group(root,0,0,0)
  box(pin,.05,.035,2.15,0,.11,-.22,mint)
  cylinder(pin,.036,.85,0,.51,-1.28,teal)
  label(pin,'A',0,1.02,-1.28,.55,.44,'#0a796f')

  const car=group(root,x0,.102,-.21)
  box(car,1.67,.37,.93,0,.4,0,teal,.13)
  box(car,1.05,.47,.82,-.08,.76,0,cream,.14)
  box(car,.88,.32,.84,-.08,.756,0,ink,.088)
  box(car,.095,.35,.87,-.13,.756,0,cream,.02)
  box(car,1.05,.1,.86,-.08,.986,0,teal,.046)
  for(const s of [-1,1]) {
    box(car,.11,.135,.22,.817,.446,s*.27,gold,.035)
    box(car,.1,.12,.17,-.82,.427,s*.29,0xe36a3f,.03)
    for(const j of [-1,1]) {
      cylinder(car,.268,.18,.51*j,.274,s*.45,0x172a34,'z')
      cylinder(car,.159,.19,.51*j,.274,s*.46,'clayLight','z')
      cylinder(car,.08,.2,.51*j,.274,s*.47,gold,'z')
    }
  }
  // Locked wheels: the cart translates without rolling.
  return {
    camera:[3.7,7.6,14],target:[0,.35,0],size:[12,5.25],
    update({state,baseline}) {
      const d=metres*state.distance
      car.position.x=x0+d
      trail.visible=d>.001
      trail.position.x=x0+d/2
      trail.scale.x=d
      pin.visible=!!baseline
      if(baseline)pin.position.x=x0+metres*baseline.result
    }
  }
}

function pendulum(root) {
  const top=4.85,metres=3.8
  addArchitecturalEdges(box(root,5.35,.4,2.75,0,-.2,0,'clayLight',.16))
  box(root,5.04,.08,2.45,0,.025,0,teal,.04)
  for(const side of [-1,1]) {
    const x=side*2.06
    cylinder(root,.115,top,x,top/2,0,ink)
    cylinder(root,.235,.17,x,.15,0,brass)
    for(const z of [-1,1])rod(root,[x,.08,z],[x,1.47,0],.056,teal)
  }
  box(root,4.73,.22,.35,0,top,0,teal,.085)
  cylinder(root,.23,.5,0,top,.05,brass,'z')
  cylinder(root,.1,.55,0,top,.05,cream,'z')
  box(root,.085,4.24,.1,1.23,top-2.09,-.27,ink)
  for(let i=0;i<=22;i++) {
    const y=top-i*metres/20
    box(root,i%5===0?.35:.13,.025,.09,1.16,y,-.26,ink)
    if(i%5===0||i===22)label(root,String(i*5),1.62,y,-.18,.54,.285)
  }
  label(root,'cm',1.62,top+.35,-.18,.54,.28,'#0a796f')
  const pivot=group(root,0,top,.28)
  const line=cylinder(pivot,.024,1,0,0,0,ink)
  const bob=sphere(pivot,.316,0,0,0,gold)
  bob.material.roughness=.34
  const tip=cylinder(pivot,.101,.13,0,0,0,brass)
  const pin=group(root)
  box(pin,2.45,.028,.044,0,0,-.29,teal)
  label(pin,'A',-1.34,0,-.29,.35,.31,'#0a796f')
  return {
    camera:[4.1,5.9,13.5],target:[0,2.36,0],size:[7.5,6.42],
    update({state,baseline}) {
      const len=state.x*metres
      pivot.rotation.z=state.angle
      line.position.y=-len/2
      line.scale.y=len
      bob.position.y=-len
      tip.position.y=-len+.31
      pin.visible=!!baseline
      if(baseline)pin.position.y=top-baseline.x*metres
    }
  }
}

function circuit(root) {
  addArchitecturalEdges(box(root,8.75,.41,4.94,0,-.21,0,'clayLight',.17))
  box(root,8.43,.1,4.65,0,0,0,0xb9e0ce,.05)
  const battery=group(root,-2.85,0,0)
  box(battery,1.25,1.2,2.24,0,.69,0,ink,.13)
  box(battery,1.31,.19,2.29,0,1.245,0,teal,.08)
  label(battery,'6 V',0,.669,1.13,.96,.51)
  const meter=group(root,2.55,0,0)
  box(meter,2.1,1.79,.98,0,.97,0,teal,.15)
  cylinder(meter,.81,.14,0,1,.508,ink,'z')
  cylinder(meter,.744,.16,0,1,.508,cream,'z')
  for(let i=0;i<=20;i++) {
    const mark=group(meter,0,1,.6)
    mark.rotation.z=(10-i)*.108
    box(mark,.025,i%5===0?.135:.07,.03,0,.614,0,i===20?brass:ink)
  }
  for(const [i,x] of [-.49,0,.49].entries()) {
    label(meter,String(i),x,i===1?1.45:1.195,.61,.205,.205,'transparent','#123d38')
  }
  label(meter,'A',0,.67,.6,.41,.31)
  cylinder(meter,.098,.18,-.774,.325,.54,0xe46a3e,'z')
  const needle=group(meter,0,1,.63)
  box(needle,.043,.55,.03,0,.266,0,0xdf582c)
  cylinder(needle,.087,.07,0,0,0,ink,'z')
  const resistor=group(root,-.22,.51,1.54)
  cylinder(resistor,.355,1.84,0,0,0,cream,'x')
  for(const s of [-1,1]) {
    cylinder(resistor,.371,.19,s*.85,0,0,brass,'x')
    cylinder(battery,.177,.22,s*.33,1.44,s*.77,s>0?0xe46a3e:'graphite')
    label(battery,s>0?'+':'−',-s*.23,1.352,s*.59,.4,.34).rotation.x=-half
  }
  const ohms=label(resistor,'',0,0,.359,1.31,.45)
  const positive=[[-2.52,1.49,.77],[-2.09,1.43,1.35],[-1.85,.59,1.54],[-1.18,.51,1.54]]
  const lead=[[.74,.51,1.54],[1.54,.46,1.54],[1.78,.33,1.26],[1.78,.33,.61]]
  const negative=[[2.55,.5,-.49],[2.55,.43,-1.47],[1.83,.32,-1.7],[-2.71,.36,-1.7],[-3.18,1.48,-1.4],[-3.18,1.49,-.77]]
  const paths=[positive,lead,negative].map((path,i)=>{
    const curve=new THREE.CatmullRomCurve3(path.map(p=>new THREE.Vector3(...p)))
    part(root,new THREE.TubeGeometry(curve,40,.061,10,false),i===2?ink:0xdf6745,0,0,0)
    const count=Math.ceil(curve.getLength()/.84)
    const charges=Array.from({length:count},()=>sphere(root,.101,0,0,0,gold))
    return {curve,charges,length:curve.getLength()}
  })
  return {
    camera:[-3.6,9.5,14],target:[0,.61,0],size:[10.6,5.92],
    update({state,showResult}) {
      ohms.write(state.x+' Ω')
      needle.rotation.z=1.08*(1-(showResult?state.result:0))
      for(const {curve,charges,length} of paths) {
        for(const [i,bead] of charges.entries()) {
          bead.visible=showResult
          if(showResult)curve.getPointAt((i/charges.length+state.phase*6/length)%1,bead.position)
        }
      }
    }
  }
}

// Static equilibrium. Both distances are measured from the same brass pin.
// Scale the mass by the cube root of force to keep its density constant.
function lever(root) {
  const pivot=group(root,-1.9,0,0)
  const base=box(root,8.8,.36,3.3,0,-.16,0,'clayLight',.18)
  addArchitecturalEdges(base)
  box(root,8.38,.12,2.95,0,.03,0,0xb9e0ce,.055)
  box(root,7.72,.045,2.38,0,.105,0,0xe4f1e8,.035)
  for(const x of [-3.72,3.72]) {
    box(root,.3,.08,2.55,x,.18,0,brass,.035)
    for(const z of [-.92,.92]) cylinder(root,.09,.045,x,.24,z,ink,'y')
  }
  box(pivot,1.5,.17,1.98,0,.17,0,ink,.065)
  box(pivot,1.18,.09,1.5,0,.28,0,brass,.035)
  for(const side of [-1,1]){
    rod(pivot,[side*.58,.25,-.36],[0,2.57,-.36],.115,teal)
    rod(pivot,[side*.49,.36,.36],[0,2.57,.36],.075,mint)
    cylinder(pivot,.087,.1,side*.55,.28,.66,brass)
    cylinder(pivot,.12,.08,side*.4,.27,-.68,brass,'z')
  }
  box(pivot,7.9,.46,.48,1.9,2.57,0,teal,.065)
  box(pivot,7.72,.075,.54,1.9,2.82,0,brass,.025)
  box(pivot,7.72,.075,.54,1.9,2.32,0,ink,.025)
  box(pivot,.12,.6,.58,-2.02,2.57,0,brass,.025)
  box(pivot,.12,.6,.58,5.82,2.57,0,brass,.025)
  const scale=.134
  for(let i=-14;i<=40;i++) {
    const h=i%5===0?.21:.095
    box(pivot,.021,h,.025,i*scale,2.77-h/2,.248,cream)
    if(i%10===0&&i!==0)label(pivot,String(Math.abs(i)),i*scale,2.455,.259,.4,.22,'transparent')
  }
  for(const x of [-1.34,1.34,4.02]) cylinder(pivot,.045,.08,x,2.57,.29,brass,'z')
  cylinder(pivot,.298,.96,0,2.57,0,ink,'z')
  cylinder(pivot,.21,.08,0,2.57,.49,gold,'z')
  cylinder(pivot,.21,.08,0,2.57,-.49,gold,'z')
  torus(pivot,.255,.045,0,2.57,.55,brass)
  torus(pivot,.255,.045,0,2.57,-.55,brass)
  const mass=(x,color)=>{
    const hook=group(pivot,x,2.57,0)
    box(hook,.19,.58,.58,0,0,0,brass,.043)
    box(hook,.31,.09,.68,0,.27,0,gold,.025)
    torus(hook,.11,.026,0,-.03,.34,ink)
    cylinder(hook,.035,.65,0,-.54,0,ink)
    const weight=group(hook,0,-.85,0)
    cylinder(weight,.375,.63,0,-.36,0,color)
    for(const y of [-.1,-.61])cylinder(weight,.394,.056,0,y,0,brass)
    cylinder(weight,.382,.08,0,-.36,0,ink)
    torus(weight,.28,.035,0,-.36,.33,brass)
    const force=label(hook,'2 N',0,-1.24,.55,1.19,.38)
    return {hook,weight,force}
  }
  mass(-10*scale,ink)
  label(pivot,'10 cm',-10*scale,3.18,0,1.4,.4)
  const moving=mass(0,0xdf673d)
  const distance=label(pivot,'',0,3.18,0,1.48,.4)
  const reference=box(pivot,.055,.035,1.8,0,.114,0,gold,.01)
  return {
    camera:[3,6,16],target:[0,1.55,0],size:[10.1,5.1],
    update({state,showResult,baseline}) {
      moving.hook.position.x=distance.position.x=scale*state.x
      distance.write(state.x+' cm')
      moving.weight.scale.setScalar(showResult?Math.cbrt(state.result/2):1)
      moving.force.write(showResult?Number(state.result.toFixed(3))+' N':'? N')
      reference.visible=!!baseline
      if(baseline)reference.position.x=scale*baseline.x
    }
  }
}

const scenes={'binary':robots,'sliding-friction':carTrack,'pendulum-period':pendulum,'ohm-current':circuit,lever}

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
  const model=scenes[spec.id](root)
  const [width,height]=model.size
  let frame,raf=0,time=0,prev=0,lastMeter=0,disposed=false,visible=true

  function draw() {
    if(!frame||disposed)return
    const state=spec.id==='binary'?null:simulate(spec,frame.value,time)
    model.update({...frame,state})
    if(frame.showResult&&(time===0||time-lastMeter>=.1||!frame.playing)) {
      telemetry(state)
      lastMeter=time
    }
    renderer.render(scene,camera)
    return state
  }
  function fit() {
    const w=host.clientWidth,h=host.clientHeight
    if(!w||!h||disposed)return
    const aspect=w/h,halfHeight=Math.max(height,width/aspect)/2
    camera.top=halfHeight
    camera.bottom=-halfHeight
    camera.right=halfHeight*aspect
    camera.left=-camera.right
    camera.updateProjectionMatrix()
    renderer.setSize(w,h,false)
    draw()
  }
  function home() {
    controls.target.set(...model.target)
    camera.position.set(...model.camera)
    camera.zoom=1
    camera.updateProjectionMatrix()
    controls.update()
    draw()
  }
  function animate(now) {
    if(!frame.playing||disposed)return
    if(!prev||now-prev>=1000/32) {
      time+=prev?(now-prev)/1000:0
      prev=now
      const state=draw()
      if(spec.id==='sliding-friction'&&time>=state.duration) {
        finished()
        return
      }
    }
    raf=requestAnimationFrame(animate)
  }
  function set(next,restart=false) {
    cancelAnimationFrame(raf)
    if(restart||frame?.value!==next.value)time=next.ended?simulate(spec,next.value).duration:0
    frame=next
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
    canvas.removeEventListener('webglcontextlost',lost)
    scene.traverse(object=>{
      object.geometry?.dispose()
      object.material?.map?.dispose()
      object.material?.dispose()
    })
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
  return {set,home,dispose}
}
