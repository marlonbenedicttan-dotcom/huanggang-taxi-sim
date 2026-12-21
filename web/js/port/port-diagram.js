import { CLS, CSS_COLOR, LANES } from "../layout.js";

const WORLD = { x0: -6, x1: 54, z0: -9, z1: 32 };
const TAXI_COLORS = ["#111111", "#111111", "#111111", "#111111"];
const LANE_NAMES = ["URBAN", "NEW TERRITORIES", "PRE-BOOKED"];

function rounded(ctx, x, y, width, height, radius) {
  const r = Math.min(Math.abs(width) / 2, Math.abs(height) / 2, radius);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + width - r, y);
  ctx.quadraticCurveTo(x + width, y, x + width, y + r);
  ctx.lineTo(x + width, y + height - r);
  ctx.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
  ctx.lineTo(x + r, y + height);
  ctx.quadraticCurveTo(x, y + height, x, y + height - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

export class PortDiagram {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d", { alpha: false });
    this.ctx.imageSmoothingEnabled = true;
    this.zones = [];
  }

  resize(width, height, dpr, portrait, pose) {
    this.width = width;
    this.height = height;
    this.dpr = dpr;
    this.portrait = portrait;
    this.canvas.width = Math.max(1, Math.round(width * dpr));
    this.canvas.height = Math.max(1, Math.round(height * dpr));
    this.ctx.imageSmoothingEnabled = true;
    this.updateCamera(pose);
  }

  updateCamera(pose) {
    this.pose = { ...pose };
    const raw = (x, z) => this.portrait ? { x: z, y: -x } : { x, y: z };
    const corners = [
      raw(WORLD.x0, WORLD.z0), raw(WORLD.x1, WORLD.z0),
      raw(WORLD.x0, WORLD.z1), raw(WORLD.x1, WORLD.z1),
    ];
    const xs = corners.map((point) => point.x);
    const ys = corners.map((point) => point.y);
    const spanX = Math.max(...xs) - Math.min(...xs);
    const spanY = Math.max(...ys) - Math.min(...ys);
    const availableW = Math.max(1, this.width - 48);
    const availableH = Math.max(1, this.height - 118);
    this.baseScale = Math.min(availableW / spanX, availableH / spanY);
    this.center = { x: this.width / 2, y: this.height / 2 + 22 };
    this.anchor = raw(pose.cx, pose.cz);
    this.raw = raw;
  }

  project(x, z) {
    const point = this.raw(x, z);
    const scale = this.baseScale * this.pose.zoom;
    return {
      x: this.center.x + (point.x - this.anchor.x) * scale,
      y: this.center.y + (point.y - this.anchor.y) * scale,
    };
  }

  rect(x0, z0, x1, z1) {
    const a = this.project(x0, z0);
    const b = this.project(x1, z1);
    return {
      x: Math.min(a.x, b.x), y: Math.min(a.y, b.y),
      w: Math.abs(b.x - a.x), h: Math.abs(b.y - a.y),
    };
  }

  box(x0, z0, x1, z1, fill, stroke = null, radius = 0, lineWidth = 1) {
    const rect = this.rect(x0, z0, x1, z1);
    const ctx = this.ctx;
    rounded(ctx, rect.x, rect.y, rect.w, rect.h, radius);
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lineWidth; ctx.stroke(); }
  }

  text(text, x, z, { size = 11, color = "#536267", align = "center", weight = 650 } = {}) {
    const point = this.project(x, z);
    const ctx = this.ctx;
    ctx.font = `${weight} ${size}px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
    ctx.textAlign = align;
    ctx.textBaseline = "middle";
    ctx.fillStyle = color;
    ctx.fillText(text, point.x, point.y);
  }

  line(x0, z0, x1, z1, color, width = 1, dash = []) {
    const a = this.project(x0, z0);
    const b = this.project(x1, z1);
    const ctx = this.ctx;
    ctx.beginPath();
    ctx.setLineDash(dash);
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke();
    ctx.setLineDash([]);
  }

  drawTerminal() {
    this.box(-4, -8, 52, -3.2, "#ffffff", "#dedede", 9, 1);
    for (let x = -2; x < 50; x += 4.2) {
      this.box(x, -6.9, x + 3.3, -4.1, "#e3e6e5", "#eceeee", 2, 0.7);
    }
    if (!this.portrait) {
      this.text("HUANGGANG PORT", 7, -7.65, { size: 13, color: "#000000", weight: 800 });
      this.text("TAXI HALL", 7, -3.55, { size: 8, color: "#6b6b6b", weight: 700 });
    }
    for (const x of [14, 17.5, 21]) this.box(x - 0.85, -4.3, x + 0.85, -3.15, "#000000", null, 2);
  }

  drawLane(classId) {
    const z = LANES[CLS[classId]];
    this.box(-5, z - 1.68, 53, z + 1.68, "#e5e5e5", null, 5);
    this.box(-5, z - 1.73, 53, z - 1.55, CSS_COLOR[classId], null, 1);
    for (let x = -3; x < 52; x += 4.8) this.box(x, z - 0.035, x + 2.1, z + 0.035, "rgba(0,0,0,.16)");
    if (!this.portrait) this.text(LANE_NAMES[classId], 12.8, z - 2.22, { size: 10, color: "#555555", align: "left", weight: 760 });
    this.box(12.6, z - 1.5, 24.5, z + 1.5, "rgba(255,255,255,.97)", "#d8d8d8", 6, 1);
    for (const side of [-1.35, 1.35]) {
      this.line(12.9, z + side, 24.1, z + side, "#d4d4d4", 1);
      for (let x = 13.1; x <= 24; x += 1.5) this.box(x - 0.035, z + side - 0.13, x + 0.035, z + side + 0.13, "#c5c5c5");
    }
  }

  drawBays(bays) {
    for (const bay of bays) {
      const selected = bay.group === 3;
      this.box(bay.x - 0.78, bay.z - 0.82, bay.x + 0.78, bay.z + 0.82,
        "#ffffff", selected ? "#000000" : "#d0d0d0", 3, selected ? 2 : 1);
      this.text(String(bay.laneIndex + 1).padStart(2, "0"), bay.x, bay.z + 1.15,
        { size: 8, color: "#767676", weight: 700 });
    }
  }

  drawPolicies(presentation) {
    this.box(-1.6, -2.2, 1.2, -0.2, presentation.digitalTicket ? "#e5f5ec" : "#f5e9d8",
      presentation.digitalTicket ? "#0b7a45" : "#9a6a31", 5, 1.2);
    if (!this.portrait) this.text(presentation.digitalTicket ? "DIGITAL" : "TICKETS", -0.2, -1.2,
      { size: 8, color: presentation.digitalTicket ? "#0b7a45" : "#7a5427", weight: 780 });
    this.line(1.5, -0.8, 3.5, -0.8, presentation.digitalTicket ? "#0b7a45" : "#9a6a31", 2);
    this.line(5, 26.6, 13, 26.6, presentation.returnPriority ? "#0b7a45" : "#bdbdbd", 1.5, [5, 4]);
    if (!this.portrait) this.text(presentation.returnPriority ? "RETURN PRIORITY" : "RETURN VIA TICKET", 9, 27.5,
      { size: 8, color: presentation.returnPriority ? "#0b7a45" : "#6b6b6b", weight: 700 });
  }

  setModel(meta, presentation, bays) {
    const ctx = this.ctx;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.fillStyle = "#f3f3f3";
    ctx.fillRect(0, 0, this.width, this.height);
    this.box(-6, -9, 54, 32, "#f7f7f7", "#e2e2e2", 12, 1.5);
    this.drawTerminal();
    if (!this.portrait) this.text("●  PASSENGERS     ▰  TAXIS", 50, -7.65,
      { size: 8, color: "#6b6b6b", align: "right", weight: 650 });
    this.box(0.7, -2.1, 13, 22.2, "rgba(255,255,255,.72)", "#d8d8d8", 8, 1);
    for (let classId = 0; classId < 3; classId++) this.drawLane(classId);
    if (!this.portrait) this.text("TAXI BUFFER", 1.4, -2.65, { size: 9, color: "#6b6b6b", align: "left", weight: 760 });
    for (let x = 2.5; x < 14; x += 1.65) this.line(x, 1.4, x, 19.8, "#d6d6d6", 0.8);
    this.drawBays(bays);
    this.drawPolicies(presentation);
    if (!this.portrait) this.text("ARRIVALS  →  BUFFER  →  BOARDING  →  EXIT", 1, 30.4,
      { size: 9, color: "#6b6b6b", align: "left", weight: 650 });
    this.zones = [];
    for (let classId = 0; classId < 3; classId++) {
      const z = LANES[CLS[classId]];
      this.zones.push({ selection: { type: "queue", classId }, x0: 12.4, z0: z - 1.75, x1: 24.6, z1: z + 1.75 });
      if (presentation.selection?.type === "queue" && presentation.selection.classId === classId) {
        this.box(12.4, z - 1.75, 24.6, z + 1.75, null, "#000000", 7, 2);
      }
    }
    this.zones.push({ selection: { type: "buffer" }, x0: 0.5, z0: -2.2, x1: 13.2, z1: 22.4 });
    for (const group of new Set(bays.map((bay) => bay.group))) {
      const groupBays = bays.filter((bay) => bay.group === group);
      const minX = Math.min(...groupBays.map((bay) => bay.x));
      const maxX = Math.max(...groupBays.map((bay) => bay.x));
      const minZ = Math.min(...groupBays.map((bay) => bay.z));
      const maxZ = Math.max(...groupBays.map((bay) => bay.z));
      this.zones.push({ selection: { type: "stand", group }, x0: minX - 0.9, z0: minZ - 1.1, x1: maxX + 0.9, z1: maxZ + 1.1 });
    }
  }

  drawTaxi(entity) {
    const ctx = this.ctx;
    const point = this.project(entity.x, entity.z);
    const width = Math.max(10, this.baseScale * 1.45);
    const height = width * 0.52;
    ctx.save();
    ctx.globalAlpha = entity.alpha ?? 1;
    ctx.translate(point.x, point.y);
    if (this.portrait) ctx.rotate(-Math.PI / 2);
    rounded(ctx, -width / 2, -height / 2, width, height, height * 0.32);
    ctx.fillStyle = TAXI_COLORS[entity.cls] || TAXI_COLORS[0];
    ctx.fill();
    rounded(ctx, -width * 0.20, -height * 0.34, width * 0.40, height * 0.68, height * 0.16);
    ctx.fillStyle = "#60727a";
    ctx.fill();
    ctx.fillStyle = CSS_COLOR[entity.cls] || CSS_COLOR[0];
    rounded(ctx, -width * 0.10, -height * 0.70, width * 0.22, height * 0.20, 1.5);
    ctx.fill();
    if (entity.cls === 3) {
      ctx.fillStyle = "#f5a623";
      ctx.fillRect(-width * 0.22, -height * 0.52, width * 0.44, height * 0.10);
    }
    ctx.fillStyle = "#ffd166";
    ctx.fillRect(width * 0.40, -height * 0.27, width * 0.08, height * 0.18);
    ctx.fillRect(width * 0.40, height * 0.09, width * 0.08, height * 0.18);
    ctx.restore();
  }

  drawPerson(entity) {
    const point = this.project(entity.x, entity.z);
    const ctx = this.ctx;
    const coats = ["#526c77", "#8a6859", "#5c785f", "#88785e", "#6c637e", CSS_COLOR[entity.cls]];
    ctx.save();
    ctx.globalAlpha = entity.alpha ?? 1;
    ctx.fillStyle = "rgba(0,0,0,.14)";
    ctx.beginPath();
    ctx.ellipse(point.x + 0.7, point.y + 1.6, 2.5, 1.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = coats[entity.seed % coats.length];
    ctx.beginPath();
    ctx.arc(point.x, point.y, 2.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = ["#b98261", "#d5a37e", "#edc39f"][entity.seed % 3];
    ctx.beginPath();
    ctx.arc(point.x, point.y - 2.3, 1.25, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  render(scene) {
    this.setModel(scene.meta, scene.presentation, scene.bays);
    for (const entity of scene.people.values()) this.drawPerson(entity);
    for (const entity of scene.taxis.values()) this.drawTaxi(entity);
  }

  screenToGround(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    const scale = this.baseScale * this.pose.zoom;
    const rawX = this.anchor.x + (x - this.center.x) / scale;
    const rawY = this.anchor.y + (y - this.center.y) / scale;
    return this.portrait ? { x: -rawY, z: rawX } : { x: rawX, z: rawY };
  }

  pick(clientX, clientY) {
    const point = this.screenToGround(clientX, clientY);
    const zone = this.zones.findLast((candidate) =>
      point.x >= candidate.x0 && point.x <= candidate.x1 && point.z >= candidate.z0 && point.z <= candidate.z1);
    return zone?.selection || null;
  }
}
