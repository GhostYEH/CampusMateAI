// Visualize 5.0.0, src/engines/spatial/{camera,materials,lighting}.ts (MIT, see LICENSE).
// ES module adaptation for a second, embedded viewport. Use the four lights without
// a separate environment render, and draw on demand when a model is paused.
import * as THREE from 'three'
import {OrbitControls} from 'three/addons/controls/OrbitControls.js'

const tones={clayLight:0xf1f0ea,clayMid:0xd6d4cc,clayDark:0x9b9991,graphite:0x4b4e54}
export function createClayMaterial(tone='clayLight') {
  const graphite=tone==='graphite'
  return new THREE.MeshStandardMaterial({
    color:tones[tone]??tone,roughness:graphite?0.56:0.78,metalness:graphite?0.22:0.06,
    polygonOffset:true,polygonOffsetFactor:1,polygonOffsetUnits:1
  })
}

export function addArchitecturalEdges(mesh,thresholdDeg=18) {
  const edges=new THREE.LineSegments(new THREE.EdgesGeometry(mesh.geometry,thresholdDeg),
    new THREE.LineBasicMaterial({color:0x2d3036,transparent:true,opacity:.22,depthWrite:false}))
  edges.renderOrder=2
  mesh.add(edges)
}

export function createLighting(scene) {
  const key=new THREE.DirectionalLight(0xfff6ea,1.85)
  key.position.set(7.5,11.5,8.5)
  key.castShadow=true
  key.shadow.mapSize.set(1024,1024)
  key.shadow.bias=-0.0004
  key.shadow.normalBias=0.02
  Object.assign(key.shadow.camera,{near:1,far:36,left:-8.5,right:8.5,top:8.5,bottom:-8.5})
  key.shadow.camera.updateProjectionMatrix()
  const fill=new THREE.DirectionalLight(0xdce8ff,0.75)
  fill.position.set(-9,5.5,6)
  const rim=new THREE.DirectionalLight(0xfff2e2,0.55)
  rim.position.set(-4,7.5,-10.5)
  const hemi=new THREE.HemisphereLight(0xf8f7f2,0xc8c5bc,0.68)
  scene.add(key,fill,rim,hemi)
  return key
}

export function createOrbitControls(camera,canvas) {
  const controls=new OrbitControls(camera,canvas)
  controls.enablePan=false
  controls.minZoom=.78
  controls.maxZoom=2.6
  controls.minPolarAngle=Math.PI*.06
  controls.maxPolarAngle=Math.PI*.49
  return controls
}
