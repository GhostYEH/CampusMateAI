extends Node
## SaveClient — 存档与恢复（autoload）。
## 远端：PUT /api/saves/<saveId>，404 回落 POST /api/saves；失败降级 localStorage / user://。
## 本地与远端都保存权威 WorldState；apply_snapshot 兼容新 WorldState 与旧局部快照形状。

signal restore_completed

const SAVE_API := "http://127.0.0.1:8787/api/saves"
const LOCAL_SAVE_DIR := "user://saves/"
const SAVE_THROTTLE_SECONDS := 5.0

var world_id := ""
var _save_id := ""
var _restored: Dictionary = {}
var _dirty := false
var _last_save_at := 0.0
var restore_finished := false

func _ready() -> void:
	world_id = WorldAdapter.get_world_id()
	_save_id = "save-" + world_id
	if OS.has_feature("web") and WorldAdapter.is_shell():
		# A guest profile belongs to one browser. No automatically shared class save.
		var guest: Variant = _js_eval("""(() => {
			const key = 'river-guest-v1';
			try {
				let id = localStorage.getItem(key);
				if (!/^[a-f0-9]{24}$/.test(id || '')) {
					id = [...crypto.getRandomValues(new Uint8Array(12))].map(b=>b.toString(16).padStart(2,'0')).join('');
					localStorage.setItem(key,id);
				}
				return id;
			} catch(e) { return ''; }
		})()""")
		if guest is String and guest.length()==24:
			_save_id += "-" + guest
		else:
			_save_id = ""
			push_warning("[SaveClient] private browser storage unavailable")
	_restore()
	print("[SaveClient] ready world=%s throttle=%ss" % [world_id, SAVE_THROTTLE_SECONDS])

func mark_dirty() -> void:
	_dirty = true

func request_save() -> void:
	_dirty = true
	_flush_if_due(true)

func _process(_delta: float) -> void:
	_flush_if_due(false)

func _flush_if_due(force: bool) -> void:
	if not restore_finished or not _dirty:
		return
	var now := Time.get_unix_time_from_system()
	if force or now - _last_save_at >= SAVE_THROTTLE_SECONDS:
		_dirty = false
		_last_save_at = now
		save_state()

func capture_snapshot() -> Dictionary:
	return GameState.capture_snapshot(world_id, _save_id)

func save_state() -> void:
	var snapshot := capture_snapshot()
	var state := _to_world_state(snapshot)
	_restored = state
	_persist_local(state)
	_push_remote(state)
	var quest_count: int = GameState.quest_state.size()
	var activity_count: int = GameState.activities.size()
	print("[SaveClient] saved world=%s quests=%d activities=%d" % [world_id, quest_count, activity_count])

# ---------- WorldState 补全 ----------

func _to_world_state(partial: Dictionary) -> Dictionary:
	var bundle := WorldAdapter.get_bundle()
	var spec: Dictionary = WorldAdapter.spec
	var world_version := str(spec.get("worldVersion", "1.0.0"))
	if world_version == "":
		world_version = "1.0.0"
	var world_rev := 0
	var rev_raw = bundle.get("worldRevision", null)
	if typeof(rev_raw) == TYPE_INT or typeof(rev_raw) == TYPE_FLOAT:
		world_rev = int(rev_raw)
	else:
		var spec_rev = spec.get("revision", null)
		if typeof(spec_rev) == TYPE_INT:
			world_rev = int(spec_rev)

	var now := _iso_now()
	var created := str(_restored.get("createdAt", ""))
	if created == "":
		created = now

	var quests_out: Dictionary = {}
	var quests_in: Dictionary = partial.get("quests", {})
	for qid in quests_in:
		var q: Dictionary = quests_in[qid]
		var objectives: Dictionary = q.get("objectives", {})
		var objective_states: Dictionary = {}
		for oid in objectives:
			var done := bool(objectives[oid])
			objective_states[oid] = {"status": "completed" if done else "learning"}
		quests_out[qid] = {
			"status": str(q.get("status", "available")),
			"objectiveStates": objective_states,
		}

	var activities_out: Dictionary = {}
	var activities_in: Dictionary = partial.get("activities", {})
	for aid in activities_in:
		var a: Dictionary = activities_in[aid]
		var status := str(a.get("status", "available"))
		if bool(a.get("completed", false)):
			status = "completed"
		var evidence_ids: Array = []
		var activity_evidence: Dictionary = a.get("evidence", {})
		var evidence_id := str(activity_evidence.get("evidenceId", ""))
		if evidence_id != "":
			evidence_ids.append(evidence_id)
		activities_out[aid] = {
			"status": status,
			"attempts": int(a.get("attempts", 0)),
			"evidenceIds": evidence_ids,
		}
	var learning_in: Dictionary = partial.get("learning", {})

	var evidence_out: Dictionary = {}
	var evidence_in: Dictionary = partial.get("evidence", {})
	for eid in evidence_in:
		evidence_out[eid] = {"collected": true, "payload": evidence_in[eid]}

	var player_in: Dictionary = partial.get("player", {})
	var scene := str(player_in.get("scene", ""))
	if scene == "":
		scene = str(WorldAdapter.get_entry_scene().get("sceneKey", ""))
	var player_out := {
		"scene": scene,
		"position": player_in.get("position", [0, 0, 0]),
		"inventory": partial.get("inventory", []),
	}
	if player_in.has("facing"):
		player_out["facing"] = player_in["facing"]

	return {
		"schemaVersion": "world-state/1.0",
		"worldId": world_id,
		"worldVersion": world_version,
		"worldRevision": world_rev,
		"stateVersion": "1.0.0",
		"saveId": _save_id,
		"createdAt": created,
		"updatedAt": now,
		"player": player_out,
		"quests": quests_out,
		"regions": {},
		"activities": activities_out,
		"assessments": {},
		"evidence": evidence_out,
		"flags": partial.get("flags", {}),
		"learning": {
			"objectives": [],
			"knowledgePoints": learning_in.get("knowledgePoints", {}),
			"summary": {"lessons": learning_in.get("lessons", {})},
		},
		"appliedPatches": [],
	}

func _iso_now() -> String:
	return Time.get_datetime_string_from_system(true)+"Z"

# ---------- 本地 ----------

func _persist_local(state: Dictionary) -> void:
	var body := JSON.stringify(state)
	if OS.has_feature("web"):
		_js_eval(_local_storage_js(body))
	else:
		DirAccess.make_dir_recursive_absolute(LOCAL_SAVE_DIR)
		var file := FileAccess.open(LOCAL_SAVE_DIR + _save_id + ".json", FileAccess.WRITE)
		if file:
			file.store_string(body)
			file.close()

func _local_storage_js(body: String) -> String:
	return "(function(){try{localStorage.setItem(%s, %s);}catch(e){}})()" % [
		JSON.stringify("godot-save-" + world_id), JSON.stringify(body)
	]

func _read_local() -> Dictionary:
	var body := ""
	if OS.has_feature("web"):
		var stored: Variant = _js_eval(_local_read_js())
		if typeof(stored) == TYPE_STRING:
			body = stored
	else:
		var path := LOCAL_SAVE_DIR + _save_id + ".json"
		if FileAccess.file_exists(path):
			var file := FileAccess.open(path, FileAccess.READ)
			if file:
				body = file.get_as_text()
				file.close()
	if body == "" or body == "[object Object]":
		return {}
	var parsed: Variant = JSON.parse_string(body)
	return parsed if typeof(parsed) == TYPE_DICTIONARY else {}

func _local_read_js() -> String:
	return "(function(){try{return localStorage.getItem(%s)||'';}catch(e){return '';}})()" % [
		JSON.stringify("godot-save-" + world_id)
	]

# ---------- 远端 ----------

func _push_remote(state: Dictionary) -> void:
	if not OS.has_feature("web") or _save_id == "":
		return
	var body := JSON.stringify(state)
	var api := _save_api()
	var put_url := "%s/%s?worldId=%s" % [api, _save_id.uri_encode(), world_id.uri_encode()]
	var js := """(() => {
		const body = %s;
		const push = async () => {
			const headers = {'Content-Type': 'application/json'};
			const put = () => fetch(%s, {method:'PUT', headers, body});
			let response = await put();
			if (response.status === 404) {
				response = await fetch(%s, {method:'POST', headers, body});
				if (response.status === 409) response = await put();
			}
			if (!response.ok) console.warn('[SaveClient] remote save HTTP ' + response.status);
		};
		window.learningWorldSaveQueue = (window.learningWorldSaveQueue || Promise.resolve()).then(push)
			.catch(() => console.warn('[SaveClient] remote save unavailable'));
	})()""" % [JSON.stringify(body), JSON.stringify(put_url), JSON.stringify(api)]
	_js_eval(js)

func _save_api() -> String:
	var origin: Variant = _js_eval("window.learningWorldApiOrigin || ''")
	if typeof(origin) == TYPE_STRING and origin != "":
		return str(origin) + "/api/saves"
	return SAVE_API

func _pull_remote() -> Dictionary:
	if not OS.has_feature("web") or _save_id == "":
		return {}
	_js_eval("window.__godotSaveRestore = undefined;")
	var pull_url := "%s/%s?worldId=%s" % [_save_api(), _save_id.uri_encode(), world_id.uri_encode()]
	var js := "(function(){fetch(%s).then(function(r){if(!r.ok){window.__godotSaveRestore='null';return;}return r.json();}).then(function(j){window.__godotSaveRestore=JSON.stringify(j&&j.state?j.state:null);}).catch(function(){window.__godotSaveRestore='null';});})()" % [
		JSON.stringify(pull_url)
	]
	_js_eval(js)
	# Initial scene assembly is synchronous on Web. Start the timeout only
	# after yielding the main thread, so a cold shader load cannot discard
	# an already-completed remote save request.
	await get_tree().process_frame
	var budget := 4.
	while budget > 0.:
		var v: Variant = _js_eval("(function(){if(window.__godotSaveRestore===undefined){return 'pending';}return window.__godotSaveRestore;})()")
		if typeof(v) == TYPE_STRING:
			if v == "pending":
				await get_tree().process_frame
				budget -= clampf(get_process_delta_time(),.001,.1)
				continue
			if v == "null":
				return {}
			var parsed: Variant = JSON.parse_string(v)
			if typeof(parsed) == TYPE_DICTIONARY:
				return parsed
		return {}
	push_warning("[SaveClient] save request timed out, falling back to this browser")
	return {}
# ---------- 恢复 ----------

func _restore() -> void:
	var remote := await _pull_remote()
	var local := _read_local()
	var snapshot := remote
	if remote.get("worldId") != world_id or remote.get("saveId") != _save_id:
		snapshot = {}
	if local.get("worldId") == world_id and (snapshot.is_empty() or _newer(local,snapshot)):
		snapshot = local
	if snapshot.is_empty():
		print("[SaveClient] 无历史存档，使用新会话")
		restore_finished = true
		restore_completed.emit()
		return
	_restored = snapshot
	GameState.apply_snapshot(snapshot)
	print("[SaveClient] restored save world=%s save=%s" % [world_id, _save_id])
	restore_finished = true
	restore_completed.emit()

func _newer(local: Dictionary, remote: Dictionary) -> bool:
	var a := str(local.get("updatedAt",""))
	var b := str(remote.get("updatedAt",""))
	if a=="" or b=="" or not OS.has_feature("web"): return false
	return bool(_js_eval("Date.parse(%s) > Date.parse(%s)" % [JSON.stringify(a),JSON.stringify(b)]))

func _notification(what: int) -> void:
	if what == NOTIFICATION_APPLICATION_FOCUS_OUT and restore_finished:
		_flush_if_due(true)

func _js_eval(script: String) -> Variant:
	return JavaScriptBridge.eval(script)
