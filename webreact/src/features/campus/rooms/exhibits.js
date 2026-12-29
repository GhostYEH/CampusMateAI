import { binding, brass, gold, group, ink, ivory, oak, painting, tau, teal, walnut, wood } from "./roomKit.js";

// Each station is built around its own origin, facing positive Z. Small
// furnishings can therefore be reused on either side of the walking area.
export function exhibits(kit, furniture, room) {
  const { box, post, ball, ring, rod, animate, random } = kit;
  const { lamp, bench, book, pile, clock, shelf, plant, messageBoard, gear } = furniture;
  const { cloth } = room;
  const sideColors = ["#ce4e38", "#ebb04b", teal];

  function desk(p) {
    bench(p, 0, 0, 1.89);
    lamp(p, -.58, .96, -.06);
    pile(p, .254, .96, -.161);
    book(p, .19, .96, .243, cloth, -.23);
  }
  function notes(p) {
    messageBoard(p, 0, 1.83, -.1, .745);
    box(p, walnut, 0, .107, 0, 1.98, .17, .62);
    plant(p, .473, .186, .117, .666, true);
    pile(p, -.41, .186, .135);
  }
  function timepiece(p) {
    box(p, walnut, 0, 1.39, -.37, 1.06, 2.7, .38);
    box(p, wood, 0, .897, -.136, .74, 1.26, .126);
    for (const side of [-1, 1]) post(p, brass, side * .51, 1.28, -.075, .06, 2.43);
    for (const y of [.11, .28, 2.73]) box(p, oak, 0, y, -.15, 1.5, .14, .8);
    clock(p, 0, 2.14, .063, .725, true);
    ball(p, gold, 0, 3.06, -.192, .15, .23, .15, "gem");
  }
  function shelves(p) {
    shelf(p, 0, -.04, 1.9, 4);
    plant(p, -.533, 2.72, -.045, .84, true);
    pile(p, .314, 2.724, 0);
  }
  function chart(p, central = false) {
    const board = group(p, 0, central ? 2.8 : 1.89, -.524);
    board.scale.setScalar(central ? 1 : .56);
    box(board, oak, 0, 0, 0, 3.86, 2.44, .17);
    box(board, walnut, 0, 0, .07, 3.69, 2.27, .081);
    box(board, "#194b46", 0, 0, .127, 3.61, 2.15, .068);
    box(board, wood, 0, -1.16, .226, 3.92, .113, .337);
    box(board, ivory, -.89, -1.073, .295, .23, .05, .061);
    box(board, brass, 1.34, -1.07, .315, .38, .1, .13);
    painting(board, 0, 0, .17, 3.43, 1.98, (ctx, w, h) => {
      ctx.lineWidth = 2;
      ctx.strokeStyle = "#eee8b51c";
      for (let i = 0; i < w; i += 40) {
        ctx.beginPath();
        ctx.moveTo(i, 0); ctx.lineTo(i, h); ctx.moveTo(0, i); ctx.lineTo(w, i); ctx.stroke();
      }
      ctx.font = 'italic 64px Georgia, serif';
      ctx.fillStyle = "#fff5d8";
      ctx.fillText("a² + b² = c²", 62, 110);
      ctx.font = 'italic 42px Georgia, serif';
      ctx.fillStyle = "#ffdb78";
      ctx.fillText("sin θ = b / c", 76, 196);
      ctx.fillText("π", 589, 237);
      ctx.strokeStyle = "#fcf8d6";
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(424, 307); ctx.lineTo(688, 307); ctx.lineTo(688, 77); ctx.closePath();
      ctx.moveTo(660, 307); ctx.lineTo(660, 279); ctx.lineTo(688, 279); ctx.stroke();
      ctx.strokeStyle = "#a7eada";
      ctx.beginPath(); ctx.arc(571, 204, 177, 0, tau); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(55, 322);
      for (let x = 0; x < 304; x++) ctx.lineTo(x + 55, 322 - Math.sin(x / 37) * 44);
      ctx.stroke();
    });
    if (central) {
      const triangle = group(board, 1, .09, .214);
      ring(triangle, gold, 0, 0, 0, .39);
      ball(triangle, gold, 0, .39, 0, .068);
      animate(triangle, (node, t) => { node.rotation.z = t * .74; });
    } else {
      for (const side of [-1, 1]) box(p, walnut, .735 * side, .76, -.524, .096, 1.47, .18);
    }
  }
  function letter(p, x, y, z, scale = 1) {
    const note = group(p, x, y, z);
    note.scale.setScalar(scale);
    box(note, ivory, 0, 0, 0, .96, .583, .05);
    for (const s of [-1, 1]) rod(note, oak, [0, -.043, .035], [.472 * s, .264, .035], .013);
    ball(note, "#cb503b", 0, -.04, .049, .083, .083, .043);
    return note;
  }
  function mailbox(p) {
    const red = "#c34c35";
    for (const [color, height, radius, length] of [[ink, .134, .667, .268], [brass, .297, .6, .112],
      [red, 1.223, .537, 1.87], [brass, 2.08, .586, .13], [red, 2.194, .638, .18]]) {
      post(p, color, 0, height, 0, radius, length);
    }
    ball(p, red, 0, 2.26, 0, .57, .33, .57);
    box(p, walnut, 0, 1.77, .525, .677, .13, .1);
    box(p, brass, 0, 1.87, .561, .774, .071, .147);
    letter(p, 0, 1.11, .563, .586);
    const mail = letter(p, 0, 2.8, 0, .65);
    animate(mail, (node, t) => {
      node.position.y = 2.97 + Math.sin(t * 2.26) * .123;
      node.rotation.z = Math.sin(t * 1.47) * .17;
    });
  }
  function globe(p, central = false) {
    const mount = group(p, 0, central ? 2.43 : 1.91, 0);
    mount.scale.setScalar(central ? 1.29 : .665);
    for (const [r, y, tone] of [[.99, .126, ink], [.86, .277, brass], [.77, .36, teal]]) post(p, tone, 0, y, 0, central ? r * 1.27 : r * .83, .165);
    post(p, brass, 0, .737, 0, .226, .964);
    for (const a of [-.68, .76]) {
      const orbit = group(mount);
      ring(orbit, a < 0 ? gold : brass, 0, 0, 0, 1.13);
      ball(orbit, a < 0 ? "#ff9b49" : "#b7fffe", 0, 1.13, 0, .167, .167, .167, "sphere", true);
      orbit.rotation.x = a;
      animate(orbit, (node, t) => { node.rotation.z = t * a; node.rotation.y = t * .22; });
    }
    const planet = group(mount);
    ball(planet, room.id === "lab" ? "#3a70c3" : "#58abc9", 0, 0, 0, .75, .75, .75, "leaf");
    for (let i = 0; i < 21; i++) {
      const a = i * 2.398, y = i * .064 - .62;
      const r = Math.sqrt(.75 ** 2 - y ** 2);
      ball(planet, i % 2 === 0 ? "#84ccab" : "#53aa97", Math.sin(a) * r, y, Math.cos(a) * r, .112, .121, .183, "leaf");
    }
    animate(planet, (node, t) => { node.rotation.y = t * .35; });
    if (central) {
      for (let i = 0; i < 4; i++) {
        const halo = group(p, 0, 2.41, 0);
        const orbit = group(halo, 1.79 - .126 * i, .46 * i - .8, 0);
        ball(orbit, binding[i], 0, 0, 0, .129 + .065 * i);
        if (i === 3) ring(orbit, gold, 0, 0, 0, .473).rotation.x = 1.17;
        animate(halo, (node, t) => { node.rotation.y = i * 1.87 + t * (.33 + i * .09); });
      }
    }
  }

  function coffee(p) {
    bench(p, 0, 0, 1.89, 1);
    post(p, ivory, 0, 1.07, 0, .437, .081);
    post(p, "#c8503f", 0, 1.33, 0, .314, .447);
    post(p, walnut, 0, 1.568, 0, .29, .037);
    ring(p, gold, .316, 1.348, 0, .165);
    for (let i = 0; i < 3; i++) {
      const steam = ball(p, "#fff2cb", 0, 0, 0, .076, .093, .06, "leaf", true);
      animate(steam, (node, t) => {
        const progress = (t * .4 + i / 3) % 1;
        node.position.y = 1.7 + progress * .82;
        node.position.x = Math.sin(progress * tau) * .114;
        node.scale.setScalar(.088 * Math.sin(progress * Math.PI));
      });
    }
    plant(p, -.62, 1, 0, .57);
  }
  function lecture(p) {
    chart(p, true);
    bench(p, 0, .604, 3.5, 1.08);
    box(p, teal, 0, .562, 1.011, 3.04, .9, .112);
    box(p, gold, 0, .564, 1.083, .45, .45, .044).rotation.z = Math.PI / 4;
    lamp(p, -1.227, 1.08, .56);
    pile(p, 1.183, 1.08, .612);
    openBook(p, 0, 1.13, .64);
  }
  function openBook(p, x, y, z) {
    const spread = group(p, x, y, z);
    spread.rotation.x = .28;
    for (const side of [-1, 1]) book(spread, side * .257, 0, 0, cloth, 0);
    for (const side of [-1, 1]) box(spread, ivory, side * .249, .145, 0, .473, .032, .337);
    const page = group(spread, 0, .168, 0);
    box(page, "#ffeeaf", .232, 0, 0, .472, .022, .338);
    animate(page, (node, t) => { node.rotation.z = Math.PI * Math.min(1, (t % 4) * 1.25); });
  }

  function mainBoard(p) {
    messageBoard(p, 0, 2.585, 0, 1.434);
    for (const side of [-1, 1]) plant(p, 1.046 * side, 0, .31, .983, true);
  }
  function mainClock(p) {
    clock(p, 0, 2.843, -.29, 1.29, true);
    for (const side of [-1, 1]) {
      const support = group(p, side * 1.56, 0, -.32);
      post(support, wood, 0, 1.347, 0, .157, 2.69);
      for (let j = 0; j < 4; j++) post(support, brass, 0, .25 + j * .73, 0, .199, .113);
      ball(support, gold, 0, 2.875, 0, .175, .311, .175, "gem");
    }
    box(p, walnut, 0, .14, -.234, 3.815, .28, .898);
  }

  function cafe(p) {
    bench(p, 0, .43, 3.95, 1.13);
    box(p, teal, 0, .54, .575, 3.697, .932, .523);
    for (const side of [-1, 1]) {
      post(p, wood, side * 1.792, 1.682, .298, .092, 3.313);
      plant(p, side * 1.37, 1.13, .493, .694, true);
    }
    for (let i = -4; i <= 4; i++) {
      const color = i % 2 ? ivory : "#db6243";
      const x = i * .479;
      box(p, color, x, 3.402, .338, .478, .1, 1.828).rotation.x = .356;
      ball(p, color, x, 3.06, 1.181, .24, .275, .082);
    }
    for (let i = -1; i <= 1; i++) {
      const color = sideColors[i + 1];
      post(p, color, i * .573, 1.302, .479, .167, .335);
      post(p, walnut, i * .573, 1.467, .479, .136, .023);
      ring(p, color, i * .573 + .176, 1.347, .486, .089);
    }
    const message = group(p, 0, 2.252, .118);
    box(message, ivory, 0, 0, 0, 1.69, .71, .19);
    box(message, ivory, -.476, -.326, 0, .361, .36, .132).rotation.z = Math.PI / 4;
    for (let i = -1; i <= 1; i++) {
      const dot = ball(message, teal, i * .36, 0, .094, .105);
      animate(dot, (node, t) => { node.position.y = .073 * Math.sin(t * 3.4 - i); });
    }
  }

  function sorting(p) {
    box(p, walnut, 0, 1.889, -.395, 3.511, 2.948, .534);
    for (let i = -2; i <= 2; i++) {
      for (let j = 0; j < 4; j++) {
        const x = .657 * i, y = .887 + .643 * j;
        box(p, (i + j) % 2 ? oak : wood, x, y, -.121, .601, .583, .124);
        box(p, brass, x, y + .07, -.055, .275, .095, .063);
        if (random() < .64) letter(p, x, y - .126, .103, .45).rotation.x = -.244;
      }
    }
    bench(p, 0, .638, 3.79);
    const postbox = group(p, -1.134, .959, .638);
    postbox.scale.setScalar(.57);
    mailbox(postbox);
    const express = letter(p, .13, 1.416, .8, 1.174);
    animate(express, (node, t) => { node.position.y = 1.611 + .159 * Math.sin(t * 1.84); node.rotation.z = Math.sin(t * 1.45) * .214; });
    pile(p, 1.23, .96, .682);
  }

  function mechanism(p) {
    box(p, ink, 0, 1.22, -.21, 1.77, 2.371, .518);
    box(p, teal, 0, 1.22, .054, 1.58, 2.12, .21);
    for (let i = -2; i <= 2; i++) {
      box(p, ivory, i * .29, 2.075, .191, .185, .076, .058, true);
      box(p, brass, i * .29, .37, .191, .185, .047, .058);
    }
    gear(p, -.244, 1.374, .327, .508, -.56);
    gear(p, .381, .808, .33, .356, .84);
  }
  function robot(p) {
    for (const [r, y, color] of [[1.4, .15, ink], [1.29, .327, brass], [1.23, .49, teal], [1.12, .63, ink]])
      post(p, color, 0, y, 0, r, .168);
    for (let i = 0; i < 3; i++) {
      const field = ring(p, "#7df5ff", 0, .774, 0, .986 - i * .177, "ring", true);
      field.rotation.x = Math.PI / 2;
      animate(field, (node, t) => { node.position.y = .765 + .08 * i + .042 * Math.sin(t * 4 + i); });
    }
    const assistant = group(p, 0, 2.1, .09);
    ball(assistant, ivory, 0, -.464, 0, .587, .651, .511, "leaf");
    post(assistant, ink, 0, -.978, 0, .378, .216);
    ball(assistant, "#f69b31", 0, -.46, .475, .225, .225, .064, "gem");
    const head = group(assistant, 0, .512, 0);
    ball(head, ivory, 0, 0, 0, 1.028, .83, .712);
    ball(head, ink, 0, -.03, .324, .903, .639, .525);
    for (const s of [-1, 1]) {
      ball(head, brass, s * .964, -.046, 0, .198, .353, .345);
      const eye = ball(head, "#96f6ec", s * .309, .033, .824, .109, .187, .048, "sphere", true);
      animate(eye, (node, t) => { node.scale.y = .187 - Math.max(0, Math.cos(t * 1.913) - .991) * 18; });
      const arm = ball(assistant, ivory, s * .787, -.392, .079, .237, .393, .239);
      animate(arm, (node, t) => { node.rotation.z = s * (.52 + Math.sin(t * 3 + s) * .38); });
      gear(p, 1.61 * s, 2.597 + s * .69, -.743, .547, .63 * s);
    }
    ring(head, "#96f6ec", 0, -.144, .843, .102, "arc", true).rotation.z = Math.PI;
    rod(head, ink, [0, .66, 0], [.23, 1.053, 0], .047);
    ball(head, "#ffb241", .23, 1.098, 0, .135, .135, .135, "sphere", true);
    animate(head, (node, t) => { node.rotation.z = .108 * Math.cos(t * 1.8); node.rotation.y = .32 * Math.sin(t * 1.4); });
    animate(assistant, (node, t) => { node.position.y = 2.183 + .158 * Math.sin(t * 2.36); });
  }

  function optics(p) {
    const mount = group(p, 0, 1.44, 0);
    for (let j = 0; j < 3; j++) {
      const a = j * tau / 3;
      rod(mount, brass, [0, 0, 0], [Math.sin(a) * .702, -1.44, Math.cos(a) * .702], .066);
    }
    const scope = group(mount, 0, .3, 0, .61);
    post(scope, ink, 0, 0, 0, .249, 1.748);
    for (const y of [-.82, -.37, .18, .83]) post(scope, brass, 0, y, 0, .285, .13);
    post(scope, "#8aede5", 0, .916, 0, .241, .059, "post", true);
    post(scope, walnut, 0, -.999, 0, .149, .308);
    animate(scope, (node, t) => { node.rotation.z = .87 + .15 * Math.sin(t * .784); });
  }
  function hourglass(p) {
    bench(p, 0, 0, 3.504, .853, 1.47);
    for (const side of [-1, 1]) plant(p, side * 1.297, .853, 0, .92, true);
    const pivot = group(p, 0, 2.271, 0);
    for (const s of [-1, 1]) {
      post(pivot, brass, 0, s * 1.15, 0, .948, .136);
      post(pivot, teal, 0, s * 1.05, 0, .842, .1);
      post(pivot, wood, s * .834, 0, 0, .076, 2.293);
      ball(pivot, brass, s * .85, 0, 0, .147);
      for (const u of [-1, 1]) rod(pivot, "#acd8c4", [0, 0, 0], [u * .662, s, 0], .037);
    }
    const top = post(pivot, gold, 0, .528, 0, .659, .909, "cone");
    top.rotation.z = Math.PI;
    const bottom = post(pivot, gold, 0, -.68, 0, .63, .616, "cone");
    post(pivot, "#fff3b2", 0, -.374, 0, .033, .84, "post", true);
    // Keep each sand pile as its own animated instance. Otherwise the
    // batcher freezes both piles into the frame of the hourglass.
    const fill = time => Math.min(1, time % 7 / 6);
    animate(pivot, (node, t) => {
      const turn = Math.max(0, t % 7 - 6);
      node.rotation.z = Math.PI * turn * turn * (3 - 2 * turn);
    });
    animate(top, (node, t) => {
      const volume = Math.cbrt(Math.max(.0001, 1 - fill(t)));
      node.scale.set(.66 * volume, .92 * volume, .66 * volume);
      node.position.y = node.scale.y * .5;
    });
    animate(bottom, (node, t) => {
      const volume = Math.cbrt(Math.max(.0001, fill(t)));
      node.scale.set(.66 * volume, .92 * volume, .66 * volume);
      node.position.y = -1 + node.scale.y * .5;
    });
    for (const side of [-1, 1]) {
      plant(p, side * 2.07, 0, -.53, 2, true);
      const vine = group(p, 1.606 * side, 5.88, .228);
      for (let i = 0; i < 9; i++) {
        ball(vine, i % 2 ? "#509c53" : "#8cb348", i % 2 ? .11 : -.11, -i * .189, 0, .163, .269, .097, "leaf").rotation.z = i % 2 ? .52 : -.52;
      }
      animate(vine, (node, t) => { node.rotation.z = .06 * Math.cos(t + side); });
    }
  }
  function archive(p) {
    for (const s of [-1, 1]) shelf(p, s * .92, -.488, 1.77, 5);
    bench(p, 0, .55, 3.647, .912);
    pile(p, -1.337, .911, .57, 4);
    lamp(p, 1.328, .911, .592);
    const tome = group(p, 0, 1.379, .906);
    tome.scale.setScalar(1.638);
    openBook(tome, 0, 0, 0);
    animate(tome, (node, t) => { node.position.y = 1.271 + .113 * Math.cos(t * 2); node.rotation.x = .29 + Math.sin(t * 1.835) * .051; });
  }
  function quarters(p) {
    box(p, walnut, 0, 1.04, -.47, 3.624, 2.02, .208);
    box(p, wood, 0, .447, .432, 3.551, .631, 1.832);
    box(p, ivory, 0, .85, .432, 3.518, .276, 1.875);
    for (const s of [-1, 1]) {
      ball(p, ivory, s * .824, 1.173, .072, .74, .321, .465);
      post(p, oak, s * 1.81, 1.135, -.435, .079, 2.27);
      ball(p, brass, s * 1.81, 2.272, -.435, .142);
    }
    box(p, cloth, 0, .95, .939, 3.617, .34, 1.079);
    box(p, gold, 0, 1.122, .589, 3.62, .023, .068);
    for (let i = -3; i <= 3; i++) {
      const frame = group(p, i * .544, 2.841 + .063 * i * i, -.364);
      if (i > -3) rod(frame, walnut, [0, 0, 0], [-.544, .063 * (1 - i * 2), 0], .019);
      box(frame, ivory, 0, -.263, 0, .443, .586, .06);
      box(frame, binding[i + 3] || teal, 0, -.227, .035, .361, .402, .024);
      ball(frame, gold, -.032, -.145, .062, .094, .094, .017);
      box(frame, oak, 0, 0, .063, .063, .149, .047);
      animate(frame, (node, t) => { node.rotation.z = Math.sin(t * 1.26 + i) * .084; });
    }
    const cat = group(p, .568, 1.197, 1.102);
    ball(cat, "#eb9247", -.2, .201, 0, .486, .282, .313);
    ball(cat, "#efa551", .167, .26, .085, .328, .323, .285);
    for (const s of [-1, 1]) {
      post(cat, "#e48c46", .164 + .197 * s, .54, .067, .135, .246, "cone");
      box(cat, walnut, .16 + s * .114, .281, .354, .093, .022, .028);
    }
    ball(cat, "#814337", .164, .218, .373, .035);
    animate(cat, (node, t) => { node.scale.y = 1 + .045 * Math.sin(t * 2.91); });
  }


  const fullGlobe = p => globe(p, true);
  const blueprint = p => { chart(p, true); bench(p, 0, .28, 3.39); gear(p, -.666, 1.663, .809, .582, .39); gear(p, .441, 1.536, .813, .526, -.442); lamp(p, 1.35, .956, .29); };
  const map = {
    lecture: [notes, lecture, timepiece],
    board: [shelves, mainBoard, mailbox],
    clock: [notes, mainClock, desk],
    commons: [desk, cafe, globe],
    post: [coffee, sorting, notes],
    lab: [chartDesk, fullGlobe, optics],
    atelier: [shelves, robot, optics],
    studio: [mechanism, blueprint, mailbox],
    greenhouse: [notes, hourglass, shelves],
    archive: [timepiece, archive, chartDesk],
    quarters: [shelves, quarters, mechanism],
    registrar: [desk, archive, globe],
  };
  function chartDesk(p) { chart(p); desk(p); }
  return map[room.id];
}

export function addStations(scene, kit, furniture, room) {
  const locations = [[-3.48, .13, .37], [0, -3.04, 0], [3.48, .13, -.37]];
  const heights = { lecture: 4.23, lab: 4.43, board: 4.19, clock: 4.57, commons: 4,
    post: 3.69, atelier: 4.237, studio: 4.25, greenhouse: 3.92, archive: 3.84, quarters: 3.79, registrar: 3.89 };
  return exhibits(kit, furniture, room).map((populate, i) => {
    const [x, z, yaw] = locations[i];
    const furnishing = group(scene, x, 0, z, yaw);
    populate(furnishing);
    const height = i === 1 ? heights[room.id] : 3.32;
    return [x, height, z];
  });
}
