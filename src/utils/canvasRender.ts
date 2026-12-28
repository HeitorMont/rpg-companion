// src/utils/canvasRender.ts
import type {
  CanvasTool,
  FogStroke,
  ImageObj,
  Linha,
  PingObj,
  RulerMeasurement,
  SelectionBox,
} from "../types";

export const MUNDO_W = 2000;
export const MUNDO_H = 2000;
export const HANDLE_VISUAL_PX = 10;
export const HANDLE_HIT_PX = 22;
export const TEMPO_PING = 4000;
export const GRID_SIZE = 100;
export const METERS_PER_SQUARE = 1.5;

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

export type ResizeCorner = "nw" | "ne" | "sw" | "se";

export const getResizeHandleAt = (
  px: number,
  py: number,
  img: ImageObj,
  zoom: number,
): ResizeCorner | null => {
  const hitRadius = (HANDLE_HIT_PX * 0.78) / zoom;
  const corners: ReadonlyArray<{ corner: ResizeCorner; x: number; y: number }> = [
    { corner: "se", x: img.x + img.w, y: img.y + img.h },
    { corner: "nw", x: img.x, y: img.y },
    { corner: "ne", x: img.x + img.w, y: img.y },
    { corner: "sw", x: img.x, y: img.y + img.h },
  ];
  for (const c of corners) {
    if (Math.hypot(px - c.x, py - c.y) <= hitRadius) {
      return c.corner;
    }
  }
  return null;
};

export interface CanvasRenderParams {
  bg: HTMLCanvasElement;
  draw: HTMLCanvasElement;
  fg: HTMLCanvasElement;
  fogBuffer: HTMLCanvasElement;
  zoom: number;
  panX: number;
  panY: number;
  images: ImageObj[];
  linhas: Linha[];
  linhaAtual: Linha | null;
  isDrawing: boolean;
  showGrid: boolean;
  fogEnabled: boolean;
  fogReveals: FogStroke[];
  fogCurrent: FogStroke | null;
  ruler: RulerMeasurement | null;
  pings: PingObj[];
  isMestre: boolean;
  showNpcHp: boolean;
  tool: CanvasTool;
  selImg: string[];
  selBox: SelectionBox | null;
  imageCache: Map<string, HTMLImageElement>;
  onImageLoaded: () => void;
}

const drawFogLayer = (
  fgCtx: CanvasRenderingContext2D,
  fogBuffer: HTMLCanvasElement,
  strokes: FogStroke[],
  current: FogStroke | null,
  isMestre: boolean,
) => {
  if (fogBuffer.width !== MUNDO_W || fogBuffer.height !== MUNDO_H) {
    fogBuffer.width = MUNDO_W;
    fogBuffer.height = MUNDO_H;
  }
  const fCtx = fogBuffer.getContext("2d");
  if (!fCtx) return;

  fCtx.globalCompositeOperation = "source-over";
  fCtx.fillStyle = "#020617";
  fCtx.fillRect(0, 0, MUNDO_W, MUNDO_H);

  const allStrokes = current ? [...strokes, current] : strokes;
  fCtx.lineCap = "round";
  fCtx.lineJoin = "round";

  for (const s of allStrokes) {
    if (!s.points.length) continue;
    fCtx.globalCompositeOperation = s.mode === "reveal" ? "destination-out" : "source-over";
    fCtx.strokeStyle = "#020617";
    fCtx.fillStyle = "#020617";
    fCtx.lineWidth = s.radius * 2;

    if (s.points.length === 1) {
      fCtx.beginPath();
      fCtx.arc(s.points[0].x, s.points[0].y, s.radius, 0, Math.PI * 2);
      fCtx.fill();
    } else {
      fCtx.beginPath();
      fCtx.moveTo(s.points[0].x, s.points[0].y);
      for (let i = 1; i < s.points.length; i++) {
        fCtx.lineTo(s.points[i].x, s.points[i].y);
      }
      fCtx.stroke();
    }
  }

  fgCtx.save();
  fgCtx.globalAlpha = isMestre ? 0.58 : 1.0;
  fgCtx.drawImage(fogBuffer, 0, 0);
  fgCtx.restore();
};

export function renderCanvasFrame({
  bg,
  draw,
  fg,
  fogBuffer,
  zoom,
  panX,
  panY,
  images,
  linhas,
  linhaAtual,
  isDrawing,
  showGrid,
  fogEnabled,
  fogReveals,
  fogCurrent,
  ruler,
  pings,
  isMestre,
  showNpcHp,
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
    bgCtx.strokeStyle = "rgba(255, 255, 255, 0.14)";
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

  // Camada de tokens (frente) + borda colorida, rótulo e barra de HP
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

    if (img.borderColor) {
      fgCtx.save();
      fgCtx.strokeStyle = img.borderColor;
      fgCtx.lineWidth = 3 / zoom;
      fgCtx.strokeRect(img.x, img.y, img.w, img.h);
      fgCtx.restore();
    }

    // Barra de HP do token (Mestre sempre vê; jogadores veem tokens de jogadores ou se showNpcHp estiver ativo)
    const canShowHpBar =
      (isMestre || Boolean(img.ownerUsername) || showNpcHp) &&
      typeof img.hpMax === "number" &&
      img.hpMax > 0 &&
      typeof img.hp === "number";

    if (canShowHpBar) {
      const ratio = Math.max(0, Math.min(1, img.hp! / img.hpMax!));
      const barH = Math.max(6, 7 / zoom);
      const barY = img.y + img.h + 3 / zoom;
      fgCtx.save();
      fgCtx.fillStyle = "rgba(2, 6, 23, 0.85)";
      fgCtx.fillRect(img.x, barY, img.w, barH);
      fgCtx.fillStyle = ratio > 0.5 ? "#22c55e" : ratio > 0.25 ? "#eab308" : "#ef4444";
      fgCtx.fillRect(img.x, barY, img.w * ratio, barH);
      fgCtx.strokeStyle = "rgba(148, 163, 184, 0.45)";
      fgCtx.lineWidth = 1 / zoom;
      fgCtx.strokeRect(img.x, barY, img.w, barH);
      fgCtx.restore();
    }

    // Nome / Rótulo do token
    if (img.label && img.label.trim()) {
      fgCtx.save();
      const fontSize = Math.max(10, 12 / zoom);
      fgCtx.font = `bold ${fontSize}px 'Inter', 'Segoe UI', sans-serif`;
      const text = img.label.trim();
      const textW = fgCtx.measureText(text).width;
      const padX = 7 / zoom;
      const pillH = fontSize + 6 / zoom;
      const pillW = textW + padX * 2;
      const extraY = canShowHpBar ? Math.max(10, 12 / zoom) : 4 / zoom;
      const pillX = img.x + (img.w - pillW) / 2;
      const pillY = img.y + img.h + extraY;

      fgCtx.fillStyle = "rgba(15, 23, 42, 0.88)";
      fgCtx.fillRect(pillX, pillY, pillW, pillH);
      fgCtx.strokeStyle = img.borderColor || "rgba(148, 163, 184, 0.35)";
      fgCtx.lineWidth = 1 / zoom;
      fgCtx.strokeRect(pillX, pillY, pillW, pillH);

      fgCtx.fillStyle = "#f8fafc";
      fgCtx.textBaseline = "middle";
      fgCtx.textAlign = "center";
      fgCtx.fillText(text, img.x + img.w / 2, pillY + pillH / 2);
      fgCtx.restore();
    }
  });

  // Névoa de Guerra (acima dos mapas/desenhos/tokens, abaixo de pings, régua e UI de seleção)
  if (fogEnabled) {
    drawFogLayer(fgCtx, fogBuffer, fogReveals, fogCurrent, isMestre);
  }

  // Régua de medição ou Área de Magia (círculo)
  if (ruler) {
    const dx = ruler.end.x - ruler.start.x;
    const dy = ruler.end.y - ruler.start.y;
    const distPx = Math.hypot(dx, dy);
    const squares = distPx / GRID_SIZE;
    const meters = squares * METERS_PER_SQUARE;

    fgCtx.save();
    if (ruler.kind === "area") {
      fgCtx.beginPath();
      fgCtx.arc(ruler.start.x, ruler.start.y, Math.max(4, distPx), 0, Math.PI * 2);
      fgCtx.fillStyle = "rgba(168, 85, 247, 0.22)";
      fgCtx.fill();
      fgCtx.strokeStyle = "#c084fc";
      fgCtx.lineWidth = 3 / zoom;
      fgCtx.setLineDash([10 / zoom, 6 / zoom]);
      fgCtx.stroke();
      fgCtx.setLineDash([]);

      // Linha de raio do centro até a borda
      fgCtx.strokeStyle = "rgba(233, 213, 255, 0.7)";
      fgCtx.lineWidth = 1.5 / zoom;
      fgCtx.beginPath();
      fgCtx.moveTo(ruler.start.x, ruler.start.y);
      fgCtx.lineTo(ruler.end.x, ruler.end.y);
      fgCtx.stroke();

      fgCtx.beginPath();
      fgCtx.arc(ruler.start.x, ruler.start.y, 4 / zoom, 0, Math.PI * 2);
      fgCtx.fillStyle = "#e9d5ff";
      fgCtx.fill();

      const label = `⭕ Raio: ${squares.toFixed(1)} sq · ${meters.toFixed(1)}m`;
      const fontSize = 13 / zoom;
      fgCtx.font = `bold ${fontSize}px 'Inter', sans-serif`;
      const tw = fgCtx.measureText(label).width;
      const bw = tw + 16 / zoom;
      const bh = 24 / zoom;
      const mx = ruler.start.x;
      const my = ruler.start.y - 22 / zoom;

      fgCtx.fillStyle = "rgba(15, 23, 42, 0.94)";
      fgCtx.fillRect(mx - bw / 2, my - bh / 2, bw, bh);
      fgCtx.strokeStyle = "#a855f7";
      fgCtx.lineWidth = 1.5 / zoom;
      fgCtx.strokeRect(mx - bw / 2, my - bh / 2, bw, bh);
      fgCtx.fillStyle = "#e9d5ff";
      fgCtx.textAlign = "center";
      fgCtx.textBaseline = "middle";
      fgCtx.fillText(label, mx, my);
    } else {
      fgCtx.strokeStyle = "#f59e0b";
      fgCtx.lineWidth = 3 / zoom;
      fgCtx.setLineDash([10 / zoom, 6 / zoom]);
      fgCtx.beginPath();
      fgCtx.moveTo(ruler.start.x, ruler.start.y);
      fgCtx.lineTo(ruler.end.x, ruler.end.y);
      fgCtx.stroke();
      fgCtx.setLineDash([]);

      for (const pt of [ruler.start, ruler.end]) {
        fgCtx.beginPath();
        fgCtx.arc(pt.x, pt.y, 5 / zoom, 0, Math.PI * 2);
        fgCtx.fillStyle = "#f59e0b";
        fgCtx.fill();
        fgCtx.strokeStyle = "#0f172a";
        fgCtx.lineWidth = 2 / zoom;
        fgCtx.stroke();
      }

      const label = `${squares.toFixed(1)} sq · ${meters.toFixed(1)}m`;
      const fontSize = 13 / zoom;
      fgCtx.font = `bold ${fontSize}px 'Inter', sans-serif`;
      const tw = fgCtx.measureText(label).width;
      const mx = (ruler.start.x + ruler.end.x) / 2;
      const my = (ruler.start.y + ruler.end.y) / 2 - 18 / zoom;
      const bw = tw + 16 / zoom;
      const bh = 24 / zoom;

      fgCtx.fillStyle = "rgba(15, 23, 42, 0.94)";
      fgCtx.fillRect(mx - bw / 2, my - bh / 2, bw, bh);
      fgCtx.strokeStyle = "#f59e0b";
      fgCtx.lineWidth = 1.5 / zoom;
      fgCtx.strokeRect(mx - bw / 2, my - bh / 2, bw, bh);
      fgCtx.fillStyle = "#fbbf24";
      fgCtx.textAlign = "center";
      fgCtx.textBaseline = "middle";
      fgCtx.fillText(label, mx, my);
    }
    fgCtx.restore();
  }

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

  // Seleção e alças de redimensionamento do Mestre (visual limpo nos 4 cantos)
  if (isMestre && tool === "select") {
    images.forEach(img => {
      if (selImg.includes(img.id)) {
        const isMap = img.layer === "map";
        const corCamada = isMap ? "#fbbf24" : "#60a5fa";
        const textoLabel = isMap ? "Fundo" : "Frente";

        // Contorno duplo discreto (sombra escura + linha fina colorida) visível em qualquer mapa
        fgCtx.save();
        fgCtx.strokeStyle = "rgba(2, 6, 23, 0.65)";
        fgCtx.lineWidth = 3.5 / zoom;
        fgCtx.strokeRect(img.x, img.y, img.w, img.h);
        fgCtx.strokeStyle = corCamada;
        fgCtx.lineWidth = 1.6 / zoom;
        fgCtx.strokeRect(img.x, img.y, img.w, img.h);
        fgCtx.restore();

        // Pílula discreta arredondada no topo esquerdo
        fgCtx.save();
        const fontSize = 10.5 / zoom;
        fgCtx.font = `600 ${fontSize}px 'Inter', 'Segoe UI', sans-serif`;
        const dotR = 3 / zoom;
        const padX = 7 / zoom;
        const gap = 5 / zoom;
        const txtWidth = fgCtx.measureText(textoLabel).width;
        const badgeH = 18 / zoom;
        const badgeW = padX + dotR * 2 + gap + txtWidth + padX;
        const badgeX = img.x;
        const badgeY = img.y - badgeH - 7 / zoom;
        const radius = 6 / zoom;

        fgCtx.shadowColor = "rgba(0, 0, 0, 0.45)";
        fgCtx.shadowBlur = 6 / zoom;
        fgCtx.fillStyle = "rgba(15, 23, 42, 0.88)";
        fgCtx.beginPath();
        fgCtx.roundRect(badgeX, badgeY, badgeW, badgeH, radius);
        fgCtx.fill();
        fgCtx.shadowBlur = 0;
        fgCtx.strokeStyle = isMap ? "rgba(251, 191, 36, 0.55)" : "rgba(96, 165, 250, 0.55)";
        fgCtx.lineWidth = 1 / zoom;
        fgCtx.stroke();

        // Pontinho indicador de camada
        fgCtx.beginPath();
        fgCtx.arc(badgeX + padX + dotR, badgeY + badgeH / 2, dotR, 0, Math.PI * 2);
        fgCtx.fillStyle = corCamada;
        fgCtx.fill();

        fgCtx.fillStyle = "#e2e8f0";
        fgCtx.textBaseline = "middle";
        fgCtx.textAlign = "left";
        fgCtx.fillText(textoLabel, badgeX + padX + dotR * 2 + gap, badgeY + badgeH / 2);
        fgCtx.restore();

        // 4 alças circulares minimalistas (todos os 4 cantos redimensionáveis)
        const handleR = 5.5 / zoom;
        const corners = [
          { x: img.x, y: img.y },
          { x: img.x + img.w, y: img.y },
          { x: img.x, y: img.y + img.h },
          { x: img.x + img.w, y: img.y + img.h },
        ];
        fgCtx.save();
        fgCtx.shadowColor = "rgba(0, 0, 0, 0.5)";
        fgCtx.shadowBlur = 4 / zoom;
        corners.forEach(corner => {
          fgCtx.beginPath();
          fgCtx.arc(corner.x, corner.y, handleR, 0, Math.PI * 2);
          fgCtx.fillStyle = "#ffffff";
          fgCtx.fill();
          fgCtx.strokeStyle = corCamada;
          fgCtx.lineWidth = 1.8 / zoom;
          fgCtx.stroke();
        });
        fgCtx.restore();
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
