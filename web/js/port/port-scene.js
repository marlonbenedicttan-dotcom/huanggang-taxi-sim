import {
  CLS, CSS_COLOR, EXIT_X, bufferPos, doorPos, standPos,
} from "../layout.js";
import {
  DEFAULT_POSE, bayLayout, bayPosition, createProjection, createStaticArt,
  paintEntities, paintStatic, pointInZone, zoneShapes,
} from "./port-art.js";

const clamp = (value, low, high) => Math.min(high, Math.max(low, value));

export class PortScene {
  constructor(canvas, options = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d", { alpha: false });
    this.ctx.imageSmoothingEnabled = true;
    this.taxis = new Map();
    this.people = new Map();
    this.meta = null;
    this.metaFrame = null;
    this.presentation = {};
    this.bays = [];
    this.pose = { ...DEFAULT_POSE };
    this.quality = "high";
    this.dprScale = 1;
    this.dpr = 1;
    this.portrait = false;
    this.reducedMotion = !!options.reducedMotion;
    this.onCameraChange = options.onCameraChange || null;
    this.onSelect = options.onSelect || null;
    this.labelEls = null;
    this.labelHost = null;
    this.selection = null;
    this.playing = true;
    this.dirty = true;
    this.art = null;
    this.buf = null;
    this.view = null;
    this.scale = 1;
    this.offX = 0;
    this.offY = 0;
    this.renderer = { info: { render: { calls: 0, triangles: 0, paths: 0, entities: 0 } } };
    this.camera = { position: { toArray: () => [this.pose.cx, 0, this.pose.cz] } };
    this.target = { toArray: () => [this.pose.cx, 0, this.pose.cz] };
    this.root = { children: this.bays };
    this.orbit = {};
    this.cam = { x: this.pose.cx, y: this.pose.cz, zoom: 1 };
    this.work = { ticks: 0, renders: 0, syncs: 0 };
    this._bindCamera();
    this.resize();
  }

  _syncCompatibility() {
    this.cam.x = this.pose.cx;
    this.cam.y = this.pose.cz;
    this.cam.zoom = this.pose.zoom;
    this.orbit = { cx: this.pose.cx, cz: this.pose.cz, zoom: this.pose.zoom };
  }

  _visible() {
    return !this.canvas.hidden && this.canvas.getClientRects().length > 0 &&
      this.canvas.clientWidth > 0 && this.canvas.clientHeight > 0;
  }

  resize() {
    if (!this._visible()) return;
    const rect = this.canvas.getBoundingClientRect();
    const portrait = window.matchMedia("(max-width: 820px)").matches;
    const baseDpr = Math.min(window.devicePixelRatio || 1, 2);
    const dpr = Math.max(0.5, baseDpr * this.dprScale);
    const width = Math.max(1, Math.round(rect.width));
    const height = Math.max(1, Math.round(rect.height));
    const backingW = Math.max(1, Math.round(width * dpr));
    const backingH = Math.max(1, Math.round(height * dpr));
    if (this.canvas.width !== backingW || this.canvas.height !== backingH) {
      this.canvas.width = backingW;
      this.canvas.height = backingH;
      this.art = null;
    }
    if (this.portrait !== portrait) this.art = null;
    this.portrait = portrait;
    this.dpr = dpr;
    this.width = width;
    this.height = height;
    this.view = { width, height, portrait, fixedBuffer: false };
    this.offX = 0;
    this.offY = 0;
    this.ctx.imageSmoothingEnabled = true;
    this.ctx.imageSmoothingQuality = this.quality === "high" ? "high" : "medium";
    this.projection = createProjection(width, height, portrait, this.pose);
    this.scale = this.projection.scale * dpr;
    this.dirty = true;
  }

  setQuality(quality) {
    if (this.quality === quality) return;
    this.quality = quality;
    this.art = null;
    this.dirty = true;
    this.resize();
  }

  setDprScale(value) {
    const next = clamp(value, 0.5, 1);
    if (Math.abs(next - this.dprScale) < 0.01) return;
    this.dprScale = next;
    this.resize();
  }

  setReducedMotion(reduced) {
    this.reducedMotion = !!reduced;
    if (this.reducedMotion && this.metaFrame) this.sync(this.metaFrame, { jump: true });
    this.dirty = true;
  }

  setHour(hour) {
    this.hour = hour;
  }

  getCamera() {
    return { cx: this.pose.cx, cz: this.pose.cz, zoom: this.pose.zoom };
  }

  setCamera(pose) {
    if (!pose) return;
    this.pose = {
      cx: clamp(Number(pose.cx) || DEFAULT_POSE.cx, -12, 62),
      cz: clamp(Number(pose.cz) || DEFAULT_POSE.cz, -12, 38),
      zoom: clamp(Number(pose.zoom) || 1, 1, 4),
    };
    this._syncCompatibility();
    if (this.width && this.height) this.projection = createProjection(this.width, this.height, this.portrait, this.pose);
    this.dirty = true;
  }

  _cameraChanged() {
    this._syncCompatibility();
    this.dirty = true;
    this.onCameraChange?.(this.getCamera());
  }

  resetView() {
    this.setCamera(DEFAULT_POSE);
    this._cameraChanged();
  }

  zoomBy(factor) {
    this.setCamera({ ...this.pose, zoom: this.pose.zoom * factor });
    this._cameraChanged();
  }

  _bindCamera() {
    const canvas = this.canvas;
    const pointers = new Map();
    let drag = null;
    let pinch = null;
    let moved = false;
    canvas.style.cursor = "grab";
    canvas.style.touchAction = "none";

    canvas.addEventListener("wheel", (event) => {
      event.preventDefault();
      this.zoomBy(Math.exp(-event.deltaY * 0.0016));
    }, { passive: false });

    canvas.addEventListener("pointerdown", (event) => {
      canvas.setPointerCapture?.(event.pointerId);
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      drag = { x: event.clientX, y: event.clientY };
      moved = false;
      canvas.style.cursor = "grabbing";
      if (pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        pinch = { distance: Math.hypot(a.x - b.x, a.y - b.y), zoom: this.pose.zoom };
      }
    });

    canvas.addEventListener("pointermove", (event) => {
      if (!pointers.has(event.pointerId)) return;
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (pointers.size === 2 && pinch) {
        const [a, b] = [...pointers.values()];
        const distance = Math.hypot(a.x - b.x, a.y - b.y);
        if (pinch.distance > 8) this.setCamera({ ...this.pose, zoom: pinch.zoom * distance / pinch.distance });
        moved = true;
        this._cameraChanged();
        return;
      }
      if (!drag) return;
      const dx = event.clientX - drag.x;
      const dy = event.clientY - drag.y;
      if (Math.abs(dx) + Math.abs(dy) > 2) moved = true;
      if (!moved || !this.projection) return;
      const world = this.projection.unprojectDelta(dx, dy);
      this.setCamera({ ...this.pose, cx: this.pose.cx - world.cx, cz: this.pose.cz - world.cz });
      drag = { x: event.clientX, y: event.clientY };
      this._cameraChanged();
    });

    const end = (event) => {
      pointers.delete(event.pointerId);
      if (pointers.size < 2) pinch = null;
      if (!pointers.size) {
        canvas.style.cursor = "grab";
        if (!moved && event.type === "pointerup") this._hit(event);
        drag = null;
      }
    };
    canvas.addEventListener("pointerup", end);
    canvas.addEventListener("pointercancel", end);
    canvas.addEventListener("dblclick", () => this.resetView());
  }

  _hit(event) {
    if (!this.projection) return;
    const rect = this.canvas.getBoundingClientRect();
    const point = { x: event.clientX - rect.left, y: event.clientY - rect.top };
    const zones = zoneShapes(this.projection, this.bays);
    const zone = zones.findLast((candidate) => pointInZone(point, candidate));
    if (zone) this.select(zone.selection, true);
  }

  select(selection, notify = false) {
    this.selection = selection ? { ...selection } : null;
    this.presentation.selection = this.selection;
    this.art = null;
    this.dirty = true;
    if (notify) this.onSelect?.(this.selection, this);
  }

  setScene(meta, presentation = {}) {
    this.meta = meta;
    this.presentation = { ...presentation, selection: this.selection };
    this.bays = bayLayout(meta);
    this.root.children = this.bays;
    this.metaFrame = null;
    this._lastT = null;
    this.art = null;
    this.dirty = true;
    this.resize();
  }

  attachLabels(host) {
    this.labelHost = host || null;
    this.labelEls = null;
    if (!host) return;
    host.innerHTML = "";
    host.removeAttribute("aria-hidden");
    this.labelEls = [];
    for (let classId = 0; classId < 3; classId++) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "zone-label";
      button.dataset.zone = "queue";
      button.dataset.class = String(classId);
      button.style.setProperty("--c", CSS_COLOR[classId]);
      button.addEventListener("click", () => this.select({ type: "queue", classId }, true));
      host.appendChild(button);
      this.labelEls.push(button);
    }
    const buffer = document.createElement("button");
    buffer.type = "button";
    buffer.className = "zone-label buffer";
    buffer.dataset.zone = "buffer";
    buffer.addEventListener("click", () => this.select({ type: "buffer" }, true));
    host.appendChild(buffer);
    this.labelEls.push(buffer);
  }

  _queuePosition(classId, slot) {
    const layer = Math.floor(slot / 48);
    const index = slot % 48;
    const col = index % 12;
    const row = Math.floor(index / 12);
    const lane = [4, 12, 20][classId];
    return [
      13.4 + col * 0.8 + (row % 2 ? 0.36 : 0) + layer * 0.36,
      lane + [-1.65, -0.55, 0.55, 1.65][row] - layer * 0.45,
    ];
  }

  sync(frame, options = {}) {
    if (!frame || !this._visible()) return;
    if (this.metaFrame === frame && !options.jump) return;
    this.metaFrame = frame;
    this.work.syncs++;
    const jump = options.jump || this.reducedMotion || this._lastT == null || Math.abs(frame.t - this._lastT) > 0.75;
    this._lastT = frame.t;
    const seenTaxis = new Set();
    const seenPeople = new Set();

    for (const row of frame.tx) {
      const [id, classId, taxiState, slot, group, bay] = row;
      seenTaxis.add(id);
      const [x, z] = taxiState === 2 ? bayPosition(this.meta, group, bay)
        : taxiState === 1 ? standPos(classId, slot)
          : bufferPos(classId, slot);
      let entity = this.taxis.get(id);
      if (!entity) {
        entity = { id, x: -7, z: 28, tx: x, tz: z, cls: classId, seed: id, speed: 7 };
        this.taxis.set(id, entity);
      }
      entity.tx = x;
      entity.tz = z;
      entity.cls = classId;
      entity.exiting = false;
    }

    for (const [id, classId, slot] of frame.px) {
      seenPeople.add(id);
      const [x, z] = this._queuePosition(classId, slot);
      let entity = this.people.get(id);
      if (!entity) {
        const [doorX, doorZ] = doorPos(classId);
        entity = {
          id, x: doorX, z: doorZ, tx: x, tz: z, cls: classId, seed: id,
          speed: 1.6 + ((id * 37) % 17) / 24,
        };
        this.people.set(id, entity);
      }
      entity.tx = x + (((id * 37) % 17) / 17 - 0.5) * 0.12;
      entity.tz = z + (((id * 53) % 19) / 19 - 0.5) * 0.12;
      entity.cls = classId;
      entity.leaving = false;
    }

    for (const [id, entity] of this.people) {
      if (seenPeople.has(id)) continue;
      if (this.reducedMotion) {
        this.people.delete(id);
        continue;
      }
      entity.leaving = true;
      entity.tx = 39;
      entity.tz = [4, 12, 20][entity.cls] || 4;
    }
    for (const [id, entity] of this.taxis) {
      if (seenTaxis.has(id)) continue;
      if (this.reducedMotion) {
        this.taxis.delete(id);
        continue;
      }
      entity.exiting = true;
      entity.tx = EXIT_X + 7;
    }

    if (jump) {
      for (const [id, entity] of this.taxis) {
        if (entity.exiting) { this.taxis.delete(id); continue; }
        entity.x = entity.tx; entity.z = entity.tz;
      }
      for (const [id, entity] of this.people) {
        if (entity.leaving) { this.people.delete(id); continue; }
        entity.x = entity.tx; entity.z = entity.tz;
      }
    }
    this.dirty = true;
  }

  tick(dt, hour) {
    if (!this._visible()) return;
    this.work.ticks++;
    if (hour != null) this.setHour(hour);
    const step = this.reducedMotion ? 1 : Math.min(Math.max(dt, 0), 0.1);
    let moving = false;
    for (const [id, entity] of this.taxis) {
      const dx = entity.tx - entity.x;
      const dz = entity.tz - entity.z;
      const distance = Math.hypot(dx, dz);
      if (distance > 0.015) {
        const amount = this.reducedMotion ? distance : Math.min(distance, (entity.exiting ? 10 : entity.speed) * step);
        entity.x += (dx / distance) * amount;
        entity.z += (dz / distance) * amount;
        moving = true;
      } else if (entity.exiting) {
        this.taxis.delete(id);
        moving = true;
      }
    }
    for (const [id, entity] of this.people) {
      const dx = entity.tx - entity.x;
      const dz = entity.tz - entity.z;
      const distance = Math.hypot(dx, dz);
      if (distance > 0.015) {
        const amount = this.reducedMotion ? distance : Math.min(distance, entity.speed * step * (entity.leaving ? 1.6 : 1));
        entity.x += (dx / distance) * amount;
        entity.z += (dz / distance) * amount;
        moving = true;
      } else if (entity.leaving) {
        this.people.delete(id);
        moving = true;
      }
    }
    if (moving) this.dirty = true;
  }

  project(x, y = 0, z) {
    if (!this.projection) return { x: 0, y: 0, z: 0 };
    const point = this.projection.project(x, y, z);
    const canvasRect = this.canvas.getBoundingClientRect();
    const hostRect = this.canvas.parentElement?.getBoundingClientRect() || { left: 0, top: 0 };
    return { x: canvasRect.left - hostRect.left + point.x, y: canvasRect.top - hostRect.top + point.y, z: 0 };
  }

  _updateLabels() {
    if (!this.labelEls || !this.metaFrame || !this.projection) return;
    const frame = this.metaFrame;
    const parentWidth = this.canvas.parentElement?.clientWidth || this.width;
    const parentHeight = this.canvas.parentElement?.clientHeight || this.height;
    for (let classId = 0; classId < 3; classId++) {
      const element = this.labelEls[classId];
      const [x, z] = this._queuePosition(classId, Math.min(6, Math.max(0, frame.q[classId] - 1)));
      const point = this.project(x, 1.1, z);
      const count = frame.q[classId];
      const laneLabel = this.portrait ? ["Urban", "NT", "Fleet"][classId] : `${["urban", "NT", "pre-booked"][classId]} waiting`;
      element.innerHTML = `<b>${count}</b><span>${laneLabel}</span>`;
      element.setAttribute("aria-label", `${count} ${["urban", "New Territories", "pre-booked"][classId]} passengers waiting. Inspect queue.`);
      element.style.transform = `translate(${point.x}px, ${point.y}px) translate(-50%, -100%)`;
      element.classList.toggle("hidden", point.x < 25 || point.x > parentWidth - 25 || point.y < 30 || point.y > parentHeight);
    }
    const buffer = this.labelEls[3];
    const [x, z] = bufferPos(0, 5);
    const point = this.project(x, 1.1, z);
    const count = frame.tx.filter((row) => row[2] === 0 || row[2] === 1).length;
    buffer.innerHTML = `<b>${count}</b><span>${this.portrait ? "Taxis" : "taxis waiting"}</span>`;
    buffer.setAttribute("aria-label", `${count} taxis waiting. Inspect buffer.`);
    buffer.style.transform = `translate(${point.x}px, ${point.y}px) translate(-50%, -100%)`;
    buffer.classList.toggle("hidden", point.x < 25 || point.x > parentWidth - 25 || point.y < 30 || point.y > parentHeight);
  }

  _staticKey() {
    return [
      this.width, this.height, this.dpr, this.portrait, this.quality, Math.round(this.pose.zoom * 20),
      JSON.stringify(this.meta?.stands || {}), (this.meta?.groups || []).join(","),
      !!this.presentation.digitalTicket, !!this.presentation.returnPriority,
      this.selection?.type || "", this.selection?.group ?? "",
    ].join("|");
  }

  render() {
    if (!this._visible()) return false;
    if (!this.dirty) return false;
    if (!this.meta || !this.width || !this.height) return false;
    this.projection = createProjection(this.width, this.height, this.portrait, this.pose);
    const key = this._staticKey();
    if (!this.art || this.art.key !== key) {
      this.art = createStaticArt({
        width: this.width, height: this.height, dpr: this.dpr, portrait: this.portrait,
        meta: this.meta, presentation: this.presentation, bays: this.bays,
        quality: this.quality, zoom: this.pose.zoom,
      });
      this.buf = this.art.canvas;
    }
    const ctx = this.ctx;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.fillStyle = "#e3e9e4";
    ctx.fillRect(0, 0, this.width, this.height);
    paintStatic(ctx, this.art, this.projection, this.dpr);
    const stats = paintEntities(ctx, this, this.projection);
    this.renderer.info.render = {
      calls: 2 + stats.entities,
      triangles: 0,
      paths: stats.paths,
      entities: stats.entities,
    };
    this._updateLabels();
    this.work.renders++;
    this.dirty = false;
    return true;
  }
}
