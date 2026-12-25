// The 3D delivery course. Loaded on demand so three.js never weighs on the first screen.
// This file only draws and walks: the cart is moved and judged by delivery() in missions-remote.ts.
// Distances are a teaching model. One bench unit is drawn as half a metre.
import * as THREE from 'three';
import { Octree } from 'three/examples/jsm/math/Octree.js';
import type { Activity, Point, Pole } from './domain';
import { opposite } from './domain';
import { playEffect, playFootstep } from './game-audio';
import { deliveryCourse } from './mission-model';
import type { DeliveryState } from './missions-remote';
import type { RunSteer } from './run-input';
import { blobShadow, cell, Runner, standing, Walker } from './run-character';
import { benchPoint, checkpointFor, courseEnd, courseStart, DOOR_FACE, fallLine, gateLimit, gatesFor, lane, openGates, pickupLine, pickupSticks, practice, practiceEnd, practiceItems, practiceTip, resumeSpot, UNIT } from './run-stage-rules';

const z = (s: number) => -s * UNIT, sOf = (worldZ: number) => -worldZ / UNIT;
const POLE = { N: '#be3d39', S: '#2368a3' } as const;
const FONT = '"NanumSquareNeo", "Pretendard", sans-serif';
const loader = new THREE.TextureLoader();
async function picture(url: string, pixel = false) {
  const texture = await loader.loadAsync(url);
  texture.colorSpace = THREE.SRGBColorSpace;
  if (pixel) { texture.magFilter = THREE.NearestFilter; texture.generateMipmaps = false; texture.minFilter = THREE.LinearFilter; }
  return texture;
}
const optional = (url: string) => picture(url).catch(() => null);

function drawn(width: number, height: number, paint: (g: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas'); canvas.width = width; canvas.height = height;
  paint(canvas.getContext('2d')!);
  const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}
/** N and S are drawn by code, in the colours of the 2D bench. */
function poleLabel(pole: Pole, size = .42) {
  const texture = drawn(96, 96, g => {
    g.fillStyle = POLE[pole]; g.beginPath(); g.roundRect(6, 6, 84, 84, 20); g.fill();
    g.strokeStyle = '#fffaf0'; g.lineWidth = 7; g.stroke();
    g.fillStyle = '#fffaf0'; g.font = `bold 58px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(pole, 48, 52);
  });
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, depthTest: false })); sprite.scale.setScalar(size); sprite.renderOrder = 5;
  return sprite;
}
function sign(text: string, color = '#234f4b', size = .4) {
  const width = 64 + text.length * 44;
  const texture = drawn(width, 96, g => {
    g.fillStyle = '#fffdf0'; g.beginPath(); g.roundRect(4, 4, width - 8, 88, 22); g.fill();
    g.strokeStyle = color; g.lineWidth = 6; g.stroke();
    g.fillStyle = color; g.font = `bold 44px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, width / 2, 51);
  });
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture })); sprite.scale.set(width / 96 * size, size, 1);
  return sprite;
}
/** A bar magnet lying along the course. `rear` is the pole on the end nearer the camera. */
function barMagnet(length: number, thick: number, labelSize = .42) {
  const group = new THREE.Group(), geometry = new THREE.BoxGeometry(thick, thick, length / 2);
  const rear = new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({ transparent: true })), front = new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({ transparent: true }));
  rear.position.z = length / 4; front.position.z = -length / 4; group.add(rear, front);
  const labels: THREE.Sprite[] = [];
  const set = (pole: Pole) => {
    labels.splice(0).forEach(label => { group.remove(label); label.material.map?.dispose(); label.material.dispose(); });
    rear.material.color.set(POLE[pole]); front.material.color.set(POLE[opposite(pole)]);
    for (const [p, at] of [[pole, length / 4], [opposite(pole), -length / 4]] as const) { const label = poleLabel(p, labelSize); label.position.set(0, thick / 2 + labelSize * .7, at); group.add(label); labels.push(label); }
  };
  return { group, set, labels, materials: [rear.material, front.material] };
}
/** Box with its picture repeated every `tile` metres on the top face. */
function slab(s0: number, s1: number, x0: number, x1: number, top: number, depth: number, material: THREE.Material, tile = 0) {
  const width = x1 - x0, length = (s1 - s0) * UNIT, geometry = new THREE.BoxGeometry(width, depth, length);
  if (tile) { const uv = geometry.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * width / tile, uv.getY(i) * length / tile); }
  const mesh = new THREE.Mesh(geometry, material); mesh.position.set((x0 + x1) / 2, top - depth / 2, z((s0 + s1) / 2));
  return mesh;
}

export interface RunStage {
  held: boolean;
  /** Runner's course position in bench units. */
  readonly s: number;
  /** One line for the learner: a practice prompt or what just happened. */
  readonly message: string;
  attach(host: HTMLElement): void;
  step(dt: number, steer: RunSteer): Point;
  show(state: DeliveryState): void;
  capture(): HTMLCanvasElement | undefined;
  dispose(): void;
}

export async function createRunStage(a: Activity, onLost: () => void): Promise<RunStage> {
  const [walk, poses, friendWalk, plateArt, doorArt, kit, ground, skyline, shops, props] = await Promise.all([
    picture('/assets/adventure/mili-walk-pixel.webp', true), picture('/assets/adventure/mili-poses-pixel.webp', true),
    picture('/assets/adventure/dangi-walk-pixel.webp', true), picture('/assets/run-stage/iron-bridge-plate.webp'),
    picture('/assets/run-stage/magnet-door.webp'), picture('/assets/quest/material-kit.webp'),
    optional('/assets/run-stage/street-tile.webp'), optional('/assets/run-stage/city-skyline.webp'),
    optional('/assets/run-stage/shop-row.webp'), optional('/assets/run-stage/props-sheet.webp'),
  ]);
  await document.fonts?.ready;
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(1.5, window.devicePixelRatio || 1));
  const canvas = renderer.domElement; canvas.className = 'run-canvas'; canvas.setAttribute('aria-hidden', 'true');
  let lost = false;
  const lose = (event: Event) => { event.preventDefault(); lost = true; onLost(); };
  canvas.addEventListener('webglcontextlost', lose);
  const scene = new THREE.Scene(); scene.background = new THREE.Color('#bfe4f1'); scene.fog = new THREE.Fog('#cfe9ee', 26, 70);
  scene.add(new THREE.HemisphereLight('#fff8e7', '#8a7a5c', 1.9));
  const sun = new THREE.DirectionalLight('#fff3dc', 1.5); sun.position.set(-4, 9, 6); scene.add(sun);
  const camera = new THREE.PerspectiveCamera(46, 16 / 9, .1, 140);

  // --- Course: basic shapes. The ground and the practice step are the only things the runner collides with.
  if (ground) { ground.wrapS = ground.wrapT = THREE.RepeatWrapping; ground.anisotropy = 4; }
  // The stones are toned down a little so the characters and the magnets stand out.
  const street = new THREE.MeshLambertMaterial(ground ? { map: ground, color: '#efe4d6' } : { color: '#c9b891' });
  const stone = new THREE.MeshLambertMaterial(ground ? { map: ground, color: '#d9c9b4' } : { color: '#b79f78' });
  const solid = new THREE.Group(), BACK = courseStart - 34, FAR = 150, [stepFrom, stepTo] = practice.step, [gapFrom, gapTo] = practice.gap;
  solid.add(slab(BACK, stepFrom, -2.95, 4.75, 0, 1.2, street, 2), slab(stepFrom, stepTo, -2.95, 4.75, practice.stepHeight, 1.2 + practice.stepHeight, stone, 2),
    slab(stepTo, gapFrom, -2.95, 4.75, 0, 1.2, street, 2), slab(gapTo, FAR, -2.95, 4.75, 0, 1.2, street, 2));
  scene.add(solid);
  // The walkway over the gap is solid from the start; the runner only reaches it once the bridge plate is down (gateLimit).
  const bridgeFloor = slab(gapFrom - .2, gapTo + .2, lane.left - .3, lane.right + .3, 0, .1, street); solid.add(bridgeFloor);
  const world = new Octree().fromGraphNode(solid);
  solid.remove(bridgeFloor); bridgeFloor.geometry.dispose();
  scene.add(slab(gapFrom, gapTo, -2.95, 4.75, -2.6, .2, new THREE.MeshBasicMaterial({ color: '#31424a' })));

  const wood = new THREE.MeshLambertMaterial({ color: '#8a6a44' }), steel = new THREE.MeshLambertMaterial({ color: '#7d8a8f' }), cream = new THREE.MeshLambertMaterial({ color: '#f1e3c2' });
  // The rail and the glass room reach past the farthest point the bench model lets the cart roll (79).
  const railFrom = 20, railTo = 84;
  for (const side of [-.45, .45]) scene.add(slab(railFrom, railTo, lane.rail + side - .05, lane.rail + side + .05, .13, .13, steel));
  const sleepers = new THREE.InstancedMesh(new THREE.BoxGeometry(1.35, .07, .24), wood, Math.floor((railTo - railFrom) * UNIT / .9));
  for (let i = 0, m = new THREE.Matrix4(); i < sleepers.count; i++) sleepers.setMatrixAt(i, m.makeTranslation(lane.rail, .035, z(railFrom) - .45 - i * .9));
  scene.add(sleepers, slab(16, railTo, 1.3, 1.46, .2, .2, cream), slab(railFrom - 1, railFrom, lane.rail - .7, lane.rail + .7, .6, .6, wood), slab(railTo, railTo + 1, lane.rail - .7, lane.rail + .7, .6, .6, wood));
  // Street sides are scenery; the walkway itself is kept by the runner's bounds.
  const roof = new THREE.MeshLambertMaterial({ color: '#a8553f' }), plaster = new THREE.MeshLambertMaterial({ color: '#ead9b8' }), teal = new THREE.MeshLambertMaterial({ color: '#3f8f9b' });
  const WALL = 4.3, length = (FAR - BACK) * UNIT, middle = z((BACK + FAR) / 2);
  if (shops) { shops.wrapS = THREE.RepeatWrapping; shops.anisotropy = 4; }
  const palette = ['#e8b98a', '#d9c7a1', '#b9d2c4', '#e3a995', '#c9c2df', '#efd39a'];
  for (const [inner, way] of [[-2.9, -1], [4.7, 1]] as const) {
    // One long block of shops per side: the picture faces the street, plain plaster everywhere else.
    const geometry = new THREE.BoxGeometry(3.6, WALL, length), face = way < 0 ? 0 : 1;
    if (shops) { const uv = geometry.attributes.uv; for (let n = face * 4; n < face * 4 + 4; n++) uv.setX(n, uv.getX(n) * length / (WALL * 2)); }
    const sides = Array.from({ length: 6 }, (_, n) => n === face && shops ? new THREE.MeshLambertMaterial({ map: shops }) : plaster);
    const block = new THREE.Mesh(geometry, sides); block.position.set(inner + way * 1.8, WALL / 2, middle); scene.add(block);
    const eaves = new THREE.Mesh(new THREE.BoxGeometry(4, .3, length), roof); eaves.position.set(inner + way * 1.75, WALL + .15, middle); scene.add(eaves);
    for (let s = BACK + 6, n = way < 0 ? 0 : 2; s < FAR; s += 26, n++) {
      // A few round towers with teal domes break the roof line.
      const tall = .5 + n % 3 * .35, at = z(s + (way < 0 ? 0 : 13));
      const tower = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.15, tall, 14), plaster); tower.position.set(inner + way * 2, WALL + .3 + tall / 2, at);
      const dome = new THREE.Mesh(new THREE.SphereGeometry(1.3, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), teal); dome.position.set(inner + way * 2, WALL + .3 + tall, at);
      scene.add(tower, dome);
      if (!shops) { const patch = new THREE.Mesh(new THREE.BoxGeometry(.06, WALL - .5, 5), new THREE.MeshLambertMaterial({ color: palette[n % palette.length] })); patch.position.set(inner - way * .02, WALL / 2, at); scene.add(patch); }
    }
  }
  // Pavement on the left and the station platform on the right. Both stop at the practice gap.
  const planks = new THREE.MeshLambertMaterial({ color: '#b7905c' }), dark = new THREE.MeshBasicMaterial({ color: '#31424a' });
  const PAVE = .22, PLATFORM = .18;
  scene.add(slab(BACK, gapFrom, -2.9, -1.52, PAVE, PAVE, stone, 2), slab(gapTo, FAR, -2.9, -1.52, PAVE, PAVE, stone, 2), slab(railFrom - 4, railTo + 4, 3, 4.7, PLATFORM, PLATFORM, planks));
  for (const x of [-2.86, 4.66]) scene.add(slab(gapFrom, gapTo, x - .04, x + .04, 0, 2.6, dark));
  // The far end of the street closes on the city view.
  if (skyline) { const vista = new THREE.Mesh(new THREE.PlaneGeometry(72, 24), new THREE.MeshBasicMaterial({ map: skyline, fog: false })); vista.position.set(.9, 8.5, z(FAR) + .2); scene.add(vista); }
  else scene.add(slab(FAR, FAR + 1, -2.9, 4.7, WALL, WALL, plaster));
  // Standing props: lamps, trees, flowers, crates, benches and signals from one sheet.
  if (props) {
    const stand = (column: number, row: number, tall: number, x: number, y: number, s: number) => {
      const map = props.clone(); map.needsUpdate = true; cell(map, 3, 2, column, row);
      const sprite = standing(map, tall); sprite.position.set(x, y, z(s)); scene.add(sprite);
    };
    const onStep = (s: number) => s > stepFrom - 1 && s < stepTo + 1, overGap = (s: number) => s > gapFrom - 1.5 && s < gapTo + 1.5;
    for (let s = BACK + 4, n = 0; s < FAR - 20; s += 9, n++) {
      if (overGap(s)) continue;
      const lift = onStep(s) ? practice.stepHeight : PAVE;
      if (n % 3 === 0) stand(0, 0, 2.9, -2.2, lift, s); else if (n % 3 === 1) stand(1, 0, 2.3, -2.25, lift, s); else if (n % 2) stand(2, 0, 1.3, -2.2, lift, s); else stand(1, 1, 1.5, -2.2, lift, s);
    }
    // Before the rail starts, the right side of the street is a small market corner.
    for (const [column, row, tall, x, s] of [[2, 0, 1.4, 3.4, -27], [1, 0, 2.4, 4, -22], [0, 1, 1.25, 3.2, -9], [0, 0, 2.9, 4.1, -1], [1, 1, 1.5, 3.3, 6], [2, 0, 1.4, 3.6, 12]] as const) stand(column, row, tall, x, onStep(s) ? practice.stepHeight : 0, s);
    for (const [column, row, tall, x, s] of [[2, 1, 2.3, 4.2, railFrom - 1.5], [0, 1, 1.2, 4.1, 23.5], [0, 1, 1.2, 4.15, 31], [0, 0, 2.9, 4.3, 38], [0, 1, 1.2, 4.1, 49], [0, 0, 2.9, 4.3, 66], [2, 1, 2.3, 4.2, railTo + 1.5]] as const) stand(column, row, tall, x, PLATFORM, s);
  }

  // --- Stations, delivery bays and the glass room.
  const POST = 3.55, platform = .18;
  const stations: { s: number; parts: THREE.Object3D[] }[] = [];
  const station = (text: string, s: number) => {
    // Signs stand on posts on the platform. They do not float.
    const post = new THREE.Mesh(new THREE.CylinderGeometry(.05, .05, 2.75, 8), wood); post.position.set(POST, platform + 1.375, z(s));
    const board = sign(text); board.center.set(.5, 0); board.position.set(POST, platform + 2.7, z(s));
    scene.add(post, board); stations.push({ s, parts: [post, board] });
  };
  // Each bay is the stopping zone the bench judges (goal ± tolerance). The current one is outlined, flagged
  // with a large waving pennant and marked by a bouncing pointer above the rail.
  const BAY = deliveryCourse.tolerance * UNIT;
  const bays = [44, deliveryCourse.goal].map(goal => {
    const paint = new THREE.MeshBasicMaterial({ color: '#ffe197', transparent: true, opacity: .75, depthWrite: false });
    const bay = new THREE.Mesh(new THREE.PlaneGeometry(1.7, BAY * 2), paint); bay.rotation.x = -Math.PI / 2; bay.position.set(lane.rail, .16, z(goal));
    const edge = new THREE.MeshBasicMaterial({ color: '#e0672a' }), border = new THREE.Group();
    for (const dz of [-BAY, BAY]) { const bar = new THREE.Mesh(new THREE.BoxGeometry(1.9, .06, .14), edge); bar.position.set(lane.rail, .18, z(goal) + dz); border.add(bar); }
    for (const dx of [-.92, .92]) { const bar = new THREE.Mesh(new THREE.BoxGeometry(.1, .06, BAY * 2), edge); bar.position.set(lane.rail + dx, .18, z(goal)); border.add(bar); }
    const pennant = new THREE.Mesh(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, -.8, 0), new THREE.Vector3(-1.3, -.4, 0)]), new THREE.MeshBasicMaterial({ color: '#c46e22', side: THREE.DoubleSide }));
    pennant.position.set(POST - .05, platform + 2.55, z(goal));
    const pointer = new THREE.Mesh(new THREE.ConeGeometry(.32, .6, 4), new THREE.MeshBasicMaterial({ color: '#e0672a' })); pointer.rotation.x = Math.PI; pointer.position.set(lane.rail, 1.45, z(goal));
    scene.add(bay, border, pennant, pointer);
    return { goal, paint, edge, border, pennant, pointer };
  });
  station('출발역', 27); station('중간역 · 배달 장소', 44); station('보관실 · 배달 장소', deliveryCourse.goal);
  const glass = new THREE.MeshBasicMaterial({ color: '#a9dcea', transparent: true, opacity: .3, side: THREE.DoubleSide, depthWrite: false });
  const frame = new THREE.MeshLambertMaterial({ color: '#5f9fb2' });
  const pane = (x0: number, x1: number, s0: number, s1: number, y0: number, y1: number) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(Math.max(.06, x1 - x0), y1 - y0, Math.max(.06, (s1 - s0) * UNIT)), glass);
    mesh.position.set((x0 + x1) / 2, (y0 + y1) / 2, z((s0 + s1) / 2)); mesh.renderOrder = 3; scene.add(mesh); return mesh;
  };
  // The door stands clear of the runner's magnet at her farthest point, and the room is longer than the cart can roll.
  const { wall, reach } = deliveryCourse, doorS = reach + 1.5, roomEnd = 82, HIGH = 2.7, SIDE = 3.25;
  pane(1.3, SIDE, wall, wall, 1.45, HIGH); pane(1.3, 1.3, doorS, roomEnd, 0, HIGH); pane(SIDE, SIDE, wall, roomEnd, 0, HIGH); pane(1.3, SIDE, roomEnd, roomEnd, 0, HIGH);
  for (const [x, s] of [[1.3, wall], [SIDE, wall], [1.3, roomEnd], [SIDE, roomEnd], [1.3, doorS], [-1.5, doorS]] as const) { const post = new THREE.Mesh(new THREE.BoxGeometry(.1, HIGH, .1), frame); post.position.set(x, HIGH / 2, z(s)); scene.add(post); }
  const lintel = new THREE.Mesh(new THREE.BoxGeometry(SIDE - 1.2, .1, .1), frame); lintel.position.set((1.3 + SIDE) / 2, 1.45, z(wall)); scene.add(lintel);
  // The walkway door is open on the first stretch and closed on the second, as on the bench.
  const beam = new THREE.Mesh(new THREE.BoxGeometry(2.9, .1, .1), frame); beam.position.set(-.1, HIGH, z(doorS)); scene.add(beam);
  const glassDoor = pane(-1.5, 1.3, doorS, doorS, 0, HIGH), glassSign = sign('유리벽', '#1d7fa0', .46); glassSign.center.set(.5, 0); glassSign.position.set(-.1, HIGH + .06, z(doorS)); scene.add(glassSign);

  // --- Cart: basic shapes, so the N end and the S end are exact.
  const cart = new THREE.Group(), body = new THREE.Mesh(new THREE.BoxGeometry(1.15, .34, 1.7), new THREE.MeshLambertMaterial({ color: '#b78240' })); body.position.y = .55; cart.add(body);
  const brass = new THREE.MeshLambertMaterial({ color: '#c9973a' }), tyre = new THREE.MeshLambertMaterial({ color: '#33383a' }), wheel = new THREE.CylinderGeometry(.24, .24, .12, 16);
  for (const x of [-.45, .45]) for (const dz of [-.55, .55]) { const w = new THREE.Mesh(wheel, tyre); w.rotation.z = Math.PI / 2; w.position.set(x, .37, dz); cart.add(w); }
  for (const dz of [-.86, .86]) { const rim = new THREE.Mesh(new THREE.BoxGeometry(1.2, .1, .06), brass); rim.position.set(0, .76, dz); cart.add(rim); }
  const MOUNT = -.62, cartMagnet = barMagnet(1.3, .16); cartMagnet.set('N'); cartMagnet.group.position.set(MOUNT, .64, 0); cart.add(cartMagnet.group);
  const parcel = new THREE.Group(), box = new THREE.Mesh(new THREE.BoxGeometry(.72, .5, .8), new THREE.MeshLambertMaterial({ color: '#cf9f62' })), tape = new THREE.Mesh(new THREE.BoxGeometry(.74, .52, .14), new THREE.MeshLambertMaterial({ color: '#f1dfb4' }));
  const pallet = new THREE.Mesh(new THREE.BoxGeometry(.95, .1, 1), wood); pallet.position.y = -.3;
  parcel.add(box, tape, pallet); scene.add(parcel);
  cart.position.x = lane.rail; scene.add(cart);
  const arrow = new THREE.Group(), arrowPaint = new THREE.MeshBasicMaterial({ color: '#167d76' });
  const shaft = new THREE.Mesh(new THREE.BoxGeometry(.14, .14, .7), arrowPaint), head = new THREE.Mesh(new THREE.ConeGeometry(.26, .5, 4), arrowPaint);
  head.rotation.x = -Math.PI / 2; head.position.z = -.6; arrow.add(shaft, head); arrow.position.set(lane.rail, 1.85, 0); scene.add(arrow);
  const link = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]), new THREE.LineDashedMaterial({ color: '#167d76', dashSize: .22, gapSize: .16 }));
  link.frustumCulled = false; scene.add(link);
  const spot = new THREE.Mesh(new THREE.RingGeometry(.42, .56, 28), new THREE.MeshBasicMaterial({ color: '#2d7f71', transparent: true, opacity: .8, depthWrite: false }));
  spot.rotation.x = -Math.PI / 2; spot.position.set(.3, .03, 0); scene.add(spot);

  // --- Practice gates (pictures from GPT, 2026-12-25). The iron bridge plate leans up on the far side of the gap and
  // falls towards the magnet; the magnet door stands where the goblin used to walk and swings away from the same pole.
  const art = (map: THREE.Texture) => new THREE.MeshLambertMaterial({ map, transparent: true, alphaTest: .4, side: THREE.DoubleSide });
  const PLATE = { width: lane.right - lane.left + .3, length: (lane.right - lane.left + .3) / 1.275 }; // the picture is 1.275 : 1
  const plate = new THREE.Group(), plateFace = new THREE.Mesh(new THREE.PlaneGeometry(PLATE.width, PLATE.length), art(plateArt));
  plateFace.position.y = PLATE.length * .5; plate.add(plateFace); plate.position.set((lane.left + lane.right) / 2, .05, z(gapTo)); scene.add(plate);
  const DOOR = { width: lane.right - lane.left + .4, height: (lane.right - lane.left + .4) / 1.3 }; // the picture is 1.3 : 1
  const door = new THREE.Group(), doorFace = new THREE.Mesh(new THREE.PlaneGeometry(DOOR.width, DOOR.height), art(doorArt));
  doorFace.position.set(DOOR.width / 2, DOOR.height / 2, 0);
  const doorPole = poleLabel(DOOR_FACE, .5); doorPole.position.set(DOOR.width / 2, DOOR.height / 2, .08);
  door.add(doorFace, doorPole); door.position.set(lane.left - .2, 0, z(practice.villain)); scene.add(door);
  for (const x of [lane.left - .26, lane.right + .26]) { const post = new THREE.Mesh(new THREE.BoxGeometry(.12, DOOR.height + .2, .12), wood); post.position.set(x, (DOOR.height + .2) / 2, z(practice.villain)); scene.add(post); }

  // --- Runner, her hand magnet and the friend.
  const runner = new Runner(world, walk, poses), hand = barMagnet(1.04, .18, .36);
  // A wooden grip on her side of the bar: she carries the magnet, it does not hover.
  const grip = new THREE.Mesh(new THREE.BoxGeometry(.34, .07, .07), wood); grip.position.x = -.24; hand.group.add(grip);
  scene.add(runner.group, hand.group);
  const friend = new Walker(friendWalk, 1.35), friendShadow = blobShadow(.34), trail: THREE.Vector3[] = [];
  scene.add(friend.sprite, friendShadow);
  const items = practiceItems.map(item => {
    const map = kit.clone(); map.needsUpdate = true; cell(map, 3, 2, item.atlas % 3, Math.floor(item.atlas / 3));
    const sprite = standing(map, .62), home = new THREE.Vector3(.75, .12, z(item.s)); sprite.position.copy(home); scene.add(sprite);
    return { ...item, sprite, home, stuck: false, told: false };
  });

  const start = resumeSpot(a);
  runner.place(.1, start >= practice.step[0] && start < practice.step[1] ? practice.stepHeight : 0, z(start));
  // A fresh run starts with the magnet down: raising it is the first thing the lane asks for.
  let gates = gatesFor(start), held = gates.plate === 1, state: DeliveryState | undefined, message = '', messageFor = 0, lastPole: Pole | undefined;
  let safeS = start, doneKey = '', focusZ = z(start), clock = 0, stepAt = -1;
  const falls = new Map<number, number>();
  const say = (text: string, seconds = 3.2) => { message = text; messageFor = seconds; };
  const magnetPoint = () => benchPoint(sOf(runner.position.z), lane.rail - runner.position.x, held);

  function step(dt: number, steer: RunSteer): Point {
    clock += dt; messageFor = Math.max(0, messageFor - dt);
    const closed = state?.wall === true;
    const grounded = runner.onFloor;
    runner.step(dt, steer, { minX: lane.left, maxX: lane.right, minZ: z(gateLimit(gates, courseEnd(closed))), maxZ: z(courseStart - 2) });
    // Sounds of the run: a whoosh as she leaves the ground, a footfall every 0.28 s while she is steered along the floor.
    if (steer.jump && grounded && !runner.onFloor && runner.velocity.y > 0) playEffect('jump');
    else if (dt > 0 && (steer.x || steer.y) && runner.onFloor && !runner.busy && Math.hypot(runner.velocity.x, runner.velocity.z) > .4 && clock - stepAt >= .28) { stepAt = clock; playFootstep(); }
    let s = sOf(runner.position.z);
    if (runner.onFloor) safeS = s;
    if (runner.position.y < -4) {
      // No lives and no game over: back to the last point passed.
      const mark = checkpointFor(safeS), count = (falls.get(mark) || 0) + 1; falls.set(mark, count);
      runner.place(.1, 0, z(mark)); trail.length = 0; s = mark; safeS = mark; say(fallLine(count), 5);
      // A soft thud as she drops out of sight, then she is back at the checkpoint (it used to be silent).
      playEffect('fall');
    }
    const magnet = magnetPoint();
    // The gates answer to the same magnet point the bench uses. The front end of the bar faces the door.
    if (state) {
      const before = gates; gates = openGates(gates, magnet, held, opposite(state.pole), dt);
      if (before.plate < 1 && gates.plate === 1) { say('철 다리판이 자석에 끌려와 틈을 덮었어! 철은 자석에 끌려.', 4); playEffect('snap'); }
      if (before.door < 1 && gates.door === 1) { say('같은 극끼리 밀어서 문이 열렸어!', 4); playEffect('lid'); }
    }
    for (const item of items) {
      const at = { x: item.s, y: benchPoint(0, lane.rail - item.home.x, true).y };
      if (!item.stuck && held && pickupSticks(item.id, magnet, at)) { item.stuck = true; say(pickupLine(item.id, item.name), 4); playEffect('pick'); }
      else if (!item.stuck && !item.told && held && Math.abs(s - item.s) < 1.6) { item.told = true; say(pickupLine(item.id, item.name), 4); }
    }
    return magnet;
  }

  function show(next: DeliveryState) {
    if (lost) return;
    const dt = 1 / 60;
    if (lastPole !== next.pole) { hand.set(next.pole); lastPole = next.pole; }
    const key = `${next.round}:${next.done}`;
    const finished = doneKey === `${next.round}:false` && next.done;
    if (finished) runner.celebrate();
    // When the second stretch starts beyond the closed door, the runner comes back in front of it.
    if (next.wall && sOf(runner.position.z) > deliveryCourse.reach + .2) { runner.place(.1, 0, z(40)); trail.length = 0; say('유리문이 닫혔어. 문 앞에서 다시 시작하자.', 4); }
    // A finished stretch clears any leftover hint so it does not stay over the completion screen.
    if (finished) messageFor = 0;
    if (state && next.round !== state.round) held = true;
    doneKey = key; state = next;

    cart.position.z = z(next.car);
    // Delivered: the parcel is unloaded onto a pallet on the platform. Otherwise it rides in the cart.
    pallet.visible = next.done;
    if (next.done) parcel.position.set(4.05, platform + .35, z(next.goal) + 1.1); else parcel.position.set(lane.rail, .97, z(next.car));
    bays.forEach((item, i) => {
      const live = i === next.round, here = live && (next.atGoal || next.done) || i < next.round;
      item.paint.color.set(here ? '#89bd84' : live ? '#ffd34d' : '#ffe197'); item.paint.opacity = live ? .9 : here ? .78 : .3;
      // Only the current bay is outlined and carries the large waving flag; the others stay small.
      item.edge.color.set(here ? '#25795f' : '#e0672a'); item.border.visible = live;
      (item.pennant.material as THREE.MeshBasicMaterial).color.set(here ? '#25795f' : live ? '#e0672a' : '#c9a27a');
      item.pennant.scale.setScalar(live ? 1 : .5);
      item.pennant.rotation.y = live && !next.done ? Math.sin(clock * 3) * .3 : 0;
      item.pointer.visible = live && !next.done;
      // Just above the cart, so the high camera shows it over the bay rather than further down the street.
      if (item.pointer.visible) { item.pointer.position.y = 1.45 + Math.abs(Math.sin(clock * 3)) * .22; item.pointer.rotation.y = clock * 1.5; }
    });
    glassDoor.visible = next.wall; glassSign.visible = next.wall;
    // Falling plate and swinging door, eased so they land softly.
    const ease = (k: number) => 1 - (1 - k) ** 3;
    plate.rotation.x = ease(gates.plate) * Math.PI / 2; door.rotation.y = ease(gates.door) * 1.4;
    const p = runner.position, lift = held ? .86 : .34;
    // A station sign behind the runner would hang in front of the camera.
    for (const { s, parts } of stations) { const ahead = s >= sOf(p.z); parts.forEach(part => { part.visible = ahead; }); }
    hand.group.position.set(p.x + .52, p.y + lift, p.z);
    hand.group.rotation.x = held ? 0 : Math.PI / 2;
    hand.materials.forEach(m => { m.opacity = held ? 1 : .5; });
    hand.labels.forEach(label => { label.visible = held; });
    // Iron that stuck travels with the magnet; everything else stays where it lay.
    items.forEach((item, i) => { if (item.stuck) item.sprite.position.set(hand.group.position.x + .1, hand.group.position.y - .34, hand.group.position.z + .2 - i * .1); });
    const pulling = next.forceOn && next.cartMoving;
    arrow.visible = pulling; arrow.position.z = z(next.car); arrow.rotation.y = next.direction > 0 ? 0 : Math.PI;
    arrowPaint.color.set(next.attract ? '#167d76' : '#ac642c');
    link.visible = next.forceOn && !next.done;
    if (link.visible) {
      link.geometry.setFromPoints([hand.group.position.clone(), new THREE.Vector3(lane.rail + MOUNT, .64, z(next.car))]);
      link.computeLineDistances(); (link.material as THREE.LineDashedMaterial).color.set(next.attract ? '#167d76' : '#ac642c');
    }
    spot.visible = next.guide !== null && sOf(p.z) >= practiceEnd - 6;
    if (next.guide !== null) { spot.position.z = z(next.guide); spot.scale.setScalar(1 + Math.sin(clock * 4) * .08); }
    // The friend walks where the runner was a moment ago.
    trail.push(p.clone()); if (trail.length > 26) trail.shift();
    const behind = trail[0], fx = behind.x - .55 - friend.sprite.position.x, fz = behind.z + .5 - friend.sprite.position.z;
    friend.face(fx, fz, Math.hypot(fx, fz) > .012, dt);
    friend.sprite.position.set(behind.x - .55, Math.max(0, behind.y), behind.z + .5); friendShadow.position.set(behind.x - .55, .02, behind.z + .5);
    friendShadow.visible = behind.y > -.3 && (gates.plate === 1 || !(sOf(behind.z) > practice.gap[0] && sOf(behind.z) < practice.gap[1]));
    // Fixed chase camera. Near the cart it looks between the runner and the cart, so who is in front stays visible.
    const s = sOf(p.z), near = Math.abs(next.car - s) < 22 ? Math.max(-7, Math.min(2.5, (next.car - s) * .45)) : 0;
    focusZ += (z(s + near) - focusZ) * .12;
    camera.position.set(.9, 5.9, focusZ + 9); camera.lookAt(1.05, 1.15, focusZ - 2.6);
    renderer.render(scene, camera);
  }

  let host: HTMLElement | undefined;
  const fit = () => {
    if (!host) return; const w = host.clientWidth, h = host.clientHeight; if (!w || !h) return;
    renderer.setSize(w, h, false); camera.aspect = w / h; camera.fov = w / h < 1.5 ? 54 : 46; camera.updateProjectionMatrix();
    if (state) show(state);
  };
  const observer = new ResizeObserver(fit);
  return {
    get held() { return held; }, set held(value: boolean) { held = value; },
    get s() { return sOf(runner.position.z); },
    get message() {
      const s = sOf(runner.position.z), tip = state && s < practiceEnd ? practiceTip(s, gates, held, opposite(state.pole)) : '';
      // While a shut gate holds the runner, its hint wins over an older line (a passing item, say).
      return messageFor > 0 && !(tip && gateLimit(gates, Infinity) - s <= .5) ? message : tip;
    },
    attach(next) { observer.disconnect(); host = next; host.append(canvas); observer.observe(host); fit(); },
    step, show,
    capture() {
      if (lost || !state || !canvas.isConnected) return;
      // Use the freshly rendered WebGL buffer before the browser clears it.
      renderer.render(scene, camera);
      return canvas;
    },
    dispose() {
      observer.disconnect(); canvas.removeEventListener('webglcontextlost', lose);
      scene.traverse(node => {
        const mesh = node as THREE.Mesh; if (!mesh.geometry && !(node as THREE.Sprite).isSprite) return;
        mesh.geometry?.dispose();
        for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) { if (!material) continue; (material as THREE.MeshBasicMaterial).map?.dispose(); material.dispose(); }
      });
      for (const texture of [walk, poses, friendWalk, plateArt, doorArt, kit, ground, skyline, shops, props]) texture?.dispose();
      renderer.dispose(); canvas.remove();
    },
  };
}
