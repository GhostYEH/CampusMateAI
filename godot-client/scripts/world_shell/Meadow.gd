extends Node3D
## The terrain, paving and exclusions are baked by integration/tools/bake-meadow.gd.
## Only two reusable meshes. Per-island height data keeps their roots on the slopes.
const FIELD := "res://assets/garden/meadow_field.json"
const GRASS := preload("res://shaders/meadow.gdshader")
const GROUP := &"river_meadows"
const PATCH := 16
const TERRAIN := {
	"hub":"Garden/Meadow", "science":"Garden/Meadow", "workshop":"Garden/Meadow",
	"nature":"NatureGround/NatureGroundMesh", "history":"Highlands/Relief",
	"rest":"IslandTop", "knowledge":"IslandTop", "airship":"IslandTop"
}
const HALF := PATCH * .5
const MARGIN := 13.0 # distance from a tile centre to its furthest blade, including relief
const RANGES := [Vector2(30.,53.),Vector2(40.,72.),Vector2(23.,38.)]
const GRASS_TONE := {
	"island.nature": Vector3(.94,1.,1.13), "island.history": Vector3(1.16,1.,.88),
	"island.workshop": Vector3(1.09,.96,.89), "island.science": Vector3(.92,1.,1.14)
}
var _layers: Array[Node3D] = []
var _paints: Array[ShaderMaterial] = []
var _rng := RandomNumberGenerator.new()

func build(parent: Node3D, shell: Dictionary, islands: Dictionary) -> void:
	name = "RiverMeadows"
	parent.add_child(self)
	# The baker also builds the world, including on a clean checkout without a field.
	if not FileAccess.file_exists(FIELD): return
	var data = JSON.parse_string(FileAccess.get_file_as_string(FIELD))
	if not data is Dictionary or data.get("shell") != shell.get("shellId"): return
	if data.get("patch") != PATCH or not data.get("fields") is Dictionary: return
	add_to_group(GROUP)
	_rng.seed = 511879
	var models := [_patch(false),_patch(true)]
	for tag in ["TurfAndFlowers","TallGrass"]:
		var layer := Node3D.new()
		layer.name = tag
		add_child(layer)
		_layers.append(layer)
	for island: Dictionary in shell.islands:
		var id: String = island.islandId
		if not islands.has(id) or not data.fields.has(id) or not TERRAIN.has(island.kind): continue
		var terrain := islands[id].root.get_node_or_null(TERRAIN[island.kind]) as MeshInstance3D
		if terrain == null: continue
		var field: Dictionary = data.fields[id]
		var dim := Vector2i(field.size[0],field.size[1])
		var lower := Vector2(field.lo[0],field.lo[1])
		var bytes := Marshalls.base64_to_raw(field.bytes).decompress(dim.x*dim.y*4,FileAccess.COMPRESSION_DEFLATE)
		if bytes.size() != dim.x*dim.y*4:
			push_warning("Skipping damaged meadow data for " + id)
			continue
		var heightmap := Image.create_from_data(dim.x,dim.y,false,Image.FORMAT_RGBA8,bytes)
		var texture := ImageTexture.create_from_image(heightmap)
		var bounds := Vector4(lower.x-.25,lower.y-.25,2./dim.x,2./dim.y)
		# The surface keeps the same patches of light and deep grass as blades fade.
		var ground := terrain.material_override as ShaderMaterial
		if ground:
			ground.set_shader_parameter("meadow_soil",texture)
			ground.set_shader_parameter("meadow_bounds",bounds)
		var paint := ShaderMaterial.new()
		paint.shader = GRASS
		paint.set_shader_parameter("soil", texture)
		paint.set_shader_parameter("bounds", bounds)
		paint.set_shader_parameter("grass_tint",GRASS_TONE.get(id,Vector3.ONE))
		paint.set_shader_parameter("lush",id == "island.nature")
		_paints.append(paint)
		for tile: Array in field.tiles:
			var center := lower + Vector2(tile[0], tile[1])*PATCH + Vector2.ONE*HALF
			var angle := _rng.randi_range(0,3)*PI*.5
			for i in 2:
				var patch := MeshInstance3D.new()
				patch.mesh = models[i]
				patch.material_override = paint
				patch.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
				patch.position = Vector3(center.x, islands[id].top_y, center.y)
				patch.rotation.y = angle
				patch.custom_aabb = AABB(Vector3(-HALF-.7,tile[2]-.36,-HALF-.7),
					Vector3(PATCH+1.4,tile[3]-tile[2]+1.65,PATCH+1.4))
				_layers[i].add_child(patch)
	set_detail(0)

func set_detail(quality: int) -> void:
	var reach: Vector2 = RANGES[quality]
	for paint in _paints:
		paint.set_shader_parameter("reach",reach)
	for i in _layers.size():
		for tile: MeshInstance3D in _layers[i].get_children():
			tile.visibility_range_end = reach[i]+MARGIN

# UV holds the root in patch coordinates. UV2 carries the growth habit and hue.
# All vertices of a stem use one height sample, even where the ground falls away.
func _patch(tall: bool) -> ArrayMesh:
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	var cuts := 20 if tall else 47
	for z in cuts:
		for x in cuts:
			var p := (Vector2(x+_rng.randf(), z+_rng.randf())/cuts - Vector2(.5,.5))*PATCH
			var h := _rng.randf_range(.31,.56) if tall else _rng.randf_range(.185,.35)
			var heading := _rng.randf()*TAU
			st.set_uv(p)
			for b in (5 if tall else 4):
				var angle := heading + b*2.39996
				var along := Vector3(cos(angle),0,sin(angle))
				var side := Vector3(-along.z,0,along.x)
				var height := h*_rng.randf_range(.64,1.14)
				var width := _rng.randf_range(.028,.057) * (1.14 if tall else 1.)
				var root := Vector3(p.x,-.055,p.y) + along*_rng.randf_range(.015,.10)
				var arch := along*height*_rng.randf_range(.18,.81)
				var tip := root+arch+Vector3.UP*(height+.055)
				st.set_uv2(Vector2(1. if tall else 0.,_rng.randf()))
				st.set_normal((Vector3.UP+along*.31).normalized())
				if tall and b == 0:
					var mid := root.lerp(tip,.57) - arch*.24 + Vector3.UP*height*.1
					_leaf(st,root,mid,tip,side*width)
				else:
					st.add_vertex(root-side*width)
					st.add_vertex(root+side*width)
					st.add_vertex(tip)
	# Tiny flower heads are only a few pixels past the near range. Keep them
	# with the turf so the more distant tiles only need the tall silhouettes.
	if not tall:
		for group in 54:
			var center := Vector2(_rng.randf_range(-7.5,7.5),_rng.randf_range(-7.5,7.5))
			var hue := _rng.randf()
			for j in _rng.randi_range(2,4):
				var p := center + Vector2.from_angle(j*2.4+hue*TAU)*_rng.randf_range(.1,.48)
				_bloom(st,p,hue)
	st.index()
	return st.commit()

func _leaf(st: SurfaceTool,base: Vector3,mid: Vector3,tip: Vector3,width: Vector3) -> void:
	for point in [base-width*.45,base+width*.45,mid+width,
			base-width*.45,mid+width,mid-width,mid-width,mid+width,tip]:
		st.add_vertex(point)

func _bloom(st: SurfaceTool,p: Vector2,hue: float) -> void:
	var angle := _rng.randf()*TAU
	var out := Vector3(cos(angle),0,sin(angle))
	var side := out.cross(Vector3.UP)
	var base := Vector3(p.x,-.055,p.y)
	var top := base+Vector3.UP*_rng.randf_range(.48,.73)+out*_rng.randf_range(.08,.19)
	st.set_uv(p)
	st.set_uv2(Vector2(2.,hue))
	st.set_normal(Vector3.UP)
	_leaf(st,base,base.lerp(top,.73)-out*.03,top,side*.019)
	_leaf(st,base+Vector3.UP*.14,base+Vector3.UP*.26+side*.11,base+Vector3.UP*.32+side*.23,out*.05)
	var radius := _rng.randf_range(.078,.121)
	var tilt := (out+Vector3.UP*_rng.randf_range(-.54,.54)).normalized()
	st.set_uv2(Vector2(3.,hue))
	for i in 5:
		var a := TAU*i/5.
		var along := (side*cos(a)+tilt*sin(a))*radius
		var crosswise := (tilt*cos(a)-side*sin(a))*radius*.335
		var rim := top+along*.64+Vector3.UP*.032
		for point in [top,rim-crosswise,rim+crosswise,rim+crosswise,rim-crosswise,top+along+Vector3.UP*.036]:
			st.add_vertex(point)
	st.set_uv2(Vector2(4.,hue))
	for i in 5:
		var a := TAU*i/5.
		var b := a+TAU/5.
		st.add_vertex(top+Vector3.UP*.041)
		st.add_vertex(top+(side*cos(a)+tilt*sin(a))*radius*.36+Vector3.UP*.016)
		st.add_vertex(top+(side*cos(b)+tilt*sin(b))*radius*.36+Vector3.UP*.016)
