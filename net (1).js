/* Versus multiplayer: runs on top of the game without editing its code */
(() => {
  const others = new Map();
  let ws, glb, last = performance.now();
  const bytes = () => glb || (glb = Uint8Array.from(atob(document.getElementById('m-goth').textContent.trim()), c => c.charCodeAt(0)).buffer);
  function avatar() {
    const o = { root: new T.Group(), g: new T.Group(), ride: null, acts: {}, guns: [], saved: [], aimT: 0, s: null, to: V(0, 0, 0) };
    o.ride = new T.Mesh(new T.BoxGeometry(4.6, 1.1, 2), new T.MeshStandardMaterial({ color: 0x8a2bd6 }));
    o.root.add(o.g, o.ride); scene.add(o.root);
    new T.GLTFLoader().parse(bytes(), '', q => {
      const m = q.scene;
      m.traverse(x => { if (/^(Skeleton|Nerves|Nodes)/.test(x.name)) x.visible = false; x.frustumCulled = false; });
      o.g.add(m); o.g.scale.setScalar(1.05);
      o.mix = new T.AnimationMixer(m);
      for (const a of q.animations) o.acts[a.name] = o.mix.clipAction(a);
    });
    return o;
  }
  function anim(o, n) {
    if (o.now === n || !o.acts[n]) return;
    if (o.now) o.acts[o.now].fadeOut(.25);
    o.acts[n].reset().fadeIn(.25).play(); o.now = n;
  }
  /* borrow the game's own gun-holding routine for another player, then put everything back */
  function pose(o, dt) {
    weaponModels.forEach((m, i) => {
      if (!o.guns[i] && m) { o.guns[i] = m.clone(); o.g.add(o.guns[i]); }
      if (o.guns[i]) o.guns[i].visible = i === o.s.w;
    });
    const mine = { g: npc.g, models: weaponModels.slice(), weapon, gripSaved, aimT, dead, swing, kick,
      a: keys.aim, c: keys.click, brk: gp.brk, gas: gp.gas };
    npc.g = o.g; o.guns.forEach((m, i) => weaponModels[i] = m); weapon = o.s.w;
    gripSaved = o.saved; aimT = o.s.aim ? 1 : 0; dead = 0; swing = o.s.swing; kick = 0;
    keys.aim = keys.click = false; gp.brk = gp.gas = 0;
    try { grip(dt); o.saved = gripSaved; }
    finally {
      npc.g = mine.g; mine.models.forEach((m, i) => weaponModels[i] = m); weapon = mine.weapon;
      gripSaved = mine.gripSaved; aimT = mine.aimT; dead = mine.dead; swing = mine.swing; kick = mine.kick;
      keys.aim = mine.a; keys.click = mine.c; gp.brk = mine.brk; gp.gas = mine.gas;
    }
  }
  function frame(t) {
    requestAnimationFrame(frame);
    const dt = Math.min(.05, (t - last) / 1000) || .016; last = t;
    others.forEach(o => {
      const s = o.s; if (!s) return;
      o.root.visible = !s.dead; o.g.visible = s.foot; o.ride.visible = !s.foot;
      o.root.position.lerp(o.to, Math.min(1, dt * 15));
      o.g.rotation.y = s.r; o.ride.rotation.y = s.r; o.ride.position.y = .8;
      if (!o.mix || !s.foot) return;
      for (const [b, q] of o.saved) b.quaternion.copy(q); o.saved = [];
      anim(o, s.a); o.mix.update(dt); pose(o, dt);
    });
  }
  function connect() {
    ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host);
    ws.onmessage = e => {
      const m = JSON.parse(e.data);
      if (m.t === 'hit') return hit('me', m.dmg);
      let o = others.get(m.id);
      if (m.t === 'left') { if (o) scene.remove(o.root); others.delete(m.id); return; }
      if (m.t === 'shot') {
        if (!o || !o.s) return;
        draw(o.to, V(m.x, m.y, m.z));
        const near = 1 - o.to.distanceTo(P) / 60;
        if (near > 0) gunSound(o.s.w, near);
        return;
      }
      if (!o) others.set(m.id, o = avatar());
      o.to.set(m.x, m.y, m.z);
      if (!o.s) o.root.position.copy(o.to);
      o.s = m;
    };
    ws.onclose = () => { others.forEach(o => scene.remove(o.root)); others.clear(); setTimeout(connect, 3000); };
  }
  const send = m => ws.readyState === 1 && ws.send(JSON.stringify(m));
  let swung = false;
  setInterval(() => {
    if (!P) return;
    send({ t: 'pos', x: P.x, y: P.y, z: P.z, r: foot ? npc.g.rotation.y : head, foot, dead: dead > 0,
      w: foot ? weapon : carGun, a: npc.now || 'Idle', aim: aimT > 0, swing: Math.max(0, swing) });
    /* knife: one hit per swing */
    if (foot && weapon === 0 && swing > 0 && !swung) others.forEach((o, id) => {
      const d = o.to.clone().sub(P).setY(0), n = d.length();
      const fw = V(Math.sin(npc.g.rotation.y), 0, Math.cos(npc.g.rotation.y));
      if (o.s && !o.s.dead && n < 2.4 && d.normalize().dot(fw) > .5) send({ t: 'hit', to: id, dmg: GUNS[0].d });
    });
    swung = swing > 0;
  }, 66);
  const draw = tracer;
  window.tracer = function (a, b, ...rest) {
    draw(a, b, ...rest);
    if (a !== P) return;
    send({ t: 'shot', x: b.x, y: b.y, z: b.z });
    const gun = foot ? weapon : carGun, dmg = GUNS[gun].d / (gun === 2 ? 7 : 1);
    const dx = b.x - a.x, dz = b.z - a.z, len = dx * dx + dz * dz || 1;
    others.forEach((o, id) => {
      if (!o.s || o.s.dead) return;
      const q = o.to;
      const k = Math.max(0, Math.min(1, ((q.x - a.x) * dx + (q.z - a.z) * dz) / len));
      if (Math.hypot(a.x + dx * k - q.x, a.z + dz * k - q.z) < (o.s.foot ? .7 : 1.6) && sight(a, q))
        send({ t: 'hit', to: id, dmg });
    });
  };
  connect(); requestAnimationFrame(frame);
})();
