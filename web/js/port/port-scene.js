import { CSS_COLOR, EXIT_X, bufferPos, doorPos, laneY, standPos } from "../layout.js";
import { DEFAULT_POSE, bayLayout, bayPosition } from "./port-plan.js";
import { PortDiagram } from "./port-diagram.js";

const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
const finiteOr = (value, fallback) => Number.isFinite(Number(value)) ? Number(value) : fallback;

export class PortScene {
  constructor(canvas, options = {}) {
    this.canvas = canvas;
    this.diagram = new PortDiagram(canvas);
    this.ctx = this.diagram.ctx;
    this.renderer = { info: { render: { calls: 0, triangles: 0, paths: 0, entities: 0 } } };
    this.camera = { position: { toArray: () => [this.pose.cx, 0, this.pose.cz] } };
    this.target = { toArray: () => [this.pose.cx, 0, this.pose.cz] };
    this.root = { children: this.bays };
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
    this.dirty = true;
    this.buf = canvas;
    this.view = null;
    this.scale = 1;
    this.offX = 0;
    this.offY = 0;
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
    const narrowSplit = this.canvas.closest("#stage")?.classList.contains("split") && rect.width / rect.height < 1.45;
    const portrait = window.matchMedia("(max-width: 820px)").matches || narrowSplit;
    const baseDpr = Math.min(window.devicePixelRatio || 1, 2);
    const dpr = Math.max(0.5, baseDpr * this.dprScale);
    const width = Math.max(1, Math.round(rect.width));
    const height = Math.max(1, Math.round(rect.height));
    this.portrait = portrait;
    this.dpr = dpr;
    this.width = width;
    this.height = height;
    this.view = { width, height, portrait, fixedBuffer: false };
    this.offX = 0;
    this.offY = 0;
    this.diagram.resize(width, height, dpr, portrait, this.pose);
    this.scale = dpr * this.pose.zoom;
    this.dirty = true;
  }

  setQuality(quality) {
    if (this.quality === quality) return;
    this.quality = quality;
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
      cx: clamp(finiteOr(pose.cx, DEFAULT_POSE.cx), -12, 62),
      cz: clamp(finiteOr(pose.cz, DEFAULT_POSE.cz), -12, 38),
      zoom: clamp(finiteOr(pose.zoom, 1), 1, 4),
    };
    this._syncCompatibility();
    if (this.width && this.height) this.diagram.updateCamera(this.pose);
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
      if (!moved) return;
      const before = this.diagram.screenToGround(drag.x, drag.y);
      const now = this.diagram.screenToGround(event.clientX, event.clientY);
      this.setCamera({ ...this.pose, cx: this.pose.cx + before.x - now.x, cz: this.pose.cz + before.z - now.z });
      drag = { x: event.clientX, y: event.clientY };
      this._cameraChanged();
    });

    const end = (event) => {
      pointers.delete(event.pointerId);
      if (pointers.size < 2) pinch = null;
      if (!pointers.size) {
        canvas.style.cursor = "grab";
        if (!moved && event.type === "pointerup") {
          const selection = this.diagram.pick(event.clientX, event.clientY);
          if (selection) this.select(selection, true);
        }
        drag = null;
      }
    };
    canvas.addEventListener("pointerup", end);
    canvas.addEventListener("pointercancel", end);
    canvas.addEventListener("dblclick", () => this.resetView());
  }

  select(selection, notify = false) {
    this.selection = selection ? { ...selection } : null;
    this.presentation.selection = this.selection;
    this.dirty = true;
    if (notify) this.onSelect?.(this.selection, this);
  }

  setScene(meta, presentation = {}) {
    this.meta = meta;
    this.presentation = { ...presentation, selection: this.selection };
    this.bays = bayLayout(meta);
    this.taxis.clear();
    this.people.clear();
    this.metaFrame = null;
    this._lastT = null;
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
    const lane = laneY(classId);
    return [
      13.4 + col * 0.8 + (row % 2 ? 0.36 : 0) + layer * 0.36,
      lane + [-1.15, -0.38, 0.38, 1.15][row] - layer * 0.35,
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
        : taxiState === 1 ? standPos(classId, slot) : bufferPos(classId, slot);
      let entity = this.taxis.get(id);
      if (!entity) {
        entity = { id, x, z, tx: x, tz: z, cls: classId, seed: id, alpha: jump ? 1 : 0 };
        this.taxis.set(id, entity);
      }
      Object.assign(entity, { x, z, tx: x, tz: z, cls: classId, exiting: false });
      if (jump) entity.alpha = 1;
    }

    for (const [id, classId, slot] of frame.px) {
      seenPeople.add(id);
      const [baseX, baseZ] = this._queuePosition(classId, slot);
      const x = baseX + (((id * 37) % 17) / 17 - 0.5) * 0.12;
      const z = baseZ + (((id * 53) % 19) / 19 - 0.5) * 0.12;
      let entity = this.people.get(id);
      if (!entity) {
        entity = { id, x, z, tx: x, tz: z, cls: classId, seed: id, alpha: jump ? 1 : 0 };
        this.people.set(id, entity);
      }
      Object.assign(entity, { x, z, tx: x, tz: z, cls: classId, leaving: false });
      if (jump) entity.alpha = 1;
    }

    for (const [id, entity] of this.people) {
      if (seenPeople.has(id)) continue;
      if (this.reducedMotion || jump) {
        this.people.delete(id);
        continue;
      }
      entity.leaving = true;
    }
    for (const [id, entity] of this.taxis) {
      if (seenTaxis.has(id)) continue;
      if (this.reducedMotion || jump) {
        this.taxis.delete(id);
        continue;
      }
      entity.exiting = true;
      entity.tx = EXIT_X + 7;
    }
    this.dirty = true;
  }

  tick(dt) {
    if (!this._visible()) return;
    this.work.ticks++;
    const step = Math.min(Math.max(dt, 0), 0.1) * 5;
    let changing = false;
    for (const [id, entity] of this.taxis) {
      if (entity.exiting) {
        entity.alpha = Math.max(0, entity.alpha - step);
        if (entity.alpha === 0) this.taxis.delete(id);
        changing = true;
      } else if (entity.alpha < 1) {
        entity.alpha = Math.min(1, entity.alpha + step);
        changing = true;
      }
    }
    for (const [id, entity] of this.people) {
      if (entity.leaving) {
        entity.alpha = Math.max(0, entity.alpha - step);
        if (entity.alpha === 0) this.people.delete(id);
        changing = true;
      } else if (entity.alpha < 1) {
        entity.alpha = Math.min(1, entity.alpha + step);
        changing = true;
      }
    }
    if (changing) this.dirty = true;
  }

  project(x, y = 0, z) {
    const point = this.diagram.project(x, z);
    const canvasRect = this.canvas.getBoundingClientRect();
    const hostRect = this.canvas.parentElement?.getBoundingClientRect() || { left: 0, top: 0 };
    return { x: canvasRect.left - hostRect.left + point.x, y: canvasRect.top - hostRect.top + point.y, z: 0 };
  }

  _updateLabels() {
    if (!this.labelEls || !this.metaFrame) return;
    const frame = this.metaFrame;
    const parentWidth = this.canvas.parentElement?.clientWidth || this.width;
    const parentHeight = this.canvas.parentElement?.clientHeight || this.height;
    for (let classId = 0; classId < 3; classId++) {
      const element = this.labelEls[classId];
      const [x, z] = this._queuePosition(classId, Math.min(6, Math.max(0, frame.q[classId] - 1)));
      const point = this.project(x, 0, z - 1.8);
      point.x = clamp(point.x, 55, parentWidth - 55);
      point.y = clamp(point.y, 58, parentHeight - 20);
      const count = frame.q[classId];
      const laneLabel = this.portrait ? ["Urban", "NT", "Fleet"][classId] : `${["urban", "NT", "pre-booked"][classId]} waiting`;
      element.innerHTML = `<b>${count}</b><span>${laneLabel}</span>`;
      element.setAttribute("aria-label", `${count} ${["urban", "New Territories", "pre-booked"][classId]} passengers waiting. Inspect queue.`);
      element.style.transform = `translate(${point.x}px, ${point.y}px) translate(-50%, -100%)`;
      element.classList.remove("hidden");
    }
    const buffer = this.labelEls[3];
    const [x, z] = bufferPos(0, 5);
    const point = this.project(x, 0, z);
    point.x = clamp(point.x, 55, parentWidth - 55);
    point.y = clamp(point.y, 58, parentHeight - 20);
    const count = frame.tx.filter((row) => row[2] === 0 || row[2] === 1).length;
    buffer.innerHTML = `<b>${count}</b><span>${this.portrait ? "Taxis" : "taxis waiting"}</span>`;
    buffer.setAttribute("aria-label", `${count} taxis waiting. Inspect buffer.`);
    buffer.style.transform = `translate(${point.x}px, ${point.y}px) translate(-50%, -100%)`;
    buffer.classList.remove("hidden");
  }

  render() {
    if (!this._visible() || !this.dirty || !this.meta || !this.width || !this.height) return false;
    this.diagram.render(this);
    this.renderer.info.render = {
      calls: 12 + this.people.size + this.taxis.size,
      triangles: 0,
      paths: 12 + this.people.size + this.taxis.size,
      entities: this.people.size + this.taxis.size,
    };
    this._updateLabels();
    this.work.renders++;
    this.dirty = false;
    return true;
  }
}
