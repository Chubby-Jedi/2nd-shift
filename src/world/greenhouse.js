// Shows the player's placed lights, pots and plants, plus what's on the packing bench.
import { paintOf } from '../render/surfaces.js';
import * as THREE from 'three';
import { dress } from '../render/surfaces.js';
import { model, plantMesh, lightParts, potParts, packingParts, baggieParts, bagParts, budCluster, POT_TOP } from './growmodels.js';
import { STRAIN_IDS } from '../config.js';
import { ITEMS, realSize } from '../core/grid.js';
import { boosts } from '../core/layout.js';
import { beamMaterial, poolMaterial } from './details.js';

const DRY = new THREE.Color('#9c7550');
const WET = new THREE.Color('#4d3223');
const FRESH = new THREE.Color('#ffffff');
const WILT = new THREE.Color('#d6bd72');
const TRAY = 0.085; // pots under a light sit on its tray

function badge(draw, bg) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = bg;
  g.strokeStyle = '#fff6e3';
  g.lineWidth = 9;
  g.beginPath(); g.arc(64, 64, 54, 0, 7); g.fill(); g.stroke();
  g.fillStyle = g.strokeStyle = '#fff6e3';
  g.lineCap = g.lineJoin = 'round';
  draw(g);
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  return new THREE.SpriteMaterial({ map, depthTest: false, toneMapped: false, fog: false });
}

// Lights and pots all look alike, so each kind is modelled once and shared
const kept = new Map();
function again(key, make) {
  if (!kept.has(key)) kept.set(key, make());
  return kept.get(key).clone();
}
const soilShape = new THREE.CylinderGeometry(0.19, 0.19, 0.035, 12);

export class Greenhouse {
  constructor(scene, colliders, state, shapes) {
    Object.assign(this, { scene, colliders, state, shapes, views: new Map(), time: 0 });
    this.badges = {
      water: badge((g) => { g.beginPath(); g.moveTo(64, 26); g.bezierCurveTo(100, 70, 92, 98, 64, 98); g.bezierCurveTo(36, 98, 28, 70, 64, 26); g.fill(); }, '#2f7fd0'),
      light: badge((g) => { g.beginPath(); g.arc(64, 56, 21, 0, 7); g.fill(); g.fillRect(54, 74, 20, 18); g.lineWidth = 8; g.beginPath(); g.moveTo(34, 94); g.lineTo(94, 34); g.stroke(); }, '#5c5f78'),
      harvest: badge((g) => { g.lineWidth = 13; g.beginPath(); g.moveTo(38, 66); g.lineTo(57, 85); g.lineTo(92, 44); g.stroke(); }, '#2f9a5a'),
    };
    this.beamMat = beamMaterial();
    this.beamGeo = new THREE.CylinderGeometry(1, 1, 1, 20, 1).translate(0, 0.5, 0);
    this.poolMat = poolMaterial();
    this.poolGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    this.wireMat = new THREE.LineBasicMaterial({ color: '#ffd76a', transparent: true, opacity: 0.8, toneMapped: false, fog: false });
    this.wireGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(1.66, 0.1, 0.42)).translate(0, 1.51, 0);
    this.bare = null; // id of the pot whose buds are being picked by hand
    this.openTop = false; // building view: hoods become outlines, so you can see what's under them
    // One real light, parked over the first grow station. Extra stations glow without costing extra.
    this.lamp = new THREE.PointLight('#ff9fdc', 0, 5, 1.6);
    scene.add(this.lamp);

    this.bench = new THREE.Group();
    this.bench.position.set(0.02, 0.9, 0);
    this.bench.rotation.y = -Math.PI / 2;
    this.benchKey = '';
    this.sync();
  }

  /** Match the room to the save after anything was placed, moved, put away or loaded. What was already standing is moved, not made again. */
  sync() {
    const { floor } = this.state.plan;
    const old = this.views;
    this.views = new Map();
    for (const it of this.state.placed) {
      const grain = it.type === 'light' || it.type === 'pot' ? 0 : it.rot % 2; // boards keep running along their length, so a quarter turn wears another model
      const was = old.get(it.id);
      const same = was?.it.type === it.type && was.grain === grain;
      const v = same ? was : this.make(it, grain);
      v.it = it; // undo hands back copies
      if (same) old.delete(it.id);
      const lit = it.type === 'pot' && !!this.state.lightFor(it);
      v.group.position.set(it.x, floor + (lit ? TRAY : 0), it.z);
      v.group.rotation.y = (it.rot * Math.PI) / 2;
      const [w, d] = realSize(it.type, it.rot);
      const reach = Math.max(w, d) / 2 + 0.3; // leaves and badges stick out a bit
      v.box.min.set(it.x - reach, floor - 0.05, it.z - reach);
      v.box.max.set(it.x + reach, floor + 2.3, it.z + reach);
      if (v.collider) this.colliders.remove(v.collider);
      v.collider = ITEMS[it.type].flat || lit ? null : this.colliders.addAt(it.x, it.z, w, d);
      if (v.collider) v.collider.itemId = it.id;
      this.views.set(it.id, v);
      if (!same) { this.scene.add(v.group); this.dress?.(v.group); this.onAdd?.(v); }
    }
    for (const v of old.values()) this.drop(v);
    for (const v of this.views.values()) if (v.it.type === 'pot') v.airy = boosts(this.state.plan, this.state.placed, v.it).fan;
    const first = this.state.lights[0];
    this.lamp.intensity = first ? 2 : 0;
    if (first) this.lamp.position.set(first.x, 1.45, first.z);
  }

  /** Gone for good: hand back what was only made for this one. */
  drop(v) {
    this.scene.remove(v.group);
    if (v.collider) this.colliders.remove(v.collider);
    this.onDrop?.(v);
    if (v.soil) for (const m of new Set([v.soil.material, paintOf(v.soil), v.mat, v.plant?.material])) m?.dispose();
  }

  make(it, grain) {
    const group = new THREE.Group();
    const v = { it, group, grain, collider: null, plant: null, key: '', box: new THREE.Box3() };
    if (it.type === 'light') {
      group.add((v.solid = again('base', () => model(lightParts, 'base'))), (v.top = again('top', () => model(lightParts, 'top'))));
      const beam = new THREE.Mesh(this.beamGeo, this.beamMat);
      beam.scale.set(0.98, 1.36, 0.46);
      beam.position.y = 0.09;
      const pool = new THREE.Mesh(this.poolGeo, this.poolMat);
      pool.scale.set(1.9, 1, 0.95);
      pool.position.y = 0.098;
      v.glow = new THREE.Group();
      v.glow.name = 'effects';
      v.glow.add(beam, pool);
      v.outline = new THREE.LineSegments(this.wireGeo, this.wireMat);
      v.outline.visible = false;
      group.add(v.glow, v.outline);
    } else if (it.type !== 'pot') {
      group.add(this.shapes[it.type](it.rot % 2 === 1));
      if (it.type === 'bench') group.add(this.bench);
      if (it.type === 'fan') v.blades = group.getObjectByName('blades');
    } else {
      group.add(again('pot', () => model(potParts, null)));
      v.soil = new THREE.Mesh(soilShape, dress(new THREE.MeshStandardMaterial({ roughness: 1 })));
      v.soil.position.y = POT_TOP + 0.005;
      v.soil.receiveShadow = true;
      v.mat = dress(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }), { thin: 0.5 });
      v.holder = new THREE.Group();
      v.holder.position.y = POT_TOP + 0.015;
      v.badge = new THREE.Sprite(this.badges.water);
      v.badge.scale.setScalar(0.2);
      v.badge.renderOrder = 9;
      group.add(v.soil, v.holder, v.badge);
    }
    return v;
  }

  updateBench() {
    const d = this.state.data;
    const buds = STRAIN_IDS.flatMap((s) => Array(Math.min(4, d.buds[s])).fill(s)).slice(0, 8);
    const bags = STRAIN_IDS.flatMap((s) => ['crisp', 'plain'].flatMap((g) => Array(Math.min(4, d.bags[s][g])).fill([s, g]))).slice(0, 8);
    const key = JSON.stringify([d.packing, buds, bags, d.baggies > 0]);
    if (key === this.benchKey) return;
    this.benchKey = key;
    this.bench.traverse((o) => o.geometry?.dispose());
    this.bench.clear();
    this.bench.add(model((b) => {
      packingParts(b, d.packing);
      b.rbox(-0.46, 0.02, 0.05, 0.3, 0.05, 0.42, 0.02, '#8a5a3c'); // bud tray
      buds.forEach((s, i) => budCluster(b, -0.53 + (i % 2) * 0.14, 0.1, -0.09 + Math.floor(i / 2) * 0.1, 0.05, s));
      if (d.baggies) b.at(0.16, 0.02, -0.02, 0, () => baggieParts(b));
      bags.forEach(([s, g], i) => b.at(0.38 + (i % 2) * 0.17, 0.02, -0.22 + Math.floor(i / 2) * 0.13, 0.15, () => bagParts(b, s, g === 'crisp')));
    }));
    this.dress?.(this.bench);
  }

  /** hidden: id of an item currently being carried. busy: the pot being worked on. */
  update(dt, hidden = null, busy = null) {
    this.busy = busy;
    this.time += dt;
    if (this.close !== false) this.updateBench(); // from down the street nobody can count the bags on it
    for (const v of this.views.values()) if (v.blades) v.blades.rotation.z -= dt * 16;
    this.beamMat.uniforms.power.value = 1 + Math.sin(this.time * 1.7) * 0.08;
    const carried = hidden && this.state.item(hidden);
    const riders = carried?.type === 'light' ? this.state.potsUnder(carried).map((p) => p.id) : [];
    for (const [id, v] of this.views) {
      v.group.visible = id !== hidden && !riders.includes(id);
      if (v.top) { v.top.visible = v.glow.visible = !this.openTop; v.outline.visible = this.openTop; }
      if (v.it.type !== 'pot') continue;
      const info = this.state.plantInfo(v.it);
      const picking = this.bare === id && info.mature;
      const key = info.empty ? '' : `${info.strain}${info.stage}${picking}`;
      if (key !== v.key) {
        const same = v.key.replace(/true|false/, '') === key.replace(/true|false/, '');
        v.key = key;
        v.holder.clear();
        v.plant = info.empty ? null : plantMesh(info.strain, info.stage, v.mat, picking);
        if (v.plant) { v.holder.add(v.plant); this.dress?.(v.plant); v.pop = v.fresh && !same ? 1 : 0; }
      }
      v.fresh = true; // stages reached while watching get a little pop
      const thirst = info.empty || info.mature ? 0 : THREE.MathUtils.clamp(1 - info.water / 0.3, 0, 1);
      paintOf(v.soil).color.copy(DRY).lerp(WET, info.empty ? 0.25 : Math.min(1, info.water * 1.6));
      if (v.plant) {
        v.mat.color.copy(FRESH).lerp(WILT, thirst * 0.75);
        v.pop = Math.max(0, (v.pop ?? 0) - dt * 2);
        const grow = 0.86 + info.progress * 0.16 + Math.sin(v.pop * Math.PI) * 0.16;
        v.plant.scale.set(grow * (1 + thirst * 0.05), grow * (1 - thirst * 0.22), grow * (1 + thirst * 0.05));
        const wob = Math.sin(this.time * (v.airy ? 7 : 1.3) + v.it.x * 5) * (v.airy ? 0.045 : 0.018);
        v.plant.rotation.set(wob * 0.6, id * 1.3, wob + thirst * 0.13);
      }
      const need = info.empty ? null : info.need;
      v.badge.visible = !!need && this.busy !== id;
      if (need) {
        v.badge.material = this.badges[need];
        v.badge.position.y = POT_TOP + [0.3, 0.42, 0.62, 0.85, 0.98, 1.08][info.stage] + Math.sin(this.time * 3 + id) * 0.025;
      }
    }
  }
}
