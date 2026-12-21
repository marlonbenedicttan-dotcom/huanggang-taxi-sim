import { CLS, LANES } from "../layout.js";

export const DEFAULT_POSE = Object.freeze({ cx: 24, cz: 11, zoom: 1 });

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
