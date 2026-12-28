class_name LessonLibrary
extends RefCounted
## LessonLibrary — 课程包发现与加载。
## 数据来源（按优先级）：worldSpec.extensions.teaching.lessons 内嵌 → res://data/lessons/*.json。
## 运行时只按 worldId / npcId 查询，不在脚本里写死任何课程内容。

static var _cache: Dictionary = {}
static var _loaded := false
static var _errors: Array = []

static func reload() -> void:
    _cache.clear()
    _errors.clear()
    _loaded = false
    _load()

static func all() -> Array:
    if not _loaded:
        _load()
    var items: Array = _cache.values()
    items.sort_custom(func(a, b): return str(a.lesson_id) < str(b.lesson_id))
    return items

static func load_errors() -> Array:
    if not _loaded:
        _load()
    return _errors.duplicate()

static func for_world(world_id: String) -> Array:
    var result: Array = []
    for lesson in all():
        if str(lesson.world_id) == world_id:
            result.append(lesson)
    return result

static func by_id(lesson_id: String) -> LessonSpec:
    if not _loaded:
        _load()
    return _cache.get(lesson_id, null)

static func for_npc(world_id: String, npc_id: String) -> LessonSpec:
    var candidates: Array = []
    for lesson in for_world(world_id):
        if str(lesson.npc_id) == npc_id:
            candidates.append(lesson)
    if candidates.is_empty():
        return null
    # 优先返回未完成的课程，保证「继续上课」的连续性。
    for lesson in candidates:
        var progress: Dictionary = GameState.get_lesson_progress(lesson.lesson_id)
        if not bool(progress.get("completed", false)):
            return lesson
    return candidates[0]

static func _load() -> void:
    _loaded = true
    var embedded: Array = WorldAdapter.spec.get("extensions", {}).get("teaching", {}).get("lessons", [])
    for value in embedded:
        if typeof(value) == TYPE_DICTIONARY:
            _register(value, "worldSpec.extensions.teaching.lessons")
    var dir_path := TeachingContract.LESSON_DIR
    var files: PackedStringArray = DirAccess.get_files_at(dir_path)
    for file_name in files:
        if not str(file_name).ends_with(".json"):
            continue
        var path := dir_path + str(file_name)
        var parsed := _read_json(path)
        if parsed.is_empty():
            _errors.append("无法解析课程包: " + path)
            continue
        _register(parsed, path)
    if _cache.is_empty():
        push_warning("[LessonLibrary] 未发现任何课程包（%s）" % dir_path)
    else:
        print("[LessonLibrary] loaded=%d dir=%s" % [_cache.size(), dir_path])

static func _register(value: Dictionary, source: String) -> void:
    var errors := TeachingContract.validate_lesson(value)
    if not errors.is_empty():
        _errors.append("%s: %s" % [source, ", ".join(errors)])
        push_warning("[LessonLibrary] 课程包校验失败 %s: %s" % [source, str(errors)])
        return
    var spec := LessonSpec.from_data(value)
    if _cache.has(spec.lesson_id):
        push_warning("[LessonLibrary] 课程包重复，后加载覆盖: " + spec.lesson_id)
    _cache[spec.lesson_id] = spec

static func _read_json(path: String) -> Dictionary:
    if not FileAccess.file_exists(path):
        return {}
    var file := FileAccess.open(path, FileAccess.READ)
    if file == null:
        return {}
    var text := file.get_as_text()
    file.close()
    var parsed: Variant = JSON.parse_string(text)
    return parsed if typeof(parsed) == TYPE_DICTIONARY else {}
