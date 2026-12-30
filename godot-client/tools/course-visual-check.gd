extends SceneTree
## Run in an isolated profile with --headless --script res://tools/course-visual-check.gd.
## The geometry fixture exercises the wire format. Dialogue comes from an actual lesson.
const DRAWING := preload("res://scripts/teaching/CourseVisual.gd")
const VALID := {
    "title":"图形标注",
    "paths":[
        {"fill":"mint", "d":"M 10 20 L 20 30 Q 30 20 40 40 Z"},
        {"fill":"none", "d":"M 0 180 C 40.58 40 260 30.1 320 0"}
    ],
    "points":[
        {"x":0, "y":180, "label":"起点", "note":"曲线从这里开始。"},
        {"x":320, "y":0, "label":"终点", "note":"曲线在这里结束。"}
    ]
}
var _errors := 0
var _total := 0

func _initialize() -> void:
    _run.call_deferred()

func _check(ok: bool, label: String) -> void:
    _total += 1
    if not ok:
        _errors += 1
        push_error(label)

func _key(dialogue: Control, code: Key) -> void:
    var key := InputEventKey.new()
    key.keycode = code
    key.pressed = true
    dialogue._unhandled_input(key)

func _validate() -> void:
    var result := DRAWING.decode(VALID)
    _check(not result.is_empty() and result.texture.get_size() == Vector2(640, 360), "Expected a bounded raster")
    _check(result.get("points", []).size() == 2, "Accept edge coordinates")
    for d in ["M 0 0", "M 0 0 Z", "L 0 0", "M 0 0 L 320.01 180", "M 0 0 Q 0 0 0 181",
              "M 0 0 L -1 0", "M 0 0 L 2.123 0", "M 0 0 1 2", "M 0 0 H 1", "M 0 0 L 1 2\n",
              "M 0 0 L 1 2\"/>", "M 0 0 L 1 2 <script>", "M 0 0 " + "L 0 0 ".repeat(90)]:
        var bad := VALID.duplicate(true)
        bad.paths[0].d = d
        _check(DRAWING.decode(bad).is_empty(), "Invalid path accepted")
    for raw in [null, {}, VALID.merged({"title":"https://invalid"}, true),
                VALID.merged({"paths":[VALID.paths[0]]}, true), VALID.merged({"paths":"<svg/>"}, true)]:
        _check(DRAWING.decode(raw).is_empty(), "Invalid drawing accepted")
    var unsafe := VALID.duplicate(true)
    unsafe.paths[0].fill = "url(#paint)"
    _check(DRAWING.decode(unsafe).is_empty(), "Unknown paint accepted")
    var many := VALID.duplicate(true)
    while many.paths.size() < 37: many.paths.append(VALID.paths[1])
    _check(DRAWING.decode(many).is_empty(), "Path count exceeded")
    var extra := VALID.duplicate(true)
    extra.points.append(VALID.points[1])
    extra.points[0].note = "javascript:invalid"
    _check(DRAWING.decode(extra).points.size() == 1, "Unsafe and duplicate annotations must be dropped")

func _run() -> void:
    await process_frame
    _validate()
    var adapter = root.get_node("WorldAdapter")
    adapter.select_world("world.shell.hewang")
    var data: Dictionary = JSON.parse_string(FileAccess.get_file_as_string("res://data/lessons/lesson.shell.chemistry-bonds.json"))
    var lesson := LessonSpec.from_data(data)
    var runtime := LessonRuntime.new()
    runtime.setup(lesson)
    var studio := {"itinerary":[{"lessonId":lesson.lesson_id}]}
    adapter.spec.extensions.teaching = {"studio":studio, "lessons":[data]}
    var dialogue = load("res://scripts/teaching/WorldConversation.gd").new()
    root.add_child(dialogue)
    dialogue.open_for(lesson, runtime)
    await process_frame
    await process_frame
    var baseline: Rect2 = dialogue.get_rect()
    var width: float = dialogue._message.size.x
    var copy: String = dialogue._current_line
    var panel = dialogue._reading
    _check(not dialogue._illustrated and not dialogue._inspect.visible and not panel.visible, "No visual leaves no placeholder")
    _check(dialogue.get_theme_stylebox("panel") is StyleBoxEmpty, "Keep the scene visible behind the conversation")
    studio.visual = VALID
    dialogue.open_for(lesson, runtime)
    await process_frame
    await process_frame
    _check(dialogue._illustrated and dialogue._inspect.visible and not panel.visible, "Offer a drawing without covering the actors")
    _check(dialogue._replies.visible and not dialogue._back.visible, "Reply or enter inspection")
    dialogue._inspect.pressed.emit()
    for i in 4: await process_frame
    _check(panel.visible and panel._image.texture != null and dialogue._back.visible and not dialogue._replies.visible, "Show the figure independently of choices")
    _check(panel._image.get_global_rect().end.y <= dialogue._nameplate.get_global_rect().position.y, "Keep the illustration above the speaker")
    _check(panel._image.get_child_count() == 2 and panel._legend.get_child_count() == 2, "Each annotation has a text control")
    _check(not panel._frame.get_global_rect().intersects(dialogue._message.get_global_rect()), "Drawing and text stay separate")
    _check(dialogue._current_line == copy and dialogue._actions.get_child_count() >= 2, "Preserve original line and controls")
    var art: Rect2 = panel._image.get_global_rect()
    _key(dialogue,KEY_2)
    for i in 3: await process_frame
    _check(panel._note.visible and panel._note.text == VALID.points[1].note, "Open an annotation")
    _check(panel._image.get_global_rect() == art, "Keep tap positions fixed when a note appears")
    var serial: int = dialogue._utterance
    var initial: Texture2D = panel._image.texture
    panel._original.set_pressed_no_signal(true)
    panel._original.pressed.emit()
    _check(panel._image.texture != initial and panel._note.visible and panel._selected == 1, "Original colours preserve the selected anchor")
    _key(dialogue,KEY_LEFT)
    _check(panel._selected == 0 and panel._note.text == VALID.points[0].note, "Move between annotations with the arrows")
    _key(dialogue,KEY_ENTER)
    _key(dialogue,KEY_Q)
    _check(panel.visible and not dialogue._input_box.visible, "Do not pass keys to the conversation through the drawing")
    _check(dialogue._utterance == serial and dialogue._current_line == copy, "Reading a different anchor must not restart narration")
    _check(runtime.step_index == 0 and runtime.page_index == 0, "Inspecting a point cannot advance the lesson")
    _key(dialogue,KEY_ESCAPE)
    _check(dialogue.visible and not panel.visible and dialogue._replies.visible and dialogue._current_line == copy, "Dismiss only the drawing")
    _key(dialogue,KEY_Q)
    _check(not panel._frame.visible and dialogue._input_box.visible, "Question input keeps its original layout")
    dialogue._restore_turn()
    _check(panel._frame.visible and not panel._note.visible, "Restore the opening without stale text")
    _check(not panel._original.button_pressed, "Restore the correct palette after a question")
    runtime.advance()
    dialogue.show_step(runtime.step_index, runtime.current_step())
    _check(dialogue._auto_line and dialogue._inspect.visible and not panel.visible, "First concept page offers the illustration")
    _key(dialogue,KEY_V)
    _check(panel.visible and not dialogue._auto_line, "Opening the drawing holds narration before a note is selected")
    panel._legend.get_child(0).pressed.emit()
    _check(not dialogue._auto_line and panel._image.get_child(0).button_pressed, "Reading a note holds auto-advance")
    dialogue._back.pressed.emit()
    _check(not panel.visible and not dialogue._auto_line, "Closing a drawing must not deliver a queued page turn")
    runtime.advance_page()
    dialogue.show_step(runtime.step_index, runtime.current_step())
    _check(not panel._frame.visible and panel._image.texture == null and dialogue._auto_line, "Later pages release the illustration and resume automatic narration")
    runtime.setup(lesson)
    runtime.go_to_kind("introduction")
    studio.visual = {"title":"<svg/>"}
    dialogue.open_for(lesson, runtime)
    await process_frame
    await process_frame
    _check(dialogue.get_rect() == baseline and dialogue._message.size.x == width, "Invalid visual restores original layout")
    studio.visual = VALID
    studio.itinerary[0].lessonId = "another"
    dialogue.open_for(lesson, runtime)
    _check(not panel._frame.visible, "Other mentors do not repeat the course illustration")
    var lower := VALID.duplicate(true)
    lower.paths = [{"fill":"sky","d":"M 0 0 L 320 0 L 320 164 L 0 164 Z"},{"fill":"none","d":"M 14 150 L 146 84 L 256 136"}]
    lower.points[0].x = 60
    lower.points[0].y = 101
    lower.points[1].x = 235
    lower.points[1].y = 97
    _check(panel.display(lower) and panel._names.size() == 2 and panel._pins[0].y < 84, "Put short names in a clear margin")
    lower.points[0].x = 0
    _check(panel.display(lower) and panel._names.is_empty(), "Edge anchors retain small pins")
    var chosen := []
    dialogue.open_encounter("","向导","从哪里开始？",[
        {"text":"去看看","callback":func(): chosen.append("go")},
        {"text":"等一等","callback":func(): chosen.append("stay")}
    ])
    await process_frame
    _check(not dialogue._inspect.visible and not panel.visible, "An ambient encounter never inherits a drawing")
    _key(dialogue,KEY_DOWN)
    _key(dialogue,KEY_UP)
    _key(dialogue,KEY_ENTER)
    _check(chosen == ["stay"], "Run the selected quest callback exactly once")
    dialogue.close_panel()
    dialogue.queue_free()
    await process_frame
    print("[CourseVisual] %d/%d passed" % [_total - _errors, _total])
    quit(0 if _errors == 0 else 1)
