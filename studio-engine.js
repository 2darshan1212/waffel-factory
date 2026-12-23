/* ============================================================
   MANGO'S · 3D DESSERT STUDIO — procedural model engine
   Upgraded waffle + sundae builders with conditional sauces,
   ingredient-specific toppings, camera, gestures and tools.
   Loaded after studio.js and studio-textures.js.
   ============================================================ */

const B3_WAFFLE_FILL_LOOK = {
  "Chocolate & vanilla cream": { spread:0x4b2117, cream:0xfff0d8 },
  "Chocolate spread":          { spread:0x4b2117, cream:null },
  "Vanilla cream":             { spread:0xfff0d8, cream:null },
  "Strawberry cream":          { spread:0xbd4051, cream:0xfff0d8 },
  "Biscoff & vanilla cream":   { spread:0xa45d2b, cream:0xfff0d8 },
  "No filling":                { spread:null, cream:null }
};
const B3_BASE_LOOK = {
  "Cream Waffle":          { body:0xe7b265, ridge:0xf3c982, crust:0xb8742e, sundae:0xf2dfbd, crumb:0xc18b50 },
  "Hazelnut Waffle":       { body:0xcf8f4f, ridge:0xe2ab6c, crust:0x9c5d26, sundae:0xc49362, crumb:0xb27c47 },
  "Biscoff Waffle":        { body:0xb96f37, ridge:0xd08b50, crust:0x86481d, sundae:0xc58a51, crumb:0xa96a35 },
  "Nutella Waffle":        { body:0x8f5832, ridge:0xaa6e42, crust:0x60351d, sundae:0x70402c, crumb:0x5e3a25 },
  "Pistachio Waffle":      { body:0xb7b06f, ridge:0xcbc685, crust:0x858247, sundae:0xcdc58b, crumb:0x9ca56b },
  "Cream Waffle Sundae":   { body:0xe7b265, ridge:0xf3c982, crust:0xb8742e, sundae:0xf2dfbd, crumb:0xc18b50 },
  "Oreo Waffle Sundae":    { body:0x8f6a48, ridge:0xa9835f, crust:0x5c3d29, sundae:0x4c3831, crumb:0x2f231e },
  "Caramel Waffle Sundae": { body:0xd39a55, ridge:0xe5b277, crust:0x9c6327, sundae:0xc58a45, crumb:0xa97138 },
  "Hazelnut Waffle Sundae":{ body:0xc98d59, ridge:0xdfa977, crust:0x8f5a2d, sundae:0xb98759, crumb:0x9c6b3e },
  "Biscoff Waffle Sundae": { body:0xb8723b, ridge:0xd08e57, crust:0x82491e, sundae:0xc58a51, crumb:0xa46735 },
  "Nutella Waffle Sundae": { body:0x7f5034, ridge:0x9a6846, crust:0x54301d, sundae:0x70402c, crumb:0x4a2c1c }
};
const B3_SAUCE_LOOK = {
  "Chocolate":      { color:0x3c1507, rough:0.24 },
  "White chocolate":{ color:0xdec17e, rough:0.27 },
  "Caramel":        { color:0x88420a, rough:0.25 },
  "Strawberry":     { color:0x9e0f27, rough:0.27 }
};
function b3rand(seed){
  const v = Math.sin(seed * 127.1 + 31.7) * 43758.5453;
  return v - Math.floor(v);
}
function b3rbox(THREE, w, h, d, r){
  if (THREE.RoundedBoxGeometry) return new THREE.RoundedBoxGeometry(w, h, d, 4, Math.min(r, w / 2.05, h / 2.05, d / 2.05));
  return new THREE.BoxGeometry(w, h, d);
}
function b3ripple(THREE, amount){
  const N = 96, c = document.createElement("canvas"); c.width = c.height = N;
  const x = c.getContext("2d");
  x.fillStyle = "#808080"; x.fillRect(0, 0, N, N);
  for (let i = 0; i < amount; i++){
    const g = Math.round(90 + Math.random() * 78);
    x.fillStyle = "rgba(" + g + "," + g + "," + g + ",.35)";
    x.beginPath(); x.arc(Math.random() * N, Math.random() * N, 1 + Math.random() * 5, 0, 7); x.fill();
  }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(3, 3);
  return t;
}
let b3rippleCache = null;
function b3waffleRipple(THREE){ if (!b3rippleCache) b3rippleCache = b3ripple(THREE, 900); return b3rippleCache; }

function b3phys(THREE, color, rough, extra){
  return new THREE.MeshPhysicalMaterial(Object.assign({
    color, roughness:rough == null ? 0.5 : rough, metalness:0, clearcoat:0.25,
    clearcoatRoughness:0.5, envMapIntensity:0.62
  }, extra || {}));
}

/* ---------- shared surface maths ----------
   The waffle top is a heightfield inside a rounded square. The same profile
   feeds the 3D geometry and the sauce / topping placement, so poured sauce
   really climbs the ridges and settles into the pockets. */
const B3_W = { HALF:1.26, CR:0.14, LINES:[-1.0, -0.6, -0.2, 0.2, 0.6, 1.0], RIDGE:0.092, RIDGEW:0.078, BASE:0.620 };
const B3_TOP_OFFSET = { x:-0.10, z:0.10 };
const B3_LOWER_WAFFLE_TOP = 0.326;
/* raised crisp crust frame shared by the surface maths and the rendered top */
const B3_FRAME = { IN0:0.02, IN1:0.20, LIFT:1.18, BEVEL:0.055 };
function b3smooth01(a, b, t){ const u = Math.max(0, Math.min(1, (t - a) / (b - a))); return u * u * (3 - 2 * u); }
function b3ridgeAt(v){
  let d = 9;
  for (let i = 0; i < B3_W.LINES.length; i++){ const q = Math.abs(v - B3_W.LINES[i]); if (q < d) d = q; }
  /* flat golden ridge top with a steep shoulder rolling into the pocket */
  const t = Math.max(0, Math.min(1, (1 - d / B3_W.RIDGEW) / 0.62));
  return t * t * (3 - 2 * t);
}
function b3waffleEdgeDist(x, z){
  const ax = Math.abs(x), az = Math.abs(z);
  const qx = Math.max(ax - (B3_W.HALF - B3_W.CR), 0), qz = Math.max(az - (B3_W.HALF - B3_W.CR), 0);
  return B3_W.CR - Math.hypot(qx, qz);
}
function b3waffleTopY(x, z){
  const localX = x - B3_TOP_OFFSET.x, localZ = z - B3_TOP_OFFSET.z;
  const d = b3waffleEdgeDist(localX, localZ);
  if (d <= 0) return B3_W.BASE;
  const gx = b3ridgeAt(localX), gz = b3ridgeAt(localZ), gridM = Math.max(gx, gz);
  const frame = 1 - b3smooth01(B3_FRAME.IN0, B3_FRAME.IN1, d);
  const bevel = b3smooth01(0.0, B3_FRAME.BEVEL, d);
  const mask = Math.max(gridM, frame * B3_FRAME.LIFT) * bevel;
  let h = B3_W.RIDGE * mask;
  if (gridM < 0.02) h -= 0.005 * (1 - Math.min(1, Math.hypot(localX, localZ) / 1.15));
  return B3_W.BASE + h;
}
/* top of the sundae crown (cream mound) at x,z */
function b3crownY(x, z){
  const rr = x * x + z * z;
  return 1.86 + 0.336 * Math.sqrt(Math.max(0, 1 - rr / 0.64));
}
function b3baseSurfaceY(kind, x, z){
  return kind === "waffle" ? b3waffleTopY(x, z) : b3crownY(x, z);
}
/* highest dessert surface under (x,z): waffle/sundae base or any scoop cap */
function b3dessertY(kind, x, z, tops, inflate){
  let y = b3baseSurfaceY(kind, x, z);
  const inf = inflate || 0;
  (tops || []).forEach(t => {
    const sc = t.s || 0.85, R = 0.535 * sc + inf, dx = x - t.x, dz = z - t.z;
    const q = R * R - dx * dx - dz * dz;
    if (q > 0){
      const yy = (t.y - 0.47 * sc) + Math.sqrt(q);
      if (yy > y) y = yy;
    }
  });
  return y;
}

/* smooth flow surface for poured sauce: bridges the waffle pockets, crowns the
   ridges, follows the sundae crown and climbs over any scoop caps */
function b3waffleFlowY(x, z){
  const localX = x - B3_TOP_OFFSET.x, localZ = z - B3_TOP_OFFSET.z;
  const n1 = b3vnoise(localX * 1.7 + 2.3, 0.5, localZ * 1.7 - 1.1, 7);
  const n2 = b3vnoise(localX * 4.1 - 1.2, 0.5, localZ * 4.1 + 2.6, 11);
  const edge = Math.max(Math.abs(localX), Math.abs(localZ)) / 1.26;
  /* ride just above the ridge crowns (B3_W.BASE + B3_W.RIDGE) and feather down at the rim */
  return B3_W.BASE + B3_W.RIDGE - 0.014 + 0.008 * n1 + 0.003 * n2 - 0.012 * Math.pow(Math.min(1, edge), 8);
}
function b3sauceFlowY(kind, x, z, tops){
  let y = kind === "waffle" ? b3waffleFlowY(x, z) : (b3crownY(x, z) + 0.008);
  (tops || []).forEach(t => {
    const sc = t.s || 0.85, R = 0.545 * sc, dx = x - t.x, dz = z - t.z;
    const q = R * R - dx * dx - dz * dz;
    if (q > 0){
      const yy = (t.y - 0.47 * sc) + Math.sqrt(q);
      if (yy > y) y = yy;
    }
  });
  return y;
}
function b3sauceNormal(THREE, kind, x, z, tops, e){
  const h = e || 0.06;
  const dx = b3sauceFlowY(kind, x + h, z, tops) - b3sauceFlowY(kind, x - h, z, tops);
  const dz = b3sauceFlowY(kind, x, z + h, tops) - b3sauceFlowY(kind, x, z - h, tops);
  return new THREE.Vector3(-dx / (2 * h), 1, -dz / (2 * h)).normalize();
}

/* ---------- reusable garnish builders ---------- */
function b3waferRoll(THREE, len, r){
  /* rolled wafer: hollow baked tube with a spiral seam, toasted rims and a cream core */
  const g = new THREE.Group();
  const R = r, L = len;
  const waferMat = new THREE.MeshStandardMaterial({ color:0xd8a15a, roughness:0.72, metalness:0, side:THREE.DoubleSide });
  const ripple = b3waffleRipple(THREE);
  waferMat.bumpMap = ripple; waferMat.bumpScale = 0.014;
  const outer = new THREE.Mesh(new THREE.CylinderGeometry(R, R * 0.985, L, 28, 6, true), waferMat);
  outer.castShadow = true; g.add(outer);
  /* the spiral seam of the rolled sheet, slightly raised and more baked */
  const turns = 2.25, steps = 84, seamPts = [];
  for (let i = 0; i <= steps; i++){
    const t = i / steps, a = t * turns * Math.PI * 2 + 0.4;
    seamPts.push(new THREE.Vector3(Math.cos(a) * (R + 0.0015), -L / 2 + t * L, Math.sin(a) * (R + 0.0015)));
  }
  const seam = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(seamPts), 100, 0.0072, 6, false),
    new THREE.MeshStandardMaterial({ color:0xb0743a, roughness:0.76 }));
  seam.castShadow = true; g.add(seam);
  /* a lighter edge of the wafer sheet just beside the seam */
  const edgePts = [];
  for (let i = 0; i <= steps; i++){
    const t = i / steps, a = t * turns * Math.PI * 2 + 0.4 - 0.07;
    edgePts.push(new THREE.Vector3(Math.cos(a) * (R + 0.001), -L / 2 + t * L, Math.sin(a) * (R + 0.001)));
  }
  const edge = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(edgePts), 100, 0.0042, 5, false),
    new THREE.MeshStandardMaterial({ color:0xe7bd80, roughness:0.7 }));
  g.add(edge);
  /* toasted rims, hollow interior and the cream filling peeking out of both ends */
  const rimMat = new THREE.MeshStandardMaterial({ color:0x9c612c, roughness:0.8 });
  for (const end of [-1, 1]){
    const rim = new THREE.Mesh(new THREE.TorusGeometry(R * 0.95, 0.013, 8, 28), rimMat);
    rim.rotation.x = Math.PI / 2; rim.position.y = end * L / 2; g.add(rim);
  }
  const inner = new THREE.Mesh(new THREE.CylinderGeometry(R * 0.88, R * 0.88, L * 0.985, 24, 1, true),
    new THREE.MeshStandardMaterial({ color:0x734420, roughness:0.9, side:THREE.BackSide }));
  g.add(inner);
  const creamMat = new THREE.MeshPhysicalMaterial({ color:0xf1dfbc, roughness:0.66, clearcoat:0.12, clearcoatRoughness:0.5, envMapIntensity:0.5 });
  const cream = new THREE.Mesh(new THREE.CylinderGeometry(R * 0.72, R * 0.72, L * 0.94, 22), creamMat);
  g.add(cream);
  for (const end of [-1, 1]){
    const cap = new THREE.Mesh(new THREE.CircleGeometry(R * 0.72, 22), creamMat);
    cap.rotation.x = end > 0 ? -Math.PI / 2 : Math.PI / 2;
    cap.position.y = end * L * 0.471; g.add(cap);
  }
  return g;
}
function b3whippedCream(THREE, scale){
  const s = scale || 1, g = new THREE.Group();
  const mat = new THREE.MeshPhysicalMaterial({
    color:0xfff7e8, roughness:0.5, metalness:0, clearcoat:0.22, clearcoatRoughness:0.4,
    envMapIntensity:0.75, sheen:1.0, sheenRoughness:0.48, sheenColor:new THREE.Color(0xfff1d8)
  });
  /* piped rosette: a fluted star-nozzle ribbon swept up a tightening spiral */
  const SEG = 60, RING = 16, FLUTES = 7;
  const pos = [], idx = [];
  const P = new THREE.Vector3(), T = new THREE.Vector3(), S = new THREE.Vector3(), U = new THREE.Vector3();
  const prevS = new THREE.Vector3(1, 0, 0);
  const TURNS = 2.35;
  const pathAt = u => {
    const ang = u * Math.PI * 2 * TURNS + 0.2;
    const r = 0.185 * Math.pow(1 - u, 0.80) + 0.016;
    return [Math.cos(ang) * r, 0.052 + 0.35 * Math.pow(u, 0.90), Math.sin(ang) * r];
  };
  for (let i = 0; i <= SEG; i++){
    const u = i / SEG;
    const a = pathAt(u), b = pathAt(Math.min(1, u + 0.01));
    P.set(a[0], a[1], a[2]);
    T.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
    S.copy(prevS).addScaledVector(T, -prevS.dot(T));
    if (S.lengthSq() < 1e-5) S.set(1, 0, 0);
    S.normalize(); prevS.copy(S);
    U.crossVectors(T, S).normalize();
    const tubeR = 0.106 * Math.pow(1 - u, 0.70) + 0.017;
    for (let j = 0; j < RING; j++){
      const th = j / RING * Math.PI * 2;
      /* star-nozzle flutes: ridges stay crisp low on the swirl and soften at the tip */
      const flute = 1 + (0.20 - 0.08 * u) * Math.cos(FLUTES * th + u * 6.4);
      const rr = tubeR * flute;
      const cx = Math.cos(th) * rr, cy = Math.sin(th) * rr;
      pos.push(P.x + S.x * cx + U.x * cy, P.y + S.y * cx + U.y * cy, P.z + S.z * cx + U.z * cy);
    }
    if (i < SEG){
      for (let j = 0; j < RING; j++){
        const a0 = i * RING + j, b0 = i * RING + (j + 1) % RING;
        const c0 = (i + 1) * RING + j, d0 = (i + 1) * RING + (j + 1) % RING;
        idx.push(a0, b0, c0, b0, d0, c0);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx); geo.computeVertexNormals(); geo.computeBoundingSphere();
  const body = new THREE.Mesh(geo, mat);
  body.castShadow = true; body.receiveShadow = true; g.add(body);
  /* curled peak at the tip */
  const angEnd = Math.PI * 2 * TURNS + 0.2;
  const peak = new THREE.Mesh(new THREE.ConeGeometry(0.044, 0.12, 14, 3), mat);
  peak.geometry.translate(0, 0.06, 0);
  peak.position.set(Math.cos(angEnd) * 0.016, 0.392, Math.sin(angEnd) * 0.016);
  peak.rotation.set(Math.sin(angEnd) * 0.22, 0, -Math.cos(angEnd) * 0.22);
  peak.castShadow = true; g.add(peak);
  g.scale.setScalar(s);
  return g;
}
/* seat a base-origin garnish on a surface: local +Y becomes the surface
   normal, then yaw spins it around that normal and tilt leans it */
function b3seat(THREE, obj, pos, normal, yaw, tilt){
  const n = normal && normal.lengthSq && normal.lengthSq() > 1e-6 ? normal.clone().normalize() : new THREE.Vector3(0, 1, 0);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), n);
  const qy = new THREE.Quaternion().setFromAxisAngle(n, yaw || 0);
  obj.quaternion.copy(qy).multiply(q);
  if (tilt) obj.quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), tilt));
  obj.position.copy(pos);
  return obj;
}
function b3cherry(THREE, scale){
  const s = scale || 1, g = new THREE.Group();
  /* lathed cherry: plump shoulder, softened bottom, a dimple where the stem sits */
  const prof = [
    [0.012, 0.004], [0.085, 0.006], [0.132, 0.030], [0.152, 0.075],
    [0.156, 0.125], [0.142, 0.175], [0.115, 0.215], [0.078, 0.242],
    [0.045, 0.252], [0.030, 0.238], [0.012, 0.232]
  ].map(q => new THREE.Vector2(q[0], q[1]));
  const body = new THREE.Mesh(new THREE.LatheGeometry(prof, 28),
    b3phys(THREE, 0xa8112b, 0.17, { clearcoat:1, clearcoatRoughness:0.07, envMapIntensity:1.15 }));
  body.castShadow = true; body.receiveShadow = true; g.add(body);
  /* curved brown-green stem rising out of the dimple */
  const stemCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.004, 0.232, 0), new THREE.Vector3(0.020, 0.315, 0.008),
    new THREE.Vector3(0.058, 0.385, 0.020), new THREE.Vector3(0.118, 0.425, 0.032)
  ]);
  const stem = new THREE.Mesh(new THREE.TubeGeometry(stemCurve, 16, 0.0105, 7, false),
    new THREE.MeshStandardMaterial({ color:0x55602a, roughness:0.72 }));
  stem.castShadow = true; g.add(stem);
  g.scale.setScalar(s);
  return g;
}
function b3strawberry(THREE, scale){
  const s = scale || 1, g = new THREE.Group();
  /* conical heart-shaped body by lathe, tip at the bottom (y=0) */
  const prof = [
    [0.002, 0.002], [0.026, 0.020], [0.052, 0.060], [0.082, 0.115],
    [0.104, 0.175], [0.118, 0.230], [0.116, 0.272], [0.096, 0.300],
    [0.058, 0.314], [0.012, 0.316]
  ].map(q => new THREE.Vector2(q[0], q[1]));
  const bodyGeo = new THREE.LatheGeometry(prof, 30);
  { /* gentle lobes like a real berry's shoulders */
    const p = bodyGeo.attributes.position;
    for (let i = 0; i < p.count; i++){
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const rr = Math.hypot(x, z); if (rr < 1e-4) continue;
      const az = Math.atan2(z, x);
      const k = 1 + 0.028 * Math.sin(az * 7 + y * 4) + 0.012 * Math.sin(az * 13 - y * 9);
      p.setX(i, x * k); p.setZ(i, z * k);
    }
    bodyGeo.computeVertexNormals();
  }
  const body = new THREE.Mesh(bodyGeo,
    b3phys(THREE, 0xd81f3c, 0.26, { clearcoat:0.75, clearcoatRoughness:0.16, envMapIntensity:0.9 }));
  body.castShadow = true; body.receiveShadow = true; g.add(body);
  /* achenes (seeds) in golden-angle rows, half-sunk into the flesh */
  const seedGeo = b3sharedGeo("berry-seed", () => {
    const sg = new THREE.SphereGeometry(0.011, 8, 6);
    sg.scale(0.72, 1.5, 0.55); sg.translate(0, 0.004, 0);
    return sg;
  });
  const seedMat = new THREE.MeshStandardMaterial({ color:0xf6d98a, roughness:0.55 });
  const radAt = y => y < 0.06 ? 0.030 + y * 0.45 : y < 0.17 ? 0.057 + (y - 0.06) * 0.42 : 0.103 + (y - 0.17) * 0.10;
  for (let i = 0; i < 30; i++){
    const t = i / 29, y = 0.030 + t * 0.235;
    const az = i * 2.399963, r = radAt(y) * 0.985;
    const seed = new THREE.Mesh(seedGeo, seedMat);
    seed.position.set(Math.cos(az) * r, y, Math.sin(az) * r);
    const out = new THREE.Vector3(Math.cos(az), 0.28, Math.sin(az)).normalize();
    seed.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), out);
    g.add(seed);
  }
  /* calyx: pointed leaves hugging the shoulder, plus a short stalk */
  const leafMat = new THREE.MeshStandardMaterial({ color:0x3e7d2e, roughness:0.62, side:THREE.DoubleSide });
  const leafGeo = b3sharedGeo("berry-leaf", () => {
    const lg = new THREE.ConeGeometry(0.030, 0.115, 6);
    lg.scale(1, 1, 0.30); lg.translate(0, 0.050, 0);
    return lg;
  });
  for (let i = 0; i < 6; i++){
    const a = i / 6 * Math.PI * 2 + 0.35;
    const leaf = new THREE.Mesh(leafGeo, leafMat);
    leaf.position.set(Math.cos(a) * 0.038, 0.298, Math.sin(a) * 0.038);
    const dir = new THREE.Vector3(Math.cos(a) * 0.92, 0.30, Math.sin(a) * 0.92).normalize();
    leaf.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
    leaf.castShadow = true; g.add(leaf);
  }
  const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.019, 0.055, 8), leafMat);
  stalk.position.set(0.012, 0.332, 0); stalk.rotation.z = -0.30; stalk.castShadow = true; g.add(stalk);
  g.scale.setScalar(s);
  return g;
}
function b3chocoStick(THREE, len, r){
  /* pocky-style stick: exposed biscuit at the base, chocolate coating above */
  const g = new THREE.Group();
  const L = len, R = r, coatStart = L * 0.24;
  const biscuitMat = new THREE.MeshStandardMaterial({ color:0xd9a75e, roughness:0.82 });
  const ripple = b3waffleRipple(THREE);
  biscuitMat.bumpMap = ripple; biscuitMat.bumpScale = 0.01;
  const biscuit = new THREE.Mesh(new THREE.CylinderGeometry(R * 0.92, R * 0.95, coatStart + 0.01, 14), biscuitMat);
  biscuit.position.y = (coatStart + 0.01) / 2; biscuit.castShadow = true; g.add(biscuit);
  const chocMat = b3phys(THREE, 0x4a2a18, 0.30, { clearcoat:0.65, clearcoatRoughness:0.28, envMapIntensity:0.8 });
  const coatLen = L - coatStart;
  const coat = new THREE.Mesh(new THREE.CylinderGeometry(R, R * 1.04, coatLen, 16), chocMat);
  coat.position.y = coatStart + coatLen / 2; coat.castShadow = true; g.add(coat);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(R, 16, 10), chocMat);
  dome.scale.set(1, 0.72, 1); dome.position.y = L; dome.castShadow = true; g.add(dome);
  const lip = new THREE.Mesh(new THREE.TorusGeometry(R * 1.01, R * 0.16, 8, 18), chocMat);
  lip.rotation.x = Math.PI / 2; lip.position.y = coatStart + 0.004; g.add(lip);
  return g;
}
function b3addToppingScatter(THREE, root, name, ti, opts){
  const o = opts || {};
  const topY = o.topY, maxR = o.maxR, minR = o.minR || 0.15, surface = o.surface || "flat";
  const zSquash = o.zSquash || 0.86;
  const low = name.toLowerCase();
  const group = new THREE.Group(); root.add(group);
  /* Every scatter piece is built base-origin (bottom at local y=0) and seated
     on the real surface: on a scoop cap when scoops are present (point on the
     scoop sphere, up = radial direction), on the waffle heightfield, or on the
     sundae crown. Pieces lie along the surface instead of floating or sinking. */
  const tops = (o.scoopTops || []).filter(t => t && typeof t.y === "number");
  const baseKind = o.surface || "waffle";
  const scoopCentre = c => {
    const sc = c.s || 0.85;
    return { sc, cx: c.x, cy: c.y - 0.47 * sc + 0.135 * sc, cz: c.z, R: 0.545 * sc };
  };
  const placeS = (j, rad) => {
    if (tops.length){
      const c = tops[j % tops.length], s = scoopCentre(c);
      const a = j * 2.399963 + ti * 1.37 + (j % tops.length) * 1.1;
      const pol = 0.12 + (rad == null ? 0.5 : rad) * 0.95;
      const dir = new THREE.Vector3(Math.sin(pol) * Math.cos(a), Math.cos(pol), Math.sin(pol) * Math.sin(a));
      const p = new THREE.Vector3(s.cx + dir.x * s.R, s.cy + dir.y * s.R, s.cz + dir.z * s.R);
      return { p, n: dir };
    }
    if (baseKind === "waffle"){
      const fx = ((j * 0.7548776662 + ti * 0.3183) % 1 + 1) % 1;
      const fz = ((j * 0.56984029 + ti * 0.6117) % 1 + 1) % 1;
      const x = (fx - 0.5) * 2.0, z = (fz - 0.5) * 2.0;
      const n = b3dessertNormal(THREE, "waffle", x, z, [], 0.05);
      return { p: new THREE.Vector3(x, b3waffleTopY(x, z) + 0.002, z), n };
    }
    const a = j * 2.399963 + ti * 1.37;
    const rr = 0.05 + (rad == null ? 0.5 : rad) * 0.5;
    const x = Math.cos(a) * rr, z = Math.sin(a) * rr;
    const n = b3dessertNormal(THREE, "sundae", x, z, [], 0.05);
    return { p: new THREE.Vector3(x, b3crownY(x, z) + 0.004, z), n };
  };
  const seatPiece = (obj, j, rad, embed, tiltMax) => {
    const s = placeS(j, rad);
    const pos = s.p.clone().addScaledVector(s.n, -(embed || 0));
    b3seat(THREE, obj, pos, s.n, b3rand(j * 1.71 + ti * 3.3) * Math.PI * 2,
      tiltMax ? (b3rand(j * 2.53 + ti) - 0.5) * 2 * tiltMax : 0);
    obj.traverse(m => { if (m.isMesh){ m.castShadow = true; m.receiveShadow = true; } });
    group.add(obj);
    return obj;
  };
  /* shared base-origin geometries for the scatter pieces */
  const chipGeo = b3sharedGeo("top-chip", () => {
    const pts = [[0.004, 0], [0.033, 0.001], [0.041, 0.010], [0.039, 0.026], [0.027, 0.043], [0.011, 0.054], [0.002, 0.057]]
      .map(q => new THREE.Vector2(q[0], q[1]));
    return new THREE.LatheGeometry(pts, 16);
  });
  const nutGeo = b3sharedGeo("top-nut", () => {
    const g2 = new THREE.DodecahedronGeometry(0.046, 0);
    g2.scale(1, 0.52, 0.82); g2.translate(0, 0.024, 0);
    return g2;
  });
  const crumbGeo = b3sharedGeo("top-crumb", () => {
    const g2 = new THREE.DodecahedronGeometry(0.030, 0);
    g2.scale(1, 0.55, 0.85); g2.translate(0, 0.016, 0);
    return g2;
  });
  const shardGeo = b3sharedGeo("top-shard", () => {
    const g2 = b3rbox(THREE, 0.095, 0.013, 0.062, 0.005);
    g2.translate(0, 0.007, 0);
    return g2;
  });
  const brownieGeos = [0, 1, 2].map(k => b3sharedGeo("top-brownie-" + k, () => {
    const sz = 0.082 + k * 0.014;
    const g2 = b3rbox(THREE, sz, sz * 0.62, sz * 0.85, 0.018);
    g2.translate(0, sz * 0.31, 0);
    return g2;
  }));
  const mangoGeo = b3sharedGeo("top-mango", () => {
    const g2 = b3rbox(THREE, 0.088, 0.070, 0.086, 0.026);
    g2.translate(0, 0.035, 0);
    return g2;
  });
  const marshGeo = b3sharedGeo("top-marsh", () => {
    const pts = [[0.002, 0], [0.052, 0.001], [0.061, 0.008], [0.063, 0.016], [0.062, 0.048], [0.058, 0.058], [0.048, 0.064], [0.002, 0.065]]
      .map(q => new THREE.Vector2(q[0], q[1]));
    return new THREE.LatheGeometry(pts, 20);
  });
  const pearlGeo = b3sharedGeo("top-pearl", () => {
    const g2 = new THREE.SphereGeometry(0.050, 18, 14);
    g2.translate(0, 0.026, 0);
    return g2;
  });
  const pecanGeo = b3sharedGeo("top-pecan", () => {
    const g2 = new THREE.SphereGeometry(0.055, 20, 14);
    const p = g2.attributes.position;
    for (let i = 0; i < p.count; i++){
      let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const taper = x > 0 ? Math.max(0.30, 1 - x * 3.4) : 1;   /* pointed tip at +x */
      const az = Math.atan2(z, y);
      const ridge = 1 - 0.10 * Math.pow(Math.abs(Math.sin(az * 3)), 1.4);
      x *= 1.75; y = y * 0.48 * taper * ridge; z = z * 0.92 * taper * (1 - 0.05 * Math.sin(az * 3));
      p.setXYZ(i, x, y + 0.028, z);
    }
    g2.computeVertexNormals();
    return g2;
  });
  const blueGeo = b3sharedGeo("top-blueberry", () => {
    const g2 = new THREE.SphereGeometry(0.052, 18, 14);
    g2.scale(1, 0.84, 1); g2.translate(0, 0.036, 0);
    return g2;
  });
  const blueCrownGeo = b3sharedGeo("top-bluecrown", () => {
    const g2 = new THREE.ConeGeometry(0.021, 0.018, 5);
    g2.rotateX(Math.PI); g2.translate(0, 0.078, 0);
    return g2;
  });
  const sprinkleGeo = b3sharedGeo("top-sprinkle", () => {
    const g2 = new THREE.CapsuleGeometry(0.013, 0.052, 2, 8);
    g2.rotateZ(Math.PI / 2); g2.translate(0, 0.013, 0);
    return g2;
  });
  if (/^sprinkles$/.test(low)){
    const palette = [0xff5d8a, 0x35b6e8, 0xffc42e, 0x5cb85c, 0xffffff, 0x9b6de8, 0xff7a29, 0xe84e7a];
    const mats = palette.map(c => new THREE.MeshStandardMaterial({ color:c, roughness:0.38 }));
    for (let j = 0; j < 46; j++){
      const m = new THREE.Mesh(sprinkleGeo, mats[j % mats.length]);
      const sc = 0.85 + b3rand(j * 1.3 + ti) * 0.35;
      m.scale.set(sc, 1, sc);
      seatPiece(m, j, 0.12 + b3rand(j * 3.1 + ti) * 0.85, 0.005, 0.22);
    }
  } else if (/chocolate chips/.test(low)){
    const mat = b3phys(THREE, 0x38200f, 0.50, { clearcoat:0.28, clearcoatRoughness:0.38, envMapIntensity:0.55 });
    for (let j = 0; j < 24; j++){
      const m = new THREE.Mesh(chipGeo, mat);
      m.scale.setScalar(0.86 + b3rand(j * 1.7 + ti) * 0.34);
      const tumbled = b3rand(j * 4.3 + ti) < 0.20;
      seatPiece(m, j, 0.10 + b3rand(j * 2.3 + ti) * 0.9, tumbled ? 0.022 : 0.008, tumbled ? 1.25 : 0.18);
    }
  } else if (/crushed nuts/.test(low)){
    const cols = [0xd9b47c, 0xc89a5e, 0xe6c795, 0xa87c46];
    const mats = cols.map(c => new THREE.MeshStandardMaterial({ color:c, roughness:0.9, flatShading:true }));
    for (let j = 0; j < 24; j++){
      const m = new THREE.Mesh(nutGeo, mats[j % mats.length]);
      m.scale.setScalar(0.75 + b3rand(j * 1.9 + ti) * 0.55);
      seatPiece(m, j, 0.10 + b3rand(j * 3.7 + ti) * 0.9, 0.012, 0.30);
    }
  } else if (/brownie bits/.test(low)){
    const mats = [0x3a2119, 0x2e1a13, 0x4a2c1e].map(c => new THREE.MeshStandardMaterial({ color:c, roughness:0.88 }));
    for (let j = 0; j < 12; j++){
      const m = new THREE.Mesh(brownieGeos[j % 3], mats[j % mats.length]);
      seatPiece(m, j, 0.10 + b3rand(j * 2.9 + ti) * 0.88, 0.008, 0.28);
    }
  } else if (/biscoff crumb/.test(low)){
    const mats = [0xb06a34, 0x9a5c2a, 0xc4824a].map(c => new THREE.MeshStandardMaterial({ color:c, roughness:0.9, flatShading:true }));
    for (let j = 0; j < 40; j++){
      const shard = b3rand(j * 2.7 + ti) < 0.3;
      const m = new THREE.Mesh(shard ? shardGeo : crumbGeo, mats[j % mats.length]);
      m.scale.setScalar(shard ? 0.8 + b3rand(j + ti) * 0.5 : 0.65 + b3rand(j + ti) * 0.55);
      seatPiece(m, j, 0.10 + b3rand(j * 4.1 + ti) * 0.92, 0.006, 0.24);
    }
  } else if (/mango cubes/.test(low)){
    const mats = [0xf6a91c, 0xffbe3c, 0xefa00f].map(c => b3phys(THREE, c, 0.32, { clearcoat:0.65, clearcoatRoughness:0.22, envMapIntensity:0.9 }));
    for (let j = 0; j < 12; j++){
      const m = new THREE.Mesh(mangoGeo, mats[j % mats.length]);
      m.scale.setScalar(0.85 + b3rand(j * 1.6 + ti) * 0.3);
      seatPiece(m, j, 0.10 + b3rand(j * 2.7 + ti) * 0.86, 0.010, 0.20);
    }
  } else if (/blueberry/.test(low)){
    const mat = b3phys(THREE, 0x36498a, 0.30, { clearcoat:0.7, clearcoatRoughness:0.18, envMapIntensity:0.9 });
    const crownMat = new THREE.MeshStandardMaterial({ color:0x232c52, roughness:0.85 });
    for (let j = 0; j < 13; j++){
      const g3 = new THREE.Group();
      g3.add(new THREE.Mesh(blueGeo, mat));
      g3.add(new THREE.Mesh(blueCrownGeo, crownMat));
      g3.scale.setScalar(0.88 + b3rand(j * 1.4 + ti) * 0.3);
      seatPiece(g3, j, 0.08 + b3rand(j * 3.3 + ti) * 0.88, 0.014, 0.30);
    }
  } else if (/mini marshmallows/.test(low)){
    const cols = [0xfff3e4, 0xffd7e1, 0xfff0c2, 0xf6cfe2];
    const mats = cols.map(c => b3phys(THREE, c, 0.52, { clearcoat:0.28, clearcoatRoughness:0.5, envMapIntensity:0.6 }));
    for (let j = 0; j < 9; j++){
      const m = new THREE.Mesh(marshGeo, mats[j % mats.length]);
      m.scale.set(0.9 + b3rand(j * 1.5 + ti) * 0.25, 0.9 + b3rand(j * 2.1 + ti) * 0.25, 0.9 + b3rand(j * 1.5 + ti) * 0.25);
      seatPiece(m, j, 0.10 + b3rand(j * 3.1 + ti) * 0.86, 0.008, 0.24);
    }
  } else if (/caramel pearls/.test(low)){
    const mat = b3phys(THREE, 0xb96a1e, 0.13, { clearcoat:1, clearcoatRoughness:0.07, envMapIntensity:1.3 });
    for (let j = 0; j < 10; j++){
      const m = new THREE.Mesh(pearlGeo, mat);
      m.scale.setScalar(0.62 + b3rand(j * 1.8 + ti) * 0.16);
      seatPiece(m, j, 0.10 + b3rand(j * 2.2 + ti) * 0.86, 0.024, 0.12);
    }
  } else if (/pecan praline/.test(low)){
    const mats = [0xa5662f, 0x8f5224, 0xb57a42].map(c => b3phys(THREE, c, 0.38, { clearcoat:0.6, clearcoatRoughness:0.3, envMapIntensity:0.85 }));
    for (let j = 0; j < 12; j++){
      const m = new THREE.Mesh(pecanGeo, mats[j % mats.length]);
      m.scale.setScalar(0.9 + b3rand(j * 1.6 + ti) * 0.3);
      seatPiece(m, j, 0.10 + b3rand(j * 3.4 + ti) * 0.88, 0.010, 0.30);
    }
  }
  return group;
}

function b3addToppings(THREE, root, cfg){
  const topY = cfg.topY, maxR = cfg.maxR, label = cfg.kind;
  const scoopTops = cfg.scoopTops || [];
  const tops = scoopTops;
  const highTop = tops.length ? tops.reduce((a, b) => (b.y > a.y ? b : a), tops[0]) : null;
  const lowTop = tops.length ? tops.reduce((a, b) => (b.y < a.y ? b : a), tops[0]) : null;
  B.toppings.forEach((name, ti) => {
    const low = name.toLowerCase();
    if (low === "whipped cream"){
      if (tops.length && highTop){
        /* perched on the crown of the highest scoop, not sunk into its side */
        const sc = highTop.s || 0.85;
        const cream = b3whippedCream(THREE, 0.90 * (sc / 0.82));
        cream.position.set(highTop.x, highTop.y + 0.01, highTop.z);
        root.add(cream);
      } else {
        const anchor = scoopTops[0] || { x:0, y:topY, z:0 };
        const cream = b3whippedCream(THREE, label === "sundae" ? 1.0 : 0.96);
        cream.position.set(anchor.x * 0.75, anchor.y - 0.03 + (label === "waffle" && !scoopTops.length ? 0.02 : 0), anchor.z * 0.75);
        root.add(cream);
      }
      return;
    }
    if (low === "cherry"){
      const kind2 = label;
      const spots = [];
      if (tops.length){
        const azs = [0.65, 2.45, 4.45], pols = [0.38, 0.52, 0.44];
        tops.slice(0, 3).forEach((t, i) => {
          const sc = t.s || 0.85;
          const cy = t.y - 0.47 * sc + 0.135 * sc, R = 0.545 * sc;
          const az = azs[i % 3] + ti, pol = pols[i % 3];
          const dir = new THREE.Vector3(Math.sin(pol) * Math.cos(az), Math.cos(pol), Math.sin(pol) * Math.sin(az));
          spots.push({
            p: new THREE.Vector3(t.x + dir.x * R, cy + dir.y * R, t.z + dir.z * R).addScaledVector(dir, -0.018),
            n: dir, yaw: i * 1.7 + ti, tilt: 0.10 + i * 0.05
          });
        });
      } else {
        const xz = kind2 === "sundae"
          ? [[0.20, 0.26], [-0.30, 0.10], [0.02, -0.30]]
          : [[0.34, 0.28], [-0.30, -0.34]];
        xz.forEach((q, i) => {
          const n = b3dessertNormal(THREE, kind2, q[0], q[1], [], 0.05);
          spots.push({
            p: new THREE.Vector3(q[0], b3dessertY(kind2, q[0], q[1], [], 0) + 0.004, q[1]).addScaledVector(n, -0.016),
            n, yaw: i * 2.1 + ti, tilt: 0.10
          });
        });
      }
      spots.forEach((sp, i) => {
        const c = b3cherry(THREE, 0.94 + (i === 0 ? 0.08 : 0));
        b3seat(THREE, c, sp.p, sp.n, sp.yaw, sp.tilt);
        root.add(c);
      });
      return;
    }
    if (low === "wafer roll"){
      /* b3waferRoll is centre-origin along Y: compute where it leans and where
         its lower end bites into the ice cream or the base */
      const spots = [];
      const addRoll = (base, dir, L) => {
        dir.normalize();
        spots.push({ p: base.clone().addScaledVector(dir, L / 2), dir: dir.clone(), L });
      };
      if (tops.length){
        let cx = 0, cz = 0;
        tops.forEach(t => { cx += t.x; cz += t.z; });
        cx /= tops.length; cz /= tops.length;
        const picks = tops.length > 1 ? [highTop || tops[0], tops[1]] : [tops[0], tops[0]];
        for (let i = 0; i < 2; i++){
          const an = picks[i], sc = an.s || 0.85;
          let dx = an.x - cx, dz = an.z - cz, m = Math.hypot(dx, dz);
          if (m < 0.06){ dx = i ? 1 : -1; dz = 0; m = 1; }
          dx /= m; dz /= m;
          const L = 0.78 - i * 0.06;
          const cy = an.y - 0.47 * sc + 0.135 * sc, R = 0.545 * sc;
          const dir = new THREE.Vector3(dx * 0.86, 0.52, dz * 0.86).normalize();
          const base = new THREE.Vector3(an.x, cy + R * 0.52, an.z).addScaledVector(dir, -L * 0.30);
          addRoll(base, dir, L);
        }
      } else if (label === "sundae"){
        for (let i = 0; i < 2; i++){
          const az = i ? 1.1 : 3.9, dx = Math.cos(az), dz = Math.sin(az);
          const L = 0.76 - i * 0.05;
          const dir = new THREE.Vector3(dx * 0.88, 0.47, dz * 0.88).normalize();
          const bx = dx * 0.34, bz = dz * 0.34;
          const base = new THREE.Vector3(bx, b3crownY(bx, bz) - 0.04, bz);
          addRoll(base, dir, L);
        }
      } else {
        for (let i = 0; i < 2; i++){
          const dirX = i ? 1 : -1, L = 0.74 - i * 0.05;
          const bx = dirX * 0.32, bz = i ? 0.34 : -0.30;
          const dir = new THREE.Vector3(dirX * 0.88, 0.44, 0.10).normalize();
          const base = new THREE.Vector3(bx, b3waffleTopY(bx, bz) - 0.03, bz);
          addRoll(base, dir, L);
        }
      }
      spots.forEach(sp => {
        const roll = b3waferRoll(THREE, sp.L, 0.085);
        roll.position.copy(sp.p);
        roll.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), sp.dir);
        roll.traverse(m => { if (m.isMesh){ m.castShadow = true; m.receiveShadow = true; } });
        root.add(roll);
      });
      return;
    }
    if (low === "choco sticks"){
      /* b3chocoStick is base-origin (biscuit end at y=0): plant the biscuit end
         into the scoop / base and lean the chocolate-coated end up and out */
      const planted = [];
      if (tops.length){
        const a = lowTop || tops[0];
        const sc = a.s || 0.85, cy = a.y - 0.47 * sc + 0.135 * sc, R = 0.545 * sc;
        for (let i = 0; i < 3; i++){
          const az = 0.55 + i * 0.42 + ti * 0.25, pol = 0.58 + i * 0.07;
          const dir = new THREE.Vector3(Math.sin(pol) * Math.cos(az), Math.cos(pol), Math.sin(pol) * Math.sin(az));
          const p = new THREE.Vector3(a.x + dir.x * R, cy + dir.y * R, a.z + dir.z * R);
          const out = new THREE.Vector3(Math.cos(az), 0, Math.sin(az));
          const axis = dir.clone().multiplyScalar(0.58).addScaledVector(out, 0.78).normalize();
          planted.push({ p: p.addScaledVector(dir, -0.075), dir: axis, L: 0.74 - i * 0.05 });
        }
      } else if (label === "sundae"){
        for (let i = 0; i < 3; i++){
          const az = 0.45 + i * 0.52, x = Math.cos(az) * 0.36, z = Math.sin(az) * 0.36;
          const n = b3dessertNormal(THREE, "sundae", x * 0.5, z * 0.5, [], 0.05);
          const out = new THREE.Vector3(Math.cos(az), 0, Math.sin(az));
          planted.push({
            p: new THREE.Vector3(x, b3crownY(x, z) - 0.07, z),
            dir: n.multiplyScalar(0.55).addScaledVector(out, 0.80).normalize(),
            L: 0.70 - i * 0.05
          });
        }
      } else {
        /* no scoops: sticks lie fanned across the waffle, base ends tucked into
           adjacent pockets, tips lifted clear of the crust */
        for (let i = 0; i < 3; i++){
          const bx = (i - 1) * 0.20, bz = 0.60 - i * 0.07;
          const by = b3waffleTopY(bx, bz) - 0.035;
          const outYaw = -0.35 - i * 0.34;
          const tiltZ = 0.72 + i * 0.05;
          const dir = new THREE.Vector3(Math.sin(tiltZ) * Math.cos(outYaw), Math.cos(tiltZ), Math.sin(tiltZ) * Math.sin(outYaw)).normalize();
          planted.push({ p: new THREE.Vector3(bx, by, bz), dir, L: 0.72 - i * 0.05 });
        }
      }
      planted.forEach(sp => {
        const stick = b3chocoStick(THREE, sp.L, 0.05);
        stick.position.copy(sp.p);
        stick.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), sp.dir);
        stick.traverse(m => { if (m.isMesh){ m.castShadow = true; m.receiveShadow = true; } });
        root.add(stick);
      });
      return;
    }
    if (low === "fresh strawberry"){
      /* b3strawberry is base-origin (blunt tip at y=0, calyx at the top):
         seat each berry on the real surface with a lazy lean */
      const spots = [];
      if (tops.length){
        const azs = [1.7, 3.9, 5.6], pols = [0.62, 0.78, 0.66];
        tops.slice(0, 3).forEach((t, i) => {
          const sc = t.s || 0.85;
          const cy = t.y - 0.47 * sc + 0.135 * sc, R = 0.545 * sc;
          const az = azs[i % 3] + ti * 0.6, pol = pols[i % 3];
          const dir = new THREE.Vector3(Math.sin(pol) * Math.cos(az), Math.cos(pol), Math.sin(pol) * Math.sin(az));
          spots.push({
            p: new THREE.Vector3(t.x + dir.x * R, cy + dir.y * R, t.z + dir.z * R).addScaledVector(dir, -0.028),
            n: dir, yaw: i * 2.3 + ti, tilt: 0.26 + i * 0.10
          });
        });
      } else {
        const xz = label === "sundae"
          ? [[-0.30, 0.24], [0.30, 0.16], [0.02, -0.30]]
          : [[-0.48, 0.36], [0.42, -0.34]];
        xz.forEach((q, i) => {
          const n = b3dessertNormal(THREE, label, q[0], q[1], [], 0.05);
          spots.push({
            p: new THREE.Vector3(q[0], b3dessertY(label === "sundae" ? "sundae" : "waffle", q[0], q[1], [], 0) - 0.018, q[1]),
            n, yaw: i * 2.1 + ti, tilt: 0.30 - i * 0.12
          });
        });
      }
      spots.forEach((sp, i) => {
        const s = b3strawberry(THREE, 0.94 + (i === 0 ? 0.08 : 0));
        b3seat(THREE, s, sp.p, sp.n, sp.yaw, sp.tilt);
        s.traverse(m => { if (m.isMesh){ m.castShadow = true; m.receiveShadow = true; } });
        root.add(s);
      });
      return;
    }
    if (low === "honey drizzle"){
      const mat = new THREE.MeshPhysicalMaterial({
        color:0xc97808, roughness:0.13, metalness:0, clearcoat:0.9, clearcoatRoughness:0.08,
        envMapIntensity:0.62, transparent:true, opacity:0.90, ior:1.48
      });
      const radius = (function(){
        const x = b3t("honey-n", { rep:3 });
        if (x){ mat.normalMap = x; mat.normalScale = new THREE.Vector2(0.22, 0.22); }
        return mat;
      })();
      if (tops.length){
        tops.slice(0, 3).forEach((t, si) => {
          const sc = t.s || 0.85, R = 0.548 * sc;
          const cy = t.y - 0.47 * sc + 0.135 * sc;
          const radial = (u, P, T, U) => U.copy(P).sub(new THREE.Vector3(t.x, cy, t.z)).normalize();
          for (let band = 0; band < 2; band++){
            const ctrl = [];
            const start = si * 1.9 + band * 2.4 + 0.4, sweep = 2.6 + band * 0.7;
            for (let j = 0; j <= 20; j++){
              const u = j / 20, pol = 0.16 + band * 0.36 + u * (0.95 - band * 0.22);
              const az = start + u * sweep;
              const sp = Math.sin(pol), cp = Math.cos(pol);
              const rr = R + 0.010;
              ctrl.push(new THREE.Vector3(t.x + Math.cos(az) * rr * sp, cy + rr * cp, t.z + Math.sin(az) * rr * sp));
            }
            const rib = b3sauceRibbon(THREE, ctrl, {
              material: radius, segs: 64, ring: 8, width: 0.026, thick: 0.015, lift: 0.001,
              endPow: 0.34, thickPow: 0.45, normalAt: radial, uvLen: 6,
              widthFn: u => 0.72 + 0.32 * Math.sin(Math.PI * u) + 0.06 * Math.sin(u * 23 + si)
            });
            root.add(rib);
          }
        });
      } else {
        const kindH = label === "sundae" ? "sundae" : "waffle";
        const normalAt = (u, P, T, U) => U.copy(b3dessertNormal(THREE, kindH, P.x, P.z, [], 0.05));
        const n = kindH === "sundae" ? 3 : 2;
        for (let k2 = 0; k2 < n; k2++){
          const ctrl = [];
          const rot = k2 * 1.15 + 0.3, span = kindH === "sundae" ? 0.44 : 0.62;
          for (let j2 = 0; j2 <= 22; j2++){
            const t = j2 / 22, a = rot + t * Math.PI * 2 * 1.15;
            const r = (0.10 + 0.72 * Math.sin(Math.PI * t)) * span;
            const x = Math.cos(a) * r + (k2 - 1) * 0.08, z = Math.sin(a) * r * 0.9 + (k2 - 1) * 0.16;
            ctrl.push(new THREE.Vector3(x, b3dessertY(kindH, x, z, [], 0) + 0.013, z));
          }
          root.add(b3sauceRibbon(THREE, ctrl, {
            material: radius, segs: 80, ring: 8, width: 0.030, thick: 0.016, lift: 0.001,
            endPow: 0.32, thickPow: 0.45, normalAt, uvLen: 7,
            widthFn: u => 0.78 + 0.26 * Math.sin(Math.PI * u)
          }));
        }
      }
      return;
    }
    b3addToppingScatter(THREE, root, name, ti, { topY, maxR:maxR * 0.94, minR:cfg.minR || 0.16, surface:cfg.kind, scoopTops });
  });
}

/* ---------- shared sauce material & helpers ---------- */
const B3_SHARED_GEO = {};
function b3sharedGeo(key, make){
  if (!B3_SHARED_GEO[key]){ const g = make(); g.userData.b3cached = true; B3_SHARED_GEO[key] = g; }
  return B3_SHARED_GEO[key];
}
function b3sauceMaterial(THREE, matte){
  if (!B.sauce) return null;
  const look = B3_SAUCE_LOOK[B.sauce] || { color:0x4a2412, rough:0.14 };
  /* matte = pools lying flat on the waffle: a broad puddle would otherwise
     mirror the whole studio softbox and wash out to grey, so pools get lower
     clearcoat, higher roughness and a stronger ripple normal to break up the
     highlight into believable wet streaks */
  const m = new THREE.MeshPhysicalMaterial({
    color: look.color, roughness: look.rough + (matte ? 0.08 : 0.03), metalness: 0,
    clearcoat: matte ? 0.38 : 0.55, clearcoatRoughness: matte ? 0.20 : 0.10,
    envMapIntensity: matte ? 0.34 : 0.42, specularIntensity: matte ? 0.62 : 0.72,
    ior: 1.47, sheen: matte ? 0.02 : 0.08, sheenRoughness: 0.40
  });
  m.sheenColor = new THREE.Color(look.color).lerp(new THREE.Color(0xffffff), 0.18);
  const n = b3t("sauce-n", { rep: matte ? 2 : 3 });
  if (n){ m.normalMap = n; m.normalScale = new THREE.Vector2(matte ? 0.42 : 0.36, matte ? 0.42 : 0.36); }
  return m;
}
/* glossy poured ribbon: the wide axis stays flat on the surface (S = T x normal)
   and the thin axis follows the surface normal, so sauce hugs ridges, pockets
   and scoop domes instead of standing up like a paper strip. */
function b3sauceRibbon(THREE, ctrlPts, o){
  o = o || {};
  const segs = o.segs || Math.max(20, Math.min(130, Math.round((ctrlPts.length - 1) * 3.2)));
  const ring = o.ring || 10;
  const curve = o.curve || new THREE.CatmullRomCurve3(ctrlPts, false, "centripetal", 0.5);
  const halfW = o.width == null ? 0.07 : o.width;
  const halfT = o.thick == null ? 0.022 : o.thick;
  const lift = o.lift || 0;
  const flat = o.flat == null ? 0.42 : o.flat;
  const endPow = o.endPow == null ? 0.24 : o.endPow;
  const thickPow = o.thickPow == null ? 0.42 : o.thickPow;
  const wfn = o.widthFn || (() => 1);
  const normalAt = o.normalAt || null;
  const fixUp = o.up || null;
  const P = new THREE.Vector3(), T = new THREE.Vector3(), S = new THREE.Vector3(), N = new THREE.Vector3(), U = new THREE.Vector3();
  const prevS = new THREE.Vector3(1, 0, 0);
  const pos = [], uv = [], idx = [];
  for (let i = 0; i <= segs; i++){
    const u = i / segs;
    const cu = Math.min(0.9992, Math.max(0.0008, u));
    curve.getPointAt(cu, P);
    curve.getTangentAt(cu, T).normalize();
    if (normalAt) normalAt(u, P, T, U);
    else if (fixUp) U.copy(fixUp);
    else U.set(0, 1, 0);
    if (U.lengthSq() < 1e-8) U.set(0, 1, 0);
    S.crossVectors(T, U);
    if (S.lengthSq() < 1e-5) S.copy(prevS).addScaledVector(T, -prevS.dot(T));
    if (S.lengthSq() < 1e-6) S.set(1, 0, 0);
    S.normalize(); prevS.copy(S);
    N.crossVectors(S, T).normalize();
    if (N.dot(U) < 0) N.negate();
    const se = Math.sin(Math.PI * u);
    const wE = Math.max(0.035, Math.pow(Math.max(0, se), endPow));
    const tE = Math.max(0.20, Math.pow(Math.max(0, se), thickPow));
    const w = halfW * wfn(u, T) * wE, th = halfT * tE;
    const px = P.x + N.x * lift, py = P.y + N.y * lift, pz = P.z + N.z * lift;
    for (let j = 0; j < ring; j++){
      const a = j / ring * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
      /* lens cross-section: fullest in the middle, feathering to nothing at the
         edges so the pour melts into the surface instead of standing on a rim */
      const prof = 1 - ca * ca;
      const sw = ca * w, st = (sa < 0 ? -flat : 1) * th * prof;
      pos.push(px + S.x * sw + N.x * st, py + S.y * sw + N.y * st, pz + S.z * sw + N.z * st);
      uv.push(j / ring * 2, u * (o.uvLen || 6));
    }
    if (i < segs){
      for (let j = 0; j < ring; j++){
        const a0 = i * ring + j, b0 = i * ring + (j + 1) % ring;
        const c0 = (i + 1) * ring + j, d0 = (i + 1) * ring + (j + 1) % ring;
        idx.push(a0, c0, b0, b0, c0, d0);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, o.material);
  mesh.castShadow = o.castShadow !== false;
  return mesh;
}
function b3addBead(THREE, root, mat, p, n, r, elong, depth){
  const geo = b3sharedGeo("sauce-bead", () => new THREE.SphereGeometry(1, 16, 12));
  const m = new THREE.Mesh(geo, mat);
  m.position.copy(p);
  const nn = n ? n.clone().normalize() : new THREE.Vector3(0, 1, 0);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), nn);
  m.scale.set(r, r * (elong || 1.2), r * (depth == null ? 0.72 : depth));
  m.castShadow = true;
  root.add(m);
  return m;
}
function b3addPool(THREE, root, mat, x, y, z, rx, ry, rz, rotY, seed){
  const geo = b3sharedGeo("sauce-pool-" + (Math.abs(seed | 0) % 4), () => {
    const sd = Math.abs(seed | 0) % 4;
    const g = new THREE.SphereGeometry(1, 32, 16);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++){
      const px = p.getX(i), py = p.getY(i), pz = p.getZ(i);
      const a = Math.atan2(pz, px), rr = Math.hypot(px, pz);
      const k = 1 + 0.15 * Math.sin(a * 2 + sd * 1.9) + 0.09 * Math.sin(a * 3 - sd * 2.7) + 0.045 * Math.sin(a * 5 + sd * 1.3);
      /* gentle surface undulation on the dome so highlights ripple like wet sauce */
      const wave = 1 + (py > 0 ? 0.085 * Math.sin(px * 3.1 + sd * 1.7) * Math.sin(pz * 2.6 - sd) + 0.035 * Math.sin(px * 5.6 + pz * 4.7 + sd) : 0);
      const yy = py < 0 ? py * 0.22 : py * (0.55 + 0.45 * (1 - 0.35 * rr * rr)) * wave;
      p.setXYZ(i, px * k, yy, pz * k);
    }
    g.computeVertexNormals();
    return g;
  });
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z); m.rotation.y = rotY || 0; m.scale.set(rx, ry, rz);
  m.castShadow = true; root.add(m); return m;
}
/* a thick puddle of sauce poured onto the waffle: an irregular footprint draped
   over the real heightfield (coating ridges, filling pockets) with a fat glossy
   body and a feathered edge that melts into the crust */
function b3drapePool(THREE, mat, cx, cz, rx, rz, rot, seed, thick){
  const AZ = 144, RA = 36;
  const pos = [], uv = [], idx = [];
  const cr = Math.cos(rot), sr = Math.sin(rot);
  const radAt = a => 1 + 0.16 * Math.sin(a * 2 + seed * 1.7) + 0.115 * Math.sin(a * 3 - seed * 2.1 + 0.6)
                      + 0.065 * Math.sin(a * 5 + seed) + 0.032 * Math.sin(a * 8 - seed * 0.7);
  for (let i = 0; i <= RA; i++){
    const r = i / RA;
    const f = 1 - THREE.MathUtils.smoothstep(r, 0.70, 1.0);
    for (let j = 0; j < AZ; j++){
      const a = j / AZ * Math.PI * 2;
      const rr = r * radAt(a);
      const ex = Math.cos(a) * rr * rx, ez = Math.sin(a) * rr * rz;
      let x = cx + ex * cr - ez * sr, z = cz + ex * sr + ez * cr;
      const c = b3clampWaffleXZ(x, z, 0.06); x = c[0]; z = c[1];
      const H = b3waffleTopY(x, z);
      const wave = 0.0045 * Math.sin(x * 10.5 + seed * 2.1) * Math.sin(z * 9.2 - seed * 1.3) * f;
      const lip = 0.012 * Math.exp(-Math.pow((r - 0.90) / 0.07, 2)) * (0.6 + 0.4 * Math.sin(a * 4 + seed));
      const y = H + 0.004 + thick * f + wave + lip * Math.min(1, f * 2.2);
      pos.push(x, y, z);
      uv.push(x * 0.6 + 0.5, z * 0.6 + 0.5);
    }
    if (i < RA){
      for (let j = 0; j < AZ; j++){
        const j2 = (j + 1) % AZ;
        const a0 = i * AZ + j, a1 = i * AZ + j2, b0 = (i + 1) * AZ + j, b1 = (i + 1) * AZ + j2;
        idx.push(a0, a1, b0, a1, b1, b0);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true; mesh.receiveShadow = true;
  return mesh;
}
/* outward normal of the dessert envelope (base + scoop caps) at x,z */
function b3dessertNormal(THREE, kind, x, z, tops, e){
  const h = e || 0.045;
  const dx = b3dessertY(kind, x + h, z, tops, 0) - b3dessertY(kind, x - h, z, tops, 0);
  const dz = b3dessertY(kind, x, z + h, tops, 0) - b3dessertY(kind, x, z - h, tops, 0);
  return new THREE.Vector3(-dx / (2 * h), 1, -dz / (2 * h)).normalize();
}
/* poured coating cap: a glossy shell that follows a surface from its pole down
   to a wavy edge, with longer tongues where the pour ran. pointAt(az, pol)
   returns the surface point (plus any lift) for that direction. */
function b3pourCap(THREE, mat, pointAt, o){
  o = o || {};
  const AZ = o.az || 72, RINGS = o.rings || 12;
  const seed = o.seed || 1.3, pol0 = o.pol0 || 1.05;
  const tongues = o.tongues || [];
  const polEdge = az => {
    let p = pol0 + 0.15 * Math.sin(az * 3 + seed * 1.7) + 0.085 * Math.sin(az * 5 - seed * 2.3) + 0.04 * Math.sin(az * 9 + seed);
    for (let i = 0; i < tongues.length; i++){
      let d = az - tongues[i].az;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      p += tongues[i].len * Math.exp(-(d * d) / (2 * (tongues[i].w || 0.17) * (tongues[i].w || 0.17)));
    }
    return p;
  };
  const pos = [], uv = [], idx = [];
  const rows = RINGS + 2;   /* surface rings + tucked skirt ring */
  for (let i = 0; i < rows; i++){
    const isSkirt = i === rows - 1;
    for (let j = 0; j < AZ; j++){
      const az = j / AZ * Math.PI * 2;
      const pe = polEdge(az);
      let pol, liftK;
      if (isSkirt){ pol = pe + 0.035; liftK = 0.22; }
      else { const u = i / RINGS; pol = Math.pow(u, 0.92) * pe; liftK = 1 - 0.5 * u * u; }
      const p = pointAt(az, pol, liftK);
      pos.push(p.x, p.y, p.z);
      uv.push(j / AZ * 3, pol * 1.4);
    }
    if (i < rows - 1){
      for (let j = 0; j < AZ; j++){
        const a0 = i * AZ + j, b0 = i * AZ + (j + 1) % AZ;
        const c0 = (i + 1) * AZ + j, d0 = (i + 1) * AZ + (j + 1) % AZ;
        /* outward-facing winding: the coating is seen from outside */
        idx.push(a0, b0, c0, b0, d0, c0);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true; mesh.receiveShadow = true;
  mesh.userData.polEdge = polEdge;
  return mesh;
}
/* sauce poured over one scoop (scoop-local space): rides the scoop's real
   bumpy surface via its radial table, covers the top, runs into drip tongues */
function b3drizzleScoop(THREE, sauceMat, geo, seed){
  const g = new THREE.Group(); g.userData.drizzle = true;
  const sd = seed == null ? 1.3 : seed;
  const S = geo && geo.userData && geo.userData.surf;
  const c0 = S ? S.c0 : 0.13;
  const dirOf = (az, pol) => new THREE.Vector3(Math.sin(pol) * Math.cos(az), Math.cos(pol), Math.sin(pol) * Math.sin(az));
  const pointAt = (az, pol, liftK) => {
    const d = dirOf(az, pol);
    const r = (typeof b3scoopSurfR === "function" ? b3scoopSurfR(geo, d.x, d.y, d.z) : 0.535) + 0.020 * (liftK == null ? 1 : liftK);
    return new THREE.Vector3(d.x * r, c0 + d.y * r, d.z * r);
  };
  const tongues = [0.5, 2.5, 4.4].map((a, k) => ({
    az: a + sd * 0.7 + k * 0.35,
    len: 0.23 + 0.11 * b3rand(sd + k * 3.1),
    w: 0.15 + 0.03 * k
  }));
  const cap = b3pourCap(THREE, sauceMat, pointAt, { seed: sd, pol0: 0.88, tongues });
  g.add(cap);
  /* plump beads hanging at the tips of the longest tongues */
  tongues.forEach((tg, k) => {
    if (k === 1) return;
    const pe = cap.userData.polEdge(tg.az);
    const d = dirOf(tg.az, pe);
    const p = pointAt(tg.az, pe, 0.4);
    b3addBead(THREE, g, sauceMat, p, d, 0.042, 1.35, 0.7);
  });
  return g;
}

/* ---------- waffle ---------- */
let b3waffleTopGeoCache = null;
function b3waffleTopGeo(THREE){
  if (b3waffleTopGeoCache) return b3waffleTopGeoCache;
  /* A heightfield waffle top: 5x5 deep pockets, crisp golden ridges, an uneven
     baked crust frame that rolls down into the sides. Footprint 2.52^2.
     Shares B3_W with b3waffleTopY so sauce, pools, drips and toppings sit on
     the same surface the renderer draws. */
  const HALF = B3_W.HALF, CR = B3_W.CR, SEG = 160;
  const LINES = B3_W.LINES, RIDGE_H = B3_W.RIDGE, RIDGEW = B3_W.RIDGEW;
  const smooth = b3smooth01;
  const rrInside = (x, z) => {
    const qx = Math.max(Math.abs(x) - (HALF - CR), 0), qz = Math.max(Math.abs(z) - (HALF - CR), 0);
    return CR - Math.hypot(qx, qz);
  };
  const clampToBoundary = (x, z) => {
    const ax = Math.abs(x), az = Math.abs(z);
    const sx = Math.min(ax, HALF - CR), sz = Math.min(az, HALF - CR);
    const vx = ax - sx, vz = az - sz, l = Math.hypot(vx, vz);
    if (l < 1e-6) return [x, z];
    return [Math.sign(x) * (sx + vx / l * CR), Math.sign(z) * (sz + vz / l * CR)];
  };
  const nearestLine = t => {
    let d = 9;
    for (let i = 0; i < LINES.length; i++){ const q = Math.abs(t - LINES[i]); if (q < d) d = q; }
    return d;
  };
  const ridgeProfile = d => { const t = Math.max(0, Math.min(1, (1 - d / RIDGEW) / 0.62)); return t * t * (3 - 2 * t); };
  const geo = new THREE.PlaneGeometry(HALF * 2, HALF * 2, SEG, SEG);
  geo.rotateX(-Math.PI / 2);
  geo.deleteAttribute("normal");
  const p = geo.attributes.position;
  const uvs = new Float32Array(p.count * 2);
  const cols = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++){
    let x = p.getX(i), z = p.getZ(i);
    if (rrInside(x, z) < 0){ const c = clampToBoundary(x, z); x = c[0]; z = c[1]; }
    const dEdge = rrInside(x, z);
    const gx = ridgeProfile(nearestLine(x)), gz = ridgeProfile(nearestLine(z));
    const gridM = Math.max(gx, gz);
    /* raised crust frame: a thick crisp lip that stands a touch taller than
       the grid ridges and rolls down to the body at the outer edge */
    const frame = 1 - smooth(B3_FRAME.IN0, B3_FRAME.IN1, dEdge);
    const bevel = smooth(0.0, B3_FRAME.BEVEL, dEdge);
    const mask = Math.max(gridM, frame * B3_FRAME.LIFT) * bevel;
    /* micro relief: baked unevenness, small bubbles and a craggy crust rim */
    const n1 = b3vnoise(x * 3.1 + 1.7, 0.4, z * 3.1 - 2.2, 17);
    const n2 = b3vnoise(x * 10.5 - 4.0, 1.3, z * 10.5 + 3.0, 23);
    const n3 = b3vnoise(x * 25.0, 2.2, z * 25.0, 31);
    const n4 = b3vnoise(x * 42.0 + 8.0, 4.1, z * 42.0 - 5.0, 37);
    let h = RIDGE_H * mask;
    h += (0.0085 * n1 + 0.0048 * n2 + 0.0017 * n3) * (0.28 + 0.72 * mask);
    /* craggy raised rim: the outer crust is thicker and baked unevenly */
    h += frame * bevel * (0.010 * n2 + 0.010 * n4 + 0.009 * n1);
    /* pocket centres dip slightly, like a real waffle well */
  if (gridM < 0.02) h -= 0.005 * (1 - Math.min(1, Math.hypot(x, z) / 1.15));
    p.setY(i, h);
    p.setX(i, x); p.setZ(i, z);
    uvs[i * 2] = (x + HALF) / (HALF * 2);
    uvs[i * 2 + 1] = (z + HALF) / (HALF * 2);

    /* baked browning in vertex colours (multiplies the crumb texture):
       deep toasted pocket corners -> warm golden walls -> bright golden ridges,
       with patchy oven browning and a darker crisp crust around the rim */
    const lvl = Math.pow(Math.max(0, Math.min(1, mask / 1.06)), 0.50);
    const t1 = b3vnoise(x * 1.9 + 3.4, 0.7, z * 1.9 + 1.1, 41);
    const t2 = b3vnoise(x * 5.3 - 2.1, 1.9, z * 5.3 + 6.4, 47);
    const toast = Math.max(0, Math.min(1, 0.50 + 0.66 * (t1 - 0.5) + 0.32 * (t2 - 0.5)));
    /* each pocket toasts a little differently, like a real waffle iron; the
       variation fades out up the walls so ridge crowns stay seamless */
    const cellRaw = 0.86 + 0.28 * ((b3vhash(Math.round(x / 0.4 + 4), 3, Math.round(z / 0.4 + 4), 53) + 1) * 0.5);
    const cell = 1 + (cellRaw - 1) * (1 - smooth(0.04, 0.42, gridM));
    let cr = 0.24 + (1.00 - 0.24) * lvl;
    let cg = 0.13 + (0.97 - 0.13) * lvl;
    let cb = 0.05 + (0.56 - 0.05) * lvl;
    /* pocket floors and corners toast darker; the outer crust ring is baked a
       deeper brown while ridge crowns stay honey-gold with mottled toast spots */
    const brown = (1 - 0.30 * (1 - lvl)) * (1 - 0.22 * (1 - smooth(0.02, 0.20, dEdge)));
    const bake = cell * (0.86 + 0.26 * toast);
    cr *= brown * bake;
    cg *= brown * bake * (0.92 + 0.10 * toast);
    cb *= brown * bake * (0.76 + 0.10 * toast);
    cols[i * 3] = Math.max(0, Math.min(1, cr));
    cols[i * 3 + 1] = Math.max(0, Math.min(1, cg));
    cols[i * 3 + 2] = Math.max(0, Math.min(1, cb));
  }
  geo.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
  geo.setAttribute("color", new THREE.BufferAttribute(cols, 3));
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  geo.userData.b3cached = true;
  b3waffleTopGeoCache = geo;
  return geo;
}

function b3buildWaffleBase(THREE, root){
  const look = B3_BASE_LOOK[B.base] || B3_BASE_LOOK["Cream Waffle"];
  /* glazed ceramic plate with a softly rolled rim */
  const plateMat = b3phys(THREE, 0xfffdf8, 0.16, { clearcoat:0.95, clearcoatRoughness:0.12, envMapIntensity:1.05, sheen:0.2 });
  const plateProfile = [
    [0.0, 0.010], [1.48, 0.004], [1.64, 0.020], [1.79, 0.062], [1.850, 0.102],
    [1.836, 0.132], [1.770, 0.146], [1.615, 0.148], [1.450, 0.136], [1.250, 0.128],
    [1.135, 0.124], [0.0, 0.124]
  ].map(q => new THREE.Vector2(q[0], q[1]));
  const plate = new THREE.Mesh(new THREE.LatheGeometry(plateProfile, 96), plateMat);
  plate.castShadow = true; plate.receiveShadow = true; root.add(plate);
  const plateWell = new THREE.Mesh(new THREE.CylinderGeometry(1.14, 1.14, 0.008, 80),
    new THREE.MeshStandardMaterial({ color:0xf7ecdb, roughness:0.42 }));
  plateWell.position.y = 0.128; plateWell.receiveShadow = true; root.add(plateWell);

  /* waffle body: crisp golden sides using the photo edge texture */
  const waffle = new THREE.Group(); root.add(waffle);
  const edgeMap = b3t("waffle-edge-c", { srgb:true, rep:2 });
  const edgeNrm = b3t("waffle-edge-n", { rep:2 });
  const edgeTint = new THREE.Color(look.crust).lerp(new THREE.Color(look.body), 0.10);
  const sideMat = new THREE.MeshPhysicalMaterial({
    color: edgeTint, roughness: 0.70, metalness: 0,
    clearcoat: 0.14, clearcoatRoughness: 0.58, envMapIntensity: 0.55
  });
  if (edgeMap) sideMat.map = edgeMap;
  if (edgeNrm){ sideMat.normalMap = edgeNrm; sideMat.normalScale = new THREE.Vector2(0.9, 0.9); }

  const wt = b3waffleTex(THREE);
  /* neutral warm multiplier: the crumb photo and vertex bake carry the hue,
     so a saturated orange tint here turned the whole waffle terracotta */
  const crumbTint = new THREE.Color(0xb1a98d).lerp(new THREE.Color(look.body), 0.10);
  const topMat = new THREE.MeshPhysicalMaterial({
    color: crumbTint, roughness: 0.58, metalness: 0,
    clearcoat: 0.14, clearcoatRoughness: 0.46, envMapIntensity: 0.42,
    vertexColors: true, sheen: 0.08, sheenRoughness: 0.58
  });
  topMat.sheenColor = new THREE.Color(look.ridge);
  if (wt){ topMat.map = wt.map; topMat.bumpMap = wt.bump; topMat.bumpScale = 2.0; }

  const floorMat = new THREE.MeshPhysicalMaterial({
    color: crumbTint, roughness: 0.82, metalness: 0,
    clearcoat: 0.15, clearcoatRoughness: 0.62, envMapIntensity: 0.6
  });
  if (wt){ floorMat.map = wt.map; floorMat.bumpMap = wt.bump; floorMat.bumpScale = 0.55; }
  const bottomMat = new THREE.MeshStandardMaterial({ color:new THREE.Color(look.crust).multiplyScalar(0.55), roughness:0.9 });

  const bodyGeo = b3rbox(THREE, 2.52, 0.196, 2.52, 0.12);
  const bodyMaterials = [sideMat, sideMat, floorMat, bottomMat, sideMat, sideMat];
  const lowerWaffle = new THREE.Mesh(bodyGeo, bodyMaterials);
  lowerWaffle.position.y = 0.228;
  lowerWaffle.castShadow = true; lowerWaffle.receiveShadow = true; waffle.add(lowerWaffle);

  const fillingLook = B3_WAFFLE_FILL_LOOK[B.filling] || B3_WAFFLE_FILL_LOOK["Chocolate & vanilla cream"];
  const fillingMaterial = color => b3phys(THREE, color, 0.34, {
    clearcoat:0.7, clearcoatRoughness:0.24, sheen:0.55, sheenRoughness:0.4, envMapIntensity:0.8
  });
  const spreadMat = fillingLook.spread === null ? null : fillingMaterial(fillingLook.spread);
  const creamMat = fillingLook.cream === null ? null : fillingMaterial(fillingLook.cream);
  if (spreadMat){
    const spread = new THREE.Mesh(b3rbox(THREE, 2.59, 0.078, 2.59, 0.12), spreadMat);
    spread.position.y = 0.365;
    spread.castShadow = true; spread.receiveShadow = true; waffle.add(spread);
  }
  if (creamMat){
    const cream = new THREE.Mesh(b3rbox(THREE, 2.64, 0.038, 2.64, 0.12), creamMat);
    cream.position.y = 0.405;
    cream.castShadow = true; cream.receiveShadow = true; waffle.add(cream);
  }
  const oozeMat = creamMat || spreadMat;
  if (oozeMat){
    [-0.72, -0.12, 0.48, 0.88].forEach((x, i) => {
      const ooze = new THREE.Mesh(new THREE.SphereGeometry(i === 1 ? 0.105 : 0.078, 20, 14), oozeMat);
      ooze.scale.set(1.12, i === 1 ? 1.48 : 1.25, 0.52);
      ooze.position.set(x, i === 1 ? 0.302 : 0.325, 1.285);
      ooze.castShadow = true; ooze.receiveShadow = true; waffle.add(ooze);
    });
  }

  const upperWaffle = new THREE.Mesh(bodyGeo, bodyMaterials);
  upperWaffle.position.set(B3_TOP_OFFSET.x, B3_W.BASE - 0.098, B3_TOP_OFFSET.z);
  upperWaffle.castShadow = true; upperWaffle.receiveShadow = true; waffle.add(upperWaffle);

  /* The lower waffle face is tucked against the filling; the upper face is the
     customer-facing grid that receives the selected sauce and toppings. */
  const lowerTop = new THREE.Mesh(b3waffleTopGeo(THREE), topMat);
  lowerTop.position.y = B3_LOWER_WAFFLE_TOP;
  lowerTop.castShadow = true; lowerTop.receiveShadow = true; waffle.add(lowerTop);
  const top = new THREE.Mesh(b3waffleTopGeo(THREE), topMat);
  top.position.set(B3_TOP_OFFSET.x, B3_W.BASE, B3_TOP_OFFSET.z);
  top.castShadow = true; top.receiveShadow = true; waffle.add(top);

  /* scattered toasted crumbs on the plate */
  const crumbCols = [look.body, look.ridge, look.crust, 0xd9a25c];
  for (let i = 0; i < 16; i++){
    const a = i * 2.399963 + 0.6, r = 1.13 + b3rand(i + 3) * 0.48;
    const sz = 0.020 + b3rand(i * 2.3 + 1) * 0.026;
    const bit = new THREE.Mesh(new THREE.DodecahedronGeometry(sz, 0),
      new THREE.MeshStandardMaterial({ color: crumbCols[i % crumbCols.length], roughness: 0.86 }));
    bit.scale.set(1, 0.62, 1);
    bit.position.set(Math.cos(a) * r, 0.132 + sz * 0.32, Math.sin(a) * r);
    bit.rotation.set(b3rand(i) * 3, b3rand(i + 2) * 6, b3rand(i + 4) * 3);
    bit.castShadow = true; root.add(bit);
  }
  const mint = b3mintSprig(THREE, 1.05);
  mint.position.set(0.60, b3waffleTopY(0.60, 0.60) + 0.008, 0.60); root.add(mint);
}

function b3clampWaffleXZ(x, z, m){
  const h = B3_W.HALF - (m == null ? 0.05 : m), cr = B3_W.CR, ex = h - cr;
  const sx = x < 0 ? -1 : 1, sz = z < 0 ? -1 : 1;
  let ax = Math.min(Math.abs(x), h), az = Math.min(Math.abs(z), h);
  if (ax > ex && az > ex){
    const dx = ax - ex, dz = az - ex, dl = Math.hypot(dx, dz);
    if (dl > cr){ ax = ex + dx / dl * cr; az = ex + dz / dl * cr; }
  }
  return [sx * ax, sz * az];
}
/* a drip spilling over the waffle rim and down its side, ending in a hanging bead */
function b3waffleEdgeDrip(THREE, root, mat, edge, s, len, rad, seed){
  const HALF = B3_W.HALF;
  const ep = out => {
    if (edge === "front") return { x: s + B3_TOP_OFFSET.x, z: HALF + out + B3_TOP_OFFSET.z, nx: 0, nz: 1, tx: 1, tz: 0 };
    if (edge === "back")  return { x: s + B3_TOP_OFFSET.x, z: -(HALF + out) + B3_TOP_OFFSET.z, nx: 0, nz: -1, tx: 1, tz: 0 };
    if (edge === "right") return { x: HALF + out + B3_TOP_OFFSET.x, z: s + B3_TOP_OFFSET.z, nx: 1, nz: 0, tx: 0, tz: 1 };
    return { x: -(HALF + out) + B3_TOP_OFFSET.x, z: s + B3_TOP_OFFSET.z, nx: -1, nz: 0, tx: 0, tz: 1 };
  };
  const yEnd = B3_W.BASE - len;
  const drift = (b3rand(seed + 2) - 0.5) * 0.12;
  const W = rad * 1.12;
  /* dense samples over the rolled rim smooth the shoulder instead of letting
     the spline overshoot into a hook */
  const topPts = [-0.195, -0.135, -0.080, -0.042].map(d => {
    const e = ep(d);
    return new THREE.Vector3(e.x, b3waffleTopY(e.x, e.z) + 0.012, e.z);
  });
  const side = [
    [-0.002, 0.398], [0.006, 0.389], [0.012, 0.372], [0.017, 0.344],
    [0.019, 0.312], [0.020, 0.276], [0.020, Math.min(0.246, yEnd + 0.040)],
    [0.018, yEnd + 0.012], [0.016, yEnd]
  ].map(q => {
    const e = ep(q[0]);
    return new THREE.Vector3(e.x + e.tx * drift * 0.5, q[1], e.z + e.tz * drift * 0.5);
  });
  const pts = topPts.concat(side);
  const nrm = ep(0.02);
  const outN = new THREE.Vector3(nrm.nx, 0, nrm.nz);
  const ribbon = b3sauceRibbon(THREE, pts, {
    material: mat, segs: 72, ring: 14, width: W, thick: rad * 0.96, flat: 0.78,
    endPow: 0.30, thickPow: 0.42, lift: 0.002, uvLen: 5,
    normalAt: (u, P, T, U) => {
      const k = b3smooth01(0.22, 0.52, u);
      U.set(outN.x * k, 1 - k, outN.z * k).normalize();
    },
    widthFn: u => 0.80 + 0.24 * Math.pow(1 - u, 1.35) + 0.07 * Math.sin(u * 13 + seed)
  });
  root.add(ribbon);
  /* pooled head on the rim and a plump bead at the end of the drip */
  const se = ep(-0.165);
  b3addBead(THREE, root, mat, new THREE.Vector3(se.x, b3waffleTopY(se.x, se.z) + 0.014, se.z), new THREE.Vector3(0, 1, 0), W * 1.02, 1.24, 0.50);
  const end = pts[pts.length - 1];
  b3addBead(THREE, root, mat, new THREE.Vector3(end.x + nrm.nx * 0.008, yEnd - rad * 0.22, end.z + nrm.nz * 0.008), outN, W * 1.22, 1.34, 0.80);
}

function b3buildWaffleSauce(THREE, root){
  const mat = b3.sauceMat; if (!mat) return;
  const poolMat = b3.saucePoolMat || mat;
  const tops = b3scoopTopsFromLayout("waffle", (B.scoops || []).length);
  const kind = "waffle";
  const flowY = (x, z) => b3sauceFlowY(kind, x, z, tops);
  const normalAt = (u, P, T, U) => U.copy(b3sauceNormal(THREE, kind, P.x, P.z, tops, 0.06));

  /* sauce pooled in the exposed pockets of the waffle grid */
  const coverY = (x, z) => b3dessertY(kind, x, z, tops, 0);
  const pcs = [-0.8, -0.4, 0, 0.4, 0.8], pockets = [];
  pcs.forEach(px => pcs.forEach(pz => pockets.push([px, pz])));
  pockets.sort((a, b) => b3rand(a[0] * 7.1 + a[1] * 3.3 + 1.2) - b3rand(b[0] * 7.1 + b[1] * 3.3 + 1.2));
  let pooled = 0;
  for (let i = 0; i < pockets.length && pooled < 8; i++){
    const px = pockets[i][0], pz = pockets[i][1];
    if (coverY(px, pz) - b3waffleTopY(px, pz) > 0.025) continue;   /* buried under a scoop */
    const rx = 0.100 + b3rand(i * 2.3 + 5.1) * 0.030, rz = 0.100 + b3rand(i * 3.1 + 2.7) * 0.028, ry = 0.020 + b3rand(i * 1.7 + 9.3) * 0.008;
    b3addPool(THREE, root, poolMat,
      px + (b3rand(i + 4.4) - 0.5) * 0.022, B3_W.BASE - 0.0005 + ry * 0.15, pz + (b3rand(i + 7.9) - 0.5) * 0.022,
      rx, ry, rz, b3rand(i * 1.3) * 3, pooled);
    pooled++;
  }

  const gridNormal = (u, P, T, U) => U.copy(b3dessertNormal(THREE, kind, P.x, P.z, [], 0.04));
  const drizzleRibbon = (pts, w, seed) => {
    root.add(b3sauceRibbon(THREE, pts, {
      material: mat, segs: 150, ring: 12, width: w, thick: 0.018, lift: 0.003,
      endPow: 0.5, thickPow: 0.55, uvLen: 12,
      widthFn: u => 0.84 + 0.18 * Math.sin(u * Math.PI * 3.1 + seed) + 0.08 * Math.sin(u * 37 + seed)
    }));
  };

  if (!tops.length){
    /* bare waffle: a generous glossy puddle draped over the middle ridges and
       pockets, a couple of smaller spoonfuls, the pockets of sauce caught in
       the wells, and a thin finishing drizzle */
    root.add(b3drapePool(THREE, poolMat, 0.06, 0.02, 0.86, 0.66, 0.30, 2.3, 0.022));
    root.add(b3drapePool(THREE, poolMat, -0.50, 0.60, 0.42, 0.34, 1.10, 4.7, 0.019));
    root.add(b3drapePool(THREE, poolMat, 0.56, -0.50, 0.36, 0.32, 2.20, 6.1, 0.018));
  } else {
    /* with scoops on top, the waffle gets small bright pools of sauce on the
       exposed corners; the scoops carry their own poured coating caps */
    root.add(b3drapePool(THREE, poolMat, -0.58, 0.56, 0.34, 0.26, 1.20, 3.7, 0.019));
    root.add(b3drapePool(THREE, poolMat, 0.60, -0.54, 0.32, 0.26, 2.60, 5.2, 0.018));
  }

  /* glossy drips spilling over the edges and down the sides, ending in beads */
  const drips = [
    ["front", -0.72, 0.150, 0.040], ["front", 0.54, 0.100, 0.032],
    ["right", -0.42, 0.125, 0.038], ["left", 0.58, 0.085, 0.033],
    ["back", 0.18, 0.110, 0.035]
  ];
  drips.forEach((d, i) => b3waffleEdgeDrip(THREE, root, mat, d[0], d[1], d[2], d[3], i * 2.3 + 1.1));
}

function b3mintSprig(THREE, scale){
  const s = scale || 1, g = new THREE.Group();
  const leafMat = new THREE.MeshPhysicalMaterial({ color:0x3f8f45, roughness:0.42, clearcoat:0.5, clearcoatRoughness:0.3, side:THREE.DoubleSide });
  const veinMat = new THREE.MeshStandardMaterial({ color:0x8ccf7e, roughness:0.6 });
  const leaf = (len, wid, rotY, tilt, y) => {
    const shape = new THREE.Shape();
    shape.moveTo(0, 0);
    shape.bezierCurveTo(wid, len * 0.25, wid, len * 0.72, 0, len);
    shape.bezierCurveTo(-wid, len * 0.72, -wid, len * 0.25, 0, 0);
    const geo = new THREE.ShapeGeometry(shape, 10);
    const m = new THREE.Mesh(geo, leafMat);
    m.rotation.set(-Math.PI / 2 + tilt, rotY, 0);
    m.position.y = y;
    m.castShadow = true;
    const v = new THREE.Mesh(new THREE.PlaneGeometry(wid * 0.12, len * 0.8), veinMat);
    v.rotation.copy(m.rotation); v.position.copy(m.position); v.position.y += 0.004;
    g.add(m, v);
  };
  leaf(0.36, 0.12, 0.5, 0.30, 0.0);
  leaf(0.29, 0.10, -0.7, 0.42, 0.0);
  leaf(0.22, 0.08, 2.6, 0.5, 0.0);
  g.scale.setScalar(s);
  return g;
}
/* ---------- sundae ---------- */
function b3buildSundaeBase(THREE, root){
  const look = B3_BASE_LOOK[B.base] || B3_BASE_LOOK["Cream Waffle Sundae"];
  const mat = (color, rough, extra) => b3phys(THREE, color, rough == null ? 0.5 : rough, extra);
  /* creamy filling material: ice-cream photo detail with a soft sheen */
  const creamTex = b3t("scoop-c", { srgb:true, rep:1.6 });
  const creamNrm = b3t("scoop-n", { rep:1.6 });
  const creamRgh = b3t("scoop-r", { rep:1.6 });
  const fillMat = (color, rough) => {
    const m = new THREE.MeshPhysicalMaterial({
      color, roughness: rough, metalness: 0, clearcoat: 0.32, clearcoatRoughness: 0.34,
      sheen: 0.7, sheenRoughness: 0.5, envMapIntensity: 0.75
    });
    m.sheenColor = new THREE.Color(0xfff6e8);
    if (creamTex) m.map = creamTex;
    if (creamNrm){ m.normalMap = creamNrm; m.normalScale = new THREE.Vector2(0.45, 0.45); }
    if (creamRgh) m.roughnessMap = creamRgh;
    return m;
  };
  /* real refractive glass cup */
  const glassMat = new THREE.MeshPhysicalMaterial({
    color:0xf2fbff, roughness:0.04, metalness:0, ior:1.46,
    transmission:0.93, thickness:0.22, envMapIntensity:1.65,
    clearcoat:1, clearcoatRoughness:0.03, specularIntensity:1,
    attenuationColor:new THREE.Color(0xd7eff5), attenuationDistance:2.6
  });
  const glassProfile = [
    new THREE.Vector2(0.48,0.10), new THREE.Vector2(0.56,0.12),
    new THREE.Vector2(0.63,0.20), new THREE.Vector2(0.70,0.56),
    new THREE.Vector2(0.78,1.06), new THREE.Vector2(0.86,1.63),
    new THREE.Vector2(0.91,2.16), new THREE.Vector2(0.925,2.28)
  ];
  const glass = new THREE.Mesh(new THREE.LatheGeometry(glassProfile, 88), glassMat);
  glass.castShadow = true; glass.receiveShadow = true; root.add(glass);
  const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.62, 0.13, 64),
    mat(0xf4fbff, 0.08, { transparent:true, opacity:0.55, metalness:0.02, clearcoat:1, clearcoatRoughness:0.04, envMapIntensity:1.4 }));
  foot.position.y = 0.07; foot.castShadow = true; foot.receiveShadow = true; root.add(foot);
  const footRing = new THREE.Mesh(new THREE.TorusGeometry(0.56, 0.032, 12, 72),
    mat(0xffffff, 0.06, { transparent:true, opacity:0.85, clearcoat:1, envMapIntensity:1.5 }));
  footRing.rotation.x = Math.PI / 2; footRing.position.y = 0.135; root.add(footRing);
  /* rolled glass rim: bright glint where the lip catches the softbox */
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.917, 0.036, 16, 104),
    mat(0xffffff, 0.05, { clearcoat:1, envMapIntensity:1.8 }));
  rim.rotation.x = Math.PI / 2; rim.position.y = 2.278; root.add(rim);
  /* soft reflection streaks on the glass wall so the transparent cup still reads as glass */
  const streakProfile = [
    new THREE.Vector2(0.585,0.28), new THREE.Vector2(0.655,0.64), new THREE.Vector2(0.735,1.14),
    new THREE.Vector2(0.815,1.66), new THREE.Vector2(0.865,2.06)
  ];
  const streakMat = opacity => new THREE.MeshBasicMaterial({
    color:0xffffff, transparent:true, opacity, depthWrite:false, side:THREE.DoubleSide, toneMapped:false
  });
  const streakA = new THREE.Mesh(new THREE.LatheGeometry(streakProfile, 12, -1.08, 0.24), streakMat(0.26));
  const streakB = new THREE.Mesh(new THREE.LatheGeometry(streakProfile, 8, 0.72, 0.13), streakMat(0.16));
  root.add(streakA, streakB);

  /* layered filling seen through the glass: dark fruit/crumb base, pale cream, soft cream crown */
  const isDarkBase = /Oreo|Nutella/i.test(B.base);
  const fillDark = new THREE.Color(look.sundae).lerp(new THREE.Color(look.crumb), isDarkBase ? 0.35 : 0.55);
  const fillLight = new THREE.Color(look.sundae).lerp(new THREE.Color(0xfff3dc), isDarkBase ? 0.42 : 0.62);
  const fillMid = new THREE.Color(look.sundae).lerp(new THREE.Color(0xfff6e6), isDarkBase ? 0.26 : 0.40);
  const darkLayer = new THREE.Mesh(new THREE.LatheGeometry([
    new THREE.Vector2(0.01,0.18), new THREE.Vector2(0.47,0.18), new THREE.Vector2(0.535,0.24),
    new THREE.Vector2(0.605,0.58), new THREE.Vector2(0.665,0.94), new THREE.Vector2(0.01,0.94)
  ], 64), fillMat(fillDark, 0.72));
  darkLayer.castShadow = true; darkLayer.receiveShadow = true; root.add(darkLayer);
  const lightLayer = new THREE.Mesh(new THREE.LatheGeometry([
    new THREE.Vector2(0.01,0.90), new THREE.Vector2(0.655,0.90), new THREE.Vector2(0.705,1.06),
    new THREE.Vector2(0.775,1.50), new THREE.Vector2(0.815,1.70), new THREE.Vector2(0.01,1.70)
  ], 64), fillMat(fillLight, 0.62));
  lightLayer.castShadow = true; lightLayer.receiveShadow = true; root.add(lightLayer);
  const crown = new THREE.Mesh(new THREE.SphereGeometry(0.80, 64, 40), fillMat(fillMid, 0.58));
  crown.scale.set(1, 0.42, 1); crown.position.y = 1.86;
  crown.castShadow = true; crown.receiveShadow = true; root.add(crown);

  /* crunchy crumble bed at the bottom */
  const crumbMat = mat(look.crumb, 0.9);
  const crumbs = new THREE.Mesh(new THREE.CylinderGeometry(0.50, 0.455, 0.10, 48), crumbMat);
  crumbs.position.y = 0.245; root.add(crumbs);
  for (let i = 0; i < 24; i++){
    const a = i * 2.399, r = 0.12 + b3rand(i + 5) * 0.34;
    const bit = new THREE.Mesh(new THREE.DodecahedronGeometry(0.024 + b3rand(i + 8) * 0.026, 0),
      i % 3 === 0 ? mat(look.crumb, 0.9) : mat(0xd0a06a, 0.88));
    bit.position.set(Math.cos(a) * r, 0.30 + b3rand(i + 2) * 0.08, Math.sin(a) * r);
    bit.rotation.set(b3rand(i) * 2, b3rand(i + 1) * 2, b3rand(i + 3) * 2);
    bit.castShadow = true; root.add(bit);
  }
  /* fruit slices pressed against the inside of the glass in the creamy layer */
  const fruitCols = [0xf4a72a, 0xe2425c, 0xffd15c, 0xee6a7a, 0xf7b93e];
  for (let i = 0; i < 12; i++){
    const a = i / 12 * Math.PI * 2 + 0.35;
    const y = 1.14 + (i % 3) * 0.17 + b3rand(i + 21) * 0.05;
    const fillR = 0.705 + (y - 1.06) * 0.163;
    const sz = 0.09 + b3rand(i + 12) * 0.045;
    const thick = sz * 0.36;
    const rad = fillR + thick * 0.5 + 0.006;
    const piece = new THREE.Mesh(b3rbox(THREE, sz, sz * 0.72, thick, 0.024),
      mat(fruitCols[i % fruitCols.length], 0.34, { clearcoat:0.6, clearcoatRoughness:0.18 }));
    piece.position.set(Math.cos(a) * rad, y, Math.sin(a) * rad);
    piece.rotation.y = -a + Math.PI / 2; piece.rotation.z = b3rand(i + 4) * 0.9 - 0.45;
    root.add(piece);
  }
  /* fruit / crumble pieces pressed against the glass in the seam between the layers */
  const chunkCols = [0xf6b42a, 0xf18a2b, 0xd94361, 0xffd36a];
  const chunkA = new THREE.Color(look.crumb);
  for (let i = 0; i < 16; i++){
    const a = i / 16 * Math.PI * 2 + 0.2;
    const y = 0.93 + b3rand(i + 3) * 0.15;
    const rad = 0.685 + (y - 0.93) * 0.26 + b3rand(i + 9) * 0.025;
    const col = (B.base.indexOf("Oreo") >= 0 || B.base.indexOf("Nutella") >= 0)
      ? new THREE.Color(i % 3 ? look.crumb : 0x5a3a2a).lerp(chunkA, 0.4).getHex()
      : chunkCols[i % chunkCols.length];
    const sz = 0.05 + b3rand(i + 4) * 0.035;
    const bit = new THREE.Mesh(b3rbox(THREE, sz, sz * 0.9, sz * 0.9, 0.015), mat(col, 0.42, { clearcoat:0.5 }));
    bit.position.set(Math.cos(a) * rad, y, Math.sin(a) * rad);
    bit.rotation.set(b3rand(i) * 2, a, b3rand(i + 6) * 2);
    bit.castShadow = true; root.add(bit);
  }
  /* mint sprig tucked onto the cream crown as a garnish (no table for the glass to sit on) */
  const mint = b3mintSprig(THREE, 0.92);
  mint.position.set(0.50, 2.075, -0.26); mint.rotation.set(0.10, 0.65, -0.22); root.add(mint);
}

/* outer radius of the lathe glass wall at height y (matches b3buildSundaeBase) */
function b3glassRadiusAt(y){
  const P = [[0.70, 0.56], [0.78, 1.06], [0.86, 1.63], [0.91, 2.16], [0.925, 2.28]];
  if (y <= P[0][1]) return P[0][0];
  for (let i = 0; i < P.length - 1; i++){
    if (y <= P[i + 1][1]){
      const t = (y - P[i][1]) / (P[i + 1][1] - P[i][1]);
      return P[i][0] + (P[i + 1][0] - P[i][0]) * t;
    }
  }
  return P[P.length - 1][0];
}
function b3buildSundaeSauce(THREE, root){
  const mat = b3.sauceMat; if (!mat) return;
  const tops = b3scoopTopsFromLayout("sundae", (B.scoops || []).length);
  const kind = "sundae";
  const envY = (x, z) => b3sauceFlowY(kind, x, z, tops);
  const envNormal = (u, P, T, U) => U.copy(b3sauceNormal(THREE, kind, P.x, P.z, tops, 0.06));

  /* 1. sauce poured in a wavy ring around the crown shoulder (rides over scoop bases) */
  const ring = [], RN = 42, a0 = 0.35, turn = Math.PI * 2 + 0.16;
  for (let i = 0; i <= RN + 2; i++){
    const u = i / (RN + 2), a = a0 + u * turn;
    const rr = 0.745 + 0.036 * Math.sin(a * 3 + 0.4) + 0.020 * Math.sin(a * 5 - 1.1);
    const x = Math.cos(a) * rr, z = Math.sin(a) * rr;
    ring.push(new THREE.Vector3(x, envY(x, z) + 0.017, z));
  }
  root.add(b3sauceRibbon(THREE, ring, {
    material: mat, segs: 136, ring: 12, width: 0.074, thick: 0.027, lift: 0.005,
    normalAt: envNormal, endPow: 0.22, thickPow: 0.4, uvLen: 16,
    widthFn: u => 0.78 + 0.24 * Math.sin(u * Math.PI * 2 * 5 + 0.7) + 0.10 * Math.sin(u * 61 + 1.3)
  }));

  /* 2. bare crown: sauce poured over the top as a coating cap with drip tongues
     running down towards the glass (the streams in section 3 continue them) */
  if (!tops.length){
    const C = { x:0, y:1.86, z:0 }, RX = 0.82, RY = 0.348, RZ = 0.82;
    const crownPoint = (az, pol, liftK) => {
      const sp = Math.sin(pol), cp = Math.cos(pol);
      const lift = 0.012 * (liftK == null ? 1 : liftK);
      return new THREE.Vector3(
        C.x + sp * Math.cos(az) * (RX + lift),
        C.y + cp * (RY + lift * 0.4),
        C.z + sp * Math.sin(az) * (RZ + lift)
      );
    };
    const cap = b3pourCap(THREE, mat, crownPoint, {
      seed: 2.9, pol0: 1.22, az: 72, rings: 12,
      tongues: [0.7, 2.8, 4.6].map((a, k) => ({ az: a, len: 0.34 + 0.10 * b3rand(k * 3.3 + 1), w: 0.17 }))
    });
    root.add(cap);
  }

  /* 3. thick streams spilling over the crown edge and down the inside of the glass */
  const freeAt = (a, r) => {
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    return tops.every(t => {
      const sc = t.s || 0.85, R = 0.535 * sc, dx = x - t.x, dz = z - t.z;
      return dx * dx + dz * dz > R * R * 0.94;
    });
  };
  const cand = [];
  for (let i = 0; i < 24; i++){ const a = i / 24 * Math.PI * 2 + 0.26; if (freeAt(a, 0.842)) cand.push(a); }
  const streams = [];
  const want = 6;
  if (cand.length >= want){
    for (let i = 0; i < want; i++) streams.push(cand[Math.floor((i + 0.35) * cand.length / want)]);
  } else {
    cand.forEach(a => streams.push(a));
    for (let i = 0; streams.length < want && i < 12; i++) streams.push(i / 12 * Math.PI * 2 + 0.1);
  }
  streams.forEach((sa, k) => {
    const len = 0.34 + 0.34 * b3rand(k * 3.7 + 2.1) + (k % 2 ? 0.08 : 0);
    const drift = (b3rand(k * 5.3 + 1.4) - 0.5) * 0.30;
    const yEnd = Math.max(1.05, 1.87 - len);
    const ctrl = [];
    const pushAt = (r, y, a) => ctrl.push(new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r));
    let a = sa;
    [0.735, 0.775, 0.810, 0.838].forEach((rr, i) => {
      const aa = a + (i > 1 ? drift * 0.05 * (i - 1) : 0);
      const x = Math.cos(aa) * rr, z = Math.sin(aa) * rr;
      pushAt(rr, Math.max(envY(x, z), i >= 2 ? 1.862 : 0) + 0.018, aa);
    });
    a += drift * 0.10;
    pushAt(b3glassRadiusAt(1.845) - 0.036, 1.845, a);
    const ys = [1.79, 1.70, 1.60, 1.50, 1.40, 1.30, 1.20, 1.10];
    for (let i = 0; i < ys.length; i++){
      const y = ys[i];
      if (y < yEnd + 0.035) break;
      const t = (1.845 - y) / Math.max(0.05, 1.845 - yEnd);
      const aa = a + drift * t + 0.045 * Math.sin(t * 7 + k * 1.3);
      pushAt(b3glassRadiusAt(y) - 0.036, y, aa);
    }
    const last = ctrl[ctrl.length - 1];
    const aEnd = Math.atan2(last.z, last.x) + drift * 0.04;
    pushAt(b3glassRadiusAt(yEnd) - 0.033, yEnd, aEnd);
    const outN = new THREE.Vector3(Math.cos(sa), 0, Math.sin(sa));
    const stream = b3sauceRibbon(THREE, ctrl, {
      material: mat, segs: 70, ring: 12, width: 0.048 + (k % 3) * 0.008, thick: 0.024, flat: 0.60, lift: 0.004,
      endPow: 0.26, thickPow: 0.42, uvLen: 7,
      widthFn: u => 0.86 + 0.22 * Math.pow(1 - u, 1.4) + 0.08 * Math.sin(u * 15 + k * 2),
      normalAt: (u, P, T, U) => {
        const n = b3sauceNormal(THREE, kind, P.x, P.z, tops, 0.06);
        const k2 = b3smooth01(0.16, 0.46, u);
        const rl = Math.hypot(P.x, P.z) || 1;
        const rx = P.x / rl, rz = P.z / rl;
        U.set(n.x * (1 - k2) + rx * k2, n.y * (1 - k2) + 0.0005, n.z * (1 - k2) + rz * k2).normalize();
      }
    });
    root.add(stream);
    /* pooled bead hanging at the bottom of each stream */
    const pb = ctrl[ctrl.length - 1];
    const ar = Math.atan2(pb.z, pb.x);
    const nb = new THREE.Vector3(Math.cos(ar), 0, Math.sin(ar));
    b3addBead(THREE, root, mat, new THREE.Vector3(pb.x, pb.y - 0.020, pb.z), nb, 0.046 + (k % 3) * 0.006, 1.36, 0.62);
    /* pooled start drop where the stream leaves the ring */
    const p0 = ctrl[0];
    b3addBead(THREE, root, mat, new THREE.Vector3(p0.x, p0.y + 0.004, p0.z), envNormal(0, p0, null, new THREE.Vector3()), 0.048, 1.0, 0.5);
  });
}

/* ============================================================
   Scene, camera, gestures, render loop
   ============================================================ */
function b3syncTools(){
  if (!b3) return;
  const spin = document.querySelector('#v-build [data-b3action="spin"]');
  if (spin){
    spin.setAttribute("aria-pressed", String(!!b3.autoSpin));
    spin.title = b3.autoSpin ? "Pause auto-spin" : "Resume auto-spin";
    spin.setAttribute("aria-label", spin.title);
    spin.innerHTML = b3.autoSpin ? B3_ICON.pause : B3_ICON.play;
  }
}
function b3clampZoom(z){ return Math.max(0.62, Math.min(1.65, z)); }
function b3applyCam(instant){
  if (!b3) return;
  const wantDist = b3.baseDist / b3.zoom;
  if (!b3.camCur) b3.camCur = { x:b3.target.x, y:b3.target.y, z:b3.target.z, dist:wantDist };
  else if (instant !== false){
    b3.camCur.x = b3.target.x; b3.camCur.y = b3.target.y; b3.camCur.z = b3.target.z; b3.camCur.dist = wantDist;
  }
  b3.cam.position.set(b3.camCur.x, b3.camCur.y, b3.camCur.z).addScaledVector(b3.camDir, b3.camCur.dist);
  b3.cam.lookAt(b3.camCur.x, b3.camCur.y, b3.camCur.z);
  b3.cam.updateMatrixWorld(true);
}
function b3camStep(dt){
  if (!b3 || !b3.camCur) return;
  const wantDist = b3.baseDist / b3.zoom;
  const k = 1 - Math.exp(-Math.min(dt, 0.05) * 9);
  b3.camCur.x += (b3.target.x - b3.camCur.x) * k;
  b3.camCur.y += (b3.target.y - b3.camCur.y) * k;
  b3.camCur.z += (b3.target.z - b3.camCur.z) * k;
  b3.camCur.dist += (wantDist - b3.camCur.dist) * k;
  b3applyCam(false);
}

function b3clearFx(){
  if (!b3 || !b3.fx) return;
  b3.fx.children.slice().forEach(o => {
    b3.fx.remove(o);
    if (o.geometry) o.geometry.dispose();
    if (o.material) o.material.dispose();
  });
}
function b3serve(){
  if (!b3 || !window.THREE) return;
  const THREE = window.THREE;
  b3.serveT = 0; b3.autoSpin = true; b3.vel = 0; b3syncTools();
  b3clearFx();
  const box = new THREE.Box3().setFromObject(b3.group);
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  const spread = Math.max(size.x, size.z) * 0.58 + 0.26;
  const palette = [0xffd166, 0xfff3c4, 0xffb020, 0xffffff, 0xffe08a];
  for (let i = 0; i < 28; i++){
    const geo = i % 3 === 0
      ? new THREE.OctahedronGeometry(0.05 + Math.random() * 0.04, 0)
      : new THREE.SphereGeometry(0.032 + Math.random() * 0.024, 8, 6);
    const mat = new THREE.MeshBasicMaterial({
      color:palette[i % palette.length], transparent:true, opacity:0.95, toneMapped:false, depthWrite:false
    });
    const m = new THREE.Mesh(geo, mat);
    const a = Math.random() * Math.PI * 2, r = 0.12 + Math.random() * spread;
    m.position.set(center.x + Math.cos(a) * r, Math.max(center.y + 0.15, box.max.y - 0.3) + Math.random() * 0.22, center.z + Math.sin(a) * r);
    m.userData.v = { x:Math.cos(a) * 0.34 * (0.35 + Math.random()), y:0.9 + Math.random() * 0.85, z:Math.sin(a) * 0.34 * (0.35 + Math.random()) };
    m.userData.age = 0; m.userData.life = 0.72 + Math.random() * 0.5;
    b3.fx.add(m);
  }
  const btn = document.querySelector('#v-build [data-b3action="serve"]');
  if (btn){
    btn.classList.remove("is-busy"); void btn.offsetWidth; btn.classList.add("is-busy");
    setTimeout(() => btn.classList.remove("is-busy"), 680);
  }
  const hint = $("b3hint");
  if (hint) hint.classList.add("quiet");
}
function b3cycleView(){
  if (!b3) return null;
  const views = [
    { rx:0.16, zoom:1.00, label:"Classic view" },
    { rx:0.44, zoom:1.16, label:"Closer look" },
    { rx:0.04, zoom:0.92, label:"Low angle" }
  ];
  b3.viewIdx = ((b3.viewIdx || 0) + 1) % views.length;
  const v = views[b3.viewIdx];
  b3.rx = v.rx; b3.zoom = v.zoom; b3.vel = 0; b3.ry = (b3.ry || 0) + 0.5;
  const btn = document.querySelector('#v-build [data-b3action="view"]');
  if (btn){
    btn.title = "Camera angle " + (b3.viewIdx + 1) + " of 3 \u00b7 " + v.label;
    btn.setAttribute("aria-label", btn.title);
  }
  return v;
}
function b3resetView(){
  if (!b3) return;
  b3.ry = 0.42; b3.rx = 0.16; b3.zoom = 1; b3.vel = 0; b3.serveT = 1; b3.viewIdx = 0;
  b3.group.position.y = 0;
  if (b3.root) b3.root.position.y = 0;
  const vb = document.querySelector('#v-build [data-b3action="view"]');
  if (vb){ vb.title = "Camera angle 1 of 3 \u00b7 Classic view"; vb.setAttribute("aria-label", vb.title); }
  b3applyCam(true);
}

function b3cleanupSparkles(dt){
  if (!b3 || !b3.fx || !b3.fx.children.length) return;
  const d = dt || 0.016;
  b3.fx.children.slice().forEach(m => {
    const u = m.userData; u.age += d;
    m.position.x += u.v.x * 60 * d; m.position.y += u.v.y * 60 * d; m.position.z += u.v.z * 60 * d;
    u.v.y -= 1.15 * d;
    const k = 1 - u.age / u.life;
    if (k <= 0){
      b3.fx.remove(m); if (m.geometry) m.geometry.dispose(); if (m.material) m.material.dispose();
    } else {
      m.material.opacity = Math.min(1, k * 1.7);
      m.rotation.x += 3.3 * d; m.rotation.y += 4.2 * d;
      const s = 0.7 + k * 0.6; m.scale.setScalar(s);
    }
  });
}

const B3_EASE = {
  outBack(t){ const c1 = 1.55, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); },
  outCubic(t){ return 1 - Math.pow(1 - t, 3); },
  inOut(t){ return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
};
const B3_LAYOUT = {
  waffle: {
    /* stored at the original grid height; b3scoopLayout lifts them onto the top layer */
    1: [[0, 0.506, 0, 0.88]],
    2: [[-0.40, 0.500, 0.06, 0.84], [0.40, 0.500, -0.05, 0.84]],
    3: [[0, 0.631, -0.16, 0.82], [-0.50, 0.491, 0.26, 0.78], [0.50, 0.491, 0.24, 0.78]]
  },
  sundae: {
    1: [[0, 2.26, 0, 1.04]],
    2: [[-0.32, 2.24, 0.05, 0.98], [0.32, 2.24, -0.04, 0.98]],
    3: [[0, 2.50, -0.12, 0.94], [-0.34, 2.22, 0.14, 0.90], [0.34, 2.22, 0.11, 0.90]]
  }
};
function b3scoopLayout(kind, count){
  const layout = (B3_LAYOUT[kind] && B3_LAYOUT[kind][count]) || [];
  const waffleLift = kind === "waffle" ? B3_W.BASE - B3_LOWER_WAFFLE_TOP : 0;
  return layout.map(sp => [sp[0], sp[1] + waffleLift, sp[2], sp[3]]);
}
function b3scoopTopsFromLayout(kind, count){
  return b3scoopLayout(kind, count).map(sp => ({ x:sp[0], y:sp[1] + 0.47 * sp[3], z:sp[2], s:sp[3] }));
}
function b3disposeObject(obj){
  (obj.children || []).slice().forEach(c => b3disposeObject(c));
  if (obj.geometry && !(obj.geometry.userData && obj.geometry.userData.b3cached)) obj.geometry.dispose();
  if (obj.material){
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    mats.forEach(m => { if (m && m.dispose && !(m.userData && m.userData.b3cached)) m.dispose(); });
  }
}
function b3clearGroup(g){
  if (!g) return;
  g.children.slice().forEach(c => { g.remove(c); b3disposeObject(c); });
}
function b3scoopMaterial(THREE, name){
  const f = b3findScoop(name); if (!f) return null;
  if (!b3.scoopMats) b3.scoopMats = {};
  if (!b3.scoopMats[name]){
    const m = b3scoopMat(THREE, f[2], name);
    if (m){ m.userData.b3cached = true; b3.scoopMats[name] = m; }
  }
  const mm = b3.scoopMats[name];
  /* the photo maps decode asynchronously: a flavour first built before its
     scoop textures arrived keeps a map-less cached material unless we top it up */
  if (mm && !(mm.map && mm.normalMap && mm.roughnessMap && mm.bumpMap)){
    const hadMap = !!mm.map, hadN = !!mm.normalMap, hadR = !!mm.roughnessMap;
    const c = b3t("scoop-c", {srgb:true, rep:1.9}); if (c && !mm.map) mm.map = c;
    const n = b3t("scoop-n", {rep:1.9}); if (n && !mm.normalMap) mm.normalMap = n;
    const r = b3t("scoop-r", {rep:1.9});
    if (r && !mm.roughnessMap) mm.roughnessMap = r;
    if (!mm.bumpMap && typeof b3scoopBumpTex === "function"){
      mm.bumpMap = b3scoopBumpTex(THREE); mm.bumpScale = 1.25;
    }
    if ((!hadMap && mm.map) || (!hadN && mm.normalMap) || (!hadR && mm.roughnessMap)) mm.needsUpdate = true;
  }
  return mm;
}
function b3stripDrizzle(mesh){
  mesh.children.slice().forEach(c => {
    if (c.userData && c.userData.drizzle){
      mesh.remove(c);
      c.traverse(o => { if (o.geometry) o.geometry.dispose(); });
    }
  });
}
function b3applyDrizzle(THREE){
  if (!b3 || !b3.slots) return;
  b3.slots.forEach(slot => {
    if (!slot || !slot.mesh) return;
    b3stripDrizzle(slot.mesh);
    if (b3.sauceMat && !slot.leaving) slot.mesh.add(b3drizzleScoop(THREE, b3.sauceMat, slot.mesh.geometry, 1.3 + (slot.mesh.userData.slot || 0) * 2.17 + String(slot.name || "").length * 0.31));
  });
}
function b3trackPop(slot){ if (!b3.pops) b3.pops = []; if (b3.pops.indexOf(slot) < 0) b3.pops.push(slot); }
function b3untrackPop(slot){ const i = (b3.pops || []).indexOf(slot); if (i >= 0) b3.pops.splice(i, 1); }
function b3refreshScoopMeshes(){
  b3.scoopMeshes = (b3.slots || []).filter(s => s && s.mesh && !s.leaving).map(s => s.mesh);
}

/* Reconcile the scoop meshes with the wanted flavours.
   Existing scoops are kept (and glide to their new place); only a newly
   added flavour gets a pop-in, and removed ones shrink away. */
function b3syncScoops(THREE, names){
  if (!b3.slots) b3.slots = [null, null, null];
  if (!b3.parts || !b3.parts.scoops) return;
  const old = b3.slots;
  const used = new Set();
  const next = [null, null, null];
  const kind = B.kind;
  const layout = b3scoopLayout(kind, names.length);
  names.slice(0, 3).forEach((name, i) => {
    const f = b3findScoop(name); if (!f) return;
    const sp = layout[i] || (kind === "waffle" ? [0, 0.735, 0, 0.88] : [0, 2.2, 0, 0.9]);
    const rot = kind === "waffle" ? [0.1 * i, i * 1.15, (i - 1) * 0.08] : [0.08 * i, 0.8 * i + i * 0.3, 0.04];
    let slot = (old[i] && old[i].mesh && !old[i].leaving && old[i].name === name) ? old[i] : null;
    if (!slot){
      for (let j = 0; j < 3; j++){
        const s = old[j];
        if (s && s.mesh && !s.leaving && !used.has(s) && s.name === name){ slot = s; break; }
      }
    }
    const toPos = new THREE.Vector3(sp[0], sp[1], sp[2]);
    if (slot){
      used.add(slot);
      const m = slot.mesh;
      m.userData.slot = i;
      const moving = m.position.distanceToSquared(toPos) > 1e-5 || Math.abs(m.scale.x - sp[3]) > 0.01;
      if (moving){
        b3untrackPop(slot);
        const wasSmall = m.scale.x < sp[3] * 0.6;
        slot.anim = { mode:wasSmall ? "in" : "move", t:0, dur:wasSmall ? 0.36 : 0.30,
          fromPos:m.position.clone(), toPos:toPos.clone(), fromScale:m.scale.x, toScale:sp[3] };
        b3trackPop(slot);
      }
      slot.sp = sp; slot.targetScale = sp[3]; slot.name = name;
      m.rotation.set(rot[0], rot[1], rot[2]);
      next[i] = slot;
      return;
    }
    const mat = b3scoopMaterial(THREE, name);
    const seed = (kind === "waffle" ? 1.3 : 3.4) + i * (kind === "waffle" ? 2.7 : 4.2);
    const sharp = /chocolate|choco|nutella|brownie|oreo/i.test(String(name));
    const geo = b3scoopGeo(THREE, seed, sharp);
    geo.userData.b3cached = true;
    const m = new THREE.Mesh(geo, mat);
    m.position.copy(toPos); m.rotation.set(rot[0], rot[1], rot[2]);
    m.scale.setScalar(0.01);
    m.castShadow = true; m.receiveShadow = true;
    m.userData.scoop = name; m.userData.slot = i;
    b3.parts.scoops.add(m);
    if (typeof b3addChips === "function") b3addChips(THREE, m, name, seed);
    /* spawn just above the resting spot: a frozen frame must never look detached */
    const fromPos = toPos.clone();
    fromPos.y += 0.05;
    fromPos.z += 0.03;
    slot = { mesh:m, name, sp, targetScale:sp[3], leaving:false, anim:{ mode:"in", t:0, dur:0.50,
      fromPos, toPos:toPos.clone(), fromScale:0.01, toScale:sp[3] } };
    b3trackPop(slot);
    next[i] = slot;
  });
  old.forEach(s => {
    if (!s || !s.mesh || s.leaving || used.has(s)) return;
    s.leaving = true;
    b3untrackPop(s);
    s.anim = { mode:"out", t:0, dur:0.22, fromScale:s.mesh.scale.x };
    b3trackPop(s);
  });
  b3.slots = next;
  b3refreshScoopMeshes();
}

function b3syncSauce(THREE){
  if (!b3.parts) return;
  b3clearGroup(b3.parts.sauce);
  if (b3.parts.scoops) b3.parts.scoops.children.forEach(m => { if (m.userData && m.userData.scoop) b3stripDrizzle(m); });
  if (b3.sauceMat){ b3.sauceMat.dispose(); b3.sauceMat = null; }
  if (b3.saucePoolMat){ b3.saucePoolMat.dispose(); b3.saucePoolMat = null; }
  b3.sauceMat = b3sauceMaterial(THREE);
  b3.saucePoolMat = b3sauceMaterial(THREE, true);
  if (!b3.sauceMat) return;
  if (B.kind === "waffle") b3buildWaffleSauce(THREE, b3.parts.sauce);
  else b3buildSundaeSauce(THREE, b3.parts.sauce);
  b3applyDrizzle(THREE);
}

/* portion sizes: a half portion is a visibly smaller serve (about 45% of the
   volume of a full one), scaled around the plate so seating is unchanged */
const B3_SIZE_SCALE = { Full: 1, Half: 0.68 };
function b3sizeScale(size){ return B3_SIZE_SCALE[size] || 1; }
function b3syncToppings(THREE){
  if (!b3.parts) return;
  const g = b3.parts.toppings;
  b3clearGroup(g);
  const tops = b3scoopTopsFromLayout(B.kind, B.scoops.length);
  if (B.kind === "waffle"){
    const hasS = tops.length > 0;
    b3addToppings(THREE, g, { kind:"waffle", topY:B3_W.BASE + B3_W.RIDGE + 0.02, maxR:hasS ? 0.98 : 0.96, minR:hasS ? 0.64 : 0.14, scoopTops:tops });
  } else {
    const nSc = tops.length;
    b3addToppings(THREE, g, { kind:"sundae", topY:nSc ? 2.24 : 2.20, maxR:nSc ? 0.62 : 0.46, minR:nSc ? 0.05 : 0.04, scoopTops:tops });
  }
}

function b3buildAll(THREE){
  if (b3.root){
    b3.group.remove(b3.root);
    b3disposeObject(b3.root);
  }
  b3clearFx();
  const root = new THREE.Group();
  b3.root = root; b3.group.add(root);
  const parts = {};
  ["base", "sauce", "scoops", "toppings"].forEach(n => { const g = new THREE.Group(); parts[n] = g; root.add(g); });
  b3.parts = parts;
  root.userData.scaleTarget = b3sizeScale(B.size);
  root.scale.setScalar(root.userData.scaleTarget);
  b3.slots = [null, null, null];
  b3.pops = [];
  b3.sauceMat = null;
  b3.saucePoolMat = null;
  if (B.kind === "waffle") b3buildWaffleBase(THREE, parts.base);
  else b3buildSundaeBase(THREE, parts.base);
  b3syncScoops(THREE, B.scoops.slice(0, 3));
  b3syncSauce(THREE);
  b3syncToppings(THREE);
}

function b3sameList(a, b){
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

/* Incremental build: only the parts that changed are rebuilt or moved.
   Scoop meshes are reused across changes so adding/removing a scoop is a
   small tween instead of re-creating the whole dessert on every tap. */
function b3build(){
  if (!b3 || !window.THREE) return;
  const THREE = window.THREE;
  const now = { kind:B.kind, base:B.base, filling:B.filling, size:B.size, scoops:B.scoops.slice(0, 3), sauce:B.sauce || "", toppings:B.toppings.slice() };
  const prev = b3.state;
  const first = !b3.root || !b3.parts;
  /* photo textures decode asynchronously: if more arrived since the last build,
     rebuild everything once so maps/normal maps are applied to every material */
  const texStale = typeof b3texLoaded === "number" && b3.texStamp !== b3texLoaded;
  if (first || !prev || prev.kind !== now.kind || prev.base !== now.base || prev.filling !== now.filling || texStale){
    b3buildAll(THREE);
    b3.texStamp = typeof b3texLoaded === "number" ? b3texLoaded : 0;
    b3.state = now;
    b3fit(first);
    b3.renderer.render(b3.scene, b3.cam);
    return;
  }
  const scoopsChanged = !b3sameList(prev.scoops, now.scoops);
  const sauceChanged = prev.sauce !== now.sauce;
  const toppingsChanged = !b3sameList(prev.toppings, now.toppings);
  const sizeChanged = prev.size !== now.size;
  if (!scoopsChanged && !sauceChanged && !toppingsChanged && !sizeChanged) return;
  if (scoopsChanged) b3syncScoops(THREE, now.scoops);
  /* sauce rides the scoop caps as well as the waffle/crown, so a scoop change rebuilds it too */
  if (sauceChanged || scoopsChanged) b3syncSauce(THREE);
  if (scoopsChanged || sauceChanged || toppingsChanged) b3syncToppings(THREE);
  if (sizeChanged) b3.root.userData.scaleTarget = b3sizeScale(now.size);
  b3.state = now;
  b3fit(false);
  b3.renderer.render(b3.scene, b3.cam);
}

function b3fit(instant){
  if (!b3 || !window.THREE || !b3.root) return;
  const THREE = window.THREE;
  const g = b3.group, root = b3.root;
  const prevRot = g.rotation.clone(), prevPos = g.position.clone();
  const keepScale = root.scale.x;
  /* always frame the full-size serve so switching to a half portion visibly
     shrinks the dessert in the stage instead of the camera zooming back in */
  root.scale.setScalar(1);
  g.rotation.set(0, 0, 0); g.position.set(0, 0, 0); g.updateMatrixWorld(true);
  const box = new THREE.Box3();
  root.traverse(o => {
    if (o.isMesh && o.geometry && o.visible){
      if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
      if (o.geometry.boundingBox){
        const bb = o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld);
        box.union(bb);
      }
    }
  });
  root.scale.setScalar(keepScale);
  g.rotation.copy(prevRot); g.position.copy(prevPos); g.updateMatrixWorld(true);
  if (box.isEmpty()) return;
  const center = box.getCenter(new THREE.Vector3());
  const corners = [];
  for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z])
    corners.push(new THREE.Vector3(x, y, z));
  const cam = b3.cam, v = new THREE.Vector3();
  const tryDist = d => {
    cam.position.copy(center).addScaledVector(b3.camDir, d);
    cam.lookAt(center); cam.updateMatrixWorld(true); cam.updateProjectionMatrix();
    for (const c of corners){
      v.copy(c).project(cam);
      if (Math.abs(v.x) > 0.95 || Math.abs(v.y) > 0.88 || v.z > 1) return false;
    }
    return true;
  };
  let lo = 0.4, hi = 42;
  for (let i = 0; i < 34; i++){ const mid = (lo + hi) / 2; if (tryDist(mid)) hi = mid; else lo = mid; }
  b3.baseDist = Math.max(2.4, hi);
  const size = box.getSize(new THREE.Vector3());
  b3.target.copy(center);
  b3.target.y -= Math.min(0.20, Math.max(0.05, size.y * 0.036));
  b3applyCam(instant === true);
}

function b3resize(){
  if (!b3) return;
  const host = $("b3stagehost"); if (!host) return;
  const w = Math.round(host.clientWidth), h = Math.round(host.clientHeight);
  if (!w || !h) return;
  b3.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  b3.renderer.setSize(w, h, false);
  b3.cam.aspect = w / h;
  b3.cam.updateProjectionMatrix();
  b3fit(true);
}

function b3rayFromEvent(e){
  const cv = b3.renderer.domElement;
  const r = cv.getBoundingClientRect();
  const pt = new window.THREE.Vector2(
    ((e.clientX - r.left) / r.width) * 2 - 1,
    -((e.clientY - r.top) / r.height) * 2 + 1
  );
  b3.ray.setFromCamera(pt, b3.cam);
  return b3.ray.intersectObjects(b3.scoopMeshes, false);
}
function b3tap(e){
  if (!b3 || !b3.scoopMeshes.length) return;
  const hits = b3rayFromEvent(e);
  if (!hits.length) return;
  const name = hits[0].object.userData.scoop;
  const slotIdx = hits[0].object.userData.slot;
  if (!name) return;
  b3mutate(() => {
    const j = (B.scoops[slotIdx] === name) ? slotIdx : B.scoops.lastIndexOf(name);
    if (j >= 0) B.scoops.splice(j, 1); else return false;
  }, { toastMsg:name + " scoop removed" });
}
function b3pinchDist(){
  const pts = Array.from(b3.pointers.values());
  if (pts.length < 2) return 0;
  return Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
}

function b3bindCanvas(canvas){
  const THREE = window.THREE;
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", "Interactive 3D preview of your custom dessert. Drag to rotate, pinch or scroll to zoom, and tap a scoop to remove it.");

  canvas.addEventListener("pointerdown", e => {
    if (!b3) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    b3.pointers.set(e.pointerId, { x:e.clientX, y:e.clientY });
    try{ canvas.setPointerCapture(e.pointerId); }catch(err){}
    if (b3.pointers.size === 1){
      b3.drag = true; b3.moved = 0; b3.lx = e.clientX; b3.ly = e.clientY; b3.vel = 0;
      b3.downTime = performance.now(); b3.moveT = 0; b3.wasPinch = false;
      canvas.style.cursor = "grabbing";
    } else {
      b3.drag = false; b3.wasPinch = true; b3.pinchDist = b3pinchDist();
      b3.moved = 999; b3.vel = 0;
    }
  });
  canvas.addEventListener("pointermove", e => {
    if (!b3) return;
    if (b3.pointers.has(e.pointerId)) b3.pointers.set(e.pointerId, { x:e.clientX, y:e.clientY });
    if (b3.pointers.size >= 2){
      const dist = b3pinchDist();
      if (b3.pinchDist > 0 && dist > 0){
        b3.zoom = b3clampZoom(b3.zoom * (1 + (dist - b3.pinchDist) * 0.0062));
        b3.pinchDist = dist;
        b3applyCam(false);
      }
      b3.moved = 999;
      return;
    }
    if (!b3.drag){
      if (e.pointerType === "mouse" && b3.pointers.size === 0){
        const now = performance.now();
        if (!b3.hoverAt || now - b3.hoverAt > 70){
          b3.hoverAt = now;
          canvas.style.cursor = b3.scoopMeshes.length && b3rayFromEvent(e).length ? "pointer" : "grab";
        }
      }
      return;
    }
    const dx = e.clientX - b3.lx, dy = e.clientY - b3.ly;
    b3.moved += Math.abs(dx) + Math.abs(dy);
    b3.ry += dx * 0.0082;
    const nowMs = performance.now();
    const gap = Math.max(8, Math.min(120, nowMs - (b3.moveT || nowMs - 16))) / 1000;
    b3.moveT = nowMs;
    b3.vel = Math.max(-9, Math.min(9, (dx * 0.0082) / gap));
    b3.rx = Math.max(-0.32, Math.min(0.82, b3.rx + dy * 0.0052));
    b3.lx = e.clientX; b3.ly = e.clientY;
  });
  const endPointer = (e, cancelled) => {
    if (!b3) return;
    const had = b3.pointers.delete(e.pointerId);
    try{ canvas.releasePointerCapture(e.pointerId); }catch(err){}
    if (!had) return;
    if (b3.pointers.size === 1){
      b3.drag = false; b3.wasPinch = true; b3.vel = 0;
      return;
    }
    if (b3.pointers.size === 0){
      const isTap = !cancelled && !b3.wasPinch && b3.moved < 7 && (performance.now() - b3.downTime) < 480;
      if (cancelled) b3.vel = 0;
      b3.drag = false; b3.wasPinch = false; b3.pinchDist = null;
      canvas.style.cursor = "grab";
      if (isTap) b3tap(e);
    }
  };
  canvas.addEventListener("pointerup", e => endPointer(e, false));
  canvas.addEventListener("pointercancel", e => endPointer(e, true));
  canvas.addEventListener("lostpointercapture", e => { if (b3 && b3.pointers.has(e.pointerId)) endPointer(e, true); });
  canvas.addEventListener("wheel", e => {
    if (!b3) return;
    e.preventDefault();
    const dy = e.deltaMode === 1 ? e.deltaY * 18 : e.deltaY;
    b3.zoom = b3clampZoom(b3.zoom * Math.exp(-dy * 0.0011));
    b3applyCam(false);
  }, { passive:false });
  canvas.addEventListener("dblclick", e => { e.preventDefault(); b3resetView(); toast("Camera reset"); });
  canvas.addEventListener("contextmenu", e => e.preventDefault());
}

function b3mount(){
  const host = $("b3stagehost");
  if (!host) return;
  if (!window.THREE){
    if (!host.querySelector(".b3nothree"))
      host.insertAdjacentHTML("beforeend", '<div class="b3nothree">3D needs the three.js library from the CDN and it did not load. Everything else works: the prices and the cart are the same.</div>');
    return;
  }
  const THREE = window.THREE;
  if (!b3){
    const canvas = document.createElement("canvas");
    canvas.id = "b3canvas";
    let renderer;
    try{ renderer = new THREE.WebGLRenderer({ canvas, antialias:true, alpha:true, preserveDrawingBuffer:true }); }
    catch(err){
      if (!host.querySelector(".b3nothree"))
        host.insertAdjacentHTML("beforeend", '<div class="b3nothree">This device or browser has no WebGL, so the 3D view cannot draw here. The base, the scoops and the prices still work exactly the same.</div>');
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    if (THREE.SRGBColorSpace !== undefined) renderer.outputColorSpace = THREE.SRGBColorSpace;
    else if (THREE.sRGBEncoding !== undefined) renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.0;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const scene = new THREE.Scene();
    scene.background = null;
    renderer.setClearColor(0x000000, 0);
    /* no table or pedestal base — the dessert floats directly over the CSS stage.
       An invisible shadow catcher keeps a soft contact shadow underneath it. */
    const shadowCatcher = new THREE.Mesh(new THREE.CircleGeometry(3.6, 64),
      new THREE.ShadowMaterial({ color:0x2a1b10, opacity:0.26 }));
    shadowCatcher.rotation.x = -Math.PI / 2; shadowCatcher.position.y = -0.004;
    shadowCatcher.receiveShadow = true; scene.add(shadowCatcher);

    const cam = new THREE.PerspectiveCamera(34, 1, 0.1, 100);
    cam.position.set(0, 3.45, 7.2);
    scene.environment = b3env(THREE, renderer);
    scene.add(new THREE.HemisphereLight(0xfff8ec, 0x8b6a48, 0.42));
    const key = new THREE.DirectionalLight(0xfff1d8, 2.85);
    key.position.set(4.2, 8.2, 5.4); key.castShadow = true;
    const sm = Math.min(2048, renderer.capabilities.maxTextureSize || 2048);
    key.shadow.mapSize.set(sm, sm);
    key.shadow.camera.near = 1.5; key.shadow.camera.far = 26;
    key.shadow.camera.left = -3.6; key.shadow.camera.right = 3.6;
    key.shadow.camera.top = 3.8; key.shadow.camera.bottom = -3.6;
    key.shadow.bias = -0.00035; key.shadow.normalBias = 0.02; key.shadow.radius = 4.5;
    scene.add(key);
    const rim = new THREE.DirectionalLight(0xffe9d2, 1.2); rim.position.set(-5.2, 4.6, -4.8); scene.add(rim);
    const warm = new THREE.DirectionalLight(0xffc78c, 0.48); warm.position.set(-1.6, 2.8, 5.4); scene.add(warm);
    const fill = new THREE.DirectionalLight(0xfff7ee, 0.3); fill.position.set(3.8, 2.4, 4.8); scene.add(fill);

    const group = new THREE.Group(); scene.add(group);
    const fx = new THREE.Group(); scene.add(fx);
    b3 = {
      renderer, scene, cam, group, fx,
      drag:false, lx:0, ly:0, ry:0.42, rx:0.16, vel:0, moved:0,
      autoSpin:true, serveT:1, zoom:1, baseDist:7.2,
      camDir:new THREE.Vector3(0, 0.46, 1).normalize(),
      target:new THREE.Vector3(0, 1, 0),
      camCur:null, root:null, parts:null, slots:[null, null, null], state:null,
      scoopMats:{}, sauceMat:null, pops:[], scoopMeshes:[], pointers:new Map(),
      ray:new THREE.Raycaster()
    };
    b3bindCanvas(canvas);
    b3texInit();
    if (window.ResizeObserver) new ResizeObserver(() => b3resize()).observe(host);
    window.addEventListener("resize", () => b3resize());
    window.addEventListener("orientationchange", () => setTimeout(() => b3resize(), 160));
    document.addEventListener("visibilitychange", () => {
      if (document.hidden){ b3stop(); return; }
      if (b3 && $("b3stagehost")){
        b3resize();
        if ($("v-build").classList.contains("on") && !b3raf) b3loop();
      }
    });
  }
  if (b3.renderer.domElement.parentNode !== host) host.insertBefore(b3.renderer.domElement, host.firstChild);
  b3resize();
  b3build();
  if (!b3raf && !document.hidden) b3loop();
  b3syncTools();
}

let b3lastT = 0;
function b3loop(now){
  b3raf = requestAnimationFrame(b3loop);
  if (!b3) return;
  const t = typeof now === "number" ? now : performance.now();
  let dt = b3lastT ? (t - b3lastT) / 1000 : 0.016;
  b3lastT = t;
  if (!(dt > 0)) dt = 0.016;
  dt = Math.min(0.05, dt);
  const g = b3.group;
  if (!b3.drag){
    if (Math.abs(b3.vel || 0) > 0.006){
      b3.ry += b3.vel * dt;
      b3.vel *= Math.exp(-9 * dt);
    } else {
      b3.vel = 0;
      if (b3.autoSpin && b3.serveT >= 1) b3.ry += 0.2 * dt;
    }
  }
  const kRot = 1 - Math.exp(-8 * dt);
  g.rotation.y += (b3.ry - g.rotation.y) * kRot;
  g.rotation.x += (b3.rx - g.rotation.x) * kRot;
  if (b3.serveT < 1){
    b3.serveT = Math.min(1, b3.serveT + dt / 1.05);
    const st = b3.serveT;
    g.position.y = Math.sin(st * Math.PI) * 0.16;
    b3.ry += 1.25 * dt * (1 - st * 0.4);
    if (st >= 1) g.position.y = 0;
  }
  if (b3.root){
    const ts = b3.root.userData.scaleTarget || 1;
    const cs = b3.root.scale.x;
    if (Math.abs(ts - cs) > 0.0004){
      const k = 1 - Math.exp(-9 * dt);
      b3.root.scale.setScalar(cs + (ts - cs) * k);
    }
  }
  b3popsUpdate(dt);
  b3cleanupSparkles(dt);
  b3camStep(dt);
  b3.renderer.render(b3.scene, b3.cam);
}
function b3popsUpdate(dt){
  if (!b3 || !b3.pops || !b3.pops.length) return;
  const d = dt || 0.016;
  const list = b3.pops;
  for (let i = list.length - 1; i >= 0; i--){
    const p = list[i], m = p.mesh, a = p.anim;
    if (!m || !a){ list.splice(i, 1); continue; }
    a.t = Math.min(1, a.t + d / a.dur);
    const t = a.t;
    if (a.mode === "out"){
      const k = 1 - B3_EASE.outCubic(t);
      m.scale.setScalar(Math.max(0.01, a.fromScale * k));
      if (t >= 1){
        b3stripDrizzle(m);
        if (m.parent) m.parent.remove(m);
        p.leaving = true;
        list.splice(i, 1);
      }
      continue;
    }
    if (a.fromPos && a.toPos){
      const k = B3_EASE.inOut(t);
      m.position.lerpVectors(a.fromPos, a.toPos, k);
    }
    if (a.mode === "in"){
      const k = B3_EASE.outBack(t);
      m.scale.setScalar(Math.max(0.01, a.fromScale + (a.toScale - a.fromScale) * k));
    } else {
      const k = B3_EASE.outCubic(t);
      m.scale.setScalar(Math.max(0.01, a.fromScale + (a.toScale - a.fromScale) * k));
    }
    if (t >= 1){
      if (a.toPos) m.position.copy(a.toPos);
      m.scale.setScalar(a.toScale);
      p.anim = null;
      list.splice(i, 1);
    }
  }
}
function b3stop(){ if (b3raf){ cancelAnimationFrame(b3raf); b3raf = 0; } b3lastT = 0; }

/* ---------- photo snapshot ---------- */
function b3roundRect(ctx, x, y, w, h, r){
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
function b3wrapText(ctx, text, x, y, maxW, lineH, maxLines){
  const words = String(text || "").split(/\s+/); let line = "", lines = 0;
  for (let i = 0; i < words.length; i++){
    const test = line ? line + " " + words[i] : words[i];
    if (ctx.measureText(test).width > maxW && line){
      ctx.fillText(line, x, y); y += lineH; line = words[i]; lines++;
      if (maxLines && lines >= maxLines - 1 && i < words.length - 1){ line += "\u2026"; break; }
    } else line = test;
  }
  if (line) ctx.fillText(line, x, y);
  return y + lineH;
}
function b3photo(){
  if (!b3 || !window.THREE) return;
  const THREE = window.THREE;
  try{
    b3.renderer.render(b3.scene, b3.cam);
    const src = b3.renderer.domElement;
    const W = 1080, H = 1380;
    const c = document.createElement("canvas"); c.width = W; c.height = H;
    const x = c.getContext("2d");
    const bg = x.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, "#fffaf0"); bg.addColorStop(0.55, "#fff1d8"); bg.addColorStop(1, "#f4ddb8");
    x.fillStyle = bg; x.fillRect(0, 0, W, H);
    x.fillStyle = "rgba(255,176,32,.16)"; x.beginPath(); x.arc(980, 60, 260, 0, 7); x.fill();
    x.fillStyle = "rgba(23,195,162,.10)"; x.beginPath(); x.arc(40, 1330, 300, 0, 7); x.fill();

    x.fillStyle = "#152b44"; x.font = "900 72px 'Segoe UI', Arial, sans-serif"; x.fillText("MANGO'S", 64, 118);
    x.fillStyle = "#a06b11"; x.font = "800 25px 'Segoe UI', Arial, sans-serif";
    x.fillText("3D DESSERT STUDIO  \u00b7  BUILD YOUR OWN", 66, 158);
    x.fillStyle = "#172d47"; b3roundRect(x, W - 278, 66, 214, 58, 29); x.fill();
    x.fillStyle = "#ffc94f"; x.font = "900 23px 'Segoe UI', Arial, sans-serif"; x.textAlign = "center";
    x.fillText("LIVE 3D", W - 171, 103); x.textAlign = "left";

    const panelX = 54, panelY = 198, panelW = W - 108, panelH = 686;
    x.save(); b3roundRect(x, panelX, panelY, panelW, panelH, 44); x.clip();
    const sw = src.width, sh = src.height;
    const scale = Math.max(panelW / sw, panelH / sh);
    const dw = sw * scale, dh = sh * scale;
    x.drawImage(src, panelX + (panelW - dw) / 2, panelY + (panelH - dh) / 2, dw, dh);
    x.restore();
    x.strokeStyle = "rgba(160,124,78,.28)"; x.lineWidth = 4; b3roundRect(x, panelX, panelY, panelW, panelH, 44); x.stroke();

    const title = buildCartTitle();
    x.fillStyle = "#152b44"; x.font = "900 46px 'Segoe UI', Arial, sans-serif";
    x.fillText(title, 66, 962);
    x.fillStyle = "#52647a"; x.font = "750 25px 'Segoe UI', Arial, sans-serif";
    let yEnd = b3wrapText(x, buildShortLine(), 66, 1008, W - 132, 36, 4);

    const lineY = Math.max(yEnd + 18, 1130);
    x.strokeStyle = "rgba(160,124,78,.28)"; x.lineWidth = 3; x.setLineDash([10, 10]);
    x.beginPath(); x.moveTo(64, lineY); x.lineTo(W - 64, lineY); x.stroke(); x.setLineDash([]);
    x.fillStyle = "#a06b11"; x.font = "900 22px 'Segoe UI', Arial, sans-serif"; x.fillText("YOUR TOTAL", 66, lineY + 55);
    x.fillStyle = "#152b44"; x.font = "900 58px 'Segoe UI', Arial, sans-serif"; x.fillText(money0(buildPrice()), 64, lineY + 118);
    x.fillStyle = "#8a765c"; x.font = "700 22px 'Segoe UI', Arial, sans-serif"; x.textAlign = "right";
    x.fillText("Prices before GST. Extras confirmed at the counter.", W - 64, lineY + 110); x.textAlign = "left";

    x.fillStyle = "#152b44"; x.font = "900 24px 'Segoe UI', Arial, sans-serif";
    x.fillText("MANGO'S \u00b7 Ice creams, waffles & shakes", 66, H - 62);
    x.fillStyle = "#8a765c"; x.font = "650 21px 'Segoe UI', Arial, sans-serif";
    const d = new Date();
    x.fillText("Nagawara, Bengaluru  \u00b7  " + d.toLocaleDateString(undefined, { day:"numeric", month:"short", year:"numeric" }), 66, H - 28);

    const url = c.toDataURL("image/png");
    b3.lastPhoto = url;
    const a = document.createElement("a");
    a.href = url; a.download = "mangos-" + (B.kind === "waffle" ? "waffle" : "sundae") + "-build.png";
    a.style.display = "none"; document.body.appendChild(a); a.click();
    setTimeout(() => { try{ a.remove(); }catch(e){} }, 500);
    toast("Photo saved to your downloads");
  }catch(err){ toast("Could not save the photo on this device"); }
}


/* ============================================================
   Build screen wiring: render, steps, actions, sharing, boot
   ============================================================ */
let b3inited = false, b3pendingShared = false;

function b3stripSharedUrl(){
  try{
    const u = new URL(location.href);
    u.searchParams.delete("build");
    if (u.hash) u.hash = u.hash.replace(/([#&?])build=[^&]+/, "");
    history.replaceState(null, "", u.pathname + u.search + u.hash);
  }catch(e){}
}
function b3hydrate(){
  if (b3inited) return;
  b3inited = true;
  const shared = b3sharedFromURL();
  if (shared){
    Object.assign(B, shared);
    B.step = "review";
    b3pendingShared = true;
    b3stripSharedUrl();
  } else {
    b3loadDraft();
  }
  if (!BUILD_BASES[B.kind]) B.kind = "waffle";
  if (!B.base || !BUILD_BASES[B.kind].includes(B.base)) B.base = BUILD_BASES[B.kind][0];
  B.step = b3stepValid(B.step);
  b3history = []; b3future = []; b3lastAction = null;
  b3saveDraft();
}

function renderBuild(){
  const el = $("v-build"); if (!el) return;
  if (!b3inited) b3hydrate();
  const bases = BUILD_BASES[B.kind];
  if (!B.base || bases.indexOf(B.base) < 0) B.base = bases[0];
  if (!el.querySelector("#b3stagehost")){
    el.innerHTML = buildSkeleton();
    el.addEventListener("click", b3onClick);
  }
  paintBuild();
  b3saveDraft();
  b3mount();
  if (b3pendingShared){
    b3pendingShared = false;
    toast("Shared build loaded");
  }
}

function b3sel(k, v){
  return "[" + k + '="' + String(v).replace(/\\/g, "\\\\").replace(/"/g, '\\"') + '"]';
}
function b3setStep(step){
  const next = b3stepValid(step);
  if (next === B.step) return;
  B.step = next;
  b3saveDraft();
  paintBuild();
  const btn = document.querySelector('#v-build [data-step="' + next + '"]');
  if (btn){ try{ btn.focus({ preventScroll:true }); }catch(e){} }
}

function b3onClick(e){
  const el = e.target && e.target.closest ? e.target.closest("button") : null;
  if (!el || !$("v-build").contains(el)) return;
  const d = el.dataset;

  if (d.step){ b3setStep(d.step); return; }
  if (el.id === "b3prev"){
    const i = b3stepIndex(B.step); if (i > 0) b3setStep(B3_STEPS[i - 1].id);
    return;
  }
  if (el.id === "b3next"){
    const i = b3stepIndex(B.step);
    if (i < B3_STEPS.length - 1) b3setStep(B3_STEPS[i + 1].id);
    return;
  }
  if (el.id === "b3add"){ addCustomToCart(); return; }
  if (d.b3action){ b3handleAction(d.b3action); return; }
  if (d.savedLoad !== undefined){ b3loadSaved(d.savedLoad); return; }
  if (d.savedDel !== undefined){ b3deleteSaved(d.savedDel); return; }

  if (d.kind !== undefined){
    const kind = d.kind === "sundae" ? "sundae" : "waffle";
    if (kind === B.kind) return;
    const hadScoops = B.scoops.length > 0;
    b3mutate(() => {
      B.kind = kind; B.base = BUILD_BASES[kind][0]; B.scoops = [];
    }, { toastMsg: "Switched to " + kind + (hadScoops ? " ? scoops cleared" : ""),
         focusSel: b3sel("data-kind", kind) });
    return;
  }
  if (d.base !== undefined){
    const n = d.base; if (!BUILD_BASES[B.kind].includes(n) || n === B.base) return;
    b3mutate(() => { B.base = n; }, { toastMsg: n + " selected", focusSel: b3sel("data-base", n) });
    return;
  }
  if (d.filling !== undefined){
  const n = d.filling;
  if (!WAFFLE_FILLINGS.some(f => f.name === n) || n === B.filling) return;
  b3mutate(() => { B.filling = n; }, { toastMsg:n + " selected", focusSel:b3sel("data-filling", n) });
  return;
  }
  if (d.size !== undefined){
  const n = d.size; if ((n !== "Half" && n !== "Full") || n === B.size) return;
    b3mutate(() => { B.size = n; }, { toastMsg: n + " portion selected", focusSel: b3sel("data-size", n) });
    return;
  }
  if (d.scoopAdd !== undefined){
    const n = d.scoopAdd; if (!b3findScoop(n)) return;
    if (B.scoops.length >= 3){ toast("Three scoops is the most that fits"); return; }
    b3mutate(() => { B.scoops.push(n); }, { toastMsg: n + " scoop added" });
    return;
  }
  if (d.scoopRemove !== undefined){
    const n = d.scoopRemove, idx = B.scoops.lastIndexOf(n);
    if (idx < 0) return;
    b3mutate(() => { const j = B.scoops.lastIndexOf(n); if (j >= 0) B.scoops.splice(j, 1); }, { toastMsg: n + " scoop removed" });
    return;
  }
  if (d.scoopSlot !== undefined){
    const idx = parseInt(d.scoopSlot, 10);
    if (!(idx >= 0 && idx < B.scoops.length)) return;
    const n = B.scoops[idx];
    b3mutate(() => { B.scoops.splice(idx, 1); }, { toastMsg: n + " scoop removed" });
    return;
  }
  if (d.sauce !== undefined){
    const n = d.sauce;
    if (n && !SAUCES.some(x => x[0] === n)) return;
    const next = B.sauce === n ? "" : n;
    if (next === B.sauce) return;
    b3mutate(() => { B.sauce = next; }, { toastMsg: next ? next + " sauce added" : "No sauce", focusSel: b3sel("data-sauce", next) });
    return;
  }
  if (d.topping !== undefined){
    const n = d.topping; if (!TOPPINGS.includes(n)) return;
    const i = B.toppings.indexOf(n);
    const adding = i < 0;
    b3mutate(() => {
      const j = B.toppings.indexOf(n);
      if (j >= 0) B.toppings.splice(j, 1); else B.toppings.push(n);
    }, { toastMsg: adding ? n + " added" : n + " removed", focusSel: b3sel("data-topping", n) });
    return;
  }
}

function b3handleAction(kind){
  if (kind === "undo"){ b3undo(); return; }
  if (kind === "redo"){ b3redo(); return; }
  if (kind === "spin"){
    if (!b3) return;
    b3.autoSpin = !b3.autoSpin;
    b3syncTools();
    toast(b3.autoSpin ? "Auto-spin on" : "Auto-spin paused");
    return;
  }
  if (kind === "serve"){ b3serve(); return; }
  if (kind === "view"){ const v = b3cycleView(); if (v) toast("Camera angle " + ((b3.viewIdx || 0) + 1) + " of 3 \u00b7 " + v.label); return; }
  if (kind === "reset"){ b3resetView(); toast("Camera reset"); return; }
  if (kind === "photo"){ b3photo(); return; }
  if (kind === "surprise"){ b3surprise(); return; }
  if (kind === "save"){ b3saveCurrent(); return; }
  if (kind === "share"){ b3shareCurrent(); return; }
  if (kind === "clearall"){ b3clearAll(); return; }
}

function b3surprise(){
  const bases = BUILD_BASES[B.kind];
  const base = bases[Math.floor(Math.random() * bases.length)];
  const count = 1 + Math.floor(Math.random() * 3);
  const scoops = [];
  for (let i = 0; i < count; i++) scoops.push(SCOOPS[Math.floor(Math.random() * SCOOPS.length)][0]);
  const sauce = Math.random() < 0.8 ? SAUCES[Math.floor(Math.random() * SAUCES.length)][0] : "";
  const pool = TOPPINGS.filter(extraOn);
  for (let i = pool.length - 1; i > 0; i--){ const j = Math.floor(Math.random() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
  const toppings = pool.slice(0, 2 + Math.floor(Math.random() * 3));
  const size = Math.random() < 0.26 ? "Half" : "Full";
  b3mutate(() => {
    B.base = base; B.scoops = scoops; B.sauce = sauce; B.toppings = toppings; B.size = size;
  }, { step:"review", toastMsg:"Surprise! A fresh build just for you" });
}

function b3clearAll(){
  const first = BUILD_BASES[B.kind][0];
  if (B.base === first && !B.scoops.length && !B.sauce && !B.toppings.length && B.size === "Full"){
    toast("Already a plain base \u2014 go ahead and build"); return;
  }
  b3mutate(() => {
    B.base = first; B.scoops = []; B.sauce = ""; B.toppings = []; B.size = "Full";
  }, { step:"base", toastMsg:"Started over with a plain base", focusSel: b3sel("data-base", first) });
}

function b3saveCurrent(){
  const list = b3savedBuilds();
  const snap = b3normalise(b3snapshot());
  const key = JSON.stringify(snap);
  if (list.some(s => { try{ return JSON.stringify(b3normalise(s.state)) === key; }catch(e){ return false; } })){
    toast("This build is already saved"); return;
  }
  if (list.length >= B3_MAX_SAVED){ toast("Saved builds is full \u2014 remove one first"); return; }
  const item = {
    id:"b" + Date.now().toString(36) + Math.floor(Math.random() * 90 + 10).toString(36),
    title:(B.kind === "waffle" ? "Waffle" : "Sundae") + " ? " + (b3baseShort(B.base) || "Custom"),
    summary:buildShortLine(), price:buildPrice(), state:b3snapshot(), ts:Date.now()
  };
  list.unshift(item); b3writeSaved(list);
  paintBuild();
  toast("Build saved on this device");
  requestAnimationFrame(() => {
    try{ const el = document.querySelector("#v-build " + b3sel("data-saved-load", item.id)); if (el) el.focus({ preventScroll:true }); }catch(e){}
  });
}
function b3loadSaved(id){
  const s = b3savedBuilds().find(x => x.id === id);
  if (!s){ toast("Saved build not found"); return; }
  const n = b3normalise(s.state);
  b3mutate(() => { Object.assign(B, n); }, { step:"review", toastMsg:"Saved build loaded", focusSel: b3sel("data-saved-load", id) });
}
function b3deleteSaved(id){
  const list = b3savedBuilds().filter(x => x.id !== id);
  b3writeSaved(list);
  paintBuild();
  toast("Saved build removed");
}

function b3copyText(text){
  return new Promise(resolve => {
    let done = false;
    const finish = ok => { if (!done){ done = true; resolve(ok); } };
    try{
      if (navigator.clipboard && window.isSecureContext){
        navigator.clipboard.writeText(text).then(() => finish(true), () => finish(false));
        return;
      }
    }catch(e){}
    try{
      const ta = document.createElement("textarea");
      ta.value = text; ta.setAttribute("readonly", "");
      ta.style.cssText = "position:fixed;left:-9999px;top:0;opacity:0";
      document.body.appendChild(ta); ta.select();
      let ok = false;
      try{ ok = document.execCommand("copy"); }catch(e){ ok = false; }
      ta.remove(); finish(ok);
    }catch(e){ finish(false); }
  });
}
function b3shareCurrent(){
  const code = b3encodeBuild(b3snapshot());
  const url = location.origin + location.pathname + "?build=" + code;
  b3copyText(url).then(ok => {
    if (ok){ toast("Share link copied"); return; }
    try{ history.replaceState(null, "", url); }catch(e){}
    toast("Share link is in your address bar \u2014 copy it from there");
  });
}

function b3init(){
  b3hydrate();
  const promo = $("buildPromo");
  if (promo) promo.onclick = () => show("build");
  if (b3pendingShared) show("build");
}
document.addEventListener("DOMContentLoaded", b3init);

/* keyboard shortcuts while the studio is open */
document.addEventListener("keydown", e => {
  const build = $("v-build");
  if (!build || !build.classList.contains("on")) return;
  const tag = (e.target && e.target.tagName || "").toLowerCase();
  if (/input|textarea|select/.test(tag)) return;
  const key = String(e.key || "").toLowerCase();
  if ((e.ctrlKey || e.metaKey) && key === "z"){
    e.preventDefault();
    if (e.shiftKey) b3redo(); else b3undo();
    return;
  }
  if ((e.ctrlKey || e.metaKey) && key === "y"){ e.preventDefault(); b3redo(); return; }
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (key === " " && tag === "button") return;
  if (key === "r"){ b3resetView(); toast("Camera reset"); }
  else if (key === " "){
    if (!b3) return;
    e.preventDefault(); b3.autoSpin = !b3.autoSpin; b3syncTools();
    toast(b3.autoSpin ? "Auto-spin on" : "Auto-spin paused");
  }
  else if (key === "s"){ b3serve(); }
  else if (key === "arrowleft" && b3){ b3.ry -= 0.16; }
  else if (key === "arrowright" && b3){ b3.ry += 0.16; }
});
