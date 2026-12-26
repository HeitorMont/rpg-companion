// src/utils/canvasRender.ts
import type { CanvasTool, ImageObj, Linha, PingObj, SelectionBox } from "../types";

export const MUNDO_W = 2000;
export const MUNDO_H = 2000;
export const HANDLE_VISUAL_PX = 10;
export const HANDLE_HIT_PX = 22;
export const TEMPO_PING = 4000;
export const GRID_SIZE = 100;

export interface TouchLike {
  clientX: number;
  clientY: number;
}

export interface TouchListLike {
  length: number;
  [index: number]: TouchLike;
}

export const getPinchDistance = (touches: TouchListLike): number => {
  const dx = touches[0].clientX - touches[1].clientX;
  const dy = touches[0].clientY - touches[1].clientY;
  return Math.sqrt(dx * dx + dy * dy);
};

export const getPinchCenter = (touches: TouchListLike): { x: number; y: number } => ({
  x: (touches[0].clientX + touches[1].clientX) / 2,
  y: (touches[0].clientY + touches[1].clientY) / 2,
});

export const clampCamera = (
  alvoX: number,
  alvoY: number,
  zoomAtual: number,
  telaW: number,
  telaH: number,
): { x: number; y: number } => {
  const mapW = MUNDO_W * zoomAtual;
  const mapH = MUNDO_H * zoomAtual;
  const margemX = Math.min(200, mapW / 2);
  const margemY = Math.min(200, mapH / 2);
  const minX = margemX - mapW;
  const maxX = telaW - margemX;
  const minY = margemY - mapH;
  const maxY = telaH - margemY;
  if (minX > maxX || minY > maxY) return { x: alvoX, y: alvoY };
  return {
    x: Math.max(minX, Math.min(alvoX, maxX)),
    y: Math.max(minY, Math.min(alvoY, maxY)),
  };
};

export const isOverResizeHandle = (
  px: number,
  py: number,
  img: ImageObj,
  zoom: number,
): boolean => {
  const hs = HANDLE_HIT_PX / zoom;
  return (
    px >= img.x + img.w - hs &&
    px <= img.x + img.w + hs * 0.5 &&
    py >= img.y + img.h - hs &&
    py <= img.y + img.h + hs * 0.5
  );
};

export interface CanvasRenderParams {
  bg: HTMLCanvasElement;
  draw: HTMLCanvasElement;
  fg: HTMLCanvasElement;
  zoom: number;
  panX: number;
  panY: number;
  images: ImageObj[];
  linhas: Linha[];
  linhaAtual: Linha | null;
  isDrawing: boolean;
  showGrid: boolean;
  pings: PingObj[];
  isMestre: boolean;
  tool: CanvasTool;
  selImg: string[];
  selBox: SelectionBox | null;
  imageCache: Map<string, HTMLImageElement>;
  onImageLoaded: () => void;
}

export function renderCanvasFrame({
  bg,
  draw,
  fg,
  zoom,
  panX,
  panY,
  images,
  linhas,
  linhaAtual,
  isDrawing,
  showGrid,
  pings,
  isMestre,
  tool,
  selImg,
  selBox,
  imageCache,
  onImageLoaded,
}: CanvasRenderParams): void {
  const bgCtx = bg.getContext("2d");
  const drawCtx = draw.getContext("2d");
  const fgCtx = fg.getContext("2d");
  if (!bgCtx || !drawCtx || !fgCtx) return;

  bgCtx.clearRect(0, 0, bg.width, bg.height);
  drawCtx.clearRect(0, 0, draw.width, draw.height);
  fgCtx.clearRect(0, 0, fg.width, fg.height);

  bgCtx.save();
  drawCtx.save();
  fgCtx.save();

  for (const ctx of [bgCtx, drawCtx, fgCtx]) {
    ctx.translate(panX, panY);
    ctx.scale(zoom, zoom);
    ctx.beginPath();
    ctx.rect(0, 0, MUNDO_W, MUNDO_H);
    ctx.clip();
  }

  bgCtx.fillStyle = "#111827";
  bgCtx.fillRect(0, 0, MUNDO_W, MUNDO_H);

  // Camada de mapas (fundo)
  images.filter(img => img.layer === "map").forEach(img => {
    let el = imageCache.get(img.id);
    if (!el) {
      el = new Image();
      el.src = img.dataUrl;
      imageCache.set(img.id, el);
      el.onload = onImageLoaded;
    }
    if (el.complete && el.naturalWidth !== 0) {
      bgCtx.drawImage(el, img.x, img.y, img.w, img.h);
    }
  });

  // Grade tática
  if (showGrid) {
    bgCtx.save();
    bgCtx.strokeStyle = "rgba(255, 255, 255, 0.15)";
    bgCtx.lineWidth = 1;
    bgCtx.beginPath();
    for (let x = 0; x <= MUNDO_W; x += GRID_SIZE) {
      bgCtx.moveTo(x, 0);
      bgCtx.lineTo(x, MUNDO_H);
    }
    for (let y = 0; y <= MUNDO_H; y += GRID_SIZE) {
      bgCtx.moveTo(0, y);
      bgCtx.lineTo(MUNDO_W, y);
    }
    bgCtx.stroke();
    bgCtx.restore();
  }

  // Camada de desenho
  drawCtx.lineCap = "round";
  drawCtx.lineJoin = "round";

  const linhasParaDesenhar = isDrawing && linhaAtual ? [...linhas, linhaAtual] : linhas;

  linhasParaDesenhar.forEach(linha => {
    if (!linha.points || linha.points.length < 1) return;
    drawCtx.beginPath();
    drawCtx.moveTo(linha.points[0].x, linha.points[0].y);
    for (let i = 1; i < linha.points.length; i++) {
      drawCtx.lineTo(linha.points[i].x, linha.points[i].y);
    }
    if (linha.tool === "eraser") {
      drawCtx.globalCompositeOperation = "destination-out";
      drawCtx.strokeStyle = "rgba(0,0,0,1)";
      drawCtx.lineWidth = linha.brush * 3;
    } else {
      drawCtx.globalCompositeOperation = "source-over";
      drawCtx.strokeStyle = linha.color;
      drawCtx.lineWidth = linha.brush;
    }
    drawCtx.stroke();
  });

  // Camada de tokens (frente)
  images.filter(img => img.layer !== "map").forEach(img => {
    let el = imageCache.get(img.id);
    if (!el) {
      el = new Image();
      el.src = img.dataUrl;
      imageCache.set(img.id, el);
      el.onload = onImageLoaded;
    }
    if (el.complete && el.naturalWidth !== 0) {
      fgCtx.drawImage(el, img.x, img.y, img.w, img.h);
    }
  });

  // Pings animados
  const agora = Date.now();
  pings.forEach(ping => {
    const idade = agora - ping.ts;
    if (idade < TEMPO_PING) {
      fgCtx.save();
      let yOffset = 0;
      if (idade < 150) yOffset = -20 * (1 - idade / 150);
      let alpha = 1;
      if (idade > TEMPO_PING - 200) alpha = Math.max(0, (TEMPO_PING - idade) / 200);
      fgCtx.globalAlpha = alpha;

      const px = ping.x;
      const py = ping.y + yOffset;
      const r = 16 / zoom;
      const cy = py - r * 1.5;

      fgCtx.beginPath();
      fgCtx.arc(px, cy, r, Math.PI * 0.15, Math.PI * 0.85, true);
      fgCtx.lineTo(px, py);
      fgCtx.closePath();

      fgCtx.shadowColor = "rgba(0,0,0,0.5)";
      fgCtx.shadowBlur = 6 / zoom;
      fgCtx.shadowOffsetY = 3 / zoom;
      fgCtx.fillStyle = ping.color;
      fgCtx.fill();

      fgCtx.shadowColor = "transparent";
      fgCtx.lineWidth = 2.5 / zoom;
      fgCtx.strokeStyle = "#ffffff";
      fgCtx.stroke();

      fgCtx.beginPath();
      fgCtx.arc(px, cy, r * 0.35, 0, Math.PI * 2);
      fgCtx.fillStyle = "#ffffff";
      fgCtx.fill();
      fgCtx.restore();
    }
  });

  // Seleção e alças de redimensionamento do Mestre
  if (isMestre && tool === "select") {
    images.forEach(img => {
      if (selImg.includes(img.id)) {
        const isMap = img.layer === "map";
        const corCamada = isMap ? "#f59e0b" : "#3b82f6";
        const textoLabel = isMap ? "🗺️ Fundo" : "♟️ Frente";

        fgCtx.strokeStyle = corCamada;
        fgCtx.lineWidth = 3 / zoom;
        fgCtx.strokeRect(img.x, img.y, img.w, img.h);

        fgCtx.save();
        fgCtx.fillStyle = corCamada;
        const fontSize = 11 / zoom;
        fgCtx.font = `bold ${fontSize}px 'Segoe UI', sans-serif`;
        const txtWidth = fgCtx.measureText(textoLabel).width;
        const badgeH = 18 / zoom;
        const badgeW = txtWidth + 12 / zoom;
        const badgeX = img.x;
        const badgeY = img.y - badgeH - 3 / zoom;
        fgCtx.fillRect(badgeX, badgeY, badgeW, badgeH);
        fgCtx.fillStyle = "#ffffff";
        fgCtx.textBaseline = "middle";
        fgCtx.fillText(textoLabel, badgeX + 6 / zoom, badgeY + badgeH / 2);
        fgCtx.restore();

        const hv = HANDLE_VISUAL_PX / zoom;
        const handleX = img.x + img.w - hv;
        const handleY = img.y + img.h - hv;

        fgCtx.save();
        fgCtx.shadowColor = "rgba(0,0,0,0.5)";
        fgCtx.shadowBlur = 4 / zoom;

        fgCtx.fillStyle = "#ffffff";
        fgCtx.fillRect(handleX, handleY, hv * 2, hv * 2);

        fgCtx.strokeStyle = corCamada;
        fgCtx.lineWidth = 2 / zoom;
        fgCtx.strokeRect(handleX, handleY, hv * 2, hv * 2);

        fgCtx.fillStyle = corCamada;
        const arrowSize = hv * 0.9;
        const cx = handleX + hv;
        const cy = handleY + hv;

        fgCtx.beginPath();
        fgCtx.moveTo(cx + arrowSize * 0.15, cy + arrowSize * 0.15);
        fgCtx.lineTo(cx + arrowSize, cy + arrowSize * 0.15);
        fgCtx.lineTo(cx + arrowSize * 0.15, cy + arrowSize);
        fgCtx.closePath();
        fgCtx.fill();

        fgCtx.restore();

        const smallH = (HANDLE_VISUAL_PX * 0.65) / zoom;
        const corners = [
          { x: img.x - smallH, y: img.y - smallH },
          { x: img.x + img.w - smallH, y: img.y - smallH },
          { x: img.x - smallH, y: img.y + img.h - smallH },
        ];
        corners.forEach(corner => {
          fgCtx.fillStyle = "#ffffff";
          fgCtx.fillRect(corner.x, corner.y, smallH * 2, smallH * 2);
          fgCtx.strokeStyle = corCamada;
          fgCtx.lineWidth = 1.5 / zoom;
          fgCtx.strokeRect(corner.x, corner.y, smallH * 2, smallH * 2);
        });
      }
    });
  }

  // Borda do mundo
  fgCtx.strokeStyle = "#1f2937";
  fgCtx.lineWidth = 4 / zoom;
  fgCtx.strokeRect(0, 0, MUNDO_W, MUNDO_H);

  // Caixa de seleção
  if (isMestre && tool === "select" && selBox) {
    fgCtx.strokeStyle = "rgba(59, 130, 246, 0.8)";
    fgCtx.lineWidth = 1.5 / zoom;
    fgCtx.fillStyle = "rgba(59, 130, 246, 0.15)";
    fgCtx.fillRect(selBox.x, selBox.y, selBox.w, selBox.h);
    fgCtx.strokeRect(selBox.x, selBox.y, selBox.w, selBox.h);
  }

  bgCtx.restore();
  drawCtx.restore();
  fgCtx.restore();
}
