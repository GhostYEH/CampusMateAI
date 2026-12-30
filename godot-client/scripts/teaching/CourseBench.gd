extends Node3D
## The shell owns the site and collisions. A lesson can replace the exhibit
## inside the physics bench without changing any route, position or GLB.

const INSTRUMENT := preload("res://scripts/teaching/CourseInstrument.gd")
var _exhibit: INSTRUMENT
var _id := ""
var _params: Dictionary
var _source: MeshInstance3D
var _output: MeshInstance3D
var _lamp: MeshInstance3D
var _origin: Vector3
var _length := 0.0
var _caption: Label3D

static func station_activity(teaching: Dictionary, facility_id: String) -> Dictionary:
    if facility_id.is_empty():
        return {}
    for lesson in teaching.get("lessons", []):
        var binding: Dictionary = lesson.get("stationBinding", {})
        if binding.get("facilityId") != facility_id:
            continue
        for item in lesson.get("activities", []):
            if item.get("activityId", "") == binding.get("lessonActivityId"):
                return item
    return {}

static func bound_activity(teaching: Dictionary, facility_id: String) -> Dictionary:
    var item := station_activity(teaching, facility_id)
    var action: Dictionary = item.get("interaction", {})
    if action.is_empty() or action.get("validator") == "experiment.pendulum" or action.get("params", {}).get("model") == "pendulum-period":
        return {}
    return item

func _label(pos: Vector3, text: String, scale_px: float) -> Label3D:
    var label := Label3D.new()
    label.font = load("res://assets/fonts/LXGWWenKai-Regular.ttf")
    label.font_size = 54
    label.pixel_size = scale_px
    label.outline_size = 0
    label.modulate = Color("#fff1bd")
    label.position = pos
    label.text = text
    add_child(label)
    return label

func setup(activity: Dictionary) -> void:
    _id = activity.activityId
    _params = activity.interaction.get("params", {})
    add_to_group("course_benches")
    var wood := Color("#7b4635")
    var trim := Color("#e9b451")
    var teal := Color("#226665")
    Geo.cylinder(self,3.85,3.85,0.26,Vector3.UP*0.05,Palette.stone(),"Base",32,false)
    Geo.box(self,Vector3(6.12,1.22,2.22),Vector3.UP*0.8,teal,"Cabinet",false)
    for y in [0.3,1.38]:
        Geo.box(self,Vector3(6.29,0.12,2.36),Vector3.UP*y,trim,"Brass",false)
    Geo.box(self,Vector3(6.45,0.18,2.5),Vector3.UP*1.53,wood,"Desk",false)
    var model := str(_params.get("model",""))
    var title := str(activity.get("title","")).left(16)
    var profile := INSTRUMENT.profile_for(_params) if activity.interaction.get("validator") == "experiment.comparison" else {}
    if not profile.is_empty():
        _exhibit = INSTRUMENT.new()
        add_child(_exhibit)
        _exhibit.position.y = 1.62
        _exhibit.setup_course(model, profile)
        _label(Vector3(0,1.09,1.14),title,0.0052)
        _label(Vector3(0,0.83,-1.14),title,0.006).rotation.y = PI
        _caption = _label(Vector3(0,0.61,1.14),"",0.0049)
        display_reading(_id,float(_params.values[0]),NAN)
        return
    for x in [-2.85,2.85]:
        Geo.cylinder(self,0.17,0.21,3.67,Vector3(x,3.44,-0.25),teal,"Post",12,false)
        Geo.sphere(self,0.2,Vector3(x,5.33,-0.25),trim,"Finial")
        Geo.box(self,Vector3(0.16,1.02,0.08),Vector3(x,0.82,1.12),trim,"Edge",false)
    Geo.box(self,Vector3(5.55,3.65,0.21),Vector3(0,3.43,-0.25),trim,"Frame",false)
    Geo.box(self,Vector3(5.4,3.48,0.14),Vector3(0,3.43,-0.13),Color("#153745"),"Slate",false)
    _label(Vector3(0,4.8,0.04),title,minf(0.007,0.09/maxi(title.length(),1)))
    # The mentor stands on the opposite side of the bench from its entrance.
    Geo.box(self,Vector3(5.4,3.48,0.09),Vector3(0,3.43,-0.39),Color("#153745"),"Back",false)
    _label(Vector3(0,3.86,-0.46),title,minf(0.007,0.09/maxi(title.length(),1))).rotation.y = PI
    var note := "绕到另一侧开始探索"
    if _params.has("variable") and _params.has("observable"):
        note = str(_params.variable) + "   →   " + str(_params.observable)
    _label(Vector3(0,3.05,-0.46),note,minf(0.005,0.088/maxi(note.length(),1))).rotation.y = PI
    _caption = _label(Vector3(0,0.83,1.16),"",0.0048)
    if not ComparisonExperiment.is_optical(model):
        var action := str(_params.get("variable",""))
        if not action.is_empty():
            action += "  →  " + str(_params.get("observable",""))
        else:
            action = str(_params.get("prompt",title))
        var rows := PackedStringArray()
        for i in range(0,mini(action.length(),56),14):
            rows.append(action.substr(i,14))
        _label(Vector3(0,3.12,0.04),"\n".join(rows),0.006)
        return
    var water := model == "light-refraction"
    _origin = Vector3(0,3.1 if water else 2.15,0.14)
    _length = 1.18 if water else 2.2
    if water:
        Geo.box(self,Vector3(5.36,1.37,0.04),Vector3(0,2.4,-0.03),Color("#21738c"),"Water",false)
    Geo.box(self,Vector3(5.24,0.07,0.07),Vector3(0,_origin.y,0.03),Color("#c1edfe"),"Interface",false)
    for i in 11:
        Geo.box(self,Vector3(0.028,0.13,0.04),Vector3(0,1.89+i*0.25,0.055),Color("#d1dbc4"),"Normal",false)
    _source = Geo.box_emissive(self,Vector3(1,0.06,0.06),_origin,trim,trim,"Incident")
    _output = Geo.box_emissive(self,Vector3(1,0.06,0.06),_origin,Color("#43ffcf"),Color("#43ffcf"),"Outgoing")
    _lamp = Geo.sphere(self,0.115,_origin,trim,"Source")
    Geo.sphere(self,0.08,_origin,Color.WHITE,"Contact")
    display_reading(_id,float(_params.values[0]),NAN)

func shows_instrument(activity_id: String) -> bool:
    return activity_id == _id and _exhibit != null

func _beam(mesh: MeshInstance3D, direction: Vector2) -> void:
    mesh.scale.x = _length
    mesh.rotation.z = -direction.angle()
    mesh.position = _origin + Vector3(direction.x,-direction.y,0)*(_length*0.5)

func display_reading(activity_id: String, input: float, result: float) -> void:
    if _id != activity_id:
        return
    _caption.text = "%s %s %s" % [_params.variable,String.num(input,3).trim_suffix(".0"),_params.get("inputUnit","")]
    if is_finite(result):
        _caption.text += "    %s %.2f%s" % [_params.observable,result,_params.get("resultUnit","")]
    if _exhibit != null:
        _caption.pixel_size = minf(0.0049,0.107/maxi(_caption.text.length(),1))
        _exhibit.preview_reading(input,result)
        return
    if _source == null:
        return
    _beam(_source,Vector2.UP.rotated(-deg_to_rad(input)))
    _lamp.position = 2.0*_source.position - _origin
    _output.visible = is_finite(result)
    if _output.visible:
        _beam(_output,ComparisonExperiment.outgoing(_params.model,result))
