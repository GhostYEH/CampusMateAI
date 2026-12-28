extends Node
## WorldAdapter — RuntimeWorldBundle 唯一读取/索引入口（引擎无关合同层）。
## 选择顺序：?world=/--world= 指定世界 → worlds.json 索引 → 模板 bundle 目录 → 每世界 bundle 副本；
## 加载失败回退 res://data/bundle.json（rank-basin 默认），再缺失才回退 legacy world-spec.json。
## 不保留固定实体计数基线；坐标/资产/任务全部来自 bundle 快照。

const BUNDLE_PATH := "res://data/bundle.json"
const SPEC_PATH := "res://data/world-spec.json"
const MANIFEST_PATH := "res://data/asset-manifest.json"
const CATALOG_PATH := "res://data/asset-manifest.json"
const WORLD_INDEX_PATH := "res://data/worlds.json"
const TEMPLATE_BUNDLE_DIR := "res://data/templates/bundles/"

var bundle: Dictionary = {}
var spec: Dictionary = {}
var manifest: Dictionary = {}
var validation: Dictionary = {}
var load_error := ""

var selected_world_id := ""
var selected_bundle_path := ""
var _virtual_quests: Dictionary = {}

var _regions: Dictionary = {}
var _buildings: Dictionary = {}
var _interiors: Dictionary = {}
var _npcs: Dictionary = {}
var _quests: Dictionary = {}
var _activities: Dictionary = {}
var _interactables: Dictionary = {}
var _portals: Dictionary = {}
var _paths: Dictionary = {}
var _landmarks: Dictionary = {}
var _dialogues: Dictionary = {}
var _assets: Dictionary = {}
var _catalog: Dictionary = {}

# All existing font consumers share one cached face. Keep a strong reference
# while the native, full-font path is redirected for this Web session.
var _web_typeface: FontFile

func _install_web_typeface() -> void:
    _web_typeface = load("res://assets/fonts/HeWangUI.ttf") as FontFile
    var faces: Array[Font] = []
    var browser := JavaScriptBridge.get_interface("window")
    if browser.learningWorldFonts != null:
        var shards: Variant = browser.learningWorldFonts
        for i in int(shards.length):
            var face := FontFile.new()
            face.data = JavaScriptBridge.js_buffer_to_packed_byte_array(shards[i])
            if face.get_supported_chars().is_empty():
                push_warning("无法载入课程扩展字形")
                continue
            faces.append(face)
        browser.learningWorldFonts = null
    _web_typeface.fallbacks = faces
    _web_typeface.take_over_path("res://assets/fonts/LXGWWenKai-Regular.ttf")
    print("[WebFont] base=HeWangUI extra=%d" % faces.size())

func _ready() -> void:
    if OS.has_feature("web"):
        _install_web_typeface()
    _load_catalog()
    selected_world_id = _resolve_query_world()
    if OS.has_feature("web") and selected_world_id != "":
        var payload: Variant = JavaScriptBridge.eval("JSON.stringify(window.learningWorldBundle || null)")
        if typeof(payload) == TYPE_STRING:
            var incoming: Variant = JSON.parse_string(payload)
            if incoming is Dictionary and load_bundle(incoming, "published", selected_world_id):
                return
        get_tree().quit(1)
        return
    reload()

## 按 worldId 选择 bundle 路径并加载；失败时回退默认 bundle。
func select_world(world_id: String) -> void:
    selected_world_id = str(world_id)
    reload()

## 从给定 res:// 路径加载 bundle；成功返回 true。
func load_bundle_from_path(path: String) -> bool:
    load_error = ""
    var parsed := _read_json(path)
    if parsed.is_empty():
        push_error("[WorldAdapter] bundle 加载失败: %s" % path)
        return false
    return load_bundle(parsed, path, selected_world_id)

func load_bundle(parsed: Dictionary, path: String, expected_id: String = "") -> bool:
    load_error = ""
    var spec_value: Dictionary = parsed.get("worldSpec", {})
    if spec_value.is_empty():
        load_error += "bundle 缺少 worldSpec 快照: %s\n" % path
        push_error("[WorldAdapter] " + load_error)
        return false
    if expected_id != "" and (str(parsed.get("worldId", "")) != expected_id or str(spec_value.get("worldId", "")) != expected_id):
        push_error("[WorldAdapter] bundle 世界标识不匹配: %s" % expected_id)
        return false
    bundle = parsed
    spec = spec_value
    manifest = parsed.get("assetManifest", {})
    selected_bundle_path = path
    _index_all()
    _validate()
    if load_error != "":
        push_error("[WorldAdapter] " + load_error)
        return false
    print("[WorldAdapter] bundle OK: %s | mode=%s | path=%s | %s" % [get_world_id(), get_runtime_mode(), path, str(validation.get("counts", {}))])
    return true

func reload() -> void:
    load_error = ""
    if selected_world_id != "":
        var target_path := _resolve_bundle_path(selected_world_id)
        if FileAccess.file_exists(target_path):
            if load_bundle_from_path(target_path):
                return
            push_error("[WorldAdapter] 选定世界加载失败，回退默认 bundle: %s" % target_path)
        else:
            push_error("[WorldAdapter] 未找到世界 bundle: %s（world=%s），回退默认 bundle" % [target_path, selected_world_id])
    # 回退默认 bundle（rank-basin 冻结发布件）。
    if FileAccess.file_exists(BUNDLE_PATH) and load_bundle(_read_json(BUNDLE_PATH), BUNDLE_PATH):
        return
    push_warning("[WorldAdapter] 未找到默认 bundle.json，回退 world-spec.json（legacy 兼容读取）")
    spec = _read_json(SPEC_PATH)
    manifest = _read_json(MANIFEST_PATH)
    bundle = _wrap_legacy_bundle(spec, manifest)
    selected_bundle_path = SPEC_PATH
    _index_all()
    _validate()

func _resolve_bundle_path(world_id: String) -> String:
    if world_id == "" or world_id == "world.rank-basin":
        return BUNDLE_PATH
    # 固定世界底座：独立 bundle，缺失时明确报错而不是静默回退旧地图。
    if world_id == "world.shell.hewang":
        return "res://data/bundle.world.shell.hewang.json"
    # 1) worlds.json 索引登记的每世界 bundle 副本。
    if FileAccess.file_exists(WORLD_INDEX_PATH):
        var index := _read_json(WORLD_INDEX_PATH)
        for world_value in index.get("worlds", []):
            if typeof(world_value) == TYPE_DICTIONARY and str(world_value.get("worldId", "")) == world_id:
                var rel := str(world_value.get("bundlePath", ""))
                if rel != "":
                    if rel.begins_with("res://"):
                        return rel
                    return "res://" + rel
    # 2) 模板 bundle 目录：world.template.<suffix> → bundles/<suffix>.bundle.json（兼容 tpl. 前缀）。
    if world_id.begins_with("world.template."):
        var suffix := world_id.trim_prefix("world.template.")
        var candidates := [TEMPLATE_BUNDLE_DIR + suffix + ".bundle.json"]
        if not suffix.begins_with("tpl."):
            candidates.append(TEMPLATE_BUNDLE_DIR + "tpl." + suffix + ".bundle.json")
        for candidate in candidates:
            if FileAccess.file_exists(candidate):
                return candidate
        return candidates[0]
    # 3) 每世界 bundle 副本 data/bundle.<worldId>.json。
    return "res://data/bundle.%s.json" % world_id

func _resolve_query_world() -> String:
    var query := _read_url_query()
    if query.has("world") and str(query["world"]) != "":
        return str(query["world"])
    return ""

func _read_url_query() -> Dictionary:
    var result: Dictionary = {}
    if OS.has_feature("web"):
        var raw: Variant = JavaScriptBridge.eval("(()=>{try{return location.search||''}catch(e){return ''}})()")
        if typeof(raw) == TYPE_STRING and raw != "":
            var parts: PackedStringArray = raw.trim_prefix("?").split("&")
            for part in parts:
                if part == "":
                    continue
                var kv: PackedStringArray = part.split("=")
                if kv.size() >= 2:
                    result[kv[0]] = kv[1].uri_decode()
        return result
    for arg in OS.get_cmdline_user_args():
        if arg.begins_with("--world="):
            result["world"] = arg.trim_prefix("--world=")
    return result

func _wrap_legacy_bundle(spec_value: Dictionary, manifest_value: Dictionary) -> Dictionary:
    var first_region := ""
    for region_value in spec_value.get("regions", []):
        if typeof(region_value) == TYPE_DICTIONARY:
            first_region = str(region_value.get("regionId", ""))
            break
    return {
        "bundleVersion": "runtime-world-bundle/1.0",
        "worldId": str(spec_value.get("worldId", "")),
        "worldSpec": spec_value,
        "assetManifest": manifest_value,
        "entryScene": {"sceneKey": first_region, "spawnId": "spawn.player.start"},
        "interiorSceneMap": {},
        "extensions": {"runtime": {"mode": "legacy"}}
    }

## 读取全库素材目录（138 项）。它独立于当前世界的小 manifest，供场景陈设按类别取用。
## 读取失败不污染 bundle 的 load_error；运行时仍可只依赖 bundle 资产。
func _load_catalog() -> void:
    if not FileAccess.file_exists(CATALOG_PATH):
        return
    var file := FileAccess.open(CATALOG_PATH, FileAccess.READ)
    if file == null:
        return
    var parsed: Variant = JSON.parse_string(file.get_as_text())
    if typeof(parsed) != TYPE_DICTIONARY:
        return
    for item in parsed.get("assets", []):
        if typeof(item) != TYPE_DICTIONARY:
            continue
        var asset_id := str(item.get("id", ""))
        if asset_id != "":
            _catalog[asset_id] = item

func _read_json(path: String) -> Dictionary:
    if not FileAccess.file_exists(path):
        load_error += "文件不存在: %s\n" % path
        return {}
    var file := FileAccess.open(path, FileAccess.READ)
    if file == null:
        load_error += "无法打开: %s\n" % path
        return {}
    var text := file.get_as_text()
    var parsed: Variant = JSON.parse_string(text)
    if typeof(parsed) != TYPE_DICTIONARY:
        load_error += "JSON 顶层不是 Dictionary: %s\n" % path
        return parsed if typeof(parsed) == TYPE_DICTIONARY else {}
    return parsed

func _index_all() -> void:
    _regions.clear()
    _buildings.clear()
    _interiors.clear()
    _npcs.clear()
    _quests.clear()
    _activities.clear()
    _interactables.clear()
    _portals.clear()
    _paths.clear()
    _landmarks.clear()
    _dialogues.clear()
    _assets.clear()
    _index_array(spec.get("regions", []), "regionId", _regions)
    _index_array(spec.get("buildings", []), "buildingId", _buildings)
    _index_array(spec.get("interiors", []), "interiorId", _interiors)
    _index_array(spec.get("npcs", []), "npcId", _npcs)
    _index_array(spec.get("quests", []), "questId", _quests)
    _index_array(spec.get("activities", []), "activityId", _activities)
    _index_array(spec.get("interactables", []), "interactableId", _interactables)
    _index_array(spec.get("portals", []), "portalId", _portals)
    _index_array(spec.get("paths", []), "pathId", _paths)
    _index_array(spec.get("landmarks", []), "landmarkId", _landmarks)
    _index_array(spec.get("dialogues", []), "dialogueId", _dialogues)
    _index_array(manifest.get("assets", []), "id", _assets)

func _index_array(array_value: Variant, key: String, target: Dictionary) -> void:
    if typeof(array_value) != TYPE_ARRAY:
        return
    for item in array_value:
        if typeof(item) != TYPE_DICTIONARY:
            continue
        var id := str(item.get(key, ""))
        if id != "":
            target[id] = item

func _validate() -> void:
    var errors: Array[String] = []
    var warnings: Array[String] = []
    var counts := {}
    var required_top := ["schemaVersion", "worldId", "title", "regions", "terrain", "paths", "buildings", "interiors", "npcs", "quests", "activities", "interactables", "spawnPoints", "portals", "assetReferences"]
    for key in required_top:
        if not spec.has(key):
            warnings.append("WorldSpec 缺可选字段: " + key)

    for key in ["regions", "buildings", "interiors", "npcs", "quests", "activities", "interactables", "portals", "paths", "landmarks", "assetReferences", "learningMappings", "dialogues"]:
        var value: Variant = spec.get(key, [])
        if typeof(value) != TYPE_ARRAY:
            errors.append("字段不是数组: " + key)
        else:
            counts[key] = value.size()

    _check_unique_ids(spec.get("regions", []), "regionId", errors)
    _check_unique_ids(spec.get("buildings", []), "buildingId", errors)
    _check_unique_ids(spec.get("interiors", []), "interiorId", errors)
    _check_unique_ids(spec.get("npcs", []), "npcId", errors)
    _check_unique_ids(spec.get("quests", []), "questId", errors)
    _check_unique_ids(spec.get("activities", []), "activityId", errors)
    _check_unique_ids(spec.get("interactables", []), "interactableId", errors)
    _check_unique_ids(spec.get("portals", []), "portalId", errors)

    # 资产引用必须能在运行时 Manifest 找到；本地 GLB 缺失只 warning，不阻断世界装配。
    for ref_value in spec.get("assetReferences", []):
        if typeof(ref_value) != TYPE_DICTIONARY:
            continue
        var asset_id := str(ref_value.get("assetId", ""))
        if not _assets.has(asset_id):
            warnings.append("assetReference 不在 Manifest: " + asset_id)
            continue
        var path := get_asset_path(asset_id)
        if not ResourceLoader.exists(path):
            warnings.append("GLB 尚未导入或文件缺失: %s -> %s" % [asset_id, path])

    for mapping_value in spec.get("learningMappings", []):
        if typeof(mapping_value) != TYPE_DICTIONARY:
            continue
        var mapping: Dictionary = mapping_value
        var region_id := str(mapping.get("worldRegionId", mapping.get("regionId", "")))
        if region_id != "" and not _regions.has(region_id) and not _interiors.has(region_id):
            warnings.append("learningMapping 指向未知区域: " + region_id)

    validation = {
        "ok": errors.is_empty(),
        "errors": errors,
        "warnings": warnings,
        "counts": counts,
        "worldId": get_world_id(),
        "specVersion": str(spec.get("worldVersion", "")),
        "schemaVersion": str(spec.get("schemaVersion", "")),
        "coordinateSystem": str(spec.get("coordinateSystem", {}).get("engine", ""))
    }

func _check_unique_ids(array_value: Variant, key: String, errors: Array[String]) -> void:
    if typeof(array_value) != TYPE_ARRAY:
        return
    var seen: Dictionary = {}
    for item in array_value:
        if typeof(item) != TYPE_DICTIONARY:
            continue
        var id := str(item.get(key, ""))
        if id == "":
            errors.append("%s 有空 ID" % key)
        elif seen.has(id):
            errors.append("%s ID 重复: %s" % [key, id])
        else:
            seen[id] = true

# —— bundle / 模式 / 入口 ——

func get_bundle() -> Dictionary:
    return bundle

func get_runtime_mode() -> String:
    var runtime: Dictionary = bundle.get("extensions", {}).get("runtime", {})
    var mode := str(runtime.get("mode", ""))
    if mode == "legacy" or mode == "generic" or mode == "shell":
        return mode
    return "legacy" if get_world_id() == "world.rank-basin" else "generic"

func is_legacy() -> bool:
    return get_runtime_mode() == "legacy"

func is_shell() -> bool:
    return get_runtime_mode() == "shell"

func get_entry_scene() -> Dictionary:
    return bundle.get("entryScene", {})

func get_interior_scene_key(interior_id: String) -> String:
    var map: Dictionary = bundle.get("interiorSceneMap", {})
    return str(map.get(interior_id, interior_id))

func get_move_speed() -> float:
    return float(spec.get("worldScale", {}).get("walkSpeed", 4.5))

func get_run_speed() -> float:
    return float(spec.get("worldScale", {}).get("runSpeed", 6.2))

func get_selected_world_id() -> String:
    return selected_world_id

func get_selected_bundle_path() -> String:
    return selected_bundle_path

# —— 既有 getter（保持兼容，不删改签名） ——

func get_world_id() -> String:
    return str(spec.get("worldId", ""))

func get_title() -> String:
    return str(spec.get("title", "秩域 · 主元盆地"))

func get_world_meta() -> Dictionary:
    return spec.get("meta", {})

func get_world_scale() -> Dictionary:
    return spec.get("worldScale", {})

func get_bounds() -> Dictionary:
    return get_world_scale().get("bounds", {})

func get_regions() -> Array:
    return spec.get("regions", [])

func get_region(id: String) -> Dictionary:
    return _regions.get(id, {})

func get_buildings() -> Array:
    return spec.get("buildings", [])

func get_building(id: String) -> Dictionary:
    return _buildings.get(id, {})

func get_interiors() -> Array:
    return spec.get("interiors", [])

func get_interior(id: String) -> Dictionary:
    return _interiors.get(id, {})

func get_npcs() -> Array:
    return spec.get("npcs", [])

func get_npc(id: String) -> Dictionary:
    return _npcs.get(id, {})

func get_quests() -> Array:
    var result: Array = []
    for quest_value in spec.get("quests", []):
        if typeof(quest_value) == TYPE_DICTIONARY and not _virtual_quests.has(str(quest_value.get("questId", ""))):
            result.append(quest_value)
    for qid in _virtual_quests:
        result.append(_virtual_quests[qid])
    return result

func get_quest(id: String) -> Dictionary:
    return _quests.get(id, _virtual_quests.get(id, {}))

## 教学课程包可以携带教学任务（同一 QuestRuntime / 同一 quest schema），运行时注册，不改写世界数据。
func register_virtual_quest(quest: Dictionary) -> void:
    var quest_id := str(quest.get("questId", ""))
    if quest_id == "":
        return
    _virtual_quests[quest_id] = quest
    _quests[quest_id] = quest

func unregister_virtual_quest(quest_id: String) -> void:
    _virtual_quests.erase(quest_id)

func get_activities() -> Array:
    return spec.get("activities", [])

func get_activity(id: String) -> Dictionary:
    return _activities.get(id, {})

func get_interactables() -> Array:
    return spec.get("interactables", [])

func get_interactable(id: String) -> Dictionary:
    return _interactables.get(id, {})

func get_portals() -> Array:
    return spec.get("portals", [])

func get_portal(id: String) -> Dictionary:
    return _portals.get(id, {})

func get_paths() -> Array:
    return spec.get("paths", [])

func get_world_path(id: String) -> Dictionary:
    return _paths.get(id, {})

func get_landmarks() -> Array:
    return spec.get("landmarks", [])

func get_landmark(id: String) -> Dictionary:
    return _landmarks.get(id, {})

func get_dialogues() -> Array:
    return spec.get("dialogues", [])

func get_dialogue(id: String) -> Dictionary:
    return _dialogues.get(id, {})

func get_spawn_points() -> Dictionary:
    return spec.get("spawnPoints", {})

func get_spawn(id: String) -> Dictionary:
    return get_spawn_points().get(id, {})

func get_npcs_in_scenes(scene_ids: Array) -> Array:
    var result: Array = []
    for npc_value in get_npcs():
        if typeof(npc_value) != TYPE_DICTIONARY:
            continue
        var npc: Dictionary = npc_value
        var location: Dictionary = npc.get("location", {}); var scene := str(location.get("scene", npc.get("sceneId", npc.get("regionId", ""))))
        if scene in scene_ids:
            result.append(npc)
    return result

func get_interactables_in_scenes(scene_ids: Array) -> Array:
    var result: Array = []
    for item_value in get_interactables():
        if typeof(item_value) != TYPE_DICTIONARY:
            continue
        var item: Dictionary = item_value
        var scene := str(item.get("location", {}).get("scene", ""))
        if scene in scene_ids:
            result.append(item)
    return result

func get_asset(id: String) -> Dictionary:
    var asset: Dictionary = _assets.get(id, {})
    if asset.is_empty():
        asset = _catalog.get(id, {})
    return asset

## 全库素材（138 项）；场景陈设按类别从这里取，不受当前世界 31 项小 manifest 限制。
func get_catalog_assets() -> Array:
    return _catalog.values()

func get_catalog_asset(id: String) -> Dictionary:
    return _catalog.get(id, {})

func get_asset_references() -> Array:
    return spec.get("assetReferences", [])

func get_asset_path(id: String) -> String:
    var asset := get_asset(id)
    var slug := str(asset.get("slug", id.replace(".", "-")))
    return "res://assets/models/%s.glb" % slug

func get_asset_size(id: String) -> Vector3:
    var size_value: Variant = get_asset(id).get("dimensions", {}).get("size", [1, 1, 1])
    if typeof(size_value) == TYPE_ARRAY and size_value.size() >= 3:
        return Vector3(float(size_value[0]), float(size_value[1]), float(size_value[2]))
    return Vector3.ONE

func get_asset_runtime_yaw(id: String) -> float:
    return float(get_asset(id).get("runtime", {}).get("yawDeg", 0.0))

## 按 slotId / slotKey / consoleInteractableId 查找知识槽（模板 slot-probe 判定使用）。
func get_knowledge_slot(match_key: String) -> Dictionary:
    if match_key == "":
        return {}
    var slots: Array = spec.get("extensions", {}).get("knowledgeSlots", [])
    for slot_value in slots:
        if typeof(slot_value) != TYPE_DICTIONARY:
            continue
        var slot: Dictionary = slot_value
        if str(slot.get("slotId", "")) == match_key or str(slot.get("key", "")) == match_key or str(slot.get("consoleInteractableId", "")) == match_key:
            return slot
    return {}

func vec3(value: Variant, fallback: Vector3 = Vector3.ZERO) -> Vector3:
    if typeof(value) == TYPE_ARRAY and value.size() >= 3:
        return Vector3(float(value[0]), float(value[1]), float(value[2]))
    if typeof(value) == TYPE_DICTIONARY:
        return Vector3(float(value.get("x", fallback.x)), float(value.get("y", fallback.y)), float(value.get("z", fallback.z)))
    return fallback

func vec2_xz(value: Variant, fallback: Vector2 = Vector2.ZERO) -> Vector2:
    if typeof(value) == TYPE_ARRAY and value.size() >= 2:
        return Vector2(float(value[0]), float(value[1]))
    return fallback

func bounds_rect(bounds: Dictionary) -> Rect2:
    var x: Variant = bounds.get("x", [0.0, 0.0])
    var z: Variant = bounds.get("z", [0.0, 0.0])
    if typeof(x) != TYPE_ARRAY or typeof(z) != TYPE_ARRAY or x.size() < 2 or z.size() < 2:
        return Rect2()
    return Rect2(Vector2(float(x[0]), float(z[0])), Vector2(float(x[1]) - float(x[0]), float(z[1]) - float(z[0])))

func bounds_center(bounds: Dictionary) -> Vector3:
    var rect := bounds_rect(bounds)
    var y: Variant = bounds.get("y", [0.0, 0.0])
    var y0 := 0.0
    if typeof(y) == TYPE_ARRAY and y.size() >= 1:
        y0 = float(y[0])
    return Vector3(rect.position.x + rect.size.x * 0.5, y0, rect.position.y + rect.size.y * 0.5)

func get_region_scene_ids() -> Array:
    var ids: Array = []
    for region_value in get_regions():
        if typeof(region_value) == TYPE_DICTIONARY:
            ids.append(str(region_value.get("regionId", "")))
    return ids
