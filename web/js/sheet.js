export class SheetController {
  constructor({ onChange } = {}) {
    this.media = window.matchMedia("(max-width: 820px)");
    this.panel = document.getElementById("panel");
    this.handle = document.getElementById("sheetToggle");
    this.scroll = document.getElementById("panelScroll");
    this.tabs = [...document.querySelectorAll("[data-sheet-tab]")];
    this.views = [...document.querySelectorAll("[data-sheet-view]")];
    this.state = { snap: "peek", view: "policies" };
    this.onChange = onChange;
    this.lastDragEnd = 0;
    this._bindTabs();
    this._bindGestures();
    this.media.addEventListener("change", () => this.apply());
    this.apply();
  }

  get phone() {
    return this.media.matches;
  }

  setSnap(snap) {
    this.state.snap = ["peek", "half", "full"].includes(snap) ? snap : "peek";
    this.apply();
  }

  setView(view) {
    if (!["policies", "inputs", "results"].includes(view)) return;
    const changed = this.state.view !== view;
    this.state.view = view;
    this.apply();
    if (changed) this.scroll.scrollTop = 0;
  }

  apply() {
    const { snap, view } = this.state;
    const open = this.phone && snap !== "peek";
    document.body.classList.toggle("sheet-open", open);
    document.body.classList.toggle("sheet-half", this.phone && snap === "half");
    document.body.classList.toggle("sheet-full", this.phone && snap === "full");
    this.handle.setAttribute("aria-expanded", String(open));
    this.handle.setAttribute("aria-label", open ? "Collapse settings" : "Show controls");
    this.panel.style.height = "";
    for (const tab of this.tabs) {
      const selected = tab.dataset.sheetTab === view;
      tab.setAttribute("aria-selected", String(selected));
      tab.tabIndex = selected ? 0 : -1;
    }
    for (const panel of this.views) {
      panel.hidden = this.phone && panel.dataset.sheetView !== view;
      panel.setAttribute("aria-hidden", String(this.phone && panel.dataset.sheetView !== view));
    }
    if (!open) this.scroll.scrollTop = 0;
    this.onChange?.({ ...this.state, open, phone: this.phone });
  }

  _bindTabs() {
    for (const tab of this.tabs) {
      tab.addEventListener("click", () => this.setView(tab.dataset.sheetTab));
      tab.addEventListener("keydown", (event) => {
        const index = this.tabs.indexOf(tab);
        let next = null;
        if (event.key === "ArrowRight") next = (index + 1) % this.tabs.length;
        if (event.key === "ArrowLeft") next = (index - 1 + this.tabs.length) % this.tabs.length;
        if (event.key === "Home") next = 0;
        if (event.key === "End") next = this.tabs.length - 1;
        if (next === null) return;
        event.preventDefault();
        this.setView(this.tabs[next].dataset.sheetTab);
        this.tabs[next].focus();
      });
    }
  }

  _bindGestures() {
    this.handle.addEventListener("click", () => {
      if (!this.phone || Date.now() - this.lastDragEnd < 350) return;
      this.setSnap(this.state.snap === "peek" ? "half" : "peek");
    });

    let startY = 0;
    let startHeight = 0;
    let dragging = false;
    let moved = false;
    let lastY = 0;
    let lastTime = 0;
    let velocity = 0;
    let pointerId = -1;

    const start = (event) => {
      if (!this.phone || (event.pointerType === "mouse" && event.button !== 0)) return;
      const onHandle = this.handle.contains(event.target);
      if (this.state.snap !== "peek" && !onHandle) return;
      dragging = true;
      moved = false;
      startY = lastY = event.clientY;
      startHeight = this.panel.getBoundingClientRect().height;
      lastTime = performance.now();
      velocity = 0;
      pointerId = event.pointerId;
    };

    const move = (event) => {
      if (!dragging) return;
      const dy = startY - event.clientY;
      if (!moved && Math.abs(dy) > 6) {
        moved = true;
        this.panel.classList.add("dragging");
        try { this.panel.setPointerCapture(pointerId); } catch {}
        document.body.classList.add("sheet-open");
      }
      if (!moved) return;
      const height = Math.max(92, Math.min(innerHeight * 0.94, startHeight + dy));
      this.panel.style.height = `${Math.round(height)}px`;
      const now = performance.now();
      const elapsed = now - lastTime;
      if (elapsed > 0) {
        velocity = (lastY - event.clientY) / elapsed;
        lastY = event.clientY;
        lastTime = now;
      }
    };

    const end = () => {
      if (!dragging) return;
      dragging = false;
      if (!moved) return;
      this.panel.classList.remove("dragging");
      const height = this.panel.getBoundingClientRect().height;
      const points = { peek: 92, half: Math.round(innerHeight * 0.54), full: Math.round(innerHeight * 0.92) };
      let best = "peek";
      let bestDistance = Infinity;
      for (const snap of ["peek", "half", "full"]) {
        const distance = Math.abs(points[snap] - height);
        if (distance < bestDistance) { bestDistance = distance; best = snap; }
      }
      if (velocity > 0.9) best = best === "peek" ? "half" : "full";
      else if (velocity < -0.9) best = best === "full" ? "half" : "peek";
      if (Math.abs(height - startHeight) < 10 && Math.abs(velocity) < 0.9) best = this.state.snap;
      if (Math.abs(height - startHeight) > 10) this.lastDragEnd = Date.now();
      this.setSnap(best);
    };

    this.panel.addEventListener("pointerdown", start);
    this.panel.addEventListener("pointermove", move);
    this.panel.addEventListener("pointerup", end);
    this.panel.addEventListener("pointercancel", end);

    let overY = null;
    this.scroll.addEventListener("pointerdown", (event) => {
      overY = this.scroll.scrollTop <= 0 ? event.clientY : null;
    });
    this.scroll.addEventListener("pointerup", (event) => {
      if (overY != null && event.clientY - overY > 80 && this.scroll.scrollTop <= 0) this.setSnap("peek");
      overY = null;
    });
  }
}
