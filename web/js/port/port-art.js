import { CLS, CSS_COLOR, LANES } from "../layout.js";

export const DEFAULT_POSE = Object.freeze({ cx: 24, cz: 11, zoom: 1 });
const WORLD = { x0: -6, x1: 54, z0: -9, z1: 32 };
const CLASS_NAMES = ["URBAN", "NEW TERRITORIES", "PRE-BOOKED"];
const ROOF_MARKS = ["U", "N", "P", "F"];
const TAXI_COLORS = ["#d95845", "#219874", "#3978c5", "#d95845"];

function rawPoint(x, y, z, portrait) {
  if (portrait) {
    return {
      x: (z - 11) * 0.72 - (x - 24) * 0.10,
      y: -(x - 24) * 1.0 + (z - 11) * 0.18 - y * 0.95,
    };
  }
  return {
    x: (x - 24) + (z - 11) * 0.24,
    y: (x - 24) * 0.22 + (z - 11) * 0.74 - y,
  };
}

export function createProjection(width, height, portrait, pose = DEFAULT_POSE, safe = {}) {
  const insets = portrait
    ? { top: 64, right: 16, bottom: 18, left: 16, ...safe }
    : { top: 68, right: 24, bottom: 32, left: 24, ...safe };
  const points = [];
  for (const x of [WORLD.x0, WORLD.x1]) {
    for (const z of [WORLD.z0, WORLD.z1]) {
      points.push(rawPoint(x, 0, z, portrait));
      points.push(rawPoint(x, 5.5, z, portrait));
    }
  }
  const minX = Math.min(...points.map((point) => point.x));
  const maxX = Math.max(...points.map((point) => point.x));
  const minY = Math.min(...points.map((point) => point.y));
  const maxY = Math.max(...points.map((point) => point.y));
  const availableW = Math.max(1, width - insets.left - insets.right);
  const availableH = Math.max(1, height - insets.top - insets.bottom);
  const baseScale = Math.max(2, Math.min(availableW / (maxX - minX), availableH / (maxY - minY)));
  const scale = baseScale * pose.zoom;
  const center = {
    x: insets.left + availableW / 2,
    y: insets.top + availableH / 2,
  };
  const anchor = rawPoint(pose.cx, 0, pose.cz, portrait);
  const project = (x, y = 0, z) => {
    const raw = rawPoint(x, y, z, portrait);
    return {
      x: center.x + (raw.x - anchor.x) * scale,
      y: center.y + (raw.y - anchor.y) * scale,
    };
  };
  const origin = project(0, 0, 0);
  const along = project(1, 0, 0);
  return {
    width, height, portrait, pose: { ...pose }, baseScale, scale, center, anchor, insets,
    project,
    travelAngle: Math.atan2(along.y - origin.y, along.x - origin.x),
    screenDeltaForCamera(defaultProjection) {
      const defaultAnchor = defaultProjection.anchor;
      return {
        x: (defaultAnchor.x - anchor.x) * baseScale * pose.zoom,
        y: (defaultAnchor.y - anchor.y) * baseScale * pose.zoom,
      };
    },
    unprojectDelta(dx, dy) {
      const rx = dx / scale;
      const ry = dy / scale;
      const a = portrait ? -0.10 : 1;
      const b = portrait ? 0.72 : 0.24;
      const c = portrait ? -1.0 : 0.22;
      const d = portrait ? 0.18 : 0.74;
      const determinant = a * d - b * c;
      return {
        cx: (rx * d - b * ry) / determinant,
        cz: (a * ry - rx * c) / determinant,
      };
    },
  };
}

function pathPolygon(ctx, points) {
  if (!points.length) return;
  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);
  for (let i = 1; i < points.length; i++) ctx.lineTo(points[i].x, points[i].y);
  ctx.closePath();
}

function polygon(ctx, points, fill, stroke = null, width = 1) {
  pathPolygon(ctx, points);
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = width; ctx.stroke(); }
}

function groundQuad(projection, x0, z0, x1, z1, y = 0) {
  return [
    projection.project(x0, y, z0), projection.project(x1, y, z0),
    projection.project(x1, y, z1), projection.project(x0, y, z1),
  ];
}

function roundedRect(ctx, x, y, width, height, radius) {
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

function line(ctx, points, color, width = 1) {
  if (!points.length) return;
  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);
  for (let i = 1; i < points.length; i++) ctx.lineTo(points[i].x, points[i].y);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.stroke();
}

function label(ctx, text, point, size = 11, color = "#26343a", align = "center", weight = 650) {
  ctx.font = `${weight} ${size}px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
  ctx.textAlign = align;
  ctx.textBaseline = "middle";
  ctx.fillStyle = color;
  ctx.fillText(text, point.x, point.y);
}

function drawPrism(ctx, projection, x0, z0, x1, z1, height, colors) {
  const top = groundQuad(projection, x0, z0, x1, z1, height);
  const front = [
    projection.project(x0, 0, z1), projection.project(x1, 0, z1),
    projection.project(x1, height, z1), projection.project(x0, height, z1),
  ];
  const side = [
    projection.project(x1, 0, z0), projection.project(x1, 0, z1),
    projection.project(x1, height, z1), projection.project(x1, height, z0),
  ];
  polygon(ctx, front, colors.front);
  polygon(ctx, side, colors.side);
  polygon(ctx, top, colors.top, "rgba(62,70,68,.12)");
}

function drawTerminal(ctx, projection) {
  drawPrism(ctx, projection, -4, -8, 51, -3.4, 4.8, {
    top: "#e8e1d4", front: "#d8d0c2", side: "#bcb8af",
  });
  const glass = ctx.createLinearGradient(0, 0, 0, 140);
  glass.addColorStop(0, "#a9c4c8");
  glass.addColorStop(1, "#637f87");
  for (let x = -2; x < 50; x += 4.25) {
    const panel = [
      projection.project(x + 0.35, 0.55, -3.32),
      projection.project(x + 3.55, 0.55, -3.32),
      projection.project(x + 3.55, 3.95, -3.32),
      projection.project(x + 0.35, 3.95, -3.32),
    ];
    polygon(ctx, panel, glass, "rgba(246,242,229,.65)", 0.7);
    line(ctx, [projection.project(x + 1.95, 0.6, -3.30), projection.project(x + 1.95, 3.9, -3.30)],
      "rgba(237,241,234,.55)", 0.7);
  }
  for (const x of [13.2, 17.4, 21.6]) {
    const door = [
      projection.project(x, 0, -3.25), projection.project(x + 2.4, 0, -3.25),
      projection.project(x + 2.4, 2.4, -3.25), projection.project(x, 2.4, -3.25),
    ];
    polygon(ctx, door, "#314d56", "#e5ded0", 1);
  }
  drawPrism(ctx, projection, -3.5, -3.3, 50.5, -0.8, 2.9, {
    top: "rgba(211,226,222,.94)", front: "rgba(125,151,151,.55)", side: "rgba(116,137,137,.48)",
  });
  for (let x = 0; x <= 48; x += 8) {
    line(ctx, [projection.project(x, 0, -1), projection.project(x, 2.85, -1)], "#778481", 1.2);
  }
  label(ctx, "HUANGGANG PORT", projection.project(7, 4.1, -3.1), 12, "#31434a", "center", 750);
  label(ctx, "TAXI HALL", projection.project(7, 3.35, -3.05), 8, "#52656a", "center", 700);
}

function drawLane(ctx, projection, classId) {
  const z = LANES[CLS[classId]];
  polygon(ctx, groundQuad(projection, -5, z - 2.35, 53, z + 2.35), "#41494b");
  line(ctx, [projection.project(-4, 0.02, z - 2.2), projection.project(52, 0.02, z - 2.2)],
    CSS_COLOR[classId], 2.2);
  line(ctx, [projection.project(-4, 0.02, z + 2.25), projection.project(52, 0.02, z + 2.25)],
    "rgba(243,237,218,.48)", 1);
  for (let x = -1; x < 50; x += 4.5) {
    line(ctx, [projection.project(x, 0.02, z), projection.project(x + 2.2, 0.02, z)],
      "rgba(234,231,213,.20)", 0.8);
  }
  const sign = projection.project(6.8, 0.06, z - 1.45);
  label(ctx, CLASS_NAMES[classId], sign, 8, "rgba(250,247,231,.82)", "center", 750);
  for (const x of [29.5, 31.5]) {
    const tip = projection.project(x + 0.65, 0.03, z);
    line(ctx, [projection.project(x, 0.03, z - 0.38), tip, projection.project(x, 0.03, z + 0.38)],
      "rgba(248,241,216,.45)", 1.2);
  }
}

function drawQueueRails(ctx, projection, classId) {
  const z = LANES[CLS[classId]];
  polygon(ctx, groundQuad(projection, 12.6, z - 2.1, 24.3, z + 2.1, 0.025), "rgba(238,230,207,.10)");
  for (const side of [-2.05, 2.05]) {
    const points = [];
    for (let x = 12.8; x <= 24; x += 1.4) {
      points.push(projection.project(x, 0.48, z + side));
      line(ctx, [projection.project(x, 0, z + side), projection.project(x, 0.55, z + side)],
        "rgba(209,213,202,.65)", 0.75);
    }
    line(ctx, points, "rgba(223,224,207,.72)", 0.9);
  }
}

export function bayLayout(meta) {
  const bays = [];
  for (const groupName of meta?.groups || []) {
    const group = CLS.indexOf(groupName);
    if (group < 0) continue;
    if (group === 3) {
      let index = 0;
      for (const classId of [0, 1]) {
        const count = meta.stands[CLS[classId]] || 0;
        for (let i = 0; i < count; i++) {
          bays.push({ group, classId, index: index++, laneIndex: i, x: 35.2 + i * 1.08, z: LANES[CLS[classId]] });
        }
      }
      continue;
    }
    const count = meta.stands[groupName] || 0;
    for (let i = 0; i < count; i++) {
      bays.push({ group, classId: group, index: i, laneIndex: i, x: 35.2 + i * 1.08, z: LANES[groupName] });
    }
  }
  return bays;
}

export function bayPosition(meta, group, index) {
  const bays = bayLayout(meta).filter((bay) => bay.group === group);
  const bay = bays[Math.max(0, Math.min(bays.length - 1, index))];
  return bay ? [bay.x, bay.z] : [35.2, LANES.urban];
}

function drawBays(ctx, projection, bays, selected) {
  for (const bay of bays) {
    const selectedBank = selected?.type === "stand" && selected.group === bay.group;
    polygon(ctx, groundQuad(projection, bay.x - 0.48, bay.z - 0.92, bay.x + 0.48, bay.z + 0.92, 0.035),
      selectedBank ? "rgba(241,185,77,.32)" : "rgba(248,241,218,.07)",
      selectedBank ? "#f2bd56" : "rgba(241,235,215,.52)", selectedBank ? 2 : 0.8);
    label(ctx, String(bay.laneIndex + 1).padStart(2, "0"), projection.project(bay.x, 0.08, bay.z + 1.25),
      7.5, "rgba(250,246,226,.82)", "center", 750);
  }
}

function drawTicketAndReturn(ctx, projection, presentation) {
  const digital = presentation.digitalTicket;
  drawPrism(ctx, projection, -1.8, -2.8, 1.0, -0.8, 2.0, {
    top: "#eee6d5", front: digital ? "#377f73" : "#9a6a4b", side: digital ? "#2b655e" : "#79513d",
  });
  label(ctx, digital ? "DIGITAL" : "TICKETS", projection.project(-0.4, 1.15, -0.72), 7.5, "#fff9e9", "center", 800);
  const barrier = projection.project(1.3, 0.7, 0.1);
  line(ctx, [barrier, projection.project(digital ? 3.7 : 3.3, digital ? 1.55 : 0.7, 0.1)],
    digital ? "#7fc4a2" : "#efb65a", 2.2);
  const returnPoint = projection.project(8, 0.15, 27.1);
  label(ctx, presentation.returnPriority ? "RETURN PRIORITY" : "RETURN VIA TICKET", returnPoint,
    8, presentation.returnPriority ? "#b8ead4" : "#d8d9cf", "center", 750);
  const arrow = [projection.project(5.5, 0.05, 28), projection.project(10.5, 0.05, 28)];
  line(ctx, arrow, presentation.returnPriority ? "#5fc49c" : "#9a9f99", 2);
  line(ctx, [projection.project(9.6, 0.05, 27.55), arrow[1], projection.project(9.6, 0.05, 28.45)],
    presentation.returnPriority ? "#5fc49c" : "#9a9f99", 2);
}

function drawStatic(ctx, projection, meta, presentation, bays) {
  const backdrop = ctx.createLinearGradient(0, 0, 0, projection.height);
  backdrop.addColorStop(0, "#dfe9e9");
  backdrop.addColorStop(0.48, "#edf0e9");
  backdrop.addColorStop(1, "#d7d8cb");
  ctx.fillStyle = backdrop;
  ctx.fillRect(0, 0, projection.width, projection.height);

  polygon(ctx, groundQuad(projection, WORLD.x0, WORLD.z0, WORLD.x1, WORLD.z1), "#d7cebd");
  for (let x = -4; x < 54; x += 4) {
    line(ctx, [projection.project(x, 0.01, -3), projection.project(x, 0.01, 26)], "rgba(126,117,101,.14)", 0.65);
  }
  for (let z = -2; z < 27; z += 4) {
    line(ctx, [projection.project(-5, 0.01, z), projection.project(53, 0.01, z)], "rgba(126,117,101,.14)", 0.65);
  }
  polygon(ctx, groundQuad(projection, -5, -8.8, 53, -8.1), "#81937a");
  polygon(ctx, groundQuad(projection, -5, 25.1, 53, 25.8), "#87977b");
  polygon(ctx, groundQuad(projection, -6, 26.1, 54, 31.5), "#555e60");
  for (let x = -4; x < 54; x += 6) {
    line(ctx, [projection.project(x, 0.02, 28.9), projection.project(x + 3, 0.02, 28.9)],
      "rgba(239,231,203,.52)", 1.1);
  }
  label(ctx, "TAXI APPROACH", projection.project(-1.5, 0.06, 30.1), 8, "#e7e4d7", "left", 700);
  label(ctx, "TO CITY", projection.project(49, 0.06, 30.1), 8, "#e7e4d7", "center", 700);

  for (let classId = 0; classId < 3; classId++) drawLane(ctx, projection, classId);
  for (let classId = 0; classId < 3; classId++) drawQueueRails(ctx, projection, classId);
  drawBays(ctx, projection, bays, presentation.selection);
  drawTerminal(ctx, projection);
  drawTicketAndReturn(ctx, projection, presentation);

  const arrivals = projection.project(-3.5, 0.05, 23.8);
  label(ctx, "EMPTY TAXIS → BUFFER → QUEUE → BOARD", arrivals, 8.5, "#6b675d", "left", 700);
}

export function createStaticArt({ width, height, dpr, portrait, meta, presentation, bays, quality, zoom }) {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width * dpr));
  canvas.height = Math.max(1, Math.round(height * dpr));
  const ctx = canvas.getContext("2d", { alpha: false });
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = quality === "high" ? "high" : "medium";
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const projection = createProjection(width, height, portrait, DEFAULT_POSE);
  drawStatic(ctx, projection, meta, presentation, bays);
  return { canvas, projection, key: [width, height, dpr, portrait, quality, Math.round(zoom * 20),
    JSON.stringify(meta.stands), (meta.groups || []).join(","), presentation.digitalTicket,
    presentation.returnPriority, presentation.selection?.type || "", presentation.selection?.group ?? ""].join("|") };
}

export function paintStatic(ctx, art, projection, dpr) {
  const delta = projection.screenDeltaForCamera(art.projection);
  ctx.save();
  ctx.translate(projection.center.x + delta.x, projection.center.y + delta.y);
  ctx.scale(projection.pose.zoom, projection.pose.zoom);
  ctx.translate(-projection.center.x, -projection.center.y);
  ctx.drawImage(art.canvas, 0, 0, art.canvas.width / dpr, art.canvas.height / dpr);
  ctx.restore();
}

function drawTaxi(ctx, entity, point, projection, stats) {
  const unit = Math.max(8, Math.min(30, projection.scale * 1.18));
  const width = unit * 1.35;
  const height = unit * 0.68;
  const color = TAXI_COLORS[entity.cls] || TAXI_COLORS[0];
  ctx.save();
  ctx.translate(point.x, point.y);
  ctx.rotate(projection.travelAngle * 0.42);
  ctx.fillStyle = "rgba(22,30,30,.20)";
  ctx.beginPath();
  ctx.ellipse(1, height * 0.20, width * 0.55, height * 0.31, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#232c2e";
  roundedRect(ctx, -width * 0.39, -height * 0.02, width * 0.19, height * 0.26, 2);
  ctx.fill();
  roundedRect(ctx, width * 0.20, -height * 0.02, width * 0.19, height * 0.26, 2);
  ctx.fill();
  roundedRect(ctx, -width / 2, -height * 0.72, width, height * 0.75, height * 0.24);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.strokeStyle = "rgba(45,42,37,.22)";
  ctx.lineWidth = 0.7;
  ctx.stroke();
  roundedRect(ctx, -width * 0.22, -height * 1.10, width * 0.48, height * 0.48, height * 0.14);
  ctx.fillStyle = color;
  ctx.fill();
  roundedRect(ctx, -width * 0.16, -height * 1.02, width * 0.35, height * 0.31, height * 0.08);
  ctx.fillStyle = "#a8c4c8";
  ctx.fill();
  ctx.fillStyle = "#f6f0dc";
  roundedRect(ctx, -width * 0.06, -height * 1.24, width * 0.19, height * 0.18, 1.5);
  ctx.fill();
  if (entity.cls === 3) {
    ctx.fillStyle = "#efb24f";
    roundedRect(ctx, -width * 0.22, -height * 0.73, width * 0.48, height * 0.10, 1);
    ctx.fill();
  }
  label(ctx, ROOF_MARKS[entity.cls] || "U", { x: width * 0.035, y: -height * 1.15 },
    Math.max(5, height * 0.18), "#344044", "center", 850);
  ctx.fillStyle = "#fff1b8";
  ctx.beginPath(); ctx.arc(width * 0.43, -height * 0.48, 1.3, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#b93832";
  ctx.beginPath(); ctx.arc(-width * 0.43, -height * 0.48, 1.1, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
  stats.paths += 12;
}

function drawPerson(ctx, entity, point, projection, stats) {
  const height = Math.max(7, Math.min(17, projection.scale * 0.78));
  const width = height * 0.38;
  const color = CSS_COLOR[entity.cls] || CSS_COLOR[0];
  ctx.save();
  ctx.translate(point.x, point.y);
  ctx.fillStyle = "rgba(28,34,32,.16)";
  ctx.beginPath(); ctx.ellipse(0, 0.5, width * 0.7, height * 0.12, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = "#384247";
  ctx.lineWidth = Math.max(1, height * 0.08);
  ctx.lineCap = "round";
  ctx.beginPath(); ctx.moveTo(-width * 0.12, -height * 0.28); ctx.lineTo(-width * 0.22, 0); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(width * 0.12, -height * 0.28); ctx.lineTo(width * 0.22, 0); ctx.stroke();
  roundedRect(ctx, -width / 2, -height * 0.76, width, height * 0.53, width * 0.32);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.fillStyle = entity.seed % 3 === 0 ? "#b98261" : entity.seed % 3 === 1 ? "#d5a37e" : "#edc39f";
  ctx.beginPath(); ctx.arc(0, -height * 0.88, width * 0.34, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = entity.seed % 2 ? "#3f3935" : "#55463c";
  ctx.beginPath(); ctx.arc(0, -height * 0.94, width * 0.31, Math.PI, Math.PI * 2); ctx.fill();
  ctx.restore();
  stats.paths += 6;
}

function drawCrowdAggregate(ctx, entities, projection, stats) {
  const step = Math.max(1, Math.ceil(entities.length / 220));
  for (let i = 0; i < entities.length; i += step) {
    const entity = entities[i];
    const point = projection.project(entity.x, 0, entity.z);
    drawPerson(ctx, entity, point, projection, stats);
  }
}

export function paintEntities(ctx, scene, projection) {
  const stats = { paths: 0, entities: 0 };
  const drawables = [];
  const margin = 50;
  const visible = (entity) => {
    const point = projection.project(entity.x, 0, entity.z);
    return point.x > -margin && point.x < projection.width + margin && point.y > -margin && point.y < projection.height + margin;
  };
  for (const entity of scene.taxis.values()) {
    if (!visible(entity)) continue;
    drawables.push({ kind: "taxi", entity, depth: projection.project(entity.x, 0, entity.z).y });
  }
  const people = [...scene.people.values()].filter(visible);
  if (people.length > 220) {
    drawCrowdAggregate(ctx, people, projection, stats);
    stats.entities += Math.ceil(people.length / Math.max(1, Math.ceil(people.length / 220)));
  } else {
    for (const entity of people) {
      drawables.push({ kind: "person", entity, depth: projection.project(entity.x, 0, entity.z).y });
    }
  }
  drawables.sort((a, b) => a.depth - b.depth || a.entity.id - b.entity.id);
  for (const item of drawables) {
    const entity = item.entity;
    const point = projection.project(entity.x, 0, entity.z);
    if (item.kind === "taxi") drawTaxi(ctx, entity, point, projection, stats);
    else drawPerson(ctx, entity, point, projection, stats);
    stats.entities++;
  }
  return stats;
}

export function zoneShapes(projection, bays) {
  const zones = [];
  for (let classId = 0; classId < 3; classId++) {
    const z = LANES[CLS[classId]];
    zones.push({
      selection: { type: "queue", classId },
      points: groundQuad(projection, 12.4, z - 2.35, 24.5, z + 2.35),
    });
  }
  zones.push({
    selection: { type: "buffer" },
    points: groundQuad(projection, 1.2, 1, 12, 23),
  });
  for (const group of new Set(bays.map((bay) => bay.group))) {
    const groupBays = bays.filter((bay) => bay.group === group);
    zones.push({
      selection: { type: "stand", group },
      points: groundQuad(projection, Math.min(...groupBays.map((bay) => bay.x)) - 0.7,
        Math.min(...groupBays.map((bay) => bay.z)) - 1.25,
        Math.max(...groupBays.map((bay) => bay.x)) + 0.7,
        Math.max(...groupBays.map((bay) => bay.z)) + 1.25),
    });
  }
  return zones;
}

export function pointInZone(point, zone) {
  let inside = false;
  const points = zone.points;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const a = points[i], b = points[j];
    if (((a.y > point.y) !== (b.y > point.y)) &&
      point.x < ((b.x - a.x) * (point.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}
