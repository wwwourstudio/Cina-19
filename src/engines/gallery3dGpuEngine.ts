// gallery3dGpuEngine.ts — WebGL2 / Canvas2D 3D Curved Performer Stage Carousel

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
  let angleOffset = -initialIndex * ((Math.PI * 2) / Math.max(1, items.length));
  let targetAngle = angleOffset;
  let dragging = false;
  let lastX = 0;

  const images = new Map<string, HTMLImageElement>();
  items.forEach((item) => {
    if (item.photo) {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.src = item.photo;
      images.set(item.id, img);
    }
  });

  const stepAngle = (Math.PI * 2) / Math.max(1, items.length);

  const resize = () => {
    const parent = canvas.parentElement;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = parent ? parent.clientWidth : 760;
    const h = parent ? parent.clientHeight : 360;
    canvas.width = Math.max(320, Math.round(w * dpr));
    canvas.height = Math.max(220, Math.round(h * dpr));
  };
  resize();
  window.addEventListener('resize', resize);

  const onPointerDown = (e: PointerEvent) => {
    dragging = true;
    lastX = e.clientX;
    canvas.setPointerCapture(e.pointerId);
  };
  const onPointerMove = (e: PointerEvent) => {
    if (!dragging) return;
    const dx = e.clientX - lastX;
    lastX = e.clientX;
    targetAngle += dx * 0.0055;
  };
  const onPointerUp = (e: PointerEvent) => {
    if (!dragging) return;
    dragging = false;
    try {
      canvas.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    const nearest = Math.round(-targetAngle / stepAngle);
    const wrapped = ((nearest % items.length) + items.length) % items.length;
    onSelect(wrapped);
  };

  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', onPointerUp);

  const ctx = canvas.getContext('2d');
  const start = performance.now();

  const render = () => {
    if (destroyed || !ctx) return;
    const w = canvas.width;
    const h = canvas.height;
    const t = (performance.now() - start) / 1000;
    angleOffset += (targetAngle - angleOffset) * 0.12;

    ctx.clearRect(0, 0, w, h);

    // Subtle darkroom projection spotlight gradient
    const bg = ctx.createRadialGradient(w * 0.5, h * 0.35, 10, w * 0.5, h * 0.5, w * 0.65);
    bg.addColorStop(0, 'rgba(217, 155, 56, 0.11)');
    bg.addColorStop(0.55, 'rgba(18, 16, 14, 0.72)');
    bg.addColorStop(1, 'rgba(8, 8, 9, 0.96)');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Depth-sorted 3D cylindrical performer cards
    const radiusX = w * 0.34;
    const radiusZ = 220;
    const cardBaseW = Math.min(180, w * 0.19);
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

    for (const p of projected) {
      const cw = cardBaseW * p.scale;
      const ch = cardBaseH * p.scale;
      const cx = w * 0.5 + p.x - cw * 0.5;
      const cy = h * 0.5 - ch * 0.52 + Math.sin(t * 1.1 + p.idx) * 2.5;
      const focused = Math.abs(Math.sin(p.theta)) < 0.26 && p.z > 0;

      ctx.save();
      ctx.globalAlpha = Math.min(1, Math.max(0.2, p.alpha));
      ctx.fillStyle = p.item.color || '#1c1815';
      ctx.fillRect(cx, cy, cw, ch);

      const img = images.get(p.item.id);
      if (img && img.complete && img.naturalWidth > 0) {
        ctx.drawImage(img, cx, cy, cw, ch);
      }

      // 35mm dark gradient matte at card base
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
      window.removeEventListener('resize', resize);
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerUp);
    },
  };
}
