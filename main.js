// Nepa-palikkaeditori v0.4: kosketusystävällinen, 3D-kursorin varaan rakennettu demo (three.js).
// Lataa kirjaston ../web_export/: nepa_palikat.glb + .json, c64_paletti.json, maailma_esimerkki.json.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const LIB = 'lib/';
const STORE = 'nepa_maailma_v1';
const UI_STORE = 'nepa_ui_v1';
const Q = Math.PI / 2;
const VERSIO = '0.5.0';
const HOME = { target: new THREE.Vector3(1.5, 0, 1), pos: new THREE.Vector3(9, 9, 13) };

const $ = (id) => document.getElementById(id);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

// --- näkymä -------------------------------------------------------------------------------
const view = $('view');
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
view.appendChild(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color('#14141c');
const perspCam = new THREE.PerspectiveCamera(45, 1, 0.1, 500);
// ortografinen kamera: näkymän korkeus lasketaan etäisyydestä, joten zoom-säädin toimii samoin
const orthoCam = new THREE.OrthographicCamera(-1, 1, 1, -1, -500, 1000);
let camera = perspCam;
let viewAspect = 1;
camera.position.copy(HOME.pos);
const controls = new OrbitControls(camera, renderer.domElement);
controls.target.copy(HOME.target);
controls.mouseButtons = { LEFT: null, MIDDLE: THREE.MOUSE.ROTATE, RIGHT: THREE.MOUSE.ROTATE };
controls.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_ROTATE };
// kursori pysyy ruudun keskellä: näkymä kiertää ja zoomaa aina kursorin ympärillä, maailma liikkuu
controls.enablePan = false;
controls.enableDamping = true;
controls.maxPolarAngle = Math.PI * 0.49;
const ZMIN = 2.5, ZMAX = 80;
controls.minDistance = ZMIN;
controls.maxDistance = ZMAX;
controls.update();

scene.add(new THREE.HemisphereLight('#c8d0ff', '#40302a', 1.2));
const sun = new THREE.DirectionalLight('#fff4e0', 2.2);
sun.position.set(8, 14, 10);
scene.add(sun);
const grid = new THREE.GridHelper(64, 64, '#55557a', '#2e2e44');
grid.position.set(0.5, -0.5, 0.5);
scene.add(grid);
const axes = new THREE.AxesHelper(1.2);
axes.position.set(-0.5, -0.49, -0.5);
scene.add(axes);
const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0.5);

// kapealla näytöllä valikko peittää alaosan: siirretään kuvan keskipistettä ylöspäin
// (setViewOffset), jotta kursori ja kohtaus näkyvät vapaassa yläosassa
let renderPending = false;
function requestRender() {
  if (renderPending) return;
  renderPending = true;
  requestAnimationFrame(frame);
}

// puhelimessa avoin ikkuna peittää alaosan: palautetaan sen yläreuna (tai null)
function mobileWinTop() {
  if (window.innerWidth > 760) return null;
  const tops = [...document.querySelectorAll('.win')].filter((w) => !w.hidden).map((w) => w.getBoundingClientRect().top);
  return tops.length ? Math.min(...tops) : null;
}
function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h);
  viewAspect = w / h;
  perspCam.aspect = viewAspect;
  const wt = mobileWinTop();
  const covered = wt != null ? Math.max(0, h - wt) : 0;
  for (const c of [perspCam, orthoCam]) {
    if (covered) c.setViewOffset(w, h, 0, Math.round(covered / 2), w, h);
    else c.clearViewOffset();
  }
  perspCam.updateProjectionMatrix();
  syncOrtho();
  layoutZoom();
  requestRender();
}
function syncOrtho() {
  if (!camera.isOrthographicCamera) return;
  let d = camera.position.distanceTo(controls.target);
  if (camera.zoom !== 1) {                       // OrbitControls zoomaa ortokameraa zoom-arvolla: muutetaan etäisyydeksi
    d = THREE.MathUtils.clamp(d / camera.zoom, ZMIN, ZMAX);
    camera.position.sub(controls.target).setLength(d).add(controls.target);
    camera.zoom = 1;
  }
  const hh = d * Math.tan(THREE.MathUtils.degToRad(perspCam.fov / 2));
  Object.assign(camera, { left: -hh * viewAspect, right: hh * viewAspect, top: hh, bottom: -hh });
  camera.updateProjectionMatrix();
}
function setProjection(ortho) {
  const next = ortho ? orthoCam : perspCam;
  if (next === camera) return;
  next.position.copy(camera.position);
  next.quaternion.copy(camera.quaternion);
  next.up.copy(camera.up);
  camera = next;
  controls.object = camera;
  controls.update();
  document.getElementById('projBtn').textContent = ortho ? 'Orto' : 'Pers';
  document.getElementById('projBtn').classList.toggle('sel', ortho);
  resize();
}

// zoom-säädin vasempaan reunaan: tilan ja alapaneelin / kursorinappien väliin
function layoutZoom() {
  const z = document.getElementById('zoom');
  if (!z) return;
  const top = document.getElementById(document.body.classList.contains('editing') ? 'editbar' : 'status').getBoundingClientRect().bottom + 10;
  const wt = mobileWinTop();
  const below = Math.min(wt ?? Infinity, document.getElementById('leftdock').getBoundingClientRect().top);
  z.style.top = top + 'px';
  z.style.height = Math.max(120, Math.min(340, below - top - 12)) + 'px';
}
window.addEventListener('resize', resize);
resize();

// latausilmoitus: palkki etenee mallikirjaston mukaan, katoaa kun maailma on piirretty
function loadProgress(done, total) {
  const mb = (n) => (n / 1048576).toFixed(1).replace('.', ',');
  if (total > 0) $('loadBar').style.width = `${Math.min(100, done / total * 100)}%`;
  $('loadText').textContent = total > 0 && done >= total ? 'Valmistellaan palikoita…'
    : `Ladataan palikoita… ${mb(done)}${total > 0 ? ` / ${mb(total)}` : ''} Mt`;
}

// --- tila -----------------------------------------------------------------------------------
const geoms = new Map();       // tunnus -> BufferGeometry (jaettu); userData.kaksi = urapala
let manifest, palette, colorMats = [];
const world = new Map();       // "x,y,z" -> { tunnus, kierto, vari, vari2, mesh }
const meshes = [];
const brush = { tunnus: 'PET3D_L_A0_kuutio', kierto: [0, 0, 0], vari: 1, vari2: 0 };
const cursor = [0, 1, 0];
let mode = 'rakenna';             // rakenna (Lisää) | korvaa | valitse | siirra | poista
const rep = { muoto: true, vari: true };   // Korvaa-tila: mitä siveltimestä siirtyy palikkaan
let colorTarget = 'vari';
// ryhmät: jokaisella palikalla on ryhmä (oletus 1); uudet palikat menevät piirtoryhmään
const rg = { draw: 1, sel: null, iso: false, extra: new Set() };
const selection = new Set();      // valittu palikkajoukko (avaimet)
let eraser = false;               // tyhjämerkki: sivellin toimii pyyhekumina
const rgNames = new Map();        // ryhmän numero -> nimi
const rgParent = new Map();       // aliryhmä -> pääryhmä (hierarkia)
let area = null;                  // aluevalinta: { a: alkupiste tai null }, loppupiste = 3D-kursori
let hop = { sig: '', lift: 0 };   // siirto: montako kerrosta valinta on esteen päällä
let cursorHidden = false;         // piirron aikana kursori piiloutuu eikä maailma seuraa
let stroke = null;                // käynnissä oleva kynä-/hiiriveto
let edit = null;                  // ryhmän muokkaus ruudukkohuoneessa: { g, mn, mx, cursor, dist }
const undoStack = [], redoStack = [];
const key = (p) => p.join(',');
const unkey = (k) => k.split(',').map(Number);
const AX = { x: 0, y: 1, z: 2 };
const info = (t) => manifest.palikat.find((p) => p.tunnus === t);
const isTwo = (t) => !!geoms.get(t)?.userData.kaksi;

// --- kierrot: [rx, ry, rz] neljänneskierroksina, järjestys X, Y, Z (= three.js Euler 'ZYX') ----
function rotQuat(r) {
  return new THREE.Quaternion().setFromEuler(new THREE.Euler(r[0] * Q, r[1] * Q, r[2] * Q, 'ZYX'));
}
function fromQuat(q) {
  let best = null;
  for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) for (let c = 0; c < 4; c++) {
    if (Math.abs(rotQuat([a, b, c]).dot(q)) > 0.999 && (!best || a + b + c < best[0] + best[1] + best[2])) best = [a, b, c];
  }
  return best;
}
const AXV = { x: new THREE.Vector3(1, 0, 0), y: new THREE.Vector3(0, 1, 0), z: new THREE.Vector3(0, 0, 1) };
const rotateBy = (r, axis, n = 1) => fromQuat(new THREE.Quaternion().setFromAxisAngle(AXV[axis], Q * n).multiply(rotQuat(r)));
const composeRot = (outer, inner) => fromQuat(rotQuat(outer).multiply(rotQuat(inner)));

// --- lataus ---------------------------------------------------------------------------------
async function loadJSON(name) {
  const r = await fetch(LIB + name);
  if (!r.ok) throw new Error(`${name}: HTTP ${r.status}`);
  return r.json();
}

function collectGeometries(gltf) {
  for (const node of gltf.scene.children) {
    if (node.isMesh) { geoms.set(node.name, node.geometry); continue; }
    // urapala: kaksi primitiiviä (runko + ura) -> yksi geometria ryhmillä 0 (runko) ja 1 (ura)
    const parts = node.children.filter((c) => c.isMesh);
    if (!parts.length) continue;
    parts.sort((a, b) => (a.material.name === 'nepa_ura') - (b.material.name === 'nepa_ura'));
    const g = mergeGeometries(parts.map((p) => p.geometry), true);
    g.userData.kaksi = parts.length > 1;
    geoms.set(node.name, g);
  }
}

async function init() {
  const [gltf, man, pal] = await Promise.all([
    new GLTFLoader().loadAsync(LIB + 'nepa_palikat.glb', (e) => loadProgress(e.loaded, e.total)),
    loadJSON('nepa_palikat.json'),
    loadJSON('c64_paletti.json'),
  ]);
  manifest = man;
  // editorin luokittelu: pienet ryhmät yhdistetään yhdeksi "Pyöreät ja erikoiset"
  const MERGE = ['Kuviot', 'Tapit', 'Pyöreät', 'Korttimaat ja erikoiset'], MERGED = 'Pyöreät ja erikoiset';
  for (const p of man.palikat) if (MERGE.includes(p.ryhma)) p.ryhma = MERGED;
  if (man.ryhmat) {
    const i = man.ryhmat.findIndex((g) => MERGE.includes(g));
    man.ryhmat = man.ryhmat.filter((g) => !MERGE.includes(g));
    if (i >= 0) man.ryhmat.splice(i, 0, MERGED);
  }
  palette = pal.varit;
  collectGeometries(gltf);
  colorMats = palette.map((c) => new THREE.MeshStandardMaterial({ color: c.hex, roughness: 0.6 }));
  buildPalette();
  buildBlockList();
  initCursor();
  restoreUI();
  const saved = localStorage.getItem(STORE);
  loadWorld(saved ? JSON.parse(saved) : await loadJSON('maailma_esimerkki.json'), false);
  refresh();
  $('loading').hidden = true;
  renderThumbs();
}

// --- kelluvat ikkunat: merkkivalitsin (2D / Grafiikka / 3D) sekä tasot ja ryhmät --------------------
const winTab = { charwin: 'd2' };
function isOpen(id) { return !$(id).hidden; }
function showWin(id, open = !isOpen(id)) {
  if (open && window.innerWidth <= 760) for (const w of $$('.win')) if (w.id !== id) w.hidden = true;   // puhelimessa yksi kerrallaan
  $(id).hidden = !open;
  saveUI({ [id]: open });
  if (open) { if (id === 'charwin') showCharTab(winTab.charwin); else renderRyhmat(); }
  $('brushBtn').classList.toggle('sel', isOpen('charwin'));
  $('layersBtn').classList.toggle('sel', isOpen('layerwin'));
  resize();
}
function showCharTab(name) {
  winTab.charwin = name;
  $$('#cwtabs button').forEach((b) => b.classList.toggle('sel', b.dataset.ctab === name));
  $$('#charwin .ctab').forEach((t) => t.classList.toggle('show', t.dataset.ctab === name));
  saveUI({ ctab: name });
  if (name === 'd3') blockEls.get(current().tunnus)?.scrollIntoView({ block: 'nearest' });
  renderCharpop();
}
$$('#cwtabs button').forEach((b) => (b.onclick = () => showCharTab(b.dataset.ctab)));
$$('.win .wclose').forEach((b) => (b.onclick = () => showWin(b.closest('.win').id, false)));

// ikkunat raahataan otsikosta (työpöydällä); paikka muistetaan
for (const win of $$('.win')) {
  const head = win.querySelector('.winhead');
  let start = null;
  head.addEventListener('pointerdown', (e) => {
    if (e.target.closest('button') || window.innerWidth <= 760) return;
    const r = win.getBoundingClientRect();
    start = { x: e.clientX, y: e.clientY, l: r.left, t: r.top };
    head.setPointerCapture(e.pointerId);
  });
  head.addEventListener('pointermove', (e) => {
    if (!start) return;
    const l = Math.max(0, Math.min(window.innerWidth - 80, start.l + e.clientX - start.x));
    const t = Math.max(0, Math.min(window.innerHeight - 40, start.t + e.clientY - start.y));
    Object.assign(win.style, { left: l + 'px', top: t + 'px', right: 'auto' });
  });
  head.addEventListener('pointerup', () => {
    if (!start) return;
    start = null;
    saveUI({ ['pos_' + win.id]: [win.style.left, win.style.top] });
  });
}

// hampurilaisvalikko: ikkunat ja tiedostotoiminnot
$('menuBtn').onclick = () => { $('menu').hidden = !$('menu').hidden; };
$$('#menu [data-win]').forEach((b) => (b.onclick = () => { showWin(b.dataset.win); $('menu').hidden = true; }));
document.addEventListener('pointerdown', (e) => {
  if (!$('menu').hidden && !e.target.closest('#menu, #menuBtn')) $('menu').hidden = true;
});

function saveUI(patch) {
  const ui = { ...JSON.parse(localStorage.getItem(UI_STORE) || '{}'), ...patch };
  localStorage.setItem(UI_STORE, JSON.stringify(ui));
}
function restoreUI() {
  const ui = JSON.parse(localStorage.getItem(UI_STORE) || '{}');
  for (const id of ['charwin', 'layerwin']) {
    const pos = ui['pos_' + id];
    if (pos && window.innerWidth > 760) Object.assign($(id).style, { left: pos[0], top: pos[1], right: 'auto' });
  }
  if (ui.ctab) winTab.charwin = ui.ctab;
  if (ui.charwin) showWin('charwin', true);
  if (ui.layerwin) showWin('layerwin', true);
  if (ui.korvaa) Object.assign(rep, ui.korvaa);
  if (ui.ortho) setProjection(true);
  setMode('rakenna');            // aloitetaan aina Lisää-tilasta
}

// --- valikon välilehti: Merkki ----------------------------------------------------------------
const blockEls = new Map();
const sections = new Map();
let activeGroup = null;
function buildBlockList() {
  const root = $('blocks'), chips = $('groups');
  const groups = manifest.ryhmat ?? [...new Set(manifest.palikat.map((p) => p.ryhma))];
  for (const grp of groups) {
    const items = manifest.palikat.filter((p) => p.ryhma === grp && geoms.has(p.tunnus));
    if (!items.length) continue;
    const chip = document.createElement('button');
    chip.innerHTML = `${grp} <small>${items.length}</small>`;
    chip.onclick = () => { $('search').value = ''; showGroup(grp); };
    chips.appendChild(chip);
    const h = document.createElement('h4');
    h.textContent = grp;
    const g = document.createElement('div');
    g.className = 'grid';
    for (const p of items) {
      const d = document.createElement('div');
      d.className = 'blk';
      d.title = `${p.nimi}\n${p.tunnus}${p.chargen ? '\nchargen ' + p.chargen : ''}${p.kaksivarinen ? '\nkaksivärinen: runko + ura' : ''}`;
      d.dataset.search = `${p.tunnus} ${p.nimi} ${p.merkki ?? ''} ${(p.korvaa ?? []).join(' ')}`.toLowerCase();
      d.innerHTML = '<img alt=""><span></span>';
      d.querySelector('span').textContent = p.merkki ?? p.nimi;
      d.onclick = () => { eraser = false; applyEdit({ tunnus: p.tunnus }); };
      g.appendChild(d);
      blockEls.set(p.tunnus, d);
    }
    root.append(h, g);
    sections.set(grp, { h, g, chip });
  }
  $('search').addEventListener('input', () => showGroup(activeGroup));
  showGroup(info(brush.tunnus)?.ryhma ?? groups[0]);
}
function showGroup(grp) {
  activeGroup = grp;
  const q = $('search').value.trim().toLowerCase();
  $('groups').classList.toggle('searching', !!q);
  for (const [name, s] of sections) {
    s.chip.classList.toggle('sel', name === grp);
    if (name === grp) s.chip.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    let any = false;
    for (const d of s.g.children) {
      const show = !q || d.dataset.search.includes(q);
      d.style.display = show ? '' : 'none';
      any ||= show;
    }
    s.g.style.display = (q ? any : name === grp) ? '' : 'none';
    s.h.style.display = q && any ? '' : 'none';
  }
}

// pikkukuvat erillisellä pienellä rendererillä erissä
// esikatselujen viitteellinen pohjaneliö (solun lattia): levyt, tapit ja seinäkirjaimet
const BASE_FAM = new Set(['L', 'T', 'K']);
function needsBase(t) {
  if (!BASE_FAM.has(info(t)?.variantti)) return false;
  const g = geoms.get(t);
  if (!g) return false;
  if (!g.boundingBox) g.computeBoundingBox();
  const { min, max } = g.boundingBox;   // täysi kuutio ei tarvitse viitettä
  return !(min.x < -0.49 && min.y < -0.49 && min.z < -0.49 && max.x > 0.49 && max.y > 0.49 && max.z > 0.49);
}
function makeBaseSquare() {
  const g = new THREE.Group();
  const fill = new THREE.Mesh(new THREE.PlaneGeometry(1, 1),
    new THREE.MeshBasicMaterial({ color: '#8f8cff', transparent: true, opacity: 0.28, depthWrite: false, side: THREE.DoubleSide }));
  fill.rotation.x = -Math.PI / 2;
  const h = 0.5;
  const pts = [[-h, -h], [h, -h], [h, h], [-h, h]].map(([x, z]) => new THREE.Vector3(x, 0, z));
  const edge = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: '#c9c6ff' }));
  // takareunan merkki: seinäkirjaimet ovat solun takasivulla (−Z)
  const back = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-h, 0, -h), new THREE.Vector3(-h, 0.12, -h),
    new THREE.Vector3(-h, 0, -h), new THREE.Vector3(h, 0, -h), new THREE.Vector3(h, 0.12, -h)]), new THREE.LineBasicMaterial({ color: '#c9c6ff' }));
  g.add(fill, edge, back);
  g.position.y = -0.5;
  g.renderOrder = -1;
  return g;
}
function renderThumbs() {
  const S = 112;
  const tr = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  tr.setSize(S, S);
  const ts = new THREE.Scene();
  ts.add(new THREE.HemisphereLight('#ffffff', '#555566', 1.6));
  const l = new THREE.DirectionalLight('#ffffff', 2.4);
  l.position.set(2, 3, 4);
  ts.add(l);
  const cam = new THREE.OrthographicCamera(-0.95, 0.95, 0.95, -0.95, 0.1, 10);
  cam.position.set(1.6, 1.3, 2.4);
  cam.lookAt(0, 0, 0);
  const body = new THREE.MeshStandardMaterial({ color: '#b8b4ff', roughness: 0.6 });
  const groove = new THREE.MeshStandardMaterial({ color: '#3a2f8a', roughness: 0.6 });
  const m = new THREE.Mesh(undefined, body);
  ts.add(m);
  const base = makeBaseSquare();
  ts.add(base);
  const todo = [...blockEls.keys()];
  (function batch() {
    for (let i = 0; i < 24 && todo.length; i++) {
      const t = todo.shift();
      m.geometry = geoms.get(t);
      m.material = m.geometry.userData.kaksi ? [body, groove] : body;
      base.visible = needsBase(t);
      tr.render(ts, cam);
      blockEls.get(t).querySelector('img').src = tr.domElement.toDataURL();
    }
    if (todo.length) requestAnimationFrame(batch);
    else { tr.dispose(); refresh(); }
  })();
}

// --- valikon välilehti: Väri ------------------------------------------------------------------
function buildPalette() {
  const el = $('palette');
  for (const c of palette) {
    const b = document.createElement('button');
    b.style.background = c.hex;
    b.title = `${c.indeksi} ${c.nimi}`;
    b.textContent = c.nimi;
    b.onclick = () => pickColor(c.indeksi);
    el.appendChild(b);
    const p = b.cloneNode(true);
    p.textContent = '';
    p.onclick = () => { pickColor(c.indeksi); $('palpop').hidden = true; };
    $('poppalette').appendChild(p);
  }
  $$('#poptarget button').forEach((b) => (b.onclick = () => { colorTarget = b.dataset.target; refresh(); }));
  $$('#colortarget button').forEach((b) => (b.onclick = () => { colorTarget = b.dataset.target; refresh(); }));
  $('swapColors').onclick = () => {
    const s = colorSource();
    if (mode === 'korvaa') { Object.assign(brush, { vari: s.vari2 ?? 0, vari2: s.vari }); refresh(); }
    else applyEdit({ vari: s.vari2 ?? 0, vari2: s.vari });
  };
}
// pelkkä värin korvaus: molemmat värit näkyvissä, koska kohde voi olla urapala
const colorOnly = () => mode === 'korvaa' && !rep.muoto;
function colorSource() { return current(); }
function showsTwo() { return colorOnly() || isTwo(colorSource().tunnus); }
function pickColor(i) {
  applyEdit({ [colorTarget]: i });
}
// värinapin puolikkaat: vasen = taustaväri (runko), oikea = edustaväri (ura); napautus avaa sen värin valitsimen
function openPalette(e) {
  const pop = $('palpop');
  const t = e?.target?.closest?.('[data-t]')?.dataset.t ?? 'vari';
  if (!pop.hidden && t === colorTarget) { pop.hidden = true; return; }
  colorTarget = t;
  pop.hidden = false;
  const r = $('actpad').getBoundingClientRect();
  pop.style.bottom = (window.innerHeight - r.top + 8) + 'px';
  refresh();
}
document.addEventListener('pointerdown', (e) => {
  if (!$('palpop').hidden && !e.target.closest('#palpop, #colorBtn')) $('palpop').hidden = true;
});

// --- valikon välilehti: Kierto ----------------------------------------------------------------
// pyyhkäisy siveltimen kuvassa kääntää (ks. brushSwipe), näppäimet R/F/V
function rotateBrush(axis, n = 1) { if (!eraser) applyEdit({ kierto: rotateBy(current().kierto, axis, n) }); }


// "valittu merkki" = kursorin palikka, jos siinä on palikka; muuten sivellin.
// Lisää- ja Korvaa-tiloissa valinnat koskevat vain sivellintä: palikka muuttuu vasta kosketuksesta.
const brushOnly = () => cursorHidden || mode === 'korvaa' || mode === 'rakenna';
function current() {
  if (brushOnly() || lockedAt(key(cursor))) return brush;
  const s = snapshot(key(cursor));
  return s ? { vari2: brush.vari2, ...s } : brush;
}
// muokkaus kohdistuu sekä siveltimeen että kursorin palikkaan (jos sellainen on)
function applyEdit(patch) {
  const k = key(cursor);
  const before = brushOnly() || lockedAt(k) ? null : snapshot(k);
  if (before) {
    const after = { ...before, ...patch };
    if (isTwo(after.tunnus)) after.vari2 = after.vari2 ?? brush.vari2 ?? 0;
    else delete after.vari2;
    commit([{ k, before, after }]);
    Object.assign(brush, after, patch);
  } else Object.assign(brush, patch);
  if (brush.vari2 == null) brush.vari2 = 0;
  // uusi merkki Siirrä- tai Poista-tilassa: kursorin palikka vaihtui yllä, jatketaan Korvaa-tilassa
  if (patch.tunnus && (mode === 'siirra' || mode === 'poista')) {
    rep.muoto = true;
    selection.clear();
    rg.sel = null;
    setMode('korvaa');
  }
  if (!showsTwo()) colorTarget = 'vari';
  refresh();
}

// siirtää (tai monistaa) joukon soluja; estää, jos kohteessa on joukkoon kuulumaton palikka
// Siirrä-tila: valinta (ryhmä, pala tai alue) liikkuu; kursori seuraa, jos se on valinnassa
// Este ei pysäytä: valinta nousee sen päälle ja laskeutuu takaisin, kun este jää taakse.
const selSig = () => [...selection].sort().join(' ');
function moveSelection(d, follow = true) {
  const keys = [...selection];
  if (!keys.length || d.every((v) => v === 0)) return false;
  const curIn = selection.has(key(cursor));
  const set = new Set(keys), ps = keys.map(unkey);
  const at = (p, v) => key([p[0] + v[0], p[1] + v[1], p[2] + v[2]]);
  const free = (v) => ps.every((p) => p[1] + v[1] >= 0 && (!world.has(at(p, v)) || set.has(at(p, v))));
  const flat = d[1] === 0, lift = flat && hop.sig === selSig() ? hop.lift : 0;
  const v = [d[0], d[1] - lift, d[2]];
  if (d[1] < 0 && !free(v)) return false;                    // alla on palikka tai lattia
  let n = 0;
  while (!free(v)) { v[1]++; if (++n > 500) return false; }
  const changes = new Map();
  const ch = (k, after) => { if (!changes.has(k)) changes.set(k, { before: snapshot(k) }); changes.get(k).after = after; };
  const data = keys.map(snapshot);
  for (const k of keys) ch(k, null);
  ps.forEach((p, i) => ch(at(p, v), data[i]));
  commit([...changes].map(([k, c]) => ({ k, ...c })));
  selection.clear();
  for (const p of ps) selection.add(at(p, v));
  hop = { sig: selSig(), lift: flat ? lift + v[1] : 0 };
  if (follow && curIn) { for (let i = 0; i < 3; i++) cursor[i] += v[i]; cursorHidden = false; }
  refresh();
  return true;
}
// --- valikon välilehti: Ryhmät ----------------------------------------------------------------
const groupBox = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)),
  new THREE.LineBasicMaterial({ color: '#ffa040', transparent: true, opacity: 0.85 }));
groupBox.visible = false;
groupBox.raycast = () => {};
scene.add(groupBox);
const selEdges = new THREE.EdgesGeometry(new THREE.BoxGeometry(1.03, 1.03, 1.03));
const selMat = new THREE.LineBasicMaterial({ color: '#ffffff' });
const selGroup = new THREE.Group();
scene.add(selGroup);

// ryhmähierarkia: palikka kuuluu yhteen ryhmään; ryhmällä voi olla pääryhmä (rgParent)
function rgAll() {
  const s = new Set([rg.draw, ...rg.extra, ...rgNames.keys(), ...rgParent.keys(), ...rgParent.values()]);
  if (rg.sel != null) s.add(rg.sel);
  for (const c of world.values()) s.add(c.ryhma ?? 1);
  return s;
}
function rgChildren(g) { return [...rgAll()].filter((x) => rgParent.get(x) === g).sort((a, b) => a - b); }
function rgDesc(g) {
  const out = new Set([g]);
  for (const c of rgChildren(g)) for (const x of rgDesc(c)) out.add(x);
  return out;
}
function rgChain(g) { const ch = []; for (let x = g; x != null && !ch.includes(x); x = rgParent.get(x)) ch.push(x); return ch; }
function rgKeys(g) { const ds = rgDesc(g); return [...world].filter(([, c]) => ds.has(c.ryhma)).map(([k]) => k); }
function rgCounts() {
  const own = new Map();
  for (const c of world.values()) own.set(c.ryhma, (own.get(c.ryhma) || 0) + 1);
  const m = new Map();
  for (const g of rgAll()) m.set(g, [...rgDesc(g)].reduce((n, x) => n + (own.get(x) || 0), 0));
  return m;
}
// Ryhmä on muokkaushuoneen ulkopuolella yksi kokonaisuus. Vapaasti muokattava taso on
// muokattava ryhmä tai perustaso (ryhmä 1); muista palikoista palautetaan niiden uloin ryhmä.
function unitAt(k) {
  const c = world.get(k), base = edit?.g ?? 1;
  if (!c || (c.ryhma ?? 1) === base) return null;
  const ch = rgChain(c.ryhma), i = ch.indexOf(base);
  return i > 0 ? ch[i - 1] : ch[ch.length - 1];
}
function lockedAt(k) { return hiddenAt(k) || unitAt(k) != null; }
function selectGroup(g) {
  selection.clear();
  rg.sel = g;
  for (const k of rgKeys(g)) selection.add(k);
}
// napautettu palikka: ryhmän osa valitsee koko ryhmän, vapaa palikka vain itsensä
function selectAt(k) {
  const u = k && unitAt(k);
  if (u != null && u !== false) { selectGroup(u); return; }
  selection.clear();
  rg.sel = null;
  if (k && world.has(k)) selection.add(k);
}
// ryhmien nimet ja hierarkia mukaan kumoamiseen
function metaSnap() { return { names: [...rgNames], parents: [...rgParent], extra: [...rg.extra] }; }
function metaLoad(m) {
  rgNames.clear(); for (const [g, n] of m.names) rgNames.set(g, n);
  rgParent.clear(); for (const [g, p] of m.parents) rgParent.set(g, p);
  rg.extra = new Set(m.extra);
  if (edit) rg.extra.add(edit.g);
  if (rg.sel != null && !rgAll().has(rg.sel)) rg.sel = null;
}
function commitMeta(changes, fn) {
  const before = metaSnap();
  fn();
  changes = changes.filter((c) => JSON.stringify(c.before) !== JSON.stringify(c.after));
  for (const c of changes) setCell(c.k, c.after);
  changes.meta = [before, metaSnap()];
  undoStack.push(changes);
  redoStack.length = 0;
  autosave();
}
function dropGroup(g) { rgNames.delete(g); rgParent.delete(g); rg.extra.delete(g); }
function deleteGroup(g) {
  if (g == null || g === 1) return;
  const ds = rgDesc(g), name = rgName(g);
  if (edit && ds.has(edit.g)) exitEdit();
  const ks = rgKeys(g);
  rg.sel = null;
  selection.clear();
  commitMeta(ks.map((k) => ({ k, before: snapshot(k), after: null })), () => { for (const x of ds) dropGroup(x); });
  toast(`Poistettu ${name} (${ks.length} palikkaa) · ↶ palauttaa`);
}
// ryhmän palikat ja aliryhmät siirtyvät kohderyhmään, ryhmä itse poistuu
function mergeGroup(g, to) {
  if (g == null || g === 1 || to == null || rgDesc(g).has(to)) return;
  const name = rgName(g);
  if (edit?.g === g) exitEdit();
  const ks = [...world].filter(([, c]) => (c.ryhma ?? 1) === g).map(([k]) => k);
  const kids = rgChildren(g);
  rg.sel = null;
  selection.clear();
  commitMeta(ks.map((k) => ({ k, before: snapshot(k), after: { ...snapshot(k), ryhma: to } })), () => {
    for (const c of kids) if (to === 1) rgParent.delete(c); else rgParent.set(c, to);
    dropGroup(g);
  });
  if (edit && !rgDesc(edit.g).has(to)) exitEdit();
  selectGroup(to);
  toast(`${name} → ${rgName(to)} · ↶ palauttaa`);
  refresh();
}
function setParent(g, p) {
  if (p != null && rgDesc(g).has(p)) { toast('Ryhmää ei voi siirtää oman aliryhmänsä alle'); return; }
  commitMeta([], () => { if (p == null) rgParent.delete(g); else rgParent.set(g, p); });
}
// näkyvät ryhmät: muokattava tai eristetty ryhmä aliryhmineen, muuten null = kaikki
function visSet() { return edit ? rgDesc(edit.g) : rg.iso && rg.sel != null ? rgDesc(rg.sel) : null; }
function hiddenAt(k) { const c = world.get(k), vs = c && visSet(); return !!vs && !vs.has(c.ryhma ?? 1); }
// ryhmän palikkaa ei voi muokata huoneen ulkopuolella: kosketus valitsee ryhmän
function refuse(k) {
  if (hiddenAt(k)) { toast(`Paikassa on toisen ryhmän palikka (${rgName(world.get(k).ryhma ?? 1)})`); return true; }
  const u = unitAt(k);
  if (u == null) return false;
  selectGroup(u);
  toast(`${rgName(u)} on ryhmä: ✎ Muokkaa avaa sen`);
  refresh();
  return true;
}

// --- ryhmän muokkaus: ruudukkohuone, jonka takaseiniin ja lattiaan voi latoa palikoita ---------------
const ROOM_MIN = 8;
const room = new THREE.Group();
scene.add(room);
let roomKey = '';
function groupBounds(g) {
  const ps = rgKeys(g).map(unkey);
  return ps.length ? { mn: [0, 1, 2].map((i) => Math.min(...ps.map((p) => p[i]))), mx: [0, 1, 2].map((i) => Math.max(...ps.map((p) => p[i]))) } : null;
}
function enterEdit(g) {
  if (g == null || g === 1 || edit?.g === g) return;       // ryhmä 1 on laakea perustaso
  const back = edit ? { cursor: edit.cursor, dist: edit.dist } : { cursor: [...cursor], dist: camDist() };
  let b = groupBounds(g);
  if (!b) {
    const c = [...cursor];
    while (world.has(key(c))) c[1]++;
    b = { mn: [...c], mx: [...c] };
  }
  for (const i of [0, 2]) for (let up = true; b.mx[i] - b.mn[i] + 1 < ROOM_MIN; up = !up) up ? b.mx[i]++ : b.mn[i]--;
  // lattia lasketaan muiden ryhmien palikoiden tai maan päälle, jotta myös alaosan voi rakentaa
  const mine = rgDesc(g), y0 = b.mn[1];
  const others = [...world].filter(([, c]) => !mine.has(c.ryhma ?? 1)).map(([k]) => unkey(k))
    .filter((p) => p[1] < y0 && [0, 2].every((i) => p[i] >= b.mn[i] && p[i] <= b.mx[i]));
  b.mn[1] = Math.max(0, y0 - ROOM_MIN, ...others.map((p) => p[1] + 1));
  b.mx[1] = Math.max(b.mx[1], b.mn[1] + ROOM_MIN - 1);
  rg.extra.add(g);
  rg.draw = g;
  rg.sel = null;
  selection.clear();
  area = null;
  edit = { g, ...b, ...back };
  cursorHidden = false;
  cursor.splice(0, 3, Math.floor((b.mn[0] + b.mx[0]) / 2), b.mn[1], Math.floor((b.mn[2] + b.mx[2]) / 2));
  fitRoom();
  setMode('rakenna');
  resize();
}
function exitEdit() {
  if (!edit) return;
  const { g, cursor: c, dist } = edit;
  edit = null;
  area = null;
  rg.draw = 1;
  cursorHidden = false;
  cursor.splice(0, 3, ...c);
  viewCursorAt(dist);
  selection.clear();
  const ks = rgKeys(g);
  rg.sel = ks.length ? g : null;
  for (const k of ks) selection.add(k);
  refresh();
  resize();
}
// kursori keskelle annetulta etäisyydeltä, katselusuunta säilyy
function viewCursorAt(dist, minTilt = false) {
  const t = new THREE.Vector3(...cursor);
  const s = new THREE.Spherical().setFromVector3(camera.position.clone().sub(controls.target));
  s.radius = THREE.MathUtils.clamp(dist, ZMIN, ZMAX);
  if (minTilt) s.phi = THREE.MathUtils.clamp(s.phi, 0.8, 1.2);       // seinät näkyviin myös ylhäältä katsottaessa
  followed = key(cursor);
  animateView(t, t.clone().add(new THREE.Vector3().setFromSpherical(s)));
}
function fitRoom() {
  const d = [0, 1, 2].map((i) => edit.mx[i] - edit.mn[i] + 1);
  viewCursorAt(Math.hypot(...d) * 1.8 / Math.min(1, viewAspect * 1.25), true);
}
function growRoom(n) {
  const b = groupBounds(edit.g);
  for (const i of [0, 2]) {
    if (n < 0 && edit.mx[i] - edit.mn[i] < 4) continue;
    edit.mn[i] -= n;
    edit.mx[i] += n;
  }
  if (n > 0 || edit.mx[1] - edit.mn[1] >= 3) edit.mx[1] += n;
  if (b) fitBounds(b);
  for (let i = 0; i < 3; i++) cursor[i] = THREE.MathUtils.clamp(cursor[i], edit.mn[i], edit.mx[i]);
  refresh();
}
function fitBounds(b) { for (let i = 0; i < 3; i++) { edit.mn[i] = Math.min(edit.mn[i], b.mn[i]); edit.mx[i] = Math.max(edit.mx[i], b.mx[i]); } }
function inRoom(c) { return !edit || c.every((v, i) => v >= edit.mn[i] && v <= edit.mx[i]); }
function updateRoomGrid() {
  grid.visible = axes.visible = !edit;
  room.visible = !!edit;
  $('editbar').hidden = !edit;
  $('status').hidden = !!edit;
  document.body.classList.toggle('editing', !!edit);
  if (!edit) return;
  const b = groupBounds(edit.g);
  if (b) fitBounds(b);                                       // huone kasvaa, jos ryhmä ulottuu yli
  $('ebName').textContent = '✎ ' + rgName(edit.g);
  $('ebSize').textContent = [0, 1, 2].map((i) => edit.mx[i] - edit.mn[i] + 1).join('×');
  const k = [...edit.mn, ...edit.mx].join();
  if (k === roomKey) return;
  roomKey = k;
  for (const o of room.children) for (const m of [o, ...o.children]) { m.geometry.dispose(); m.material.dispose(); }
  room.clear();
  const lo = edit.mn.map((v) => v - 0.5), hi = edit.mx.map((v) => v + 0.5);
  for (let a = 0; a < 3; a++) for (const side of [0, 1]) {
    const u = (a + 1) % 3, v = (a + 2) % 3, at = side ? hi[a] : lo[a];
    const pt = (x, y) => { const p = []; p[a] = at; p[u] = x; p[v] = y; return p; };
    const ln = [];
    for (let x = lo[u]; x <= hi[u]; x++) ln.push(...pt(x, lo[v]), ...pt(x, hi[v]));
    for (let y = lo[v]; y <= hi[v]; y++) ln.push(...pt(lo[u], y), ...pt(hi[u], y));
    const floor = a === 1;
    const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(ln, 3));
    const lines = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: floor ? '#7c7cb0' : '#565688' }));
    const q = [pt(lo[u], lo[v]), pt(hi[u], lo[v]), pt(hi[u], hi[v]), pt(lo[u], hi[v])];
    const fg = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([0, 1, 2, 0, 2, 3].flatMap((i) => q[i]), 3));
    const fill = new THREE.Mesh(fg, new THREE.MeshBasicMaterial({ color: floor ? '#26263c' : '#1d1d30', side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }));
    lines.add(fill);
    lines.userData = { a, side, at };
    room.add(lines);
  }
}
// vain takaseinät (ja lattia): seinä näkyy, kun kamera katsoo sitä huoneen sisäpuolelta
function roomFaceVisible({ a, side, at }) {
  const d = camera.isOrthographicCamera ? camera.getWorldDirection(new THREE.Vector3()).getComponent(a) : at - camera.position.getComponent(a);
  return side ? d > 1e-4 : d < -1e-4;
}
function pickRoom(ray) {
  for (const f of room.children) {
    const { a, side, at } = f.userData;
    if (!roomFaceVisible(f.userData)) continue;
    const n = new THREE.Vector3().setComponent(a, 1);
    const p = ray.intersectPlane(new THREE.Plane(n, -at), new THREE.Vector3());
    if (!p) continue;
    const c = [p.x, p.y, p.z].map(Math.round);
    c[a] = side ? edit.mx[a] : edit.mn[a];
    if (inRoom(c)) return { hit: null, adj: c, axis: a };
  }
  return null;
}
$('ebDone').onclick = exitEdit;
$('ebPlus').onclick = () => growRoom(1);
$('ebMinus').onclick = () => growRoom(-1);

function rgName(g) { return rgNames.get(g) || `Ryhmä ${g}`; }
// nimeäminen omalla kentällä (prompt() ei toimi kaikissa selaimissa)
function renameGroup(g) {
  if (g == null) return;
  const dlg = $('namedlg'), inp = $('nameInput');
  $('nameTitle').textContent = `Ryhmän ${g} nimi`;
  inp.value = rgNames.get(g) ?? '';
  dlg.hidden = false;
  inp.focus();
  inp.select();
  const done = (ok) => {
    dlg.hidden = true;
    $('nameOk').onclick = $('nameCancel').onclick = inp.onkeydown = null;
    if (!ok) return;
    const n = inp.value.trim();
    if (n !== (rgNames.get(g) ?? '')) commitMeta([], () => { if (n) rgNames.set(g, n.slice(0, 40)); else rgNames.delete(g); });
  };
  $('nameOk').onclick = () => done(true);
  $('nameCancel').onclick = () => done(false);
  inp.onkeydown = (e) => { if (e.key === 'Enter') done(true); else if (e.key === 'Escape') done(false); e.stopPropagation(); };
}
function rgNext() { return Math.max(0, ...rgAll()) + 1; }
function renderRyhmat() {
  const counts = rgCounts();
  const list = $('rglist');
  list.innerHTML = '';
  const all = rgAll();
  const roots = [...all].filter((g) => !all.has(rgParent.get(g))).sort((a, b) => a - b);
  const row = (g, depth) => {
    const b = document.createElement('button');
    b.innerHTML = `<span></span><small>${counts.get(g)} palikkaa</small>`;
    b.firstChild.textContent = (depth ? '└ ' : '') + rgName(g) + (g === rg.draw ? ' ✎' : '');
    b.style.marginLeft = depth * 18 + 'px';
    b.classList.toggle('sel', g === rg.sel);
    b.classList.toggle('insel', rg.sel != null && g !== rg.sel && rgDesc(rg.sel).has(g));
    b.onclick = () => {
      if (edit && !rgDesc(edit.g).has(g)) exitEdit();
      if (rg.sel === g) { rg.sel = null; selection.clear(); }
      else selectGroup(g);
      refresh();
    };
    list.appendChild(b);
    for (const c of rgChildren(g)) row(c, depth + 1);
  };
  for (const g of roots) row(g, 0);
  // pääryhmän valinta valitulle ryhmälle
  const ps = $('rgParentSel');
  ps.innerHTML = '';
  ps.add(new Option('— ei (pääryhmä)', ''));
  if (rg.sel != null) {
    const bad = rgDesc(rg.sel);
    for (const g of [...all].sort((a, b) => a - b)) if (!bad.has(g)) ps.add(new Option(rgName(g), String(g)));
    ps.value = rgParent.has(rg.sel) ? String(rgParent.get(rg.sel)) : '';
  }
  ps.disabled = rg.sel == null;
  const ms = $('rgMergeSel'), keep = ms.value, canMerge = rg.sel != null && rg.sel !== 1;
  ms.innerHTML = '';
  ms.add(new Option('— valitse ryhmä —', ''));
  if (canMerge) { const bad = rgDesc(rg.sel); for (const g of [...all].sort((a, b) => a - b)) if (!bad.has(g)) ms.add(new Option(rgName(g), String(g))); }
  ms.value = [...ms.options].some((o) => o.value === keep) ? keep : '';
  ms.disabled = !canMerge;
  $('rgMerge').disabled = !canMerge || !ms.value;
  $('rgDelete').disabled = !canMerge;
  $('rgSub').disabled = rg.sel == null && !edit;
  const on = rg.sel != null;
  $('rgops').classList.toggle('off', !on);
  $('rgEditBtn').disabled = !on || rg.sel === 1 || rg.sel === edit?.g;
  $('rginfo').textContent = on ? `${rgName(rg.sel)}: ${counts.get(rg.sel) ?? 0} palikkaa (aliryhmät mukana).${rg.sel === 1 ? ' Ryhmä 1 on perustaso.' : ''}`
    : `Valitse ryhmä listasta tai napauta sen palikkaa. ${edit ? `Muokataan ryhmää ${rgName(edit.g)}.` : 'Perustasolla uudet palikat menevät ryhmään 1; muita ryhmiä rakennetaan ✎ Muokkaa -napista.'}`;
  $('rgRename').disabled = !on;
  $('rgIsolate').classList.toggle('sel', rg.iso);
}
$('rgRename').onclick = () => renameGroup(rg.sel);
$('rgMove').onclick = () => {
  if (rg.sel == null) return;
  selectGroup(rg.sel);
  setMode('siirra');
  if (window.innerWidth <= 760) showWin('layerwin', false);   // puhelimessa ikkuna pois siirron tieltä
  toast(selection.size ? 'Siirrä ryhmää: vedä tai käytä nuolia' : 'Ryhmä on tyhjä');
};
$('rgDelete').onclick = () => deleteGroup(rg.sel);
$('rgMergeSel').onchange = () => { $('rgMerge').disabled = !$('rgMergeSel').value; };
$('rgMerge').onclick = () => { if ($('rgMergeSel').value) mergeGroup(rg.sel, Number($('rgMergeSel').value)); };
$('layersBtn').onclick = () => showWin('layerwin');
$('rgEditBtn').onclick = () => openEdit(rg.sel);
// puhelimessa ryhmäikkuna suljetaan, jotta huone näkyy
function openEdit(g) { if (window.innerWidth <= 760 && isOpen('layerwin')) showWin('layerwin', false); enterEdit(g); }
$('rgNew').onclick = () => { const g = rgNext(); commitMeta([], () => rg.extra.add(g)); openEdit(g); renameGroup(g); };
$('rgSub').onclick = () => {
  const parent = rg.sel ?? edit?.g;
  if (parent == null) return;
  const g = rgNext();
  commitMeta([], () => { rg.extra.add(g); rgParent.set(g, parent); });
  openEdit(g);
  renameGroup(g);
};
$('rgParentSel').onchange = () => { if (rg.sel != null) setParent(rg.sel, $('rgParentSel').value === '' ? null : Number($('rgParentSel').value)); };
$('rgIsolate').onclick = () => { rg.iso = !rg.iso; refresh(); };

// --- maailma ---------------------------------------------------------------------------------------
function materialFor(d) {
  return isTwo(d.tunnus) ? [colorMats[d.vari] ?? colorMats[1], colorMats[d.vari2 ?? 0]] : (colorMats[d.vari] ?? colorMats[1]);
}
function setCell(k, data) {
  requestRender();
  const old = world.get(k);
  if (old) {
    scene.remove(old.mesh);
    meshes.splice(meshes.indexOf(old.mesh), 1);
    world.delete(k);
  }
  if (!data) return;
  const g = geoms.get(data.tunnus);
  if (!g) { console.warn('Tuntematon palikka', data.tunnus); return; }
  const mesh = new THREE.Mesh(g, materialFor(data));
  mesh.position.set(...unkey(k));
  mesh.quaternion.copy(rotQuat(data.kierto));
  mesh.userData.key = k;
  scene.add(mesh);
  mesh.updateMatrixWorld();                                  // säde osuu heti, ei vasta seuraavan piirron jälkeen
  meshes.push(mesh);
  const rec = { tunnus: data.tunnus, kierto: [...data.kierto], vari: data.vari, ryhma: data.ryhma ?? 1, mesh };
  if (isTwo(data.tunnus)) rec.vari2 = data.vari2 ?? 0;
  world.set(k, rec);
}
function snapshot(k) {
  const c = world.get(k);
  if (!c) return null;
  const s = { tunnus: c.tunnus, kierto: [...c.kierto], vari: c.vari };
  if (c.vari2 != null) s.vari2 = c.vari2;
  s.ryhma = c.ryhma ?? 1;
  return s;
}
function brushData() {
  const d = { tunnus: brush.tunnus, kierto: [...brush.kierto], vari: brush.vari };
  if (isTwo(brush.tunnus)) d.vari2 = brush.vari2 ?? 0;
  d.ryhma = rg.draw;
  return d;
}

function commit(changes) {
  changes = changes.filter((c) => JSON.stringify(c.before) !== JSON.stringify(c.after));
  if (!changes.length) return;
  for (const c of changes) setCell(c.k, c.after);
  if (stroke) stroke.changes.push(...changes);      // koko veto kumoutuu yhtenä askeleena
  else { undoStack.push(changes); redoStack.length = 0; }
  autosave();
}
function undo() {
  const ch = undoStack.pop();
  if (!ch) return;
  for (const c of [...ch].reverse()) setCell(c.k, c.before);
  if (ch.meta) metaLoad(ch.meta[0]);
  redoStack.push(ch);
  autosave();
}
function redo() {
  const ch = redoStack.pop();
  if (!ch) return;
  for (const c of ch) setCell(c.k, c.after);
  if (ch.meta) metaLoad(ch.meta[1]);
  undoStack.push(ch);
  autosave();
}

function serialize() {
  const pal = [...world.entries()].map(([k, c]) => {
    const p = { tunnus: c.tunnus, sijainti: unkey(k), kierto: c.kierto, vari: c.vari };
    if (c.vari2 != null) p.vari2 = c.vari2;
    p.ryhma = c.ryhma ?? 1;
    return p;
  });
  let koko = [0, 0, 0];
  if (pal.length) {
    const mn = [0, 1, 2].map((i) => Math.min(...pal.map((p) => p.sijainti[i])));
    const mx = [0, 1, 2].map((i) => Math.max(...pal.map((p) => p.sijainti[i])));
    koko = mx.map((v, i) => v - mn[i] + 1);
  }
  const out = { versio: VERSIO, kirjasto: 'nepa_palikat.json', paletti: 'c64_paletti.json', koko, palikat: pal };
  const meta = {};
  for (const g of new Set([...rgNames.keys(), ...rgParent.keys()])) {
    meta[g] = {};
    if (rgNames.has(g)) meta[g].nimi = rgNames.get(g);
    if (rgParent.has(g)) meta[g].yla = rgParent.get(g);
  }
  if (Object.keys(meta).length) out.ryhmat = meta;
  return out;
}
function autosave() {
  localStorage.setItem(STORE, JSON.stringify(serialize()));
  refresh();
}

// tuonti: vanhat kiertoduplikaatit -> perusmuoto (kierto yhdistetään), poistetut ohitetaan
function loadWorld(data, undoable = true) {
  exitEdit();
  rg.sel = null;
  selection.clear();
  const metaBefore = metaSnap();
  rg.extra.clear();
  const next = new Map();
  let skipped = 0, aliased = 0;
  const removed = new Set(manifest.poistetut ?? []);
  for (const p of data.palikat ?? []) {
    let t = p.tunnus;
    let r = (Array.isArray(p.kierto) ? p.kierto : [0, Number(p.kierto) || 0, 0]).map((v) => ((Math.round(v) % 4) + 4) % 4);
    const al = manifest.aliakset?.[t];
    if (al) { r = composeRot(r, al.kierto); t = al.perus; aliased++; }
    if (removed.has(t) || !geoms.has(t) || !Array.isArray(p.sijainti)) { skipped++; continue; }
    const d = { tunnus: t, kierto: r, vari: p.vari ?? 1 };
    if (isTwo(t)) d.vari2 = p.vari2 ?? 0;
    d.ryhma = Number.isInteger(p.ryhma) && p.ryhma > 0 ? p.ryhma : 1;
    next.set(key(p.sijainti.map(Math.round)), d);
  }
  rgNames.clear();
  rgParent.clear();
  for (const [g, v] of Object.entries(data.ryhmat ?? {})) {
    if (!(Number(g) > 0)) continue;
    const nimi = typeof v === 'string' ? v : v?.nimi;
    if (nimi) rgNames.set(Number(g), nimi);
    if (Number.isInteger(v?.yla) && v.yla > 0 && v.yla !== Number(g)) rgParent.set(Number(g), v.yla);
  }
  const keys = new Set([...world.keys(), ...next.keys()]);
  const changes = [...keys].map((k) => ({ k, before: snapshot(k), after: next.get(k) ?? null }));
  if (undoable) commitMeta(changes, () => {}), undoStack.at(-1).meta[0] = metaBefore;
  else { for (const c of changes) setCell(c.k, c.after); autosave(); }
  if (aliased) console.info(`Muunnettiin ${aliased} aliasta perusmuodoiksi`);
  if (skipped) toast(`Ohitettiin ${skipped} poistettua tai tuntematonta palikkaa`);
  return skipped;
}

// --- kursori ja haamu -----------------------------------------------------------------------------
let cursorBox, ghost, ghostMats, post;
function initCursor() {
  cursorBox = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1.06, 1.06, 1.06)),
    new THREE.LineBasicMaterial({ color: '#ffd75a' }));
  cursorBox.raycast = () => {};
  cursorBox.renderOrder = 2;
  scene.add(cursorBox);
  // pylväs kursorista lattiaan: ilmassa olevan kursorin korkeus hahmottuu
  post = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1, 6),
    new THREE.MeshBasicMaterial({ color: '#ffd75a', transparent: true, opacity: 0.45 }));
  post.raycast = () => {};
  scene.add(post);
  ghostMats = [0, 1].map(() => new THREE.MeshStandardMaterial({ transparent: true, opacity: 0.5, depthWrite: false, roughness: 0.6 }));
  ghost = new THREE.Mesh(geoms.get(brush.tunnus), ghostMats[0]);
  ghost.raycast = () => {};
  ghost.renderOrder = 1;
  scene.add(ghost);
}

let followed = null;
function refresh() {
  requestRender();
  if (!cursorBox) return;
  const k = key(cursor);
  if (k !== followed) { centerOnCursor(followed === null); followed = k; }
  updateRoomGrid();
  const occ = cursorHidden || hiddenAt(k) ? null : world.get(k);
  cursorBox.position.set(...cursor);
  cursorBox.material.color.set(mode === 'poista' ? '#ff6a6a' : mode === 'korvaa' ? '#ff8ae0' : occ ? '#5ad1ff' : '#ffd75a');
  const floorY = edit ? edit.mn[1] : 0, up = cursor[1] - floorY;
  post.visible = up > 0;
  post.scale.y = Math.max(up, 0.01);
  post.position.set(cursor[0], floorY + up / 2 - 0.5, cursor[2]);
  // haamu = sivellin tyhjässä kursorissa
  ghost.visible = !occ && mode === 'rakenna' && !cursorHidden && !eraser;
  cursorBox.visible = !cursorHidden;
  if (cursorHidden) post.visible = false;
  ghost.geometry = geoms.get(brush.tunnus);
  ghost.material = isTwo(brush.tunnus) ? ghostMats : ghostMats[0];
  ghost.position.set(...cursor);
  ghost.quaternion.copy(rotQuat(brush.kierto));
  ghostMats[0].color.set(palette[brush.vari].hex);
  ghostMats[1].color.set(palette[brush.vari2 ?? 0].hex);
  // näkyvyys (ryhmä eristetty, alaryhmät mukana)
  const giso = visSet();
  for (const c of world.values()) c.mesh.visible = !giso || giso.has(c.ryhma);
  // valittu ryhmä (oranssi laatikko) ja valittu joukko (valkoiset reunat)
  groupBox.visible = false;
  if (rg.sel != null) {
    const keys = rgKeys(rg.sel);
    if (keys.length) {
      const box = new THREE.Box3();
      for (const kk of keys) box.expandByPoint(new THREE.Vector3(...unkey(kk)));
      groupBox.scale.copy(box.getSize(new THREE.Vector3()).addScalar(1.2));
      groupBox.position.copy(box.getCenter(new THREE.Vector3()));
      groupBox.visible = true;
    }
  }
  for (const kk of [...selection]) if (!world.has(kk)) selection.delete(kk);
  selGroup.clear();
  for (const kk of selection) {
    const l = new THREE.LineSegments(selEdges, selMat);
    l.position.set(...unkey(kk));
    l.raycast = () => {};
    selGroup.add(l);
  }
  // paneeli
  const s = current();
  const p = info(s.tunnus);
  const two = isTwo(s.tunnus);
  const cs = colorSource(), ctwo = showsTwo();
  if (!ctwo) colorTarget = 'vari';
  const bs = colorSource();
  $('brushBtn').classList.toggle('erasing', eraser);
  if (eraser) { $('brushImg').src = ERASER_IMG; brushThumbKey = ''; $('brushName').textContent = 'tyhjä (pyyhkii)'; }
  else { brushThumb(bs); $('brushName').textContent = info(bs.tunnus)?.nimi ?? bs.tunnus; }
  $('colorSw').innerHTML = `<i data-t="vari" title="Taustaväri (runko)" style="background:${palette[cs.vari].hex}"></i>`
    + (ctwo ? `<i data-t="vari2" title="Edustaväri (ura)" style="background:${palette[cs.vari2 ?? 0].hex}"></i>` : '');
  $('poptarget').classList.toggle('hide', !ctwo);
  $$('#poptarget button').forEach((b) => b.classList.toggle('sel', b.dataset.target === colorTarget));
  $$('#poppalette button').forEach((b, i) => {
    b.classList.toggle('sel', cs[colorTarget] === i);
    b.classList.toggle('other', ctwo && cs[colorTarget === 'vari' ? 'vari2' : 'vari'] === i);
  });
  updateZoomThumb();
  $('colortarget').classList.toggle('hide', !ctwo);
  $$('#colortarget button').forEach((b) => b.classList.toggle('sel', b.dataset.target === colorTarget));
  $$('#palette button').forEach((b, i) => {
    b.classList.toggle('sel', cs[colorTarget] === i);
    b.classList.toggle('other', ctwo && cs[colorTarget === 'vari' ? 'vari2' : 'vari'] === i);
  });
  $('swapColors').style.display = ctwo ? '' : 'none';
  $('colorhint').textContent = colorOnly() ? 'Värin korvaus: valitse siveltimen värit ja napauta palikoita. Urapaloille käytetään myös uran väriä.'
    : two ? 'Urapala: runko on taustaväri, syvennys edustaväri.' : 'Yksivärinen palikka.';
  for (const [t, d] of blockEls) d.classList.toggle('sel', t === s.tunnus);
  $$('#modes button').forEach((b) => b.classList.toggle('sel', b.dataset.mode === mode));
  renderActIcon();
  $('status').textContent = `Kursori ${cursor.join(', ')} · ${occ ? (info(occ.tunnus)?.nimi ?? occ.tunnus) : 'tyhjä'} · ${world.size} palikkaa`;
  if (isOpen('layerwin')) renderRyhmat();
  if (isOpen('charwin')) updateCharSel();
  if (cursorHidden && area) $('status').textContent = `Aluevalinta · ${world.size} palikkaa`;
  else if (cursorHidden) $('status').textContent = `Piirto (ryhmä ${rg.draw}) · kursori palaa nuolinapeista · ${world.size} palikkaa`;
  else $('status').textContent += ` · ${rgName(occ ? occ.ryhma : rg.draw)}`;
  if (selection.size) $('status').textContent += ` · valittu ${selection.size}`;
  updateSelBar();
}

// toimintonappien kuvakkeet; Aseta-nappi vaihtuu tilan mukaan
const svg = (s) => `<svg viewBox="0 0 24 24" aria-hidden="true">${s}</svg>`;
const ICONS = {
  lisaa: svg('<path d="M12 4v16M4 12h16" stroke-width="3"/>'),
  valitse: svg('<path d="M6 3l12 10.5-5.6.6 3.2 6-2.6 1.3-3-6.1L6 19z" fill="currentColor" stroke-width="1"/>'),
  korvaa: '<svg viewBox="0 0 46 24" aria-hidden="true" class="wide"><path class="dim" d="M8 5l6.500 3.500v7L8 19l-6.500-3.500v-7zM1.500 8.500L8 12l6.500-3.500M8 12v7" stroke-width="1.6"/><path d="M18.500 12h8M23.500 9l3 3-3 3"/><path d="M38 5l6.500 3.500L38 12l-6.500-3.500z" fill="#fff" stroke="none"/><path d="M31.500 9.500L37.500 12.700V19l-6-3.300z" fill="#ffd75a" stroke="none"/><path d="M44.500 9.500L38.500 12.700V19l6-3.300z" fill="#e08a3c" stroke="none"/></svg>',
  poista: svg('<path d="M4 7h16M9 7V4h6v3M6.5 7l1 13h9l1-13M10 11v5.5M14 11v5.5"/>'),
  pipetti: svg('<path d="M14 6l4 4M12.5 7.5l4 4M14.5 9.5L7 17l-3 3M14.5 9.5M10.5 9.5L5.5 14.5 4 20l5.5-1.5 5-5"/><path d="M15 5.5c1-2 3-2.5 4.2-1.2S20.500 8 18.500 9z" fill="currentColor"/>'),
  valmis: svg('<path d="M4 12.500l5.500 5.500L20 6.500" stroke-width="3"/>'),
};
const ACT = {
  rakenna: ['lisaa', 'Lisää', 'primary', 'Lisää palikka kursoriin'], korvaa: ['korvaa', 'Korvaa', 'primary', 'Korvaa kursorin palikka siveltimellä'],
  valitse: ['valitse', 'Valitse', 'select', 'Valitse kursorin palikka tai ryhmä'], siirra: ['valitse', 'Valitse', 'select', 'Valitse siirrettäväksi kursorin palikka tai ryhmä'], poista: ['poista', 'Poista', 'danger', 'Poista kursorin palikka'],
  alku: ['valmis', 'Alku', 'select', 'Aseta alueen alkupiste'], alue: ['valmis', 'Loppu', 'select', 'Aseta alueen loppupiste ja valitse palikat'], pyyhi: ['poista', 'Pyyhi', 'danger', 'Tyhjä merkki: poista kursorin palikka'],
};
let actKey = '';
function renderActIcon() {
  const id = area ? (area.a ? 'alue' : 'alku') : eraser && (mode === 'rakenna' || (mode === 'korvaa' && rep.muoto)) ? 'pyyhi' : mode;
  if (id === actKey) return;
  actKey = id;
  const [ic, txt, cls, title] = ACT[id];
  const b = $('placeBtn');
  b.innerHTML = `${ICONS[ic]}<small>${txt}</small>`;
  b.className = 'act ' + cls;
  b.title = title + ' (Enter/välilyönti)';
}
for (const [id, ic, txt] of [['deleteBtn', 'poista', 'Poista'], ['pickBtn', 'pipetti', 'Pipetti']]) {
  $(id).classList.add('act');
  $(id).innerHTML = `${ICONS[ic]}<small>${txt}</small>`;
}

function setMode(m) {
  // Valitse → Siirrä: kursorin palikka (tai sen ryhmä) on heti siirrettävissä
  if (m === 'siirra' && mode === 'valitse' && !selection.size && !cursorHidden && !hiddenAt(key(cursor))) selectAt(key(cursor));
  if (m !== 'valitse' && m !== 'siirra') area = null;
  mode = m;
  saveUI({ mode: m });
  refresh();
}
$$('#modes button').forEach((b) => (b.onclick = () => setMode(b.dataset.mode)));

// kursorin siirto kuvakulman mukaan: eteen = kameran katsesuunta lähimpään X/Z-akseliin pyöristettynä
function camAxes() {
  const f = new THREE.Vector3();
  camera.getWorldDirection(f);
  f.y = 0;
  if (f.lengthSq() < 1e-4) f.set(0, 1, 0).applyQuaternion(camera.quaternion).setY(0);   // ylhäältä: ruudun ylös
  const fwd = Math.abs(f.x) > Math.abs(f.z) ? [Math.sign(f.x), 0, 0] : [0, 0, Math.sign(f.z)];
  const right = [-fwd[2], 0, fwd[0]];
  return { fwd, right };
}
function moveCursor(dir) {
  const { fwd, right } = camAxes();
  const d = { fwd, back: fwd.map((v) => -v), right, left: right.map((v) => -v), up: [0, 1, 0], down: [0, -1, 0] }[dir];
  if (mode === 'siirra' && selection.size && !area) { moveSelection(d); return; }
  if (cursorHidden) { cursorHidden = false; refresh(); return; }   // ensimmäinen painallus tuo kursorin takaisin keskelle
  for (let i = 0; i < 3; i++) cursor[i] += d[i];
  if (cursor[1] < 0) cursor[1] = 0;
  if (edit) for (let i = 0; i < 3; i++) cursor[i] = THREE.MathUtils.clamp(cursor[i], edit.mn[i], edit.mx[i]);
  refresh();
}
$$('[data-move]').forEach((b) => (b.onclick = () => moveCursor(b.dataset.move)));

// korvaa: muoto (ja kierto) ja/tai värit siveltimestä; ryhmä säilyy
function replaceAt(k) {
  if (refuse(k)) return true;
  const before = snapshot(k);
  if (!before) return false;
  if (rep.muoto && eraser) { deleteAt(k); return true; }
  const after = { ...before };
  if (rep.muoto) { after.tunnus = brush.tunnus; after.kierto = [...brush.kierto]; }
  if (rep.vari) after.vari = brush.vari;
  if (!isTwo(after.tunnus)) delete after.vari2;
  else if (rep.vari) after.vari2 = brush.vari2 ?? 0;
  // yksivärisestä urapalaksi värit säilyttäen: uralle väri, joka erottuu rungosta
  else after.vari2 = before.vari2 ?? [brush.vari2, brush.vari, 0, 1].find((c) => c != null && c !== after.vari);
  commit([{ k, before, after }]);
  return true;
}
function placeAt(k) { if (refuse(k)) return; if (eraser) return deleteAt(k); commit([{ k, before: snapshot(k), after: brushData() }]); }
function deleteAt(k) { if (refuse(k)) return; if (world.has(k)) commit([{ k, before: snapshot(k), after: null }]); }
function replaceAtCursor() { if (!replaceAt(key(cursor))) toast('Kursorissa ei ole palikkaa'); }
function placeAtCursor() {
  if (cursorHidden) { cursorHidden = false; refresh(); return; }
  if (mode === 'korvaa') return replaceAtCursor();
  if (mode === 'poista') return deleteAtCursor();
  if (mode === 'siirra' || mode === 'valitse') {            // valitse kursorin palikka / aluevalinnan piste
    if (area) return confirmArea();
    if (!world.has(key(cursor)) || hiddenAt(key(cursor))) return toast('Kursorissa ei ole palikkaa');
    selectAt(key(cursor));
    return refresh();
  }
  placeAt(key(cursor));
}
// Insert lisää siveltimen palikan kursoriin tilasta riippumatta (ei korvaa olemassa olevaa)
function insertAtCursor() {
  if (cursorHidden) { cursorHidden = false; refresh(); return; }
  const k = key(cursor);
  if (world.has(k) && !hiddenAt(k)) { toast('Kursorissa on jo palikka'); return; }
  if (eraser) { toast('Tyhjä merkki valittuna'); return; }
  placeAt(k);
}
function deleteAtCursor() {
  if (cursorHidden) { cursorHidden = false; refresh(); return; }
  deleteAt(key(cursor));
}
function eyedrop(k = key(cursor)) {
  if (cursorHidden && arguments.length === 0) { cursorHidden = false; refresh(); return; }
  const s = hiddenAt(k) ? null : snapshot(k);
  if (!s) { toast('Kursorissa ei ole palikkaa'); return; }
  Object.assign(brush, s);
  if (brush.vari2 == null) brush.vari2 = 0;
  eraser = false;
  showGroup(info(brush.tunnus)?.ryhma ?? activeGroup);
  blockEls.get(brush.tunnus)?.scrollIntoView({ block: 'nearest' });
  refresh();
  toast('Sivellin: ' + (info(brush.tunnus)?.nimi ?? brush.tunnus));
}
$('placeBtn').onclick = placeAtCursor;
$('deleteBtn').onclick = deleteAtCursor;
$('pickBtn').onclick = () => eyedrop();
$('colorBtn').onclick = openPalette;
$('projBtn').onclick = () => { setProjection(!camera.isOrthographicCamera); saveUI({ ortho: camera.isOrthographicCamera }); };

// --- merkkivalitsin: C64-merkistön atlas -> 3D-muotovariantit ------------------------------------
const ERASER_IMG = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96">'
  + '<path d="M30 70 L60 20 L86 36 L60 80 Z" fill="#ff8fa3" stroke="#fff" stroke-width="3"/><path d="M30 70 L44 46 L70 62 L60 80 Z" fill="#e8e6ff" stroke="#fff" stroke-width="3"/>'
  + '<path d="M14 84 H82" stroke="#8f8cff" stroke-width="4" stroke-linecap="round"/></svg>');
// merkin valinta: sama muototyyppi kuin siveltimessä oli (levy / tappi / seinä / ura), muuten ensimmäinen
function autoPick(vs) {
  if (!vs.length) return;
  const fam = eraser ? null : info(current().tunnus)?.variantti;
  const v = vs.find((x) => x.variantti === fam && !!x.kaant === revColors) ?? vs.find((x) => x.variantti === fam) ?? vs[0];
  pickVariant(v);
}
function selectEraser() {
  eraser = true;
  cp.gpos = null;
  if (mode === 'siirra') setMode('rakenna');
  if (mode === 'korvaa') rep.muoto = true;
  toast('Tyhjä merkki: Aseta, Lisää ja Korvaa pyyhkivät palikoita');
  renderCharpop();
  refresh();
}
const VNAME = { L: 'Levy (läpi)', S: 'Erikoismuoto', T: 'Tappi (keskellä)', K: 'Seinä (takapinta)', V: 'Ura (2 väriä)' };
const VNAME_LETTER = { T: 'Tappikirjain (keskellä)', K: 'Seinäkirjain (takapinta)', V: 'Urakirjain (2 väriä)' };
const EDGES = ['yla', 'vasen', 'ala', 'oikea'];       // +1 neljännes Z:n ympäri siirtää reunaa yhden askeleen
const EDGE_FI = { yla: 'ylä', vasen: 'vasen', ala: 'ala', oikea: 'oikea', taysi: 'täysi' };
const cp = { cell: null, rev: false, gpos: null };   // cell = perusmerkin solu ('0:01', '1:01', 'x:Å'); rev = käänteinen-täppä
let plateState = null;
const hex2 = (n) => n.toString(16).toUpperCase().padStart(2, '0');
const SCANDI = 'ÅÄÖåäö';
const invRows = (h) => h.match(/../g).map((x) => hex2(~parseInt(x, 16) & 255)).join('');
// yksi kuva: merkistö 1 (isot + grafiikka, 0x00-0x7F), pienet a-z merkistöstä 2 ja ÅÄÖåäö
function cpCells() {
  const P = manifest.merkisto.pankit, L = manifest.merkisto.lisat;
  const cells = [];
  for (let c = 0; c < 128; c++) cells.push({ key: `0:${hex2(c)}`, rows: P[0][cp.rev ? c + 128 : c] });
  for (let c = 1; c <= 26; c++) cells.push({ key: `1:${hex2(c)}`, rows: P[1][cp.rev ? c + 128 : c] });
  for (const ch of SCANDI) cells.push({ key: 'x:' + ch, rows: cp.rev ? invRows(L[ch]) : L[ch] });
  return cells;
}
// käänteisen merkin oma solu (koodi + 0x80); ÅÄÖ:lla ei ole omaa
function revKey(k) {
  const [b, c] = k.split(':');
  return b === 'x' ? null : `${b}:${hex2(parseInt(c, 16) + 0x80)}`;
}
// variantit: käänteisenä omat käänteismuodot + tavallisen merkin urapala vaihdetuin värein
// (runko = edustaväri, ura = taustaväri, kuten C64:n käänteismerkissä)
function cellVariants(k, rev = cp.rev) {
  const sol = manifest.merkisto.solut;
  if (!rev) return sol[k] ?? [];
  const rk = revKey(k);
  const own = rk ? sol[rk] ?? [] : [];
  const vs = (sol[k] ?? []).filter((v) => v.variantti === 'V').map((v) => ({ ...v, kaant: true }));
  return [...own, ...vs];
}
// solu, jonka variantti on annettu muoto (ensin täsmälleen sama kierto, sitten perusasento)
function cellOf(s) {
  const sol = manifest.merkisto?.solut ?? {};
  let fallback = null;
  for (const [k, vs] of Object.entries(sol)) for (const v of vs) {
    if (v.tunnus !== s.tunnus) continue;
    if (v.kierto.join() === s.kierto.join()) return k;
    if (!fallback && v.kierto.every((x) => x === 0)) fallback = k;
  }
  return fallback;
}
function drawAtlas() {
  const cv = $('atlas');
  const cells = cpCells();
  const cols = 16, rows = Math.ceil(cells.length / cols);
  const w = cv.clientWidth || 400, cs = Math.floor(w / cols);
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  cv.width = cs * cols * dpr; cv.height = cs * rows * dpr;
  cv.style.height = cs * rows + 'px';
  const g = cv.getContext('2d');
  g.scale(dpr, dpr);
  g.fillStyle = '#0c0c14';
  g.fillRect(0, 0, cs * cols, cs * rows);
  const px = (cs - 4) / 8;
  // ohut erotinviiva merkistö 1:n ja pienten kirjainten välissä
  g.fillStyle = '#55558a';
  g.fillRect(0, 8 * cs - 1, cs * cols, 2);
  cells.forEach((c, i) => {
    const x0 = (i % cols) * cs, y0 = Math.floor(i / cols) * cs;
    const has = cellVariants(c.key).length > 0;
    if (has) { g.fillStyle = '#1e1e34'; g.fillRect(x0 + 1, y0 + 1, cs - 2, cs - 2); }
    g.fillStyle = has ? '#d8d4ff' : '#3a3a50';
    for (let r = 0; r < 8; r++) {
      const byte = parseInt(c.rows.slice(r * 2, r * 2 + 2), 16);
      for (let b = 0; b < 8; b++) if (byte & (0x80 >> b)) g.fillRect(x0 + 2 + b * px, y0 + 2 + r * px, Math.ceil(px), Math.ceil(px));
    }
    if (c.key === cp.cell) { g.strokeStyle = '#ffd75a'; g.lineWidth = 2; g.strokeRect(x0 + 1, y0 + 1, cs - 2, cs - 2); }
  });
  cv.onclick = (e) => {
    const r = cv.getBoundingClientRect();
    const i = Math.floor((e.clientY - r.top) / cs) * cols + Math.floor((e.clientX - r.left) / cs);
    const c = cells[i];
    if (!c) return;
    if (!cellVariants(c.key).length) { toast('Tälle merkille ei ole 3D-muotoa'); return; }
    cp.cell = c.key;
    autoPick(cellVariants(c.key));
  };
}
// solu -> atlaksen perussolu + käänteinen-täppä (0x80-0xFF = käänteinen)
function focusCell(k) {
  if (!k) return;
  const [b, c] = k.split(':');
  const code = b === 'x' ? 0 : parseInt(c, 16);
  cp.rev = code >= 0x80;
  cp.cell = cp.rev ? `${b}:${hex2(code - 0x80)}` : k;
}
let revColors = false;       // ovatko siveltimen värit käänteismerkin vuoksi vaihdettu
function pickVariant(v) {
  plateState = null;
  eraser = false;
  const s = current();
  const patch = { tunnus: v.tunnus, kierto: [...v.kierto] };
  if (v.variantti === 'V' && !!v.kaant !== revColors) {
    patch.vari = s.vari2 ?? 0;
    patch.vari2 = s.vari;
    revColors = !!v.kaant;
  }
  applyEdit(patch);
  renderCharpop();
}
function cellTitle(k, rev = cp.rev) {
  const vs = manifest.merkisto.solut[k] ?? [];
  const merkki = vs.map((v) => info(v.alkup)?.merkki).find((m) => m);
  const [b, c] = k.split(':');
  const ek = rev ? revKey(k) ?? k : k;
  const code = b === 'x' ? c : `${b === '1' ? 'merkistö 2, ' : ''}0x${ek.split(':')[1]}`;
  const lv = manifest.merkisto.levyt[ek];
  return `${code}${merkki ? ` "${merkki}"` : ''}${rev ? ' · käänteinen' : ''}${lv ? ` · levy: ${EDGE_FI[lv[0]]} ${lv[1]} px` : ''}`;
}
// Grafiikka-välilehti: grafiikkamerkit graafisessa järjestyksessä (19 x 9, merkistö 1, myös käänteiset)
const GRAF = [[112, 64, 110, 79, 119, 80, 108, 98, 123, 85, 68, 73, 77, 114, 78, 229, 101, 101, 229], [66, 87, 66, 101, 91, 103, 225, 32, 97, 71, 81, 72, 107, 86, 115, 229, 101, 84, 212], [109, 64, 125, 76, 111, 122, 124, 226, 126, 74, 70, 75, 78, 113, 77, 245, 117, 71, 199], [240, 192, 238, 207, 247, 208, 236, 226, 251, 213, 196, 201, 205, 242, 206, 225, 97, 66, 194], [194, 215, 194, 229, 219, 231, 97, 160, 225, 199, 209, 200, 235, 214, 243, 118, 246, 72, 200], [237, 192, 253, 204, 239, 250, 252, 98, 254, 202, 198, 203, 206, 241, 205, 103, 231, 89, 217], [100, 111, 121, 98, 248, 247, 227, 160, 233, 223, 92, 104, 102, 127, 35, 103, 231, 103, 231], [228, 239, 249, 226, 120, 119, 99, 32, 95, 105, 220, 232, 230, 255, 163, 32, 160, 32, 160], [100, 111, 82, 70, 64, 68, 69, 119, 99, 228, 239, 210, 198, 192, 196, 197, 247, 227, 160]];
const GRAF_FLAT = GRAF.flat();
function grafVariants(code) {
  if (code == null) return [];
  return code >= 0x80 ? cellVariants('0:' + hex2(code - 0x80), true) : cellVariants('0:' + hex2(code), false);
}
function drawGraf() {
  const cv = $('grafatlas');
  const cols = GRAF[0].length, rows = GRAF.length;
  const w = cv.clientWidth || 400, cs = Math.floor(w / cols);
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  cv.width = cs * cols * dpr; cv.height = cs * rows * dpr;
  cv.style.height = cs * rows + 'px';
  const g = cv.getContext('2d');
  g.scale(dpr, dpr);
  g.fillStyle = '#0c0c14';
  g.fillRect(0, 0, cs * cols, cs * rows);
  const px = (cs - 2) / 8;
  GRAF_FLAT.forEach((code, i) => {
    const x0 = (i % cols) * cs, y0 = Math.floor(i / cols) * cs;
    if (code === 0x20) {      // tyhjä merkki = pyyhekumi
      g.fillStyle = eraser ? '#3a2030' : '#0c0c14';
      g.fillRect(x0 + 0.5, y0 + 0.5, cs - 1, cs - 1);
      g.strokeStyle = '#ff8fa3'; g.lineWidth = 1; g.setLineDash([2, 2]);
      g.strokeRect(x0 + 3.5, y0 + 3.5, cs - 7, cs - 7);
      g.setLineDash([]);
      g.beginPath(); g.moveTo(x0 + 6, y0 + cs - 6); g.lineTo(x0 + cs - 6, y0 + 6); g.stroke();
      if (i === cp.gpos && eraser) { g.strokeStyle = '#ffd75a'; g.lineWidth = 2; g.strokeRect(x0 + 1, y0 + 1, cs - 2, cs - 2); }
      return;
    }
    const has = grafVariants(code).length > 0;
    const rowsHex = manifest.merkisto.pankit[0][code];
    g.fillStyle = has ? '#2a2a6a' : '#16161e';
    g.fillRect(x0 + 0.5, y0 + 0.5, cs - 1, cs - 1);
    g.fillStyle = has ? '#8f8cff' : '#3a3a50';
    for (let r = 0; r < 8; r++) {
      const byte = parseInt(rowsHex.slice(r * 2, r * 2 + 2), 16);
      for (let b = 0; b < 8; b++) if (byte & (0x80 >> b)) g.fillRect(x0 + 1 + b * px, y0 + 1 + r * px, Math.ceil(px), Math.ceil(px));
    }
    if (i === cp.gpos) { g.strokeStyle = '#ffd75a'; g.lineWidth = 2; g.strokeRect(x0 + 1, y0 + 1, cs - 2, cs - 2); }
  });
  cv.onclick = (e) => {
    const r = cv.getBoundingClientRect();
    const col = Math.floor((e.clientX - r.left) / cs), row = Math.floor((e.clientY - r.top) / cs);
    if (col < 0 || col >= cols || row < 0 || row >= rows) return;
    const i = row * cols + col;
    if (GRAF_FLAT[i] === 0x20) { selectEraser(); cp.gpos = i; renderCharpop(); return; }
    if (!grafVariants(GRAF_FLAT[i]).length) { toast('Tälle merkille ei ole 3D-muotoa'); return; }
    cp.gpos = i;
    autoPick(grafVariants(GRAF_FLAT[i]));
  };
}
// valittu solu aktiivisen välilehden mukaan: { key, rev }
function selCell() {
  if (winTab.charwin === 'graf') {
    if (cp.gpos == null || GRAF_FLAT[cp.gpos] === 0x20) return null;
    const code = GRAF_FLAT[cp.gpos];
    return { key: '0:' + hex2(code & 127), rev: code >= 0x80 };
  }
  return cp.cell ? { key: cp.cell, rev: cp.rev } : null;
}
// grafiikkaruudukon kohta, jonka variantti on annettu muoto
function grafPosOf(s) {
  let fb = null;
  for (let i = 0; i < GRAF_FLAT.length; i++) for (const v of grafVariants(GRAF_FLAT[i])) {
    if (v.tunnus !== s.tunnus) continue;
    if (v.kierto.join() === s.kierto.join()) return i;
    if (fb == null && v.kierto.every((x) => x === 0)) fb = i;
  }
  return fb;
}
// välilehtien kuvakkeet C64-merkistöstä (ABC, grafiikkamerkkejä) ja kuutio
let tabIconsDone = false;
function glyphStrip(codes) {
  const c = document.createElement('canvas');
  c.width = codes.length * 8 + (codes.length - 1); c.height = 8;
  const g = c.getContext('2d');
  g.fillStyle = '#fff';
  codes.forEach((code, n) => {
    const h = manifest.merkisto.pankit[0][code];
    for (let r = 0; r < 8; r++) {
      const byte = parseInt(h.slice(r * 2, r * 2 + 2), 16);
      for (let b = 0; b < 8; b++) if (byte & (0x80 >> b)) g.fillRect(n * 9 + b, r, 1, 1);
    }
  });
  return c.toDataURL();
}
const CUBE_IMG = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">'
  + '<path d="M16 3 L28 9 L16 15 L4 9 Z" fill="#e8e6ff"/><path d="M4 9 L16 15 L16 29 L4 23 Z" fill="#8f8cff"/>'
  + '<path d="M28 9 L16 15 L16 29 L28 23 Z" fill="#5a56c8"/></svg>');
function tabIcons() {
  if (tabIconsDone || !manifest?.merkisto) return;
  tabIconsDone = true;
  const set = (t, src, cls) => { const b = document.querySelector(`[data-ctab="${t}"]`); b.innerHTML = `<img class="${cls}" src="${src}" alt="${b.textContent}">`; };
  set('d2', glyphStrip([1, 2, 3]), 'tabglyph');
  set('graf', glyphStrip([0x55, 0x66, 0x49]), 'tabglyph');
  set('d3', CUBE_IMG, 'tabcube');
}
function renderCharpop() {
  if (!manifest?.merkisto) return;
  tabIcons();
  $('cpRev').checked = cp.rev;
  const tab = winTab.charwin;
  if (tab === 'd2') drawAtlas();
  if (tab === 'graf') drawGraf();
  updateCharSel();
}
function updateCharSel() {
  const tab = winTab.charwin;
  $('cpsel').hidden = tab === 'd3';
  if (tab === 'd3') return;
  const vars = $('cpvars');
  vars.innerHTML = '';
  const s = current();
  if (eraser && tab === 'graf') {
    $('cpinfo').textContent = 'Tyhjä merkki: toimii pyyhekumina (Aseta / Lisää / Korvaa poistaa palikan).';
    $('cpthick').hidden = true;
    return;
  }
  const sc = selCell();
  const vs = sc ? cellVariants(sc.key, sc.rev) : [];
  if (vs.length) {
    $('cpinfo').textContent = cellTitle(sc.key, sc.rev);
    const letter = vs.some((v) => info(v.alkup)?.merkki || /_(iso|pieni|numero|merkki)_/.test(v.alkup));
    for (const v of vs) {
      const b = document.createElement('button');
      const img = document.createElement('img');
      img.src = blockEls.get(v.tunnus)?.querySelector('img')?.src ?? '';
      b.append(img, v.kaant ? 'Käänteinen ura (värit vaihdettu)' : (letter ? VNAME_LETTER : VNAME)[v.variantti] ?? VNAME[v.variantti] ?? v.variantti);
      b.title = v.alkup + (v.alkup !== v.tunnus ? ` = ${v.tunnus} kierrolla [${v.kierto}]` : '');
      b.classList.toggle('sel', s.tunnus === v.tunnus && s.kierto.join() === v.kierto.join());
      b.onclick = () => pickVariant(v);
      vars.appendChild(b);
    }
  } else $('cpinfo').textContent = 'Valitse merkki ruudukosta. Kirkkaat merkit ovat käytettävissä 3D-muotoina.';
  // paksuusnapit vain Grafiikka-välilehdellä ja vain levyille
  const p = tab === 'graf' ? plateOf(s) : null;
  $('cpthick').hidden = !p;
  if (p) $('thickval').textContent = `levy ${p.k} px`;
}
// siveltimen esikatselu: merkki omilla väreillään ja kierrollaan
let brushThumbTunnus = '', thumbTurn = null;
let brushThumbKey = '', thumbR = null, thumbScene, thumbCam, thumbMesh, thumbMats, thumbBase;
function brushThumb(s) {
  const g = geoms.get(s.tunnus);
  if (!g || !palette) return;
  const k = [s.tunnus, s.kierto, s.vari, s.vari2].join('|');
  if (k === brushThumbKey) return;
  brushThumbKey = k;
  const turn = brushThumbTunnus === s.tunnus;        // sama muoto: kierto näytetään liikkeenä
  brushThumbTunnus = s.tunnus;
  if (!thumbR) {
    thumbR = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    thumbR.setSize(320, 320, false);
    thumbR.domElement.id = 'brushCanvas';
    $('brushImg').after(thumbR.domElement);
    thumbScene = new THREE.Scene();
    thumbScene.add(new THREE.HemisphereLight('#ffffff', '#555566', 1.6));
    const l = new THREE.DirectionalLight('#ffffff', 2.4);
    l.position.set(2, 3, 4);
    thumbScene.add(l);
    thumbCam = new THREE.OrthographicCamera(-0.95, 0.95, 0.95, -0.95, 0.1, 10);
    thumbCam.position.set(1.6, 1.3, 2.4);
    thumbCam.lookAt(0, 0, 0);
    thumbMats = [0, 1].map(() => new THREE.MeshStandardMaterial({ roughness: 0.6 }));
    thumbMesh = new THREE.Mesh(g, thumbMats[0]);
    thumbScene.add(thumbMesh);
    thumbBase = makeBaseSquare();
    thumbScene.add(thumbBase);
  }
  thumbMesh.geometry = g;
  thumbMats[0].color.set(palette[s.vari ?? 1].hex);
  thumbMats[1].color.set(palette[s.vari2 ?? 0].hex);
  thumbMesh.material = g.userData.kaksi ? thumbMats : thumbMats[0];
  thumbBase.visible = needsBase(s.tunnus);
  if (turn) turnThumb(s.kierto);
  else { thumbTurn = null; thumbMesh.quaternion.copy(rotQuat(s.kierto)); thumbR.render(thumbScene, thumbCam); }
}
// kuvan kappale kääntyy pehmeästi annettuun asentoon
function turnThumb(kierto, ms = 160) {
  const job = thumbTurn = { from: thumbMesh.quaternion.clone(), to: rotQuat(kierto), t0: performance.now() };
  (function step() {
    if (thumbTurn !== job) return;
    const t = Math.min(1, (performance.now() - job.t0) / ms);
    thumbMesh.quaternion.slerpQuaternions(job.from, job.to, t * (2 - t));
    thumbR.render(thumbScene, thumbCam);
    if (t < 1) requestAnimationFrame(step); else thumbTurn = null;
  })();
}
// pyyhkäisy kuvassa: ylös/alas = X, vaaka = Y, diagonaali = Z; yksi pyyhkäisy = 90°, kappale seuraa sormea
(function brushSwipe() {
  const b = $('brushBtn');
  let s = null, swiped = false;
  const turnOf = (dx, dy) => {
    const ax = Math.abs(dx), ay = Math.abs(dy);
    if (ay > 2.414 * ax) return ['x', Math.sign(dy)];       // alas: yläpinta kääntyy eteen
    if (ax > 2.414 * ay) return ['y', Math.sign(dx)];       // oikealle: etupinta kääntyy oikealle
    return ['z', -Math.sign(dx)];                           // diagonaali oikealle = myötäpäivään
  };
  b.addEventListener('pointerdown', (e) => {
    swiped = false;
    if (s || eraser || !thumbMesh || (e.pointerType === 'mouse' && e.button !== 0)) return;
    s = { id: e.pointerId, x: e.clientX, y: e.clientY };
    try { b.setPointerCapture(e.pointerId); } catch {}
  });
  b.addEventListener('pointermove', (e) => {
    if (!s || e.pointerId !== s.id) return;
    const dx = e.clientX - s.x, dy = e.clientY - s.y, len = Math.hypot(dx, dy);
    if (!swiped && len < 10) return;
    swiped = true;
    thumbTurn = null;
    const [axis, n] = turnOf(dx, dy);
    const ang = Math.min(1, len / 90) * Q * n;
    thumbMesh.quaternion.setFromAxisAngle(AXV[axis], ang).multiply(rotQuat(current().kierto));
    thumbR.render(thumbScene, thumbCam);
  });
  const end = (e, cancel) => {
    if (!s || e.pointerId !== s.id) return;
    const dx = e.clientX - s.x, dy = e.clientY - s.y;
    s = null;
    if (!swiped) return;
    if (!cancel && Math.hypot(dx, dy) >= 22) rotateBrush(...turnOf(dx, dy));
    else turnThumb(current().kierto);                       // liian lyhyt: palautuu
  };
  b.addEventListener('pointerup', (e) => end(e, false));
  b.addEventListener('pointercancel', (e) => end(e, true));
  b.onclick = () => { if (swiped) { swiped = false; return; } openCharpop(); };   // napautus avaa merkkivalitsimen
})();
function openCharpop() {
  if (!isOpen('charwin')) { focusCell(cellOf(current())); cp.gpos = grafPosOf(current()) ?? cp.gpos; }
  showWin('charwin');
}
$('cpRev').onchange = () => { cp.rev = $('cpRev').checked; renderCharpop(); };

// --- levyjen paksuus: sama reuna, seuraava saatavilla oleva paksuus (kierto säilyy) ---------------
function plateOf(s) {
  const M = manifest.merkisto;
  if (!M) return null;
  if (plateState && plateState.tunnus === s.tunnus && plateState.kierto.join() === s.kierto.join()) return plateState;
  const fam = info(s.tunnus)?.variantti;
  for (const [cell, lv] of Object.entries(M.levyt)) {
    const v = M.solut[cell]?.find((x) => x.tunnus === s.tunnus && x.kierto.every((r) => r === 0));
    if (v) return { edge: lv[0] === 'taysi' ? 'yla' : lv[0], k: lv[1], r0: [...s.kierto], fam };
  }
  return null;
}
function changeThickness(d) {
  const s = current();
  const p = plateOf(s);
  if (!p) { toast('Valittu merkki ei ole levy'); return; }
  const M = manifest.merkisto;
  let best = null;
  for (const [cell, [edge, k]] of Object.entries(M.levyt)) {
    if (d > 0 ? k <= p.k : k >= p.k) continue;
    const v = M.solut[cell].find((x) => x.variantti === p.fam);
    if (!v) continue;
    const dist = Math.abs(k - p.k), pref = edge === p.edge || edge === 'taysi' ? 0 : 1;
    if (!best || dist < best.dist || (dist === best.dist && pref < best.pref)) best = { edge, k, v, dist, pref };
  }
  if (!best) { toast(d > 0 ? 'Paksuin saatavilla oleva levy' : 'Ohuin saatavilla oleva levy'); return; }
  const n = best.edge === 'taysi' ? 0 : (EDGES.indexOf(p.edge) - EDGES.indexOf(best.edge) + 4) % 4;
  const kierto = composeRot(composeRot(p.r0, [0, 0, n]), best.v.kierto);
  applyEdit({ tunnus: best.v.tunnus, kierto });
  plateState = { tunnus: best.v.tunnus, kierto, edge: p.edge, k: best.k, r0: p.r0, fam: p.fam };
  if (isOpen('charwin')) { focusCell(cellOf({ tunnus: best.v.tunnus, kierto: best.v.kierto })); cp.gpos = grafPosOf({ tunnus: best.v.tunnus, kierto: kierto }) ?? cp.gpos; renderCharpop(); }
  toast(`Levy ${best.k} px`);
}
$('thinBtn').onclick = () => changeThickness(-1);
$('thickBtn').onclick = () => changeThickness(1);

// --- kuvakulma: napit ja pehmeä siirtymä ---------------------------------------------------------
let tween = null;
function animateView(toTarget, toPos, ms = 260) {
  tween = { fT: controls.target.clone(), fP: camera.position.clone(), toTarget, toPos, t0: performance.now(), ms };
  requestRender();
}
function orbitTo(dTheta, dPhi, scale = 1, phiAbs = null) {
  const target = tween ? tween.toTarget.clone() : controls.target.clone();
  const pos = tween ? tween.toPos.clone() : camera.position.clone();
  const sph = new THREE.Spherical().setFromVector3(pos.sub(target));
  sph.theta += dTheta;
  sph.phi = THREE.MathUtils.clamp(phiAbs ?? sph.phi + dPhi, 0.06, controls.maxPolarAngle);
  sph.radius = THREE.MathUtils.clamp(sph.radius * scale, ZMIN, ZMAX);
  animateView(target, target.clone().add(new THREE.Vector3().setFromSpherical(sph)));
}
// maailma liukuu niin, että kursori on keskellä; kameran suunta ja etäisyys säilyvät
function centerOnCursor(instant = false) {
  const target = new THREE.Vector3(...cursor);
  const off = tween ? tween.toPos.clone().sub(tween.toTarget) : camera.position.clone().sub(controls.target);
  if (instant) { tween = null; controls.target.copy(target); camera.position.copy(target).add(off); controls.update(); }
  else animateView(target, target.clone().add(off), 220);
}
// pudota: kursori alas, kunnes sen alla on palikka tai lattia
function dropCursor() {
  cursorHidden = false;
  const free = (k) => !world.has(k) || hiddenAt(k);
  while (cursor[1] > (edit ? edit.mn[1] : 0) && free(key([cursor[0], cursor[1] - 1, cursor[2]]))) cursor[1]--;
  refresh();
}
const VIEW = {
  rotl: () => orbitTo(-Math.PI / 4, 0), rotr: () => orbitTo(Math.PI / 4, 0),
  tiltup: () => orbitTo(0, -0.2), tiltdn: () => orbitTo(0, 0.2),
  top: () => orbitTo(0, 0, 1, 0.06),
  front: () => {
    const t = new THREE.Vector3(...cursor);
    const r = camera.position.distanceTo(controls.target);
    animateView(t, t.clone().add(new THREE.Vector3(0, 0.15 * r, r)));
  },
  home: () => { const t = new THREE.Vector3(...cursor); animateView(t, t.clone().add(HOME.pos.clone().sub(HOME.target))); },
  // Blenderin tapaan numpadista: suoraan edestä, takaa, sivuilta tai ylhäältä, etäisyys säilyy
  side: (dir) => {
    const t = new THREE.Vector3(...cursor);
    const r = camDist();
    animateView(t, t.clone().add(new THREE.Vector3(dir[0] * r, 0.0001 * r, dir[1] * r)));
  },
  flip: () => orbitTo(Math.PI, 0),
};
$$('[data-view]').forEach((b) => (b.onclick = VIEW[b.dataset.view]));
$('centerBtn').onclick = dropCursor;

// Ctrl pohjassa hiiren liike kiertää näkymää kursorin ympäri (nappia ei tarvitse painaa)
let ctrlOrbit = null;
function orbitBy(dx, dy) {
  if (tween) { controls.target.copy(tween.toTarget); camera.position.copy(tween.toPos); tween = null; }
  const sph = new THREE.Spherical().setFromVector3(camera.position.clone().sub(controls.target));
  const f = 2 * Math.PI / renderer.domElement.clientHeight;
  sph.theta -= dx * f;
  sph.phi = THREE.MathUtils.clamp(sph.phi - dy * f, 0.06, controls.maxPolarAngle);
  camera.position.copy(controls.target).add(new THREE.Vector3().setFromSpherical(sph));
  controls.update();
  requestRender();
}
window.addEventListener('pointermove', (e) => {
  if (!e.ctrlKey || e.pointerType === 'touch' || stroke || moveDrag || areaDrag || (!ctrlOrbit && e.target !== renderer.domElement)) { ctrlOrbit = null; return; }
  if (!ctrlOrbit) { ctrlOrbit = { x: e.clientX, y: e.clientY, on: false }; return; }
  const dx = e.clientX - ctrlOrbit.x, dy = e.clientY - ctrlOrbit.y;
  if (!ctrlOrbit.on && Math.hypot(dx, dy) < 6) return;       // pieni liike esim. Ctrl+Z:n aikana ei kierrä
  Object.assign(ctrlOrbit, { x: e.clientX, y: e.clientY });
  if (ctrlOrbit.on) orbitBy(dx, dy);
  ctrlOrbit.on = true;
});
window.addEventListener('keyup', (e) => { if (e.key === 'Control') ctrlOrbit = null; });
window.addEventListener('blur', () => { ctrlOrbit = null; });

// --- zoom-liukusäädin: ylös = lähemmäs, logaritminen etäisyys ---------------------------------------
function camDist() { return (tween ? tween.toPos.distanceTo(tween.toTarget) : camera.position.distanceTo(controls.target)); }
function updateZoomThumb() {
  const v = 1 - Math.log(camDist() / ZMIN) / Math.log(ZMAX / ZMIN);       // 1 = lähin
  $('zthumb').style.top = `${(1 - THREE.MathUtils.clamp(v, 0, 1)) * 100}%`;
}
function setZoom(v) {
  const r = ZMIN * Math.pow(ZMAX / ZMIN, 1 - THREE.MathUtils.clamp(v, 0, 1));
  const target = tween ? tween.toTarget.clone() : controls.target.clone();
  const dir = (tween ? tween.toPos.clone() : camera.position.clone()).sub(target).normalize();
  tween = null;
  controls.target.copy(target);
  camera.position.copy(target).addScaledVector(dir, r);
  controls.update();
  updateZoomThumb();
  requestRender();
}
(function zoomSlider() {
  const tr = $('ztrack');
  let active = null;
  const apply = (e) => { const r = tr.getBoundingClientRect(); setZoom(1 - (e.clientY - r.top) / r.height); };
  tr.addEventListener('pointerdown', (e) => { active = e.pointerId; tr.setPointerCapture(e.pointerId); apply(e); e.preventDefault(); });
  tr.addEventListener('pointermove', (e) => { if (e.pointerId === active) apply(e); });
  const end = (e) => { if (e.pointerId === active) active = null; };
  tr.addEventListener('pointerup', end);
  tr.addEventListener('pointercancel', end);
  controls.addEventListener('change', updateZoomThumb);
})();

// --- napautukset 3D-näkymään ------------------------------------------------------------------------
const raycaster = new THREE.Raycaster();
const ndc = new THREE.Vector2();
function pick(ev) {
  const r = renderer.domElement.getBoundingClientRect();
  ndc.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
  raycaster.setFromCamera(ndc, camera);
  const hits = raycaster.intersectObjects(meshes.filter((m) => m.visible), false);
  if (hits.length) {
    const h = hits[0];
    const n = h.face.normal.clone().transformDirection(h.object.matrixWorld);
    const a = Math.abs(n.x) >= Math.abs(n.y) && Math.abs(n.x) >= Math.abs(n.z) ? 0 : Math.abs(n.y) >= Math.abs(n.z) ? 1 : 2;
    const adj = unkey(h.object.userData.key);
    adj[a] += Math.sign([n.x, n.y, n.z][a]);
    return { hit: h.object.userData.key, adj, axis: a, dist: h.distance };
  }
  if (edit) return pickRoom(raycaster.ray);
  const p = raycaster.ray.intersectPlane(groundPlane, new THREE.Vector3());
  if (p && p.length() < 300) return { hit: null, adj: [Math.round(p.x), 0, Math.round(p.z)], axis: 1 };
  return null;
}
// rakennusvedossa pysytään ensimmäisen kosketuksen tasossa (muuten veto kasaisi palikoita kohti kameraa)
function planeCell(ev, pl) {
  const r = renderer.domElement.getBoundingClientRect();
  ndc.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
  raycaster.setFromCamera(ndc, camera);
  const n = new THREE.Vector3();
  n.setComponent(pl.a, 1);
  const p = raycaster.ray.intersectPlane(new THREE.Plane(n, -pl.v), new THREE.Vector3());
  if (!p || p.distanceTo(camera.position) > 300) return null;
  const c = [Math.round(p.x), Math.round(p.y), Math.round(p.z)];
  c[pl.a] = pl.v;
  return c[1] >= 0 && inRoom(c) ? c : null;
}
// vedossa vain etummainen kerros: säde, joka kulkee jo käsitellyn ruudun läpi, ei osu sen takana olevaan
const cellBox = new THREE.Box3(), cellHit = new THREE.Vector3();
function behindVisited(h, st) {
  for (const k of st.visited) {
    const c = new THREE.Vector3(...unkey(k));
    cellBox.min.copy(c).subScalar(0.5);
    cellBox.max.copy(c).addScalar(0.5);
    const p = raycaster.ray.intersectBox(cellBox, cellHit);
    if (p && p.distanceTo(raycaster.ray.origin) < h.dist - 1e-4) return true;
  }
  return false;
}
// yksi piirtotoiminto (napautus tai vedon kohta); kursori ei liiku eikä maailma seuraa
function drawAct(m, h, ev, st) {
  let k = null;
  if (m === 'rakenna' && eraser) m = 'poista';     // tyhjämerkki pyyhkii napautetun palikan
  if (m === 'rakenna') {
    let c;
    if (!st.plane) { if (!h) return; c = h.adj; st.plane = { a: h.axis, v: h.adj[h.axis] }; }
    else c = planeCell(ev, st.plane);
    if (!c || c[1] < 0) return;
    // nopeakin veto täyttää rivin ilman aukkoja: käydään läpi ruudut edellisestä kohdasta tähän
    const from = st.last ?? c, steps = Math.max(1, ...c.map((v, i) => Math.abs(v - from[i])));
    st.last = c;
    let any = false;
    for (let i = 1; i <= steps; i++) {
      k = key(c.map((v, j) => Math.round(from[j] + (v - from[j]) * i / steps)));
      if (st.visited.has(k) || (world.has(k) && !hiddenAt(k))) continue;
      st.visited.add(k);
      placeAt(k);
      any = true;
    }
    if (!any) return;
  } else if (h?.hit && !st.visited.has(h.hit) && !lockedAt(h.hit) && !behindVisited(h, st)) {
    k = h.hit;
    st.visited.add(k);
    if (m === 'poista') deleteAt(k);
    else if (m === 'korvaa') replaceAt(k);
  } else return;
  selection.clear();
  rg.sel = null;
  cursorHidden = true;
  refresh();
}
// Siirrä-tilan valinta: yksi pala, ryhmä tai kahdella kulmalla rajattu 3D-alue
const boxSel = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)),
  new THREE.LineBasicMaterial({ color: '#7fe0ff', transparent: true, opacity: 0.9, depthTest: false }));
boxSel.visible = false;
boxSel.renderOrder = 5;
boxSel.raycast = () => {};
scene.add(boxSel);
function cellOfPick(h) { return h ? (h.hit ? unkey(h.hit) : h.adj) : null; }
function areaRange() {
  const a = area.a, b = area.b ?? cursor;                    // b = vedon loppupiste
  return [[0, 1, 2].map((i) => Math.min(a[i], b[i])), [0, 1, 2].map((i) => Math.max(a[i], b[i]))];
}
function areaKeys() {
  const [mn, mx] = areaRange();
  const out = new Set(), units = new Set();
  for (const k of world.keys()) {
    if (hiddenAt(k) || !unkey(k).every((v, i) => v >= mn[i] && v <= mx[i])) continue;
    const u = unitAt(k);
    if (u == null) out.add(k); else units.add(u);
  }
  for (const u of units) for (const k of rgKeys(u)) out.add(k);   // ryhmä tulee mukaan aina kokonaan
  return [...out];
}
function showArea() {
  if (!area?.a) { boxSel.visible = false; return; }
  const [mn, mx] = areaRange();
  boxSel.scale.set(mx[0] - mn[0] + 1.06, mx[1] - mn[1] + 1.06, mx[2] - mn[2] + 1.06);
  boxSel.position.set((mn[0] + mx[0]) / 2, (mn[1] + mx[1]) / 2, (mn[2] + mx[2]) / 2);
  boxSel.visible = true;
}
// aluevalinta: 1) alkupiste napauttamalla tai nuolilla + ✓, 2) loppupiste samoin, ✓ valitsee
function startArea() {
  if (mode !== 'siirra' && mode !== 'valitse') setMode('valitse');
  selection.clear();
  rg.sel = null;
  area = { a: null };
  cursorHidden = true;                                       // kursori esiin vasta, kun piste osoitetaan
  refresh();
}
function setAreaStart() {
  area.a = [...cursor];
  toast('Alkupiste asetettu. Osoita loppupiste ja paina ✓');
  refresh();
}
function confirmArea() { if (!area) return; if (area.a) finishArea(); else if (!cursorHidden) setAreaStart(); }
function cancelArea() { area = null; cursorHidden = false; refresh(); }
function finishArea() {
  const ks = areaKeys();
  area = null;
  selection.clear();
  rg.sel = null;
  for (const k of ks) selection.add(k);
  toast(ks.length ? `Valittu ${ks.length} palikkaa` : 'Alueella ei ole palikoita');
  refresh();
}
// napautus Valitse- ja Siirrä-tiloissa
function tapSelect(h) {
  cursor.splice(0, 3, ...cellOfPick(h));
  cursorHidden = false;
  if (area) { if (!area.a) return setAreaStart(); }
  else if (mode === 'siirra' || (h.hit && unitAt(h.hit) != null)) selectAt(h.hit);
  else if (h.hit && areaSelected(h.hit)) { /* alue pysyy valittuna: tuplanapautus tai pitkä painallus avaa sen */ }
  else { selection.clear(); rg.sel = null; }                 // vapaa palikka: kursori riittää, muokkaus kohdistuu siihen
  refresh();
}
// valintapalkki: valinnasta ryhmä, nimeäminen, siirto
function updateSelBar() {
  const bar = $('selbar');
  const mv = mode === 'siirra', va = mode === 'valitse', ko = mode === 'korvaa';
  showArea();
  bar.hidden = !(ko || mv || va || selection.size) || !!moveDrag?.moved;
  $('sbRep').hidden = !ko;
  $$('#sbRep button').forEach((b) => { const on = rep[b.dataset.rep]; b.classList.toggle('sel', on); b.setAttribute('aria-pressed', on); });
  $('sbArea').hidden = !(mv || va) || !!area;
  $('sbAreaOk').hidden = !area || !!area.b || cursorHidden;
  $('sbAreaOk').textContent = area?.a ? '✓ Valitse' : '✓ Alkupiste';
  $('sbClear').hidden = !selection.size && !area;
  $('sbNew').hidden = $('sbRename').hidden = $('sbMove').hidden = $('sbEdit').hidden = true;
  if (bar.hidden) return;
  if (area) {
    if (!area.a) { $('selbartext').textContent = 'Alue: vedä alusta loppuun tai napauta alkupiste'; return; }
    const [mn, mx] = areaRange();
    $('selbartext').textContent = `Loppupiste: ${mx.map((v, i) => v - mn[i] + 1).join('×')} · ${areaKeys().length} palikkaa`;
    return;
  }
  if (!selection.size) {
    $('selbartext').textContent = ko ? 'Korvaa:' : mv ? 'Vedä palikkaa tai ryhmää'
      : !cursorHidden && current() !== brush ? 'Muokkaa: merkki, väri, kierto' : 'Napauta palikkaa';
    return;
  }
  const gk = rg.sel != null ? rgKeys(rg.sel) : [];
  const whole = rg.sel != null && selection.size === gk.length && gk.every((k) => selection.has(k));
  $('selbartext').textContent = whole ? `${rgChain(rg.sel).reverse().map(rgName).join(' › ')} · ${selection.size}` : `Valittu ${selection.size} palikkaa`;
  $('sbMove').hidden = mv;
  $('sbRename').hidden = !whole;
  $('sbNew').hidden = whole;
  $('sbEdit').hidden = !whole || rg.sel === 1 || rg.sel === edit?.g;   // ryhmä 1 on perustaso
}
// valinnasta uusi ryhmä nykyiselle tasolle; mukana olevat ryhmät säilyvät sen aliryhminä
function selectionToGroup(ask = true) {
  if (!selection.size) return;
  const g = rgNext(), ks = [...selection], own = [], units = new Set();
  for (const k of ks) { const u = unitAt(k); if (u == null) own.push(k); else units.add(u); }
  commitMeta(own.map((k) => ({ k, before: snapshot(k), after: { ...snapshot(k), ryhma: g } })), () => {
    rg.extra.add(g);
    if (edit) rgParent.set(g, edit.g);
    for (const u of units) rgParent.set(u, g);
  });
  selectGroup(g);
  toast(`${ks.length} palikkaa → ryhmä ${g}`);
  refresh();
  if (ask) renameGroup(g);
  return g;
}
$('sbNew').onclick = () => selectionToGroup();
$('sbArea').onclick = startArea;
$('sbAreaOk').onclick = confirmArea;
$('sbRename').onclick = () => renameGroup(rg.sel);
$('sbEdit').onclick = () => openEdit(rg.sel);
$('sbMove').onclick = () => setMode('siirra');
// Korvaa: muoto ja väri erikseen päälle/pois; vähintään toinen jää aina päälle
$$('#sbRep button').forEach((b) => (b.onclick = () => {
  const me = b.dataset.rep, other = me === 'muoto' ? 'vari' : 'muoto';
  rep[me] = !rep[me];
  if (!rep[me] && !rep[other]) rep[other] = true;
  saveUI({ korvaa: { ...rep } });
  refresh();
}));
$('sbClear').onclick = () => { selection.clear(); rg.sel = null; if (area) cancelArea(); else refresh(); };

const cv = renderer.domElement;
const downs = new Map();
let moveDrag = null;
// --- aluevalinta vetämällä: painallus = alkupiste, nosto = loppupiste, valinta päivittyy koko ajan ------
let areaDrag = null;
function stopAreaDrag(e) {                                   // keskeytys: takaisin alkupisteen odotukseen
  if (!areaDrag || (e && e.pointerId !== areaDrag.id)) return;
  areaDrag = null;
  if (area) area = { a: null };
  selection.clear();
  refresh();
}
cv.addEventListener('pointerdown', (e) => {
  if (areaDrag) { stopAreaDrag(); return; }                  // toinen sormi
  if (!area || area.a || downs.size || e.button !== 0 || e.ctrlKey || e.metaKey) return;
  const h = pick(e);
  if (!h) return;
  e.stopImmediatePropagation();                              // näkymä ei kierry vedon aikana
  areaDrag = { id: e.pointerId, x: e.clientX, y: e.clientY, h, from: cellOfPick(h), moved: false };
  try { cv.setPointerCapture(e.pointerId); } catch {}
}, { capture: true });
cv.addEventListener('pointermove', (e) => {
  const d = areaDrag;
  if (!d || e.pointerId !== d.id || !area) return;
  if (!d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) <= 8) return;
  const c = cellOfPick(pick(e));
  if (!c || (d.moved && key(c) === key(area.b))) return;
  d.moved = true;
  area.a = d.from;
  area.b = c;
  cursorHidden = true;                                       // maailma pysyy paikallaan
  selection.clear();
  for (const k of areaKeys()) selection.add(k);
  refresh();
}, { capture: true });
cv.addEventListener('pointerup', (e) => {
  const d = areaDrag;
  if (!d || e.pointerId !== d.id) return;
  areaDrag = null;
  if (!area) return;
  if (!d.moved) { tapSelect(d.h); return; }                  // pelkkä napautus: alkupiste, loppupiste erikseen
  finishArea();
}, { capture: true });
cv.addEventListener('pointercancel', stopAreaDrag, { capture: true });

// --- tuplanapautus tai pitkä painallus valittuun ryhmään tai alueeseen avaa muokkaushuoneen ---------
const LONG_MS = 550, DOUBLE_MS = 380;
let press = null, lastTap = null;
function areaSelected(k) { return (mode === 'valitse' || mode === 'siirra') && rg.sel == null && selection.size > 1 && selection.has(k); }
function editTarget(h) {
  if (!h?.hit || area) return null;
  const g = unitAt(h.hit);
  if (g != null) return { g, sel: rg.sel === g };
  return areaSelected(h.hit) ? { keys: [...selection], sel: true } : null;
}
function openTarget(t) {
  press = lastTap = null;
  if (t.g != null) { openEdit(t.g); return; }
  selection.clear();
  rg.sel = null;
  for (const k of t.keys) if (world.has(k)) selection.add(k);
  const g = selectionToGroup(false);                         // irrallisesta alueesta tulee ensin ryhmä
  if (g != null) openEdit(g);
}
function dropPress() { if (press) clearTimeout(press.timer); press = null; }
cv.addEventListener('pointerdown', (e) => {
  if (press) { dropPress(); lastTap = null; return; }        // toinen sormi: ei napautus
  if (e.button !== 0 || e.ctrlKey || e.metaKey) return;
  const t = editTarget(pick(e));
  press = { id: e.pointerId, x: e.clientX, y: e.clientY, t0: performance.now(), target: t };
  if (t?.sel) press.timer = setTimeout(() => {
    downs.delete(e.pointerId);
    moveDrag = stroke = null;
    openTarget(t);
  }, LONG_MS);
}, { capture: true });
cv.addEventListener('pointermove', (e) => {
  if (press && e.pointerId === press.id && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 8) { dropPress(); lastTap = null; }
}, { capture: true });
cv.addEventListener('pointercancel', dropPress, { capture: true });
function dragCell(ev, y) { return planeCell(ev, { a: 1, v: y }); }
cv.addEventListener('pointerdown', (e) => {
  if (mode !== 'siirra' || area || (e.pointerType === 'mouse' && e.button !== 0) || e.ctrlKey || e.metaKey) return;
  if (moveDrag || downs.size) return;                        // toinen sormi: annetaan zoomille/kierrolle
  const h = pick(e);
  if (!h?.hit) return;                                       // tyhjä kohta: näkymä kiertää tavalliseen tapaan
  e.stopImmediatePropagation();                              // OrbitControls ei saa tätä painallusta
  const was = selection.has(h.hit);
  if (!was) selectAt(h.hit);
  hop = { sig: '', lift: 0 };                             // valittuun alueeseen/ryhmään kuuluva siirtää koko valinnan
  const p = unkey(h.hit);
  moveDrag = { id: e.pointerId, x: e.clientX, y: e.clientY, y0: p[1], grab: p, at: p, moved: false };
  stroke = { id: e.pointerId, move: true, changes: [] };      // vedon siirrot = yksi kumoamisaskel
  try { cv.setPointerCapture(e.pointerId); } catch {}
  refresh();
}, { capture: true });
// ryhmän palikka Lisää-, Korvaa- ja Poista-tiloissa: ei muokata, vaan valitaan ryhmä
function tapGroup(h) {
  const u = h?.hit ? unitAt(h.hit) : null;
  if (u == null) return false;
  selectGroup(u);
  refresh();
  return true;
}
let maxTouches = 0;
cv.addEventListener('contextmenu', (e) => e.preventDefault());
cv.addEventListener('pointerdown', (e) => {
  downs.set(e.pointerId, { x: e.clientX, y: e.clientY, t: performance.now(), b: e.button });
  maxTouches = downs.size === 1 ? 1 : Math.max(maxTouches, downs.size);
  // kynä tai hiiri: veto piirtää (lisää/korvaa/poista) tai valitsee; sormi kiertää näkymää
  if (e.pointerType !== 'touch' && e.button === 0 && !(e.ctrlKey || e.metaKey) && mode !== 'siirra' && mode !== 'valitse') {
    downs.delete(e.pointerId);
    if (tapGroup(pick(e))) return;
    stroke = { id: e.pointerId, m: e.shiftKey || e.altKey ? 'poista' : mode, visited: new Set(), changes: [], plane: null };
    try { cv.setPointerCapture(e.pointerId); } catch {}
    drawAct(stroke.m, pick(e), e, stroke);
  }
});
cv.addEventListener('pointermove', (e) => {
  if (!stroke || e.pointerId !== stroke.id) return;
  if (stroke.move && moveDrag) {
    if (!moveDrag.moved && Math.hypot(e.clientX - moveDrag.x, e.clientY - moveDrag.y) <= 8) return;
    const c = dragCell(e, moveDrag.y0);
    if (!c) return;
    const d = [c[0] - moveDrag.at[0], 0, c[2] - moveDrag.at[2]];
    if (d[0] === 0 && d[2] === 0) return;
    moveDrag.moved = true;
    cursorHidden = true;                                     // maailma ei seuraa vedon aikana
    if (moveSelection(d, false)) moveDrag.at = [moveDrag.at[0] + d[0], moveDrag.y0 + hop.lift, moveDrag.at[2] + d[2]];
    return;
  }
  const evs = e.getCoalescedEvents?.() ?? [];                // voi olla tyhjä: silloin itse tapahtuma
  for (const ev of evs.length ? evs : [e]) drawAct(stroke.m, stroke.m === 'rakenna' && stroke.plane ? null : pick(ev), ev, stroke);
});
function endStroke(e) {
  if (!stroke || e.pointerId !== stroke.id) return false;
  if (stroke.move) {
    const md = moveDrag;
    moveDrag = null;
    if (stroke.changes.length) { undoStack.push(stroke.changes); redoStack.length = 0; }
    stroke = null;
    if (md && !md.moved) { cursor.splice(0, 3, ...md.grab); cursorHidden = false; }   // napautus: kursori palikkaan
    else if (md) { cursor.splice(0, 3, ...md.at); hop = { sig: '', lift: 0 }; }                                    // kursori siirretyn palan kohdalle
    refresh();
    return true;
  }
  if (stroke.changes.length) { undoStack.push(stroke.changes); redoStack.length = 0; }
  stroke = null;
  return true;
}
cv.addEventListener('pointercancel', (e) => { downs.delete(e.pointerId); endStroke(e); });
cv.addEventListener('pointerup', (e) => {
  if (endStroke(e)) return;
  const d = downs.get(e.pointerId);
  downs.delete(e.pointerId);
  // hiiren oikean napin napautus (ilman vetoa) poistaa osoitetun palikan
  if (d?.b === 2 && maxTouches <= 1 && Math.hypot(e.clientX - d.x, e.clientY - d.y) <= 6 && performance.now() - d.t < 600) {
    const h = pick(e);
    if (h?.hit) deleteAt(h.hit);
    return;
  }
  if (!d || d.b !== 0 || maxTouches > 1) return;               // vain yhden sormen / vasemman napin napautus
  if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > 8 || performance.now() - d.t > 600) return;
  const h = pick(e);
  if (!h) return;
  if (e.ctrlKey || e.metaKey) { if (h.hit) eyedrop(h.hit); return; }
  if (mode === 'siirra' || mode === 'valitse') { tapSelect(h); return; }
  if (tapGroup(h)) return;
  // sormen napautus piirtää yhden kohdan; yksi kumoamisaskel
  const st = { id: e.pointerId, m: e.shiftKey || e.altKey ? 'poista' : mode, visited: new Set(), changes: [], plane: null };
  stroke = st;
  drawAct(st.m, h, e, st);
  endStroke(e);
});

// viimeisenä: muut käsittelijät ovat jo päättäneet napautuksen
cv.addEventListener('pointerup', (e) => {
  const p = press;
  if (!p || e.pointerId !== p.id) return;
  dropPress();
  const now = performance.now();
  // maailma voi liukua ensimmäisen napautuksen jälkeen: kohteeksi jää se, mihin ensin osuttiin
  if (lastTap && now - lastTap.t < DOUBLE_MS && Math.hypot(p.x - lastTap.x, p.y - lastTap.y) < 30) { openTarget(lastTap.target); return; }
  lastTap = p.target && now - p.t0 < LONG_MS ? { t: now, x: p.x, y: p.y, target: p.target } : null;
});

// --- näppäimistö ---------------------------------------------------------------------------------------
window.addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
  const mod = e.ctrlKey || e.metaKey;
  const k = e.key.toLowerCase();
  if (mod && k === 'z' && !e.shiftKey) undo();
  else if (mod && (k === 'y' || (k === 'z' && e.shiftKey))) redo();
  else if (numpadKey(e)) { /* käsitelty */ }
  else if (mod) return;
  else if (e.key === 'ArrowUp' || k === 'w') moveCursor('fwd');
  else if (e.key === 'ArrowDown' || k === 's') moveCursor('back');
  else if (e.key === 'ArrowLeft' || k === 'a') moveCursor('left');
  else if (e.key === 'ArrowRight' || k === 'd') moveCursor('right');
  else if (e.key === 'PageUp' || k === 'e') moveCursor('up');
  else if (e.key === 'PageDown' || k === 'q') moveCursor('down');
  else if (e.key === 'Enter' || e.key === ' ') placeAtCursor();
  else if (e.key === 'Delete' || e.key === 'Backspace') deleteAtCursor();
  else if (e.key === 'Insert') insertAtCursor();
  else if (k === 'i') eyedrop();
  else if (k === 'r') rotateBrush('y');
  else if (k === 'f') rotateBrush('x');
  else if (k === 'v') rotateBrush('z');
  else if (k === 'c') dropCursor();
  else if (k === 'b') { if (area) confirmArea(); else startArea(); }
  else if (e.key === 'Escape' && area) cancelArea();
  else if (e.key === 'Escape' && edit) exitEdit();
  else if (e.key === '+') changeThickness(1);
  else if (e.key === '-') changeThickness(-1);
  else if (k === 'o') $('projBtn').click();
  else if (k >= '1' && k <= '5' && k.length === 1) setMode(['rakenna', 'korvaa', 'valitse', 'siirra', 'poista'][Number(k) - 1]);
  else return;
  e.preventDefault();
});

// numeronäppäimistö (e.code toimii myös NumLock pois päältä):
// 1/3/7 = edestä/oikealta/ylhäältä (Ctrl: takaa/vasemmalta), 5 = orto/perspektiivi, 0 = perusnäkymä,
// 4/6 kiertää, 8/2 kallistaa, 9 = vastakkainen puoli, . = pudota kursori,
// + / − zoomaa, / = näytä vain valittu ryhmä, * = pipetti, Enter = tilan toiminto
function numpadKey(e) {
  const c = e.code;
  if (!c.startsWith('Numpad')) return false;
  const back = e.ctrlKey || e.metaKey;
  const zoomBy = (f) => setZoom(1 - Math.log(camDist() * f / ZMIN) / Math.log(ZMAX / ZMIN));
  const act = {
    Numpad1: () => VIEW.side(back ? [0, -1] : [0, 1]), Numpad3: () => VIEW.side(back ? [-1, 0] : [1, 0]),
    Numpad7: VIEW.top, Numpad5: () => $('projBtn').click(), Numpad0: VIEW.home,
    Numpad4: () => orbitTo(-Math.PI / 12, 0), Numpad6: () => orbitTo(Math.PI / 12, 0),
    Numpad8: () => orbitTo(0, -Math.PI / 12), Numpad2: () => orbitTo(0, Math.PI / 12),
    Numpad9: VIEW.flip, NumpadDecimal: dropCursor,
    NumpadAdd: () => zoomBy(0.8), NumpadSubtract: () => zoomBy(1.25),
    NumpadDivide: () => { if (rg.sel != null || rg.iso) { rg.iso = !rg.iso; refresh(); } else toast('Valitse ensin ryhmä'); },
    NumpadMultiply: () => eyedrop(), NumpadEnter: placeAtCursor,
  }[c];
  if (!act) return false;
  act();
  e.preventDefault();
  return true;
}

// --- yläpalkki ja tiedosto ----------------------------------------------------------------------------
$('undo').onclick = undo;
$('redo').onclick = redo;
$('helpBtn').onclick = () => { $('help').hidden = !$('help').hidden; };
$('helpClose').onclick = () => { $('help').hidden = true; };
$('clear').onclick = () => {
  if (world.size && confirm(`Poistetaanko kaikki ${world.size} palikkaa? (Kumoa palauttaa.)`))
    commit([...world.keys()].map((k) => ({ k, before: snapshot(k), after: null })));
};
$('example').onclick = async () => loadWorld(await loadJSON('maailma_esimerkki.json'));
$('export').onclick = () => {
  const blob = new Blob([JSON.stringify(serialize(), null, 1)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'nepa_maailma.json';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};
$('import').onchange = async (e) => {
  const f = e.target.files[0];
  if (!f) return;
  try { loadWorld(JSON.parse(await f.text())); } catch (err) { toast('Tiedoston lukeminen epäonnistui: ' + err.message); }
  e.target.value = '';
};

let toastTimer;
function toast(msg) {
  const t = $('toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 2200);
}

// --- silmukka ------------------------------------------------------------------------------------------
// Piirretään vain tarvittaessa: kun jokin muuttuu (requestRender) tai kamera on vielä liikkeessä
// (siirtymä tai OrbitControlsin vaimennus). Levossa ei piirretä lainkaan -> ei GPU-kuormaa.
let renderCount = 0;
function frame(now) {
  renderPending = false;
  let moving = false;
  if (tween) {
    const k = Math.min(1, (now - tween.t0) / tween.ms);
    const e = k * k * (3 - 2 * k);
    controls.target.lerpVectors(tween.fT, tween.toTarget, e);
    camera.position.lerpVectors(tween.fP, tween.toPos, e);
    if (k >= 1) tween = null;
    moving = true;
  }
  if (controls.update()) moving = true;      // true niin kauan kuin vaimennus liikuttaa kameraa
  syncOrtho();
  if (edit) for (const f of room.children) f.visible = roomFaceVisible(f.userData);
  renderer.render(scene, camera);
  renderCount++;
  if (moving || tween) requestRender();
}
controls.addEventListener('change', requestRender);
document.addEventListener('visibilitychange', () => { if (!document.hidden) requestRender(); });
requestRender();

// testejä/konsolia varten
window.nepa = { unitAt, deleteGroup, mergeGroup, enterEdit, exitEdit, get edit() { return edit; }, rgParent, rgNames, get mode() { return mode; }, rep, undoStack, get renderCount() { return renderCount; }, selection, rg, get area() { return area; }, requestRender, world, brush, cursor, controls, camera, scene, geoms, rotQuat, rotateBy, composeRot, serialize,
  loadWorld, undo, redo, moveCursor, placeAtCursor, deleteAtCursor, applyEdit, setMode, refresh, pick,
  get manifest() { return manifest; } };

init().catch((err) => {
  console.error(err);
  $('status').textContent = $('loadText').textContent = 'Lataus epäonnistui: ' + err.message;
  $('loading').classList.add('failed');
});
