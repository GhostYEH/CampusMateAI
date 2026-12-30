extends Node3D
## The tabletop lives in the island's World3D. It only consumes presentation data.
## All lengths in this file are in Godot metres, not the simulated SI units.

const NAVY := Color("#143c45")
const JADE := Color("#147669")
const MINT := Color("#70edc5")
const BRASS := Color("#d8a850")
const LIGHT_GOLD := Color("#ffe3a0")
const IVORY := Color("#fff1cf")
const RUBBER := Color("#172d38")
const CEDAR := Color("#ae6540")
const CORAL := Color("#d95138")
const SEA := Color("#28667b")
const PICK_LAYER := 1 << 19
const LIGHTS := [Color("#285456"), MINT, Color("#ffba32"), Color("#5fff91"), Color("#ff6442")]
const DECK := 1.05

var _paint := {}
var _shapes := {}
var _projected := {}
var _rig: Node3D
var _kind := ""
var _state := {}
var _elapsed := 0.0
var _rotor: Node3D
var _bulbs: Array[MeshInstance3D] = []
var _beacon: MeshInstance3D
var _lamp: OmniLight3D
var _lamp_text: Label3D
var _runners := []
var _needle: Node3D
var _marker: Node3D
var _instrument := {}
var _lever_plates: Array[Node3D] = []
var _resistance: Label3D
var _moving: Node3D
var _rope: MeshInstance3D
var _caption: Label3D
var _knob_y := 0.0
var _press_time := 0.0
var _pattern := ""
var _headlight: OmniLight3D
var _desk_status: Label3D
var _panel: Node3D
var _table_body: StaticBody3D

func _material(color: Color, glow := false) -> StandardMaterial3D:
    var key := color.to_html() + str(glow)
    if not _paint.has(key):
        var mat := StandardMaterial3D.new()
        mat.albedo_color = color
        mat.roughness = 0.48 if color == BRASS else 0.76
        mat.metallic = 0.22 if color == BRASS else 0.03
        if glow:
            mat.emission_enabled = true
            mat.emission = color
            mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
            mat.emission_energy_multiplier = 0.14
        _paint[key] = mat
    return _paint[key]

func _group(parent: Node3D, at := Vector3.ZERO) -> Node3D:
    var part := Node3D.new()
    parent.add_child(part)
    part.position = at
    return part

func _piece(parent: Node3D, shape: Mesh, at: Vector3, color: Color, glow := false) -> MeshInstance3D:
    var part := MeshInstance3D.new()
    part.mesh = shape
    part.material_override = _material(color, glow)
    part.position = at
    if parent:
        parent.add_child(part)
    return part

# A shared bevelled box mesh gives the enamel housings and timber edges a soft highlight.
func _box(parent: Node3D, dim: Vector3, at: Vector3, color: Color, bevel := 0.0) -> MeshInstance3D:
    var key := str(dim) + "/" + str(bevel)
    if not _shapes.has(key):
        var base := BoxMesh.new()
        base.size = dim
        if bevel > 0.0:
            var margin := minf(bevel, minf(dim.x,minf(dim.y,dim.z)) * 0.48)
            var bounds := dim * 0.5 - Vector3.ONE * margin
            base.subdivide_width = 4
            base.subdivide_height = 4
            base.subdivide_depth = 4
            var data := base.get_mesh_arrays()
            var verts: PackedVector3Array = data[Mesh.ARRAY_VERTEX]
            var normals: PackedVector3Array = data[Mesh.ARRAY_NORMAL]
            for i in range(verts.size()):
                var core := verts[i].clamp(-bounds, bounds)
                normals[i] = (verts[i] - core).normalized()
                verts[i] = core + normals[i] * margin
            data[Mesh.ARRAY_VERTEX] = verts
            data[Mesh.ARRAY_NORMAL] = normals
            var rounded := ArrayMesh.new()
            rounded.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, data)
            _shapes[key] = rounded
        else:
            _shapes[key] = base
    return _piece(parent, _shapes[key], at, color)

func _cylinder(parent: Node3D, at: Vector3, radius: float, height: float, color: Color, top := -1.0) -> MeshInstance3D:
    var key := str(Vector3(radius,height,top))
    if not _shapes.has(key):
        var shape := CylinderMesh.new()
        shape.bottom_radius = radius
        shape.top_radius = top if top >= 0 else radius
        shape.height = height
        shape.radial_segments = 24
        shape.rings = 1
        _shapes[key] = shape
    return _piece(parent, _shapes[key], at, color)

func _sphere(parent: Node3D, at: Vector3, radius: float, color: Color, glow := false) -> MeshInstance3D:
    if not _shapes.has(radius):
        var shape := SphereMesh.new()
        shape.radius = radius
        shape.height = 2 * radius
        shape.radial_segments = 16
        shape.rings = 8
        _shapes[radius] = shape
    return _piece(parent, _shapes[radius], at, color, glow)

func _rod(parent: Node3D, a: Vector3, b: Vector3, radius: float, color: Color) -> MeshInstance3D:
    var bar := _cylinder(parent,(a+b)*0.5,radius,a.distance_to(b),color)
    bar.quaternion = Quaternion(Vector3.UP, (b-a).normalized())
    return bar

func _text(parent: Node3D, at: Vector3, caption: String, height: float, color := IVORY, tilt := 0.0) -> Label3D:
    var label := Label3D.new()
    label.text = caption
    label.font_size = 64
    label.pixel_size = height / 58.0
    label.modulate = color
    label.outline_size = 4
    label.outline_modulate = NAVY
    label.double_sided = false
    label.position = at
    label.rotation_degrees.x = tilt
    parent.add_child(label)
    return label

func _target(parent: Node3D, action: String, at: Vector3, dim: Vector3) -> void:
    var hit := Area3D.new()
    hit.collision_layer = PICK_LAYER
    hit.collision_mask = 0
    hit.position = at
    hit.set_meta("workshop", action)
    var shape := CollisionShape3D.new()
    shape.shape = BoxShape3D.new()
    shape.shape.size = dim
    hit.add_child(shape)
    parent.add_child(hit)
    _projected[action] = hit

func hit_test(camera: Camera3D, point: Vector2) -> String:
    var start := camera.project_ray_origin(point)
    var ray := PhysicsRayQueryParameters3D.create(start, start+camera.project_ray_normal(point)*40.0, PICK_LAYER)
    ray.collide_with_areas = true
    ray.collide_with_bodies = false
    var collision := get_world_3d().direct_space_state.intersect_ray(ray)
    return "" if collision.is_empty() else str(collision.collider.get_meta("workshop",""))

func points(camera: Camera3D) -> Dictionary:
    var result := {}
    for key in _projected:
        var obj: Node3D = _projected[key]
        if not is_instance_valid(obj) or camera.is_position_behind(obj.global_position):
            continue
        var pos := camera.unproject_position(obj.global_position) / camera.get_viewport().get_visible_rect().size
        result[key] = [snappedf(pos.x,0.0001),snappedf(pos.y,0.0001)]
    return result

func setup(touch_only := false) -> void:
    name = "RiverWorkbench"
    _table_body = StaticBody3D.new()
    var collider := CollisionShape3D.new()
    collider.shape = BoxShape3D.new()
    collider.shape.size = Vector3(4.94,1.09,2.02)
    collider.position.y = 0.52
    _table_body.add_child(collider)
    add_child(_table_body)
    for x in [-2.08,2.08]:
        for z in [-0.70,0.70]:
            _box(self,Vector3(0.22,1.14,0.22),Vector3(x,0.34,z),NAVY,0.028)
            for y in [0.14,0.72]:
                _box(self,Vector3(0.276,0.081,0.276),Vector3(x,y,z),BRASS,0.018)
            _rod(self,Vector3(x,0.43,z),Vector3(x*0.76,0.91,z),0.076,CEDAR)
    _box(self,Vector3(4.34,0.12,0.14),Vector3(0,0.28,0),NAVY,0.02)
    _box(self,Vector3(4.76,0.25,1.79),Vector3(0,0.82,0),NAVY,0.045)
    _box(self,Vector3(4.82,0.045,1.89),Vector3(0,0.887,0),BRASS,0.017)
    _box(self,Vector3(5,0.145,2.075),Vector3(0,0.966,0),CEDAR,0.046)
    for i in range(6):
        _box(self,Vector3(4.96,0.035,0.335),Vector3(0,1.033,-0.85+i*0.34),[Color("#ddaa70"),Color("#e6b479"),Color("#d29a66")][i%3],0.011)
    for x in [-2.31,2.31]:
        for z in [-0.925,0.925]:
            _box(self,Vector3(0.30,0.036,0.137),Vector3(x,1.05,z),BRASS,0.015)
            _cylinder(self,Vector3(x,1.073,z),0.031,0.013,NAVY)
    _panel = _group(self,Vector3(-0.64,DECK,0))
    _box(_panel,Vector3(3.34,0.075,1.79),Vector3.ZERO,BRASS,0.031)
    _box(_panel,Vector3(3.27,0.045,1.72),Vector3(0,0.048,0),Color("#21575a"),0.019)
    _electronics(_group(self,Vector3(1.69,DECK,0)),touch_only)
    _headlight = OmniLight3D.new()
    _headlight.position = Vector3(0,3.4,0.35)
    _headlight.light_color = Color("#ffe4b3")
    _headlight.omni_range = 6.0
    _headlight.light_energy = 0.55
    add_child(_headlight)

func _notebooks(p: Node3D) -> void:
    var stack := _group(p,Vector3(-0.235,0.12,-0.445))
    for i in range(3):
        var book := _group(stack,Vector3.UP*(0.063+0.123*i))
        var cover: Color = [SEA,CORAL,JADE][i]
        book.rotation_degrees.y = [-4,6,-7][i]
        _box(book,Vector3(0.485,0.088,0.558),Vector3.ZERO,IVORY,0.01)
        for side in [-1,1]:
            _box(book,Vector3(0.512,0.018,0.59),Vector3.UP*side*0.052,cover,0.008)
        _box(book,Vector3(0.042,0.12,0.584),Vector3.LEFT*0.24,cover,0.016)
        _box(book,Vector3(0.28,0.007,0.149),Vector3(0.025,0.063,-0.09),LIGHT_GOLD)
        _box(book,Vector3(0.057,0.009,0.128),Vector3(0.145,0,0.297),BRASS)
    _target(stack,"board",Vector3.UP*0.18,Vector3(0.53,0.38,0.59))

func _board(p: Node3D) -> void:
    var pcb := _group(p,Vector3(-0.23,0.16,-0.4))
    pcb.rotation_degrees.x = 18
    _box(pcb,Vector3(0.56,0.054,0.75),Vector3.ZERO,Color("#186549"),0.021)
    for side in [-1,1]:
        for j in range(10):
            _box(pcb,Vector3(0.053,0.047,0.038),Vector3(side*0.239,0.042,-0.295+0.064*j),BRASS)
    _box(pcb,Vector3(0.33,0.08,0.274),Vector3(0,0.058,-0.043),Color("#ccd1c4"),0.018)
    _text(pcb,Vector3(0,0.107,-0.04),"ESP32",0.078,NAVY,-90).outline_size = 0
    _box(pcb,Vector3(0.34,0.05,0.125),Vector3(0,0.049,-0.277),RUBBER)
    for j in range(6):
        _box(pcb,Vector3(0.015,0.011,0.096),Vector3(-0.133+0.053*j,0.078,-0.277),BRASS)
    _box(pcb,Vector3(0.158,0.08,0.144),Vector3(0,0.059,0.3),RUBBER)
    _sphere(pcb,Vector3(-0.14,0.073,0.169),0.026,MINT,true)
    _target(pcb,"board",Vector3(0,0.065,0),Vector3(0.58,0.20,0.72))
    for j in range(3):
        var start := Vector3(-0.48,0.25,-0.57+0.095*j)
        var mid := start+Vector3(-0.147,0.09,-0.024)
        var wire_color: Color = [CORAL,LIGHT_GOLD,RUBBER][j]
        _rod(p,start,mid,0.019,wire_color)
        _rod(p,mid,start+Vector3(-0.29,-0.17,0.016),0.019,wire_color)

func _electronics(p: Node3D, touch_only: bool) -> void:
    _box(p,Vector3(1.19,0.08,1.81),Vector3(0,0.03,0),BRASS,0.034)
    _box(p,Vector3(1.15,0.08,1.77),Vector3(0,0.08,0),NAVY,0.037)
    if touch_only:
        _notebooks(p)
    else:
        _board(p)
    var knob := _group(p,Vector3(0,0.186,0.363))
    knob.rotation_degrees.x = 14
    _cylinder(knob,Vector3.ZERO,0.51,0.12,BRASS)
    _cylinder(knob,Vector3.UP*0.068,0.476,0.071,RUBBER)
    for i in range(16):
        var socket := _group(knob)
        socket.rotation.y = -i*TAU/16.0
        var lens := _box(socket,Vector3(0.103,0.061,0.079),Vector3(0,0.12,-0.404),LIGHTS[0],0.021)
        _bulbs.append(lens)
    _rotor = _group(knob,Vector3.UP*0.127)
    _knob_y = _rotor.position.y
    _cylinder(_rotor,Vector3.ZERO,0.316,0.105,JADE)
    _cylinder(_rotor,Vector3.UP*0.083,0.274,0.145,BRASS)
    _cylinder(_rotor,Vector3.UP*0.158,0.244,0.046,NAVY)
    _cylinder(_rotor,Vector3.UP*0.187,0.168,0.018,JADE)
    _box(_rotor,Vector3(0.038,0.016,0.113),Vector3(0,0.199,-0.173),LIGHT_GOLD)
    _target(knob,"press",Vector3(0,0.205,0),Vector3(0.51,0.25,0.55))
    _target(knob,"left",Vector3(-0.42,0.136,0),Vector3(0.28,0.18,0.65))
    _target(knob,"right",Vector3(0.42,0.136,0),Vector3(0.28,0.18,0.65))
    for side in [-1,1]:
        _text(knob,Vector3(side*0.43,0.178,0),"<" if side < 0 else ">",0.15,IVORY,-80)
    _box(p,Vector3(1.28,0.169,0.045),Vector3(0,-0.217,1.005),NAVY,0.017)
    _desk_status = _text(p,Vector3(0,-0.217,1.032),"",0.095,LIGHT_GOLD)
    var tower := _group(p,Vector3(0.289,0.13,-0.566))
    _cylinder(tower,Vector3.UP*0.054,0.204,0.111,NAVY)
    _cylinder(tower,Vector3.UP*0.28,0.172,0.437,IVORY,0.117)
    _cylinder(tower,Vector3.UP*0.32,0.149,0.123,CORAL,0.134)
    _cylinder(tower,Vector3.UP*0.505,0.204,0.065,BRASS)
    _beacon = _cylinder(tower,Vector3.UP*0.664,0.127,0.255,MINT)
    for j in range(4):
        var a := j*PI*0.5 + 0.78
        _cylinder(tower,Vector3(0.136*cos(a),0.659,0.136*sin(a)),0.018,0.281,NAVY)
    _cylinder(tower,Vector3.UP*0.879,0.194,0.199,JADE,0.03)
    _sphere(tower,Vector3.UP*0.996,0.046,BRASS)
    _lamp = OmniLight3D.new()
    _lamp.position = Vector3(0,0.69,0.02)
    _lamp.light_color = Color("#ffbf54")
    _lamp.omni_range = 3
    tower.add_child(_lamp)
    _target(tower,"light",Vector3.UP*0.54,Vector3(0.44,1.1,0.43))
    var sensor := _group(p,Vector3(0.318,0.219,-0.165))
    sensor.rotation_degrees.x = 32
    _cylinder(sensor,Vector3.ZERO,0.101,0.075,BRASS)
    _cylinder(sensor,Vector3.UP*0.044,0.08,0.018,CORAL)
    for j in range(4):
        _box(sensor,Vector3(0.01,0.009,0.104),Vector3(-0.045+0.03*j,0.056,0),IVORY)
    _lamp_text = _text(tower,Vector3(0,0.34,0.159),"",0.091)


func _robots(slots: Array) -> void:
    # At the desk camera's default pitch, a raised middle robot and its
    # antenna must clear the number on the shelf behind it.
    for row in range(3):
        var h := 0.07 + (2-row)*0.56
        var z := (row-1)*0.56
        _box(_rig,Vector3(3.12,h,0.545),Vector3(0,h/2,z),NAVY,0.03)
        _box(_rig,Vector3(3.1,0.03,0.54),Vector3(0,h,z),BRASS,0.012)
        _box(_rig,Vector3(3.02,0.014,0.018),Vector3(0,h-0.034,z+0.27),JADE)
        for col in range(5):
            var number := row*5+col+1
            var slot := _group(_rig,Vector3(slots[col],h,z))
            var robot := _group(slot)
            _cylinder(slot,Vector3.UP*0.06,0.19,0.10,NAVY)
            var shell := _box(robot,Vector3(0.46,0.36,0.35),Vector3.UP*0.29,IVORY,0.082)
            var face := _group(robot)
            _box(face,Vector3(0.39,0.164,0.074),Vector3(0,0.355,0.176),RUBBER,0.033)
            for side in [-1,1]:
                _sphere(face,Vector3(side*0.09,0.366,0.217),0.032,MINT,true)
                _cylinder(face,Vector3(side*0.231,0.31,0),0.071,0.058,BRASS).rotation.z = PI/2
            _cylinder(face,Vector3(0.15,0.498,0),0.014,0.10,NAVY)
            var light := _sphere(face,Vector3(0.15,0.55,0),0.039,MINT,true)
            # Keep the numbered slot visible when a robot withdraws.
            var plate := _group(slot,Vector3(0,0.15,0.213))
            plate.rotation.x = -0.35
            _box(plate,Vector3(0.374,0.196,0.055),Vector3.ZERO,NAVY,0.023)
            var label := _text(plate,Vector3(0,0,0.031),str(number),0.17)
            _target(slot,"robot:"+str(number),Vector3(0,0.295,0.055),Vector3(0.52,0.52,0.41))
            _runners.append({"robot":robot,"shell":shell,"face":face,"light":light,"label":label})

func _readout(at: Vector3, size: float) -> Label3D:
    var panel := _group(_rig,at)
    panel.scale = Vector3.ONE*size
    panel.rotation.x = -0.32
    _box(panel,Vector3(1.45,0.31,0.08),Vector3.ZERO,BRASS,0.025)
    _box(panel,Vector3(1.39,0.26,0.034),Vector3(0,0,0.044),RUBBER,0.015)
    return _text(panel,Vector3(0,0,0.065),"",0.165,MINT)

func _car(kit: Dictionary) -> void:
    for i in range(4):
        _text(_rig,Vector3(kit.start+i*kit.metre,0.02,1.694),str(i)+" m",0.283,IVORY,-90)
    _marker = _box(_rig,Vector3(0.07,0.05,2.15),Vector3(0,0.065,kit.lane),MINT)
    _moving = _group(_rig,Vector3(kit.start,0.045,kit.lane))
    _parts(_moving,kit.car)
    _box(_moving,Vector3(0.057,0.04,0.97),Vector3(0,0.21,0.935),BRASS)
    _cylinder(_moving,Vector3(0,0.159,1.413),0.07,0.134,LIGHT_GOLD)
    _text(_moving,Vector3(0.045,0.466,0.545),"07",0.179)
    _target(_moving,"instrument:car",Vector3.UP*0.59,Vector3(2.06,1.19,1.26))
    _caption = _text(_rig,Vector3(0,kit.displayY,kit.displayZ+0.16),"",0.437,MINT)

func _pendulum(kit: Dictionary) -> void:
    _moving = _group(_rig,Vector3(0,kit.top,kit.plane))
    _rope = _cylinder(_moving,Vector3.ZERO,0.027,1.0,NAVY)
    _box(_moving,Vector3(0.026,0.902,0.02),Vector3(0,-0.588,0.158-kit.plane),CORAL)
    _cylinder(_moving,Vector3(0,-1.037,0.165-kit.plane),0.04,0.026,LIGHT_GOLD).rotation.x = PI/2
    _marker = _group(_moving)
    _parts(_marker,kit.bob)
    _target(_marker,"instrument:bob",Vector3.ZERO,Vector3.ONE*0.7)
    _target(_rig,"instrument:rail",Vector3(0,kit.top,0),Vector3(4.89,0.54,0.51))
    for cm in [25,50,75,100,110]:
        _text(_rig,Vector3(1.655,kit.top-cm*kit.metre/100,-0.195),str(cm),0.211)
    _text(_rig,Vector3(1.553,kit.top+0.303,0.151),"cm",0.227)
    _caption = _readout(Vector3(0,0.285,1.127),1.83)

# The desk and the close-up share a kit. Repeated parts on the same rigid body
# (marks, screws, wheels) need only one draw call per mesh and finish.
func _parts(parent: Node3D, parts: Array, load_tone := "") -> void:
    var batches := {}
    for part in parts:
        var at := Vector3(part.x,part.y,part.z)
        var tone: String = load_tone if part.tone == "load" else part.tone
        var color := Color.from_string(_instrument.finish[tone],NAVY)
        var item: MeshInstance3D
        match part.type:
            "box":
                item = _box(null,Vector3(part.w,part.h,part.d),at,color,part.r)
                item.rotation.z = part.tilt
            "pin":
                item = _cylinder(null,at,part.r,part.h,color,part.top)
            "ball":
                item = _sphere(null,at,part.r,color)
            "ring":
                var key := "eye/%s/%s" % [part.r,part.t]
                if not _shapes.has(key):
                    var ring := TorusMesh.new()
                    ring.inner_radius = part.r - part.t
                    ring.outer_radius = part.r + part.t
                    ring.rings = 24
                    ring.ring_segments = 8
                    _shapes[key] = ring
                item = _piece(null,_shapes[key],at,color)
        if part.get("axis") == "z":
            item.rotation.x = PI/2
        elif part.get("axis") == "x":
            item.rotation.z = PI/2
        if tone in ["brass","edge","bronze"]:
            item.material_override.metallic = 0.34
            item.material_override.roughness = 0.29
        var batch_key := str(item.mesh.get_instance_id()) + "/" + tone
        if not batches.has(batch_key):
            batches[batch_key] = []
        batches[batch_key].append(item)
    for items in batches.values():
        if items.size() == 1:
            parent.add_child(items[0])
            continue
        var copies := MultiMesh.new()
        copies.transform_format = MultiMesh.TRANSFORM_3D
        copies.mesh = items[0].mesh
        copies.instance_count = items.size()
        var batch := MultiMeshInstance3D.new()
        batch.material_override = items[0].material_override
        for i in range(items.size()):
            copies.set_instance_transform(i,items[i].transform)
            items[i].free()
        batch.multimesh = copies
        parent.add_child(batch)

func _lever_tag(hook: Node3D, caption: String, y: float, accent: Color) -> Label3D:
    var tag := _group(hook,Vector3(0,y,0.97 if y < 0 else 0.28))
    _lever_plates.append(tag)
    _box(tag,Vector3(1.52,0.457,0.07),Vector3.ZERO,RUBBER,0.034)
    _box(tag,Vector3(1.34,0.038,0.03),Vector3(0,-0.217,0.033),accent)
    return _text(tag,Vector3(0,0,0.055),caption,0.317,IVORY)

func orient_labels(camera: Camera3D) -> void:
    # At grazing angles, keep the instrument visible without stacking the plates.
    for tag in _lever_plates:
        tag.visible = camera.basis.z.z > 0.66
        tag.basis = camera.basis

func _lever(kit: Dictionary) -> void:
    var axle := _group(_rig,Vector3(kit.pivot,kit.axle,0))
    _target(axle,"instrument:beam",Vector3(-kit.pivot,0,0),Vector3(8.33,0.81,0.66))
    # One draw call for all graduations, including the short centimetre ticks.
    var marks := MultiMesh.new()
    marks.transform_format = MultiMesh.TRANSFORM_3D
    marks.mesh = BoxMesh.new()
    marks.instance_count = 56
    for i in range(-14,42):
        var h := 0.24 if i%5==0 else 0.117
        var dim := Vector3(0.036 if i%5==0 else 0.021,h,0.021)
        var at := Vector3(i*kit.pitch,0.225-h*0.5,0.216)
        marks.set_instance_transform(i+14,Transform3D(Basis.from_scale(dim),at))
        if i > 0 and i%10 == 0:
            _text(axle,Vector3(at.x,-0.126,0.23),str(i),0.202)
    var scale_marks := MultiMeshInstance3D.new()
    scale_marks.multimesh = marks
    scale_marks.material_override = _material(IVORY,true)
    axle.add_child(scale_marks)
    for fixed in [true,false]:
        var hook := _group(axle,Vector3.LEFT*10*kit.pitch if fixed else Vector3.ZERO)
        _parts(hook,kit.hanger)
        var weight := _group(hook,Vector3.DOWN*float(kit.drop))
        _parts(weight,kit.weight,"blue" if fixed else "red")
        _target(weight,"instrument:fixed" if fixed else "instrument:moving",Vector3.DOWN*0.5,Vector3(0.81,0.98,0.81))
        var tint := MINT if fixed else LIGHT_GOLD
        var force := _lever_tag(hook,"2 N",-2.22,tint)
        if fixed:
            force.get_parent().position.x = -0.10
        var length_tag := _lever_tag(hook,"10 cm",0.876,tint)
        if not fixed:
            _moving = hook
            _marker = weight
            _caption = force
            _runners.append(length_tag)

func _circuit(kit: Dictionary) -> void:
    var dial := _group(_rig,Vector3(kit.meterX,kit.meterY,kit.faceZ+0.026))
    for amp in [0,1,2]:
        var a: float = (amp-1)*kit.sweep
        _text(dial,Vector3(sin(a),cos(a),0)*0.754,str(amp),0.227,NAVY)
    _text(dial,Vector3.DOWN*0.374,"A",0.29,NAVY)
    _needle = _group(dial,Vector3(0,0,0.041))
    _box(_needle,Vector3(0.056,0.742,0.055),Vector3.UP*0.22,CORAL)
    _sphere(_needle,Vector3.ZERO,0.101,BRASS)
    _target(dial,"instrument:ammeter",Vector3.ZERO,Vector3(2.23,2.13,0.45))
    _text(_rig,Vector3(kit.batteryX,0.812,0.82),"6 V",0.412)
    _target(_rig,"instrument:battery",Vector3(kit.batteryX,0.82,-0.325),Vector3(1.65,1.64,2.18))
    _resistance = _text(_rig,Vector3(0,0.496,1.958),"",0.322)
    _target(_rig,"instrument:resistor",Vector3(0,0.48,1.48),Vector3(2.12,0.84,0.93))
    _caption = _readout(Vector3(-0.519,0.643,-0.34),1.67)
    # Move the signal along the connecting leads in conventional current direction.
    for i in range(kit.paths.size()):
        var lead := Curve3D.new()
        var path: Array = kit.paths[i]
        var wire := CORAL if i < 2 else RUBBER
        for j in range(path.size()):
            var point := Vector3(path[j][0],path[j][1],path[j][2])
            lead.add_point(point)
            if j > 0:
                _rod(_rig,lead.get_point_position(j-1),point,0.069,wire)
            if j > 0 and j < path.size()-1:
                _sphere(_rig,point,0.07,wire)
        _runners.append([lead,_sphere(_rig,Vector3.ZERO,0.115,LIGHT_GOLD,true)])

func _build(kind: String, view: Dictionary) -> void:
    if _rig:
        _rig.get_parent().remove_child(_rig)
        _rig.queue_free()
        for key in _projected.keys():
            if not _projected[key].is_inside_tree():
                _projected.erase(key)
    _runners.clear()
    _lever_plates.clear()
    _kind = kind
    _rig = _group(_panel,Vector3.UP*0.074)
    _instrument = view.get("instrument",{})
    if not _instrument.is_empty():
        _rig.scale = Vector3.ONE*_instrument.deskScale
        _rig.position.y -= _instrument.baseY*_instrument.deskScale
        _parts(_rig,_instrument.frame)
    match kind:
        "binary": _robots(view.slots)
        "pendulum-period": _pendulum(_instrument)
        "lever": _lever(_instrument)
        "ohm-current": _circuit(_instrument)
        "sliding-friction": _car(_instrument)
        _:
            var count := mini(16,int(view.count))
            var rows := ceili(count/4.0)
            var spacing := minf(0.54,1.66/maxi(1,rows))
            for i in range(count):
                var columns := mini(4,count-4*(i/4))
                var key := _group(_rig,Vector3((i%4-(columns-1)*0.5)*0.765,0.133,(i/4-(rows-1)*0.5)*spacing))
                _box(key,Vector3(0.739,0.12,spacing*0.98),Vector3.DOWN*0.07,NAVY,0.03)
                _runners.append(_box(key,Vector3(0.65,0.175,spacing*0.83),Vector3.ZERO,IVORY,0.042))
                _text(key,Vector3.UP*0.11,str(i+1),0.24,IVORY,-90)
                _target(key,"key:"+str(i),Vector3.ZERO,Vector3(0.65,0.21,spacing*0.83))

func apply_view(view: Dictionary) -> void:
    if _kind != view.kind or (_kind == "keys" and _state.get("count") != view.count):
        _build(view.kind,view)
    if _state.get("run") != view.run:
        _elapsed = 0
    if view.press != _state.get("press",0):
        _press_time = 0.2
    _state = view
    if view.pattern != _pattern:
        _pattern = view.pattern
        for i in range(16):
            var n := int(_pattern[i])
            _bulbs[i].material_override = _material(LIGHTS[n],n!=0)
    _desk_status.text = view.source
    _lamp_text.text = view.level
    _headlight.light_energy = 2.4 if view.night else 0.55
    _beacon.material_override = _material(LIGHT_GOLD if view.night else IVORY,view.night)
    _lamp.light_energy = 2.0 if view.night else 0
    _apply_reading(view)

func _apply_reading(view: Dictionary) -> void:
    if _kind == "binary":
        for i in range(15):
            var parts: Dictionary = _runners[i]
            var active: bool = i+1>=view.span[0] and i+1<=view.span[1]
            var mid: bool = i+1==view.span[2]
            parts.robot.position.y = 0.056 if mid else 0.0 if active else -0.25
            parts.face.visible = active
            parts.shell.material_override = _material(Color("#ffa315") if mid else Color("#e1d2b2") if active else SEA)
            parts.light.material_override = _material(LIGHTS[2 if mid else 1],true)
            parts.label.modulate = LIGHT_GOLD if mid else IVORY if active else Color("#799893")
    elif _kind == "keys":
        for i in range(_runners.size()):
            _runners[i].material_override = _material(BRASS if view.cursor==i else JADE)
    elif _kind == "lever":
        _moving.position.x = _instrument.pitch*view.x
        # Keep the near support clear of the 5 cm reading.
        _caption.get_parent().position.x = maxf(0.0,1.44-_moving.position.x)
        _marker.scale = Vector3.ONE*(pow(view.result/2.0,1.0/3.0) if view.showResult else 1.0)
        _runners[0].text = "%s cm" % String.num(view.x,3).trim_suffix(".0")
        _caption.text = "%.2f N" % view.result if view.showResult else "? N"
    elif _kind == "pendulum-period":
        _rope.scale.y = _instrument.metre*view.x
        _rope.position.y = -_rope.scale.y/2
        _marker.position.y = -_rope.scale.y
        _caption.text = "%.2f m" % view.x
    elif _kind == "sliding-friction":
        _marker.visible = view.baseline != null
        if _marker.visible:
            _marker.position.x = _instrument.start+_instrument.metre*view.baseline.result
        if not view.showResult:
            _caption.text = "3 m/s"
    elif _kind == "ohm-current":
        _caption.text = "%.2f A" % view.result if view.showResult else "? A"
        _resistance.text = "%s Ω" % String.num(view.x,3).trim_suffix(".0")
        for pair in _runners:
            pair[1].visible = view.showResult

func advance(delta: float, preview_time := -1.0) -> void:
    if _state.is_empty():
        return
    _press_time = maxf(0,_press_time-delta)
    _rotor.position.y = _knob_y - 0.06*sin(PI*_press_time/0.2)
    _rotor.rotation.y = lerp_angle(_rotor.rotation.y,-_state.cursor*TAU/maxf(3,_state.count),minf(delta*16,1))
    _advance_instrument(delta, preview_time)

func _advance_instrument(delta: float, preview_time := -1.0) -> void:
    if preview_time >= 0.0:
        _elapsed = preview_time
    elif _state.playing:
        _elapsed += delta
    match _kind:
        "pendulum-period":
            _moving.rotation.z = _state.angle*cos(TAU*_elapsed/_state.result)
        "sliding-friction":
            var t := minf(_elapsed,_state.duration) if not _state.ended else float(_state.duration)
            if not _state.showResult:
                t = 0.0
            var distance: float = 3*t-_state.braking*t*t/2
            _moving.position.x = _instrument.start+_instrument.metre*distance
            if _state.showResult:
                _caption.text = "%.2f m" % distance
        "ohm-current":
            _needle.rotation.z = _instrument.sweep*(1.0-(_state.result if _state.showResult else 0.0))
            if _state.showResult:
                for pair in _runners:
                    var lead: Curve3D = pair[0]
                    pair[1].position = lead.sample_baked(fmod(_elapsed*_state.result*1.2,lead.get_baked_length()))
