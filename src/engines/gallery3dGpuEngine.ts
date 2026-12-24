// gallery3dGpuEngine.ts — Interactive 3D Curved Performer Stage Carousel with inertia & wheel support

export interface GalleryCardData {
  id: string;
  name: string;
  archetype?: string;
  color?: string;
  photo?: string;
  appearances?: number;
}

export interface Gallery3dHandle {
  backend: 'webgl2' | 'canvas2d';
  setTargetIndex: (idx: number) => void;
  destroy: () => void;
}

export function mountGallery3dEngine(
  canvas: HTMLCanvasElement,
  items: GalleryCardData[],
  onSelect: (index: number) => void,
  initialIndex = 0
): Gallery3dHandle {
  let destroyed = false;
  let rafId = 0;
  const stepAngle = (Math.PI * 2) / Math.max(1, items.length);
  let angleOffset = -initialIndex * stepAngle;
  let targetAngle = angleOffset;
  let velocity = 0;
  let dragging = false;
  let movedDist = 0;
  let lastX = 0;
  let lastRects: Array<{ idx: number; x: number; y: number; w: number; h: number }> = [];

  const images = new Map<string, HTMLImageElement>();
  items.forEach((item) => {
    if (item.photo) {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.src = item.photo;
      images.set(item.id, img);
    }
  });

  const resize = () => {
    const parent = canvas.parentElement;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = parent ? parent.clientWidth : 760;
    const h = parent ? parent.clientHeight : 360;
    canvas.width = Math.max(320, Math.round(w * dpr));
    canvas.height = Math.max(220, Math.round(h * dpr));
  };
  resize();
  const resizeObserver = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
  if (resizeObserver && canvas.parentElement) {
    resizeObserver.observe(canvas.parentElement);
  }

  const snapToNearest = () => {
    if (!items.length) return;
    const nearest = Math.round(-targetAngle / stepAngle);
    const wrapped = ((nearest % items.length) + items.length) % items.length;
    targetAngle = -nearest * stepAngle;
    onSelect(wrapped);
  };

  const onPointerDown = (e: PointerEvent) => {
    dragging = true;
    movedDist = 0;
    velocity = 0;
    lastX = e.clientX;
    canvas.setPointerCapture(e.pointerId);
  };
  const onPointerMove = (e: PointerEvent) => {
    if (!dragging) return;
    const dx = e.clientX - lastX;
    lastX = e.clientX;
    movedDist += Math.abs(dx);
    velocity = dx * 0.0055;
    targetAngle += velocity;
  };
  const onPointerUp = (e: PointerEvent) => {
    if (!dragging) return;
    dragging = false;
    try {
      canvas.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    if (movedDist < 6) {
      const rect = canvas.getBoundingClientRect();
      const dprX = canvas.width / Math.max(1, rect.width);
      const dprY = canvas.height / Math.max(1, rect.height);
      const px = (e.clientX - rect.left) * dprX;
      const py = (e.clientY - rect.top) * dprY;
      for (let i = lastRects.length - 1; i >= 0; i--) {
        const r = lastRects[i];
        if (px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h) {
          targetAngle = -r.idx * stepAngle;
          onSelect(r.idx);
          return;
        }
      }
    }
    targetAngle += velocity * 7.5;
    snapToNearest();
  };
  const onWheel = (e: WheelEvent) => {
    const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    if (Math.abs(delta) < 1) return;
    e.preventDefault();
    targetAngle -= delta * 0.0022;
    const nearest = Math.round(-targetAngle / stepAngle);
    const wrapped = ((nearest % items.length) + items.length) % items.length;
    onSelect(wrapped);
  };

  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('wheel', onWheel, { passive: false });

  const ctx = canvas.getContext('2d');
  const start = performance.now();

  const render = () => {
    if (destroyed || !ctx) return;
    const w = canvas.width;
    const h = canvas.height;
    const t = (performance.now() - start) / 1000;
    angleOffset += (targetAngle - angleOffset) * (dragging ? 0.35 : 0.14);

    ctx.clearRect(0, 0, w, h);

    // Subtle darkroom projection spotlight gradient
    const bg = ctx.createRadialGradient(w * 0.5, h * 0.35, 10, w * 0.5, h * 0.5, w * 0.65);
    bg.addColorStop(0, 'rgba(217, 155, 56, 0.14)');
    bg.addColorStop(0.52, 'rgba(18, 16, 14, 0.72)');
    bg.addColorStop(1, 'rgba(8, 8, 9, 0.96)');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Subtle elliptical floor rail ring
    ctx.save();
    ctx.strokeStyle = 'rgba(217, 155, 56, 0.14)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.ellipse(w * 0.5, h * 0.74, w * 0.35, h * 0.08, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    const radiusX = w * 0.34;
    const radiusZ = 220;
    const cardBaseW = Math.min(184, w * 0.19);
    const cardBaseH = cardBaseW * 1.34;

    const projected = items.map((item, idx) => {
      const theta = idx * stepAngle + angleOffset;
      const z = Math.cos(theta) * radiusZ;
      const x = Math.sin(theta) * radiusX;
      const scale = 0.62 + ((z + radiusZ) / (2 * radiusZ)) * 0.46;
      const alpha = 0.25 + ((z + radiusZ) / (2 * radiusZ)) * 0.75;
      return { item, idx, x, z, scale, alpha, theta };
    });

    projected.sort((a, b) => a.z - b.z);
    lastRects = [];

    for (const p of projected) {
      const cw = cardBaseW * p.scale;
      const ch = cardBaseH * p.scale;
      const cx = w * 0.5 + p.x - cw * 0.5;
      const cy = h * 0.5 - ch * 0.52 + Math.sin(t * 1.1 + p.idx) * 2.2;
      const focused = Math.abs(Math.sin(p.theta)) < 0.26 && p.z > 0;

      lastRects.push({ idx: p.idx, x: cx, y: cy, w: cw, h: ch });

      ctx.save();
      ctx.globalAlpha = Math.min(1, Math.max(0.2, p.alpha));
      ctx.fillStyle = p.item.color || '#1c1815';
      ctx.fillRect(cx, cy, cw, ch);

      const img = images.get(p.item.id);
      if (img && img.complete && img.naturalWidth > 0) {
        ctx.drawImage(img, cx, cy, cw, ch);
      }

      const grad = ctx.createLinearGradient(cx, cy + ch * 0.48, cx, cy + ch);
      grad.addColorStop(0, 'rgba(8,8,9,0)');
      grad.addColorStop(1, 'rgba(8,8,9,0.92)');
      ctx.fillStyle = grad;
      ctx.fillRect(cx, cy, cw, ch);

      ctx.strokeStyle = focused ? '#d99b38' : 'rgba(255,255,255,0.16)';
      ctx.lineWidth = focused ? 2 : 1;
      ctx.strokeRect(cx, cy, cw, ch);

      ctx.fillStyle = '#f3efe8';
      ctx.font = `italic ${Math.max(12, Math.round(15 * p.scale))}px Georgia, serif`;
      ctx.fillText(p.item.name, cx + 10, cy + ch - 22, cw - 20);

      if (p.item.archetype) {
        ctx.fillStyle = '#c9a673';
        ctx.font = `${Math.max(9, Math.round(10 * p.scale))}px monospace`;
        ctx.fillText(p.item.archetype.toUpperCase(), cx + 10, cy + ch - 8, cw - 20);
      }
      ctx.restore();
    }

    rafId = requestAnimationFrame(render);
  };
  rafId = requestAnimationFrame(render);

  return {
    backend: 'canvas2d',
    setTargetIndex: (idx: number) => {
      targetAngle = -idx * stepAngle;
    },
    destroy: () => {
      destroyed = true;
      cancelAnimationFrame(rafId);
      resizeObserver?.disconnect();
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('wheel', onWheel);
    },
  };
}
