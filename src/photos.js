import * as THREE from "three";
import { prepareLocalPhotos } from "./photo-import.js";

const slots = [
  [0.71, 0.349],
  [0.65, 3.491],
  [0.59, 1.222],
  [0.53, 4.363],
  [0.47, 2.094],
  [0.42, 5.236],
  [0.37, 2.967],
  [0.32, 6.109],
  [0.27, 3.84],
  [0.22, 0.698],
  [0.18, 4.712],
  [0.14, 1.571],
];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const ease = (v) => v * v * (3 - 2 * v);

export class PhotoGallery {
  constructor(scene, notify) {
    this.scene = scene;
    this.notify = notify;
    this.entries = [];
    this.ownedUrls = [];
    this.importVersion = 0;
    this.version = 0;
    this.phase = "closed";
    this.current = 0;
    this.dialog = document.querySelector("#photo-dialog");
    this.card = this.dialog.querySelector(".photo-card");
    this.image = document.querySelector("#full-photo");
    this.access = document.querySelector("#photo-access");
    this.bindEvents();
  }
  get isOpen() {
    return this.phase !== "closed";
  }
  async load(theme, urls = null) {
    this.resetViewer();
    const version = ++this.version;
    this.clearEntries();
    const sourceFiles = urls || this.customPhotos;
    const files =
        sourceFiles && sourceFiles.length > 0 && sourceFiles.length < 12
      ? Array.from(
        { length: 12 },
        (_, i) => sourceFiles[i % sourceFiles.length],
        )
          : sourceFiles ||
      Array.from(
        { length: 12 },
        (_, i) => `./assets/photos/${theme}/${i + 1}.jpg`,
        );
    this.entries = files.map((src, i) => {
      const material = new THREE.SpriteMaterial({
        transparent: true,
        depthWrite: false,
        depthTest: false,
        toneMapped: false,
      });
      const sprite = new THREE.Sprite(material);
      sprite.visible = false;
      sprite.renderOrder = 10 + i;
      this.scene.scene.add(sprite);
      const button = document.createElement("button");
      button.className = "photo-hotspot";
      button.type = "button";
      button.hidden = true;
      button.setAttribute("aria-label", `查看第 ${i + 1} 张照片`);
      button.addEventListener("click", () => this.open(i));
      this.access.append(button);
      return {
        src,
        sprite,
        button,
        index: i,
        t: slots[i]?.[0] ?? 0.71 - (i * 0.57) / Math.max(1, files.length - 1),
        theta: slots[i]?.[1] ?? i * 2.399963,
        phase: i * 1.77,
        ready: false,
        screen: { x: 0, y: 0, size: 32 },
      };
    });
    let failures = 0;
    for (const entry of this.entries) {
      if (version !== this.version) return;
      const image = new Image();
      try {
        image.src = entry.src;
        await image.decode();
        if (version !== this.version) return;
        const texture = this.bakePhoto(image, theme);
        entry.sprite.material.map = texture;
        entry.sprite.material.needsUpdate = true;
        entry.ready = true;
      } catch {
        failures++;
      } finally {
        image.src = "";
      }
    }
    if (version === this.version) {
      if (failures)
        this.notify(`${failures} 张照片未能加载，请检查图片格式或路径。`);
    }
  }
  bakePhoto(image, theme) {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 192;
    const ctx = canvas.getContext("2d"),
      purple = theme === "lavender";
    const halo = ctx.createRadialGradient(96, 96, 63, 96, 96, 96);
    halo.addColorStop(0, purple ? "#d9c2ff50" : "#ffb6d550");
    halo.addColorStop(1, "#ffffff00");
    ctx.fillStyle = halo;
    ctx.fillRect(0, 0, 192, 192);
    ctx.save();
    ctx.beginPath();
    ctx.arc(96, 96, 61, 0, Math.PI * 2);
    ctx.clip();
    const crop = Math.min(image.naturalWidth, image.naturalHeight);
    ctx.drawImage(
      image,
      (image.naturalWidth - crop) / 2,
      (image.naturalHeight - crop) / 2,
      crop,
      crop,
      35,
      35,
      122,
      122,
    );
    const sheen = ctx.createRadialGradient(64, 62, 0, 64, 62, 110);
    sheen.addColorStop(0, purple ? "#ffffff28" : "#ffffff6b");
    sheen.addColorStop(0.56, "#ffffff00");
    ctx.fillStyle = sheen;
    ctx.fillRect(0, 0, 192, 192);
    ctx.restore();
    ctx.strokeStyle = purple ? "#d9c2ffbd" : "#ffe2ee99";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(96, 96, 65, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = "#fff4fa66";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(96, 96, 61, 0, Math.PI * 2);
    ctx.stroke();
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
  }
  update() {
    const s = this.scene,
      heart = ease(s.heart),
      time = s.time;
    const rotation = s.rotation * (s.purple ? 1 : 0.82),
      co = Math.cos(rotation),
      si = Math.sin(rotation);
    const age = s.time - s.born;
    this.entries.forEach((entry, i) => {
      if (!entry.ready) return;
      const local = s.data.radiusAt(entry.t),
        r =
          (local * (0.9 + 0.12 * entry.t) + 0.014 * entry.t + 0.002) *
          (1 + 0.018 * Math.cos(time * 0.6 + entry.phase));
      const a = entry.theta + Math.sin(time * 0.32 + entry.phase) * 0.06;
      const x = r * Math.cos(a),
        z = r * Math.sin(a);
      const rotatedX = x * co - z * si,
        depth = x * si + z * co;
      const y = entry.t * 0.985 + Math.sin(time * 0.8 + entry.phase) * 0.012;
      const front = clamp(
        (1 - depth / (s.cfg.tree.radius * 1.18 + 0.02)) / 2,
        0,
        1,
      );
      const position = new THREE.Vector3(rotatedX, y, -depth);
      const projected = s.project(position);
      const heartAngle = (i / this.entries.length) * Math.PI * 2;
      const heartX = Math.pow(Math.sin(heartAngle), 3),
        heartY =
          (13 * Math.cos(heartAngle) -
            5 * Math.cos(2 * heartAngle) -
            2 * Math.cos(3 * heartAngle) -
            Math.cos(4 * heartAngle)) /
          16;
      const heartRadius = Math.min(s.width * 0.33, s.height * 0.3);
      projected.x += (s.width / 2 + heartX * heartRadius - projected.x) * heart;
      projected.y +=
        (s.height * 0.46 - heartY * heartRadius - projected.y) * heart;
      entry.sprite.position.copy(
        s.screenToWorld(projected.x, projected.y, -depth * (1 - heart)),
      );
      const baseSize = s.purple
        ? clamp(s.width * 0.055, 24, 32)
        : clamp(s.width * 0.078, 31, 39);
      const ratio = s.unit / s.layout.rest.unit;
      const shrink = (0.28 + 0.72 * ratio) * (0.38 + 0.62 * ratio);
      const visualSize =
        baseSize * ((0.76 + 0.3 * front) * shrink * (1 - heart) + 1.24 * heart);
      const perspective = 2.6 / (2.6 + depth * (1 - heart));
      entry.sprite.scale.setScalar(
        ((visualSize / s.unit / perspective) * 192) / 130,
      );
      const reveal = s.reducedMotion
        ? 1
        : clamp((age - 4 - i * 0.3) / 0.48, 0, 1);
      entry.sprite.material.opacity =
        reveal * (0.7 + 0.3 * front) * (1 - 0.45 * s.scatter) * (1 - heart) +
        reveal * heart;
      const selected = this.isOpen && i === this.current;
      entry.sprite.visible = reveal > 0 && !selected;
      entry.button.hidden = reveal < 0.5 || selected || this.isOpen;
      entry.button.style.left = projected.x + "px";
      entry.button.style.top = projected.y + "px";
      entry.button.style.zIndex = String(Math.round(front * 20));
      entry.screen = { x: projected.x, y: projected.y, size: visualSize };
    });
  }
  originTransform(index) {
    const origin = this.entries[index]?.screen;
    if (!origin) return "translate(-50%, -50%) scale(.1)";
    const bounds = this.card.getBoundingClientRect();
    const sx = origin.size / Math.max(1, bounds.width),
      sy = origin.size / Math.max(1, bounds.height);
    return `translate(-50%, -50%) translate(${origin.x - this.viewerCenter.x}px, ${origin.y - this.viewerCenter.y}px) scale(${sx}, ${sy})`;
  }
  positionViewer() {
    const s = this.scene,
      w = innerWidth,
      h = innerHeight,
      portrait = h >= w;
    const rightLeft =
      w / 2 + s.layout.rest.unit * s.cfg.tree.radius * 1.15 + 24;
    const rightWidth = w - 24 - rightLeft;
    if (!portrait && rightWidth >= 250) {
      this.image.style.maxWidth = Math.min(390, rightWidth - 26) + "px";
      this.image.style.maxHeight = Math.min(410, h * 0.48) + "px";
      this.viewerCenter = { x: rightLeft + rightWidth / 2, y: h * 0.48 };
    } else {
      const maxHeight = portrait
        ? Math.min(h * 0.36, h * 0.84 - h * 0.485 - 65)
        : h * 0.42;
      this.image.style.maxWidth = Math.min(w * 0.78, 390) + "px";
      this.image.style.maxHeight = Math.max(100, maxHeight) + "px";
      this.viewerCenter = { x: w / 2, y: portrait ? h * 0.66 : h * 0.5 };
    }
    this.card.style.left = this.viewerCenter.x + "px";
    this.card.style.top = this.viewerCenter.y + "px";
  }
  async open(index) {
    const entry = this.entries[index];
    if (!entry?.ready || this.phase === "closing") return;
    const token = ++this.viewerToken;
    this.animation?.cancel();
    clearTimeout(this.autoClose);
    this.current = index;
    this.scene.paused = true;
    this.scene.viewingPhoto = true;
    const wasOpen = this.dialog.open;
    this.phase = "opening";
    this.image.src = entry.src;
    this.image.alt = `照片 ${index + 1}`;
    document.querySelector("#photo-counter").textContent =
      `${index + 1} / ${this.entries.length}`;
    try {
      await this.image.decode();
    } catch {
      if (token === this.viewerToken) {
        this.resetViewer();
        this.notify("这张照片暂时无法打开。");
      }
      return;
    }
    if (token !== this.viewerToken) return;
    if (!wasOpen) this.dialog.showModal();
    this.positionViewer();
    this.card.style.transform = "translate(-50%, -50%)";
    const from = wasOpen
      ? "translate(-50%, -50%) scale(.98)"
      : this.originTransform(index);
    this.scene.startTrail(entry.screen, this.viewerCenter);
    this.animation = this.card.animate(
      [
        { transform: from, opacity: wasOpen ? 0.8 : 0.15, borderRadius: "50%" },
        {
          transform: "translate(-50%, -50%) scale(1)",
          opacity: 1,
          borderRadius: "16px",
        },
      ],
      {
        duration: this.scene.reducedMotion ? 0 : 620,
        easing: "cubic-bezier(.19,1,.22,1)",
      },
    );
    await this.animation.finished.catch(() => {});
    if (token !== this.viewerToken) return;
    this.phase = "open";
    this.scheduleClose();
  }
  async close() {
    if (!this.isOpen || this.phase === "closing") return;
    const token = ++this.viewerToken;
    clearTimeout(this.autoClose);
    this.animation?.cancel();
    this.phase = "closing";
    const entry = this.entries[this.current];
    this.scene.startTrail(this.viewerCenter, entry.screen, true);
    this.animation = this.card.animate(
      [
        { transform: "translate(-50%, -50%)", opacity: 1 },
        {
          transform: this.originTransform(this.current),
          opacity: 0.05,
          borderRadius: "50%",
        },
      ],
      {
        duration: this.scene.reducedMotion ? 0 : 520,
        easing: "cubic-bezier(.65,0,.35,1)",
      },
    );
    await this.animation.finished.catch(() => {});
    if (token !== this.viewerToken) return;
    this.dialog.close();
    this.phase = "closed";
    this.scene.paused = false;
    this.scene.viewingPhoto = false;
    this.entries[this.current]?.button.focus({ preventScroll: true });
  }
  scheduleClose() {
    clearTimeout(this.autoClose);
    this.autoClose = setTimeout(() => {
      if (
        (matchMedia("(hover: hover)").matches && this.card.matches(":hover")) ||
        this.touching
      ) {
        this.scheduleClose();
        return;
      }
      this.close();
    }, 3500);
  }
  next(offset = 1) {
    if (this.entries.length)
      this.open(
        (this.current + offset + this.entries.length) % this.entries.length,
      );
  }
  openNearest() {
    if (this.isOpen) return;
    const ready = this.entries.filter((e) => e.ready);
    ready.sort(
      (a, b) =>
        Math.hypot(
          a.screen.x - innerWidth / 2,
          a.screen.y - innerHeight * 0.45,
        ) -
        Math.hypot(
          b.screen.x - innerWidth / 2,
          b.screen.y - innerHeight * 0.45,
        ),
    );
    if (ready[0]) this.open(ready[0].index);
  }
  bindEvents() {
    this.viewerToken = 0;
    window.addEventListener("resize", () => {
      if (this.isOpen) this.positionViewer();
    });
    document
      .querySelector("#close-photo")
      .addEventListener("click", () => this.close());
    document
      .querySelector("#previous-photo")
      .addEventListener("click", () => this.next(-1));
    document
      .querySelector("#next-photo")
      .addEventListener("click", () => this.next());
    this.dialog.addEventListener("cancel", (e) => {
      e.preventDefault();
      this.close();
    });
    this.dialog.addEventListener("click", (e) => {
      if (e.target === this.dialog) this.close();
    });
    this.dialog.addEventListener("keydown", (e) => {
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        this.next(-1);
      }
      if (e.key === "ArrowRight") {
        e.preventDefault();
        this.next();
      }
      if (e.key === "Tab") {
        clearTimeout(this.autoClose);
      }
    });
    this.card.addEventListener("pointerdown", () => {
      this.touching = true;
      clearTimeout(this.autoClose);
    });
    window.addEventListener("pointerup", () => {
      if (this.touching) {
        this.touching = false;
        this.scheduleClose();
      }
    });
    this.card.addEventListener("pointerenter", (event) => {
      if (event.pointerType === "mouse") clearTimeout(this.autoClose);
    });
    this.card.addEventListener("pointerleave", () => {
      if (this.phase === "open") this.scheduleClose();
    });
    window.addEventListener("pointercancel", () => {
      this.touching = false;
      if (this.phase === "open") this.scheduleClose();
    });
  }
  resetViewer() {
    this.viewerToken++;
    this.animation?.cancel();
    clearTimeout(this.autoClose);
    if (this.dialog.open) this.dialog.close();
    this.phase = "closed";
    this.scene.paused = false;
    this.scene.viewingPhoto = false;
  }
  clearEntries() {
    this.entries.forEach((e) => {
      this.scene.scene.remove(e.sprite);
      e.sprite.material.map?.dispose();
      e.sprite.material.dispose();
      e.button.remove();
    });
    this.entries = [];
  }
  async replace(files, onProgress = () => {}) {
    const importVersion = ++this.importVersion;
    const isCurrent = () => importVersion === this.importVersion;
    const result = await prepareLocalPhotos(files, onProgress, isCurrent);
    const { urls, rejected, limited } = result;
    if (!isCurrent()) {
      urls.forEach(URL.revokeObjectURL);
      return;
    }
    if (!urls.length) {
      this.notify(
        rejected[0]?.reason || "没有读到可用照片，已保留原来的相册。",
      );
      return result;
    }
    const previousUrls = this.ownedUrls;
    this.customPhotos = urls;
    this.ownedUrls = urls;
    try {
      await this.load(this.scene.name, urls);
    } finally {
      previousUrls.forEach(URL.revokeObjectURL);
    }
    this.notify(
      `已选择 ${urls.length} 张照片${rejected.length ? `，${rejected.length} 张未能读取` : ""}${limited ? `，超过上限的 ${limited} 张未加入` : ""}。`,
    );
    return result;
  }
  async restoreDefaults() {
    this.importVersion++;
    const previousUrls = this.ownedUrls;
    this.customPhotos = null;
    this.ownedUrls = [];
    try {
      await this.load(this.scene.name);
    } finally {
      previousUrls.forEach(URL.revokeObjectURL);
    }
  }
  dispose() {
    this.importVersion++;
    this.resetViewer();
    this.version++;
    this.clearEntries();
    this.ownedUrls.forEach(URL.revokeObjectURL);
  }
}
