// src/hooks/useCanvas.ts
import { useState, useRef, useEffect, useCallback, useLayoutEffect } from "react";
import type { ChangeEvent, MouseEvent as ReactMouseEvent, RefObject, TouchEvent as ReactTouchEvent } from "react";
import type { RealtimeChannel } from "@supabase/supabase-js";
import type {
  CanvasTool,
  Character,
  FogStroke,
  ImageObj,
  Linha,
  PingObj,
  RulerMeasurement,
  SelectionBox,
} from "../types";
import { supabase } from "../lib/supabase";
import { playPingSound } from "../utils/soundFx";
import {
  MUNDO_W,
  MUNDO_H,
  TEMPO_PING,
  GRID_SIZE,
  clampCamera,
  getPinchCenter,
  getPinchDistance,
  getResizeHandleAt,
  renderCanvasFrame,
} from "../utils/canvasRender";
import type { ResizeCorner } from "../utils/canvasRender";

const mkId = () => Math.random().toString(36).slice(2) + Date.now().toString(36);
const EMPTY_IDS: string[] = [];
const SNAP_STEP = GRID_SIZE / 2; // 50px (meia grade para alinhamento natural)

export type CanvasPointerEvent = ReactMouseEvent<HTMLDivElement> | ReactTouchEvent<HTMLDivElement>;

export interface CanvasDomRefs {
  bgRef: RefObject<HTMLCanvasElement | null>;
  drawRef: RefObject<HTMLCanvasElement | null>;
  fgRef: RefObject<HTMLCanvasElement | null>;
  contRef: RefObject<HTMLDivElement | null>;
}

interface CanvasFastPayload {
  images?: ImageObj[];
  drawings?: Linha[];
  showGrid?: boolean;
  fogEnabled?: boolean;
  fogReveals?: FogStroke[];
  mapLocked?: boolean;
  allowPlayerTokenMove?: boolean;
}

const isTouchEvent = (e: CanvasPointerEvent): e is ReactTouchEvent<HTMLDivElement> => "touches" in e;
const BASE_PLAYER_TOOLS: ReadonlyArray<CanvasTool> = ["pan", "ping", "ruler", "area"];

const nextCloneLabel = (label?: string): string | undefined => {
  if (!label || !label.trim()) return label;
  const trimmed = label.trim();
  const match = trimmed.match(/^(.*?)(?:\s+(\d+))$/);
  if (match) {
    return `${match[1]} ${parseInt(match[2], 10) + 1}`;
  }
  return `${trimmed} 2`;
};

export function useCanvas(
  lobbyId: string,
  isMestre: boolean,
  isEsp: boolean,
  showNpcHp: boolean,
  username: string,
  isCanvasVisible: boolean,
  refs: CanvasDomRefs,
  onNotify?: (msg: string, variant?: "info" | "success" | "warning" | "error") => void,
) {
  const { bgRef, drawRef, fgRef, contRef } = refs;

  const [tool, setTool] = useState<CanvasTool>(isMestre ? "pen" : "pan");
  const [color, setColor] = useState("#ef4444");
  const [brush, setBrush] = useState(5);
  const [eraserSize, setEraserSize] = useState(12);
  const [fogBrush, setFogBrush] = useState(110);
  const [linhas, setLinhas] = useState<Linha[]>([]);
  const [images, setImages] = useState<ImageObj[]>([]);
  const [selImg, setSelImg] = useState<string[]>([]);
  const [selBox, setSelBox] = useState<SelectionBox | null>(null);
  const [showGrid, setShowGrid] = useState(false);
  const [snapToGrid, setSnapToGrid] = useState(false);
  const [mapLocked, setMapLocked] = useState(false);
  const [allowPlayerTokenMove, setAllowPlayerTokenMove] = useState(true);
  const [fogEnabled, setFogEnabled] = useState(false);
  const [fogReveals, setFogReveals] = useState<FogStroke[]>([]);
  const [ruler, setRuler] = useState<RulerMeasurement | null>(null);
  const [pings, setPings] = useState<PingObj[]>([]);
  const [libraryItems, setLibraryItems] = useState<Array<{ name: string; url: string }>>([]);

  const [zoom, setZoom] = useState(1);
  const [panX, setPanX] = useState(0);
  const [panY, setPanY] = useState(0);
  const [hoverResizeCorner, setHoverResizeCorner] = useState<ResizeCorner | null>(null);

  const playerAllowedTool = !isEsp && (BASE_PLAYER_TOOLS.includes(tool) || (allowPlayerTokenMove && tool === "select"));
  const activeTool: CanvasTool = isEsp ? "pan" : (!isMestre && !playerAllowedTool ? "pan" : tool);
  const activeSelImg = isMestre || (!isEsp && allowPlayerTokenMove) ? selImg : EMPTY_IDS;

  const drawing = useRef(false);
  const fogging = useRef(false);
  const measuring = useRef(false);
  const panning = useRef(false);
  const movingTokens = useRef(false);
  const hydratedRef = useRef(false);

  const resizingImg = useRef<{
    id: string;
    corner: ResizeCorner;
    startMouseX: number;
    startMouseY: number;
    startX: number;
    startY: number;
    startW: number;
    startH: number;
  } | null>(null);

  const lastPingTs = useRef<number>(0);
  const pingsRef = useRef<PingObj[]>([]);

  const zoomRef = useRef(1);
  const panXRef = useRef(0);
  const panYRef = useRef(0);
  const linhasRef = useRef<Linha[]>([]);
  const imagesRef = useRef<ImageObj[]>([]);
  const selImgRef = useRef<string[]>([]);
  const toolRef = useRef<CanvasTool>(activeTool);
  const selBoxRef = useRef<SelectionBox | null>(null);
  const showGridRef = useRef(false);
  const snapToGridRef = useRef(false);
  const mapLockedRef = useRef(false);
  const allowPlayerTokenMoveRef = useRef(true);
  const fogEnabledRef = useRef(false);
  const fogRevealsRef = useRef<FogStroke[]>([]);
  const fogBrushRef = useRef(110);
  const rulerRef = useRef<RulerMeasurement | null>(null);
  const imageCache = useRef<Map<string, HTMLImageElement>>(new Map());
  const fogBufferRef = useRef<HTMLCanvasElement | null>(null);

  const lastTouchDistance = useRef<number | null>(null);
  const lastTouchCenter = useRef<{ x: number; y: number } | null>(null);

  const lastP = useRef<{ x: number; y: number } | null>(null);
  const startPan = useRef<{ x: number; y: number } | null>(null);
  const startTokenPos = useRef<Record<string, { x: number; y: number }>>({});
  const selStartMundo = useRef<{ x: number; y: number } | null>(null);
  const linhaAtual = useRef<Linha | null>(null);
  const fogAtual = useRef<FogStroke | null>(null);

  const broadcastRef = useRef<RealtimeChannel | null>(null);
  const lastBroadcast = useRef(0);
  const lastPlayerMoveSent = useRef(0);
  const lastSentState = useRef<{
    images: ImageObj[];
    linhas: Linha[];
    showGrid: boolean;
    fogEnabled: boolean;
    fogReveals: FogStroke[];
    mapLocked: boolean;
    allowPlayerTokenMove: boolean;
  } | null>(null);

  useLayoutEffect(() => { zoomRef.current = zoom; }, [zoom]);
  useLayoutEffect(() => { panXRef.current = panX; }, [panX]);
  useLayoutEffect(() => { panYRef.current = panY; }, [panY]);
  useLayoutEffect(() => { linhasRef.current = linhas; }, [linhas]);
  useLayoutEffect(() => { imagesRef.current = images; }, [images]);
  useLayoutEffect(() => { selImgRef.current = activeSelImg; }, [activeSelImg]);
  useLayoutEffect(() => { toolRef.current = activeTool; }, [activeTool]);
  useLayoutEffect(() => { selBoxRef.current = selBox; }, [selBox]);
  useLayoutEffect(() => { showGridRef.current = showGrid; }, [showGrid]);
  useLayoutEffect(() => { snapToGridRef.current = snapToGrid; }, [snapToGrid]);
  useLayoutEffect(() => { mapLockedRef.current = mapLocked; }, [mapLocked]);
  useLayoutEffect(() => { allowPlayerTokenMoveRef.current = allowPlayerTokenMove; }, [allowPlayerTokenMove]);
  useLayoutEffect(() => { fogEnabledRef.current = fogEnabled; }, [fogEnabled]);
  useLayoutEffect(() => { fogRevealsRef.current = fogReveals; }, [fogReveals]);
  useLayoutEffect(() => { fogBrushRef.current = fogBrush; }, [fogBrush]);
  useLayoutEffect(() => { rulerRef.current = ruler; }, [ruler]);
  useLayoutEffect(() => { pingsRef.current = pings; }, [pings]);

  // Limpa cache de imagens removidas
  useEffect(() => {
    const idsAtuais = new Set(images.map(i => i.id));
    for (const id of imageCache.current.keys()) {
      if (!idsAtuais.has(id)) {
        imageCache.current.delete(id);
      }
    }
  }, [images]);

  const travarCamera = useCallback((alvoX: number, alvoY: number, zoomAtual: number) => {
    const cv = bgRef.current;
    const telaW = cv ? cv.width : window.innerWidth;
    const telaH = cv ? cv.height : window.innerHeight;
    return clampCamera(alvoX, alvoY, zoomAtual, telaW, telaH);
  }, [bgRef]);

  const renderizarTelaCompleta = useCallback(() => {
    const bg = bgRef.current;
    const draw = drawRef.current;
    const fg = fgRef.current;
    if (!bg || !draw || !fg) return;

    if (!fogBufferRef.current) {
      fogBufferRef.current = document.createElement("canvas");
    }
    const fogBuffer = fogBufferRef.current;

    const redraw = () => {
      const b = bgRef.current;
      const d = drawRef.current;
      const f = fgRef.current;
      if (!b || !d || !f) return;
      renderCanvasFrame({
        bg: b,
        draw: d,
        fg: f,
        fogBuffer,
        zoom: zoomRef.current,
        panX: panXRef.current,
        panY: panYRef.current,
        images: imagesRef.current,
        linhas: linhasRef.current,
        linhaAtual: linhaAtual.current,
        isDrawing: drawing.current,
        showGrid: showGridRef.current,
        fogEnabled: fogEnabledRef.current,
        fogReveals: fogRevealsRef.current,
        fogCurrent: fogAtual.current,
        ruler: rulerRef.current,
        pings: pingsRef.current,
        isMestre,
        showNpcHp,
        tool: toolRef.current,
        selImg: selImgRef.current,
        selBox: selBoxRef.current,
        imageCache: imageCache.current,
        onImageLoaded: redraw,
      });
    };

    redraw();
  }, [bgRef, drawRef, fgRef, isMestre, showNpcHp]);

  useEffect(() => {
    renderizarTelaCompleta();
  }, [
    linhas,
    images,
    zoom,
    panX,
    panY,
    selBox,
    showGrid,
    fogEnabled,
    fogReveals,
    ruler,
    activeSelImg,
    activeTool,
    renderizarTelaCompleta,
  ]);

  // Loop de animação dos pings
  useEffect(() => {
    if (pings.length === 0) return;
    let animationFrame = 0;
    const renderLoop = () => {
      renderizarTelaCompleta();
      const agora = Date.now();
      if (pingsRef.current.some(p => agora - p.ts < TEMPO_PING)) {
        animationFrame = requestAnimationFrame(renderLoop);
      } else {
        setPings([]);
      }
    };
    animationFrame = requestAnimationFrame(renderLoop);
    return () => cancelAnimationFrame(animationFrame);
  }, [pings, renderizarTelaCompleta]);

  // Busca estado inicial do mapa quando o Mestre entra na sala
  useEffect(() => {
    if (!isMestre) return;
    let active = true;
    hydratedRef.current = false;

    (async () => {
      try {
        const { data } = await supabase
          .from("canvas_state")
          .select("images, drawings, show_grid, fog_enabled, fog_reveals, map_locked, allow_player_token_move")
          .eq("lobby_id", lobbyId)
          .maybeSingle();

        if (!active) return;
        if (data) {
          const loadedImages = (data.images as ImageObj[] | null) ?? [];
          const loadedLinhas = (data.drawings as Linha[] | null) ?? [];
          const loadedGrid = Boolean(data.show_grid);
          const loadedFogEnabled = Boolean(data.fog_enabled);
          const loadedFogReveals = (data.fog_reveals as FogStroke[] | null) ?? [];
          const loadedMapLocked = Boolean(data.map_locked);
          const loadedAllowPlayerMove = data.allow_player_token_move !== false;
          setImages(loadedImages);
          setLinhas(loadedLinhas);
          setShowGrid(loadedGrid);
          setFogEnabled(loadedFogEnabled);
          setFogReveals(loadedFogReveals);
          setMapLocked(loadedMapLocked);
          setAllowPlayerTokenMove(loadedAllowPlayerMove);
          lastSentState.current = {
            images: loadedImages,
            linhas: loadedLinhas,
            showGrid: loadedGrid,
            fogEnabled: loadedFogEnabled,
            fogReveals: loadedFogReveals,
            mapLocked: loadedMapLocked,
            allowPlayerTokenMove: loadedAllowPlayerMove,
          };
        }
      } catch (err) {
        console.warn("Erro ao carregar estado do canvas:", err);
      } finally {
        if (active) hydratedRef.current = true;
      }
    })();

    return () => { active = false; };
  }, [isMestre, lobbyId]);

  // Motor de sincronização em tempo real do Mestre
  useEffect(() => {
    if (!isMestre || !hydratedRef.current) return;

    let tFast: ReturnType<typeof setTimeout> | undefined;
    const dispararBroadcast = () => {
      if (broadcastRef.current) {
        const prev = lastSentState.current;
        const payload: CanvasFastPayload = {};
        if (!prev || prev.images !== images) payload.images = images;
        if (!prev || prev.linhas !== linhas) payload.drawings = linhas;
        if (!prev || prev.showGrid !== showGrid) payload.showGrid = showGrid;
        if (!prev || prev.fogEnabled !== fogEnabled) payload.fogEnabled = fogEnabled;
        if (!prev || prev.fogReveals !== fogReveals) payload.fogReveals = fogReveals;
        if (!prev || prev.mapLocked !== mapLocked) payload.mapLocked = mapLocked;
        if (!prev || prev.allowPlayerTokenMove !== allowPlayerTokenMove) payload.allowPlayerTokenMove = allowPlayerTokenMove;

        if (Object.keys(payload).length > 0) {
          void broadcastRef.current.send({
            type: "broadcast",
            event: "canvas_fast",
            payload,
          });
          lastSentState.current = { images, linhas, showGrid, fogEnabled, fogReveals, mapLocked, allowPlayerTokenMove };
        }
      }
      lastBroadcast.current = Date.now();
    };

    if (Date.now() - lastBroadcast.current > 80) {
      dispararBroadcast();
    } else {
      tFast = setTimeout(dispararBroadcast, 80);
    }

    const tSlow = setTimeout(async () => {
      try {
        const { error } = await supabase
          .from("canvas_state")
          .upsert({
            lobby_id: lobbyId,
            images,
            drawings: linhas,
            show_grid: showGrid,
            fog_enabled: fogEnabled,
            fog_reveals: fogReveals,
            map_locked: mapLocked,
            allow_player_token_move: allowPlayerTokenMove,
            ts: Date.now(),
          });
        if (error) console.error("Erro ao salvar no Supabase:", error);
      } catch (e) {
        console.error("Falha na sincronia do Canvas:", e);
      }
    }, 1800);

    return () => {
      if (tFast) clearTimeout(tFast);
      clearTimeout(tSlow);
    };
  }, [images, linhas, showGrid, fogEnabled, fogReveals, mapLocked, allowPlayerTokenMove, isMestre, lobbyId]);

  // Canal de sincronia ao vivo (mantém conexão ativa mesmo ao trocar de aba no mobile)
  useEffect(() => {
    let active = true;

    if (!isMestre) {
      (async () => {
        try {
          const { data } = await supabase
            .from("canvas_state")
            .select("images, drawings, show_grid, fog_enabled, fog_reveals, map_locked, allow_player_token_move")
            .eq("lobby_id", lobbyId)
            .maybeSingle();
          if (!active || !data) return;
          if (data.images) setImages(data.images as ImageObj[]);
          if (data.drawings) setLinhas(data.drawings as Linha[]);
          if (data.show_grid !== undefined) setShowGrid(Boolean(data.show_grid));
          if (data.fog_enabled !== undefined) setFogEnabled(Boolean(data.fog_enabled));
          if (data.fog_reveals) setFogReveals(data.fog_reveals as FogStroke[]);
          if (data.map_locked !== undefined) setMapLocked(Boolean(data.map_locked));
          if (data.allow_player_token_move !== undefined) setAllowPlayerTokenMove(Boolean(data.allow_player_token_move));
        } catch (err) {
          console.warn("Erro ao carregar canvas para jogador:", err);
        }
      })();
    }

    const canal = supabase.channel(`mesa_live_${lobbyId}`);

    if (!isMestre) {
      canal.on("broadcast", { event: "canvas_fast" }, (msg) => {
        const payload = msg.payload as CanvasFastPayload | undefined;
        if (!payload) return;
        if (payload.images !== undefined) setImages(payload.images);
        if (payload.drawings !== undefined) setLinhas(payload.drawings);
        if (payload.showGrid !== undefined) setShowGrid(payload.showGrid);
        if (payload.fogEnabled !== undefined) setFogEnabled(payload.fogEnabled);
        if (payload.fogReveals !== undefined) setFogReveals(payload.fogReveals);
        if (payload.mapLocked !== undefined) setMapLocked(payload.mapLocked);
        if (payload.allowPlayerTokenMove !== undefined) setAllowPlayerTokenMove(payload.allowPlayerTokenMove);
      });
    }

    // Todos na sala aplicam movimento de token do jogador instantaneamente (Mestre persiste no banco)
    canal.on("broadcast", { event: "player_token_move" }, (msg) => {
      if (!allowPlayerTokenMoveRef.current) return;
      const payload = msg.payload as { id: string; x: number; y: number; username: string } | undefined;
      if (!payload) return;
      setImages(prev =>
        prev.map(img =>
          img.id === payload.id && img.ownerUsername === payload.username
            ? { ...img, x: payload.x, y: payload.y }
            : img,
        ),
      );
    });

    canal.on("broadcast", { event: "canvas_ping" }, (msg) => {
      const payload = msg.payload as PingObj | undefined;
      if (!payload) return;
      const pingSeguro: PingObj = { ...payload, ts: Date.now() };
      setPings(prev => [...prev, pingSeguro]);
      playPingSound();
    });

    canal.subscribe((status) => {
      if (status === "SUBSCRIBED") {
        broadcastRef.current = canal;
      }
    });

    return () => {
      active = false;
      if (broadcastRef.current === canal) {
        broadcastRef.current = null;
      }
      void supabase.removeChannel(canal);
    };
  }, [isMestre, lobbyId]);

  // ResizeObserver
  useEffect(() => {
    const container = contRef.current;
    if (!isCanvasVisible || !container) return;
    const ro = new ResizeObserver(entries => {
      for (const e of entries) {
        const w = Math.round(e.contentRect.width);
        const h = Math.round(e.contentRect.height);
        if (w < 1 || h < 1) continue;
        if (bgRef.current) { bgRef.current.width = w; bgRef.current.height = h; }
        if (drawRef.current) { drawRef.current.width = w; drawRef.current.height = h; }
        if (fgRef.current) { fgRef.current.width = w; fgRef.current.height = h; }
        renderizarTelaCompleta();
      }
    });
    ro.observe(container);
    return () => ro.disconnect();
  }, [isCanvasVisible, bgRef, drawRef, fgRef, contRef, renderizarTelaCompleta]);

  // Zoom via scroll do mouse
  useEffect(() => {
    const el = contRef.current;
    if (!el || !isCanvasVisible) return;
    const handleWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      const mouseX = e.clientX - rect.left;
      const mouseY = e.clientY - rect.top;
      const mundoX = (mouseX - panXRef.current) / zoomRef.current;
      const mundoY = (mouseY - panYRef.current) / zoomRef.current;
      const fator = e.deltaY < 0 ? 1.1 : 1 / 1.1;
      const novoZoom = Math.min(Math.max(zoomRef.current * fator, 0.15), 4);
      const novoPanX = mouseX - mundoX * novoZoom;
      const novoPanY = mouseY - mundoY * novoZoom;
      const limite = travarCamera(novoPanX, novoPanY, novoZoom);
      setZoom(novoZoom);
      setPanX(limite.x);
      setPanY(limite.y);
    };
    el.addEventListener("wheel", handleWheel, { passive: false });
    return () => el.removeEventListener("wheel", handleWheel);
  }, [isCanvasVisible, contRef, travarCamera]);

  // Storage helpers
  const deleteImagesFromStorage = useCallback(async (imagesToDelete: ImageObj[]) => {
    const paths = imagesToDelete
      .filter(img => img.dataUrl.includes("/canvas_images/"))
      .map(img => img.dataUrl.split("/canvas_images/")[1])
      .filter(Boolean);

    if (paths.length > 0) {
      try {
        await supabase.storage.from("canvas_images").remove(paths);
      } catch (err) {
        console.error("Erro ao eliminar imagens do Cofre:", err);
      }
    }
  }, []);

  const deleteSelectedImages = useCallback(async () => {
    const selectedIds = selImgRef.current;
    if (selectedIds.length === 0) return;
    const toDelete = imagesRef.current.filter(img => selectedIds.includes(img.id));
    await deleteImagesFromStorage(toDelete);
    setImages(prev => prev.filter(img => !selectedIds.includes(img.id)));
    setSelImg([]);
  }, [deleteImagesFromStorage]);

  const updateSelectedImages = useCallback((patch: Partial<ImageObj>) => {
    const selectedIds = selImgRef.current;
    if (selectedIds.length === 0) return;
    setImages(prev => prev.map(img => (selectedIds.includes(img.id) ? { ...img, ...patch } : img)));
  }, []);

  const reorderSelectedImages = useCallback((direction: "up" | "down") => {
    const selectedIds = selImgRef.current;
    if (selectedIds.length === 0) return;

    setImages(prev => {
      const next = [...prev];
      const isMapLayer = (img: ImageObj) => img.layer === "map";

      for (const targetIsMap of [true, false]) {
        const layerIndices: number[] = [];
        next.forEach((img, idx) => {
          if (isMapLayer(img) === targetIsMap) layerIndices.push(idx);
        });

        if (direction === "up") {
          for (let k = layerIndices.length - 2; k >= 0; k--) {
            const curIdx = layerIndices[k];
            const nextIdx = layerIndices[k + 1];
            if (selectedIds.includes(next[curIdx].id) && !selectedIds.includes(next[nextIdx].id)) {
              [next[curIdx], next[nextIdx]] = [next[nextIdx], next[curIdx]];
            }
          }
        } else {
          for (let k = 1; k < layerIndices.length; k++) {
            const curIdx = layerIndices[k];
            const prevIdx = layerIndices[k - 1];
            if (selectedIds.includes(next[curIdx].id) && !selectedIds.includes(next[prevIdx].id)) {
              [next[curIdx], next[prevIdx]] = [next[prevIdx], next[curIdx]];
            }
          }
        }
      }

      return next;
    });
  }, []);

  const cloneSelectedImages = useCallback(() => {
    const selectedIds = selImgRef.current;
    if (selectedIds.length === 0) return;
    const originals = imagesRef.current.filter(img => selectedIds.includes(img.id));
    if (originals.length === 0) return;

    const clones: ImageObj[] = originals.map(img => ({
      ...img,
      id: mkId(),
      x: Math.min(MUNDO_W - img.w, img.x + 35),
      y: Math.min(MUNDO_H - img.h, img.y + 35),
      label: nextCloneLabel(img.label),
    }));
    setImages(prev => [...prev, ...clones]);
    setSelImg(clones.map(c => c.id));
    onNotify?.(`${clones.length} token(s) clonado(s)!`, "success");
  }, [onNotify]);

  const loadLibrary = useCallback(async () => {
    try {
      const { data, error } = await supabase.storage.from("canvas_images").list(lobbyId, { limit: 40 });
      if (error || !data) return;
      const items = data
        .filter(f => f.name && !f.name.startsWith("."))
        .map(f => {
          const { data: pub } = supabase.storage.from("canvas_images").getPublicUrl(`${lobbyId}/${f.name}`);
          return { name: f.name, url: pub.publicUrl };
        });
      setLibraryItems(items);
    } catch (err) {
      console.warn("Erro ao carregar biblioteca da sala:", err);
    }
  }, [lobbyId]);

  const addImageFromUrl = useCallback((url: string, options?: Partial<ImageObj>) => {
    const id = mkId();
    const w = options?.w ?? 120;
    const h = options?.h ?? 120;
    const cv = bgRef.current;
    const cx = cv ? Math.round(((cv.width / 2) - panXRef.current) / zoomRef.current - w / 2) : Math.round((MUNDO_W - w) / 2);
    const cy = cv ? Math.round(((cv.height / 2) - panYRef.current) / zoomRef.current - h / 2) : Math.round((MUNDO_H - h) / 2);
    const x = Math.max(20, Math.min(MUNDO_W - w - 20, cx));
    const y = Math.max(20, Math.min(MUNDO_H - h - 20, cy));
    setImages(prev => [...prev, { id, dataUrl: url, x, y, w, h, layer: "token", ...options }]);
    setTool("select");
    setSelImg([id]);
  }, [bgRef]);

  const spawnTokenFromCharacter = useCallback((char: Character) => {
    if (!char.avatarUrl) {
      onNotify?.("Esse personagem ainda não tem avatar cadastrado.", "warning");
      return;
    }
    addImageFromUrl(char.avatarUrl, {
      w: 100,
      h: 100,
      label: char.name,
      hp: char.hp,
      hpMax: char.hpMax,
      ownerUsername: char.owner,
      borderColor: "#3b82f6",
    });
    onNotify?.(`Token de ${char.name} adicionado ao mapa!`, "success");
  }, [addImageFromUrl, onNotify]);

  const exportCanvasPng = useCallback((lobbyName: string) => {
    const bg = bgRef.current;
    const draw = drawRef.current;
    const fg = fgRef.current;
    if (!bg || !draw || !fg) return;
    try {
      const out = document.createElement("canvas");
      out.width = bg.width;
      out.height = bg.height;
      const ctx = out.getContext("2d");
      if (!ctx) return;
      ctx.fillStyle = "#0b0f19";
      ctx.fillRect(0, 0, out.width, out.height);
      ctx.drawImage(bg, 0, 0);
      ctx.drawImage(draw, 0, 0);
      ctx.drawImage(fg, 0, 0);
      const url = out.toDataURL("image/png");
      const a = document.createElement("a");
      const safe = (lobbyName || "mesa").toLowerCase().replace(/[^a-z0-9_-]+/g, "-");
      a.href = url;
      a.download = `mapa-${safe}.png`;
      a.click();
      onNotify?.("Mapa exportado em PNG!", "success");
    } catch {
      onNotify?.("Não foi possível exportar o mapa.", "error");
    }
  }, [bgRef, drawRef, fgRef, onNotify]);

  const undoLastStroke = useCallback(() => {
    if (toolRef.current === "fog_reveal" || toolRef.current === "fog_hide") {
      setFogReveals(prev => (prev.length > 0 ? prev.slice(0, -1) : prev));
    } else {
      setLinhas(prev => (prev.length > 0 ? prev.slice(0, -1) : prev));
    }
  }, []);

  const resetFog = useCallback(() => {
    setFogReveals([]);
    onNotify?.("Mapa inteiro coberto pela névoa.", "info");
  }, [onNotify]);

  const revealAllFog = useCallback(() => {
    setFogReveals([
      {
        id: mkId(),
        mode: "reveal",
        radius: Math.max(MUNDO_W, MUNDO_H),
        points: [{ x: MUNDO_W / 2, y: MUNDO_H / 2 }],
      },
    ]);
    onNotify?.("Mapa inteiro descoberto! Use 🌑 Ocultar se quiser esconder apenas alguma sala.", "info");
  }, [onNotify]);

  const resetCamera = useCallback(() => {
    setZoom(1);
    setPanX(0);
    setPanY(0);
  }, []);

  const clearCv = useCallback(async () => {
    await deleteImagesFromStorage(imagesRef.current);
    setImages([]);
    setSelImg([]);
    setLinhas([]);
    setFogReveals([]);
    setFogEnabled(false);
    linhasRef.current = [];
    imageCache.current.clear();

    if (broadcastRef.current) {
      void broadcastRef.current.send({
        type: "broadcast",
        event: "canvas_fast",
        payload: {
          images: [],
          drawings: [],
          showGrid: showGridRef.current,
          fogEnabled: false,
          fogReveals: [],
          mapLocked: mapLockedRef.current,
          allowPlayerTokenMove: allowPlayerTokenMoveRef.current,
        },
      });
      lastSentState.current = {
        images: [],
        linhas: [],
        showGrid: showGridRef.current,
        fogEnabled: false,
        fogReveals: [],
        mapLocked: mapLockedRef.current,
        allowPlayerTokenMove: allowPlayerTokenMoveRef.current,
      };
    }

    try {
      await supabase.from("canvas_state").upsert({
        lobby_id: lobbyId,
        drawings: [],
        images: [],
        show_grid: showGridRef.current,
        fog_enabled: false,
        fog_reveals: [],
        map_locked: mapLockedRef.current,
        allow_player_token_move: allowPlayerTokenMoveRef.current,
        ts: Date.now(),
      });
      onNotify?.("Canvas limpo com sucesso.", "success");
    } catch (err) {
      console.error("Erro ao limpar canvas no servidor:", err);
      onNotify?.("Erro ao limpar canvas no servidor.", "error");
    }
  }, [deleteImagesFromStorage, lobbyId, onNotify]);

  // Atalhos de teclado do Mestre (Ctrl+Z, Ctrl+D clonar, Delete/Backspace)
  useEffect(() => {
    if (!isMestre || !isCanvasVisible) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)) {
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        undoLastStroke();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "d" && selImgRef.current.length > 0) {
        e.preventDefault();
        cloneSelectedImages();
      } else if ((e.key === "Delete" || e.key === "Backspace") && selImgRef.current.length > 0) {
        e.preventDefault();
        void deleteSelectedImages();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isMestre, isCanvasVisible, undoLastStroke, cloneSelectedImages, deleteSelectedImages]);

  // Colar imagem com Ctrl+V (Mestre)
  useEffect(() => {
    if (!isMestre || !isCanvasVisible) return;
    const handlePaste = async (e: ClipboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA")) return;
      const items = e.clipboardData?.items;
      if (!items) return;
      for (let i = 0; i < items.length; i++) {
        if (items[i].type.indexOf("image") !== -1) {
          const blob = items[i].getAsFile();
          if (!blob) continue;

          const tempUrl = URL.createObjectURL(blob);
          const img = new Image();

          img.onload = async () => {
            const scale = Math.min(1, 300 / Math.max(img.width, img.height, 1));
            const w = Math.round(img.width * scale);
            const h = Math.round(img.height * scale);
            const x = 100;
            const y = 100;
            const id = mkId();
            const filePath = `${lobbyId}/${id}.png`;

            try {
              const { error } = await supabase.storage.from("canvas_images").upload(filePath, blob);
              if (error) throw error;

              const { data } = supabase.storage.from("canvas_images").getPublicUrl(filePath);
              setImages(prev => [...prev, { id, x, y, w, h, dataUrl: data.publicUrl, layer: "token" }]);
              onNotify?.("Imagem colada no mapa!", "success");
            } catch (err) {
              console.error("Falha ao colar e enviar imagem:", err);
              onNotify?.("Não foi possível enviar a imagem colada.", "error");
            } finally {
              URL.revokeObjectURL(tempUrl);
            }
          };
          img.src = tempUrl;
          break;
        }
      }
    };
    window.addEventListener("paste", handlePaste);
    return () => window.removeEventListener("paste", handlePaste);
  }, [isMestre, isCanvasVisible, lobbyId, onNotify]);

  const dispararPing = useCallback((px: number, py: number, cor: string) => {
    const newPing: PingObj = { id: mkId(), x: px, y: py, color: cor, ts: Date.now() };
    setPings(prev => [...prev, newPing]);
    if (broadcastRef.current) {
      void broadcastRef.current.send({ type: "broadcast", event: "canvas_ping", payload: newPing });
    }
  }, []);

  const simulatePing = useCallback(() => {
    const cv = bgRef.current;
    const centerScreenX = cv ? cv.width / 2 : 400;
    const centerScreenY = cv ? cv.height / 2 : 300;
    const worldX = Math.max(80, Math.min(MUNDO_W - 80, (centerScreenX - panXRef.current) / zoomRef.current + (Math.random() - 0.5) * 180));
    const worldY = Math.max(80, Math.min(MUNDO_H - 80, (centerScreenY - panYRef.current) / zoomRef.current + (Math.random() - 0.5) * 180));
    dispararPing(worldX, worldY, "#a855f7");
  }, [bgRef, dispararPing]);

  const obterPosicaoMundo = useCallback((e: CanvasPointerEvent) => {
    const cv = bgRef.current;
    if (!cv) return { x: 0, y: 0, screenX: 0, screenY: 0 };
    const rect = cv.getBoundingClientRect();
    const src = isTouchEvent(e) ? e.touches[0] : e;
    if (!src) return { x: 0, y: 0, screenX: 0, screenY: 0 };
    const screenX = src.clientX - rect.left;
    const screenY = src.clientY - rect.top;
    return {
      x: (screenX - panXRef.current) / zoomRef.current,
      y: (screenY - panYRef.current) / zoomRef.current,
      screenX,
      screenY,
    };
  }, [bgRef]);

  const onDown = useCallback((e: CanvasPointerEvent) => {
    if (isTouchEvent(e) && e.touches.length === 2) {
      lastTouchDistance.current = getPinchDistance(e.touches);
      lastTouchCenter.current = getPinchCenter(e.touches);
      return;
    }

    const p = obterPosicaoMundo(e);
    lastP.current = { x: p.x, y: p.y };

    if (toolRef.current === "ping") {
      if (isEsp) return;
      const agora = Date.now();
      if (agora - lastPingTs.current < TEMPO_PING) return;
      lastPingTs.current = agora;
      dispararPing(p.x, p.y, color);
      return;
    }

    if (toolRef.current === "ruler" || toolRef.current === "area") {
      if (isEsp) return;
      e.preventDefault();
      measuring.current = true;
      const cx = Math.max(0, Math.min(p.x, MUNDO_W));
      const cy = Math.max(0, Math.min(p.y, MUNDO_H));
      setRuler({
        start: { x: cx, y: cy },
        end: { x: cx, y: cy },
        kind: toolRef.current === "area" ? "area" : "line",
      });
      return;
    }

    const isMiddleMouse = !isTouchEvent(e) && e.button === 1;
    if (toolRef.current === "pan" || isMiddleMouse) {
      e.preventDefault();
      panning.current = true;
      startPan.current = { x: p.screenX - panXRef.current, y: p.screenY - panYRef.current };
      return;
    }

    if (!isMestre) {
      if (!isEsp && toolRef.current === "select" && allowPlayerTokenMoveRef.current) {
        const ownToken = [...imagesRef.current]
          .reverse()
          .find(
            img =>
              img.layer !== "map" &&
              img.ownerUsername === username &&
              p.x >= img.x &&
              p.x <= img.x + img.w &&
              p.y >= img.y &&
              p.y <= img.y + img.h,
          );
        if (ownToken) {
          movingTokens.current = true;
          setSelImg([ownToken.id]);
          startTokenPos.current = { [ownToken.id]: { x: ownToken.x, y: ownToken.y } };
        } else {
          setSelImg([]);
        }
      }
      return;
    }

    if (toolRef.current === "fog_reveal" || toolRef.current === "fog_hide") {
      e.preventDefault();
      fogging.current = true;
      const cx = Math.max(0, Math.min(p.x, MUNDO_W));
      const cy = Math.max(0, Math.min(p.y, MUNDO_H));
      fogAtual.current = {
        id: mkId(),
        mode: toolRef.current === "fog_reveal" ? "reveal" : "hide",
        radius: fogBrushRef.current,
        points: [{ x: cx, y: cy }],
      };
      renderizarTelaCompleta();
      return;
    }

    if (toolRef.current === "select") {
      const selectableImages = mapLockedRef.current
        ? imagesRef.current.filter(img => img.layer !== "map")
        : imagesRef.current;

      for (const img of [...selectableImages].reverse()) {
        if (selImgRef.current.includes(img.id)) {
          const corner = getResizeHandleAt(p.x, p.y, img, zoomRef.current);
          if (corner) {
            resizingImg.current = {
              id: img.id,
              corner,
              startMouseX: p.x,
              startMouseY: p.y,
              startX: img.x,
              startY: img.y,
              startW: img.w,
              startH: img.h,
            };
            setHoverResizeCorner(corner);
            return;
          }
        }
      }

      const tokenClicado = [...selectableImages].reverse().find(
        img => p.x >= img.x && p.x <= img.x + img.w && p.y >= img.y && p.y <= img.y + img.h,
      );
      if (tokenClicado) {
        movingTokens.current = true;
        const novoGrupo = selImgRef.current.includes(tokenClicado.id) ? selImgRef.current : [tokenClicado.id];
        setSelImg(novoGrupo);
        const posicoes: Record<string, { x: number; y: number }> = {};
        imagesRef.current.forEach(img => {
          if (novoGrupo.includes(img.id)) posicoes[img.id] = { x: img.x, y: img.y };
        });
        startTokenPos.current = posicoes;
      } else {
        setSelImg([]);
        selStartMundo.current = { x: p.x, y: p.y };
        setSelBox({ x: p.x, y: p.y, w: 0, h: 0 });
      }
      return;
    }

    e.preventDefault();
    drawing.current = true;
    const cx = Math.max(0, Math.min(p.x, MUNDO_W));
    const cy = Math.max(0, Math.min(p.y, MUNDO_H));
    const activeSize = toolRef.current === "eraser" ? eraserSize : brush;
    linhaAtual.current = { tool: toolRef.current, color, brush: activeSize, points: [{ x: cx, y: cy }] };
  }, [brush, color, dispararPing, eraserSize, isEsp, isMestre, obterPosicaoMundo, renderizarTelaCompleta, username]);

  const onMove = useCallback((e: CanvasPointerEvent) => {
    if (isTouchEvent(e) && e.touches.length === 2) {
      e.preventDefault();
      const cv = bgRef.current;
      if (!cv) return;
      const rect = cv.getBoundingClientRect();
      const currentDistance = getPinchDistance(e.touches);
      const currentCenter = getPinchCenter(e.touches);

      if (lastTouchDistance.current !== null && lastTouchCenter.current !== null) {
        const lastLocalX = lastTouchCenter.current.x - rect.left;
        const lastLocalY = lastTouchCenter.current.y - rect.top;
        const mundoX = (lastLocalX - panXRef.current) / zoomRef.current;
        const mundoY = (lastLocalY - panYRef.current) / zoomRef.current;
        const fator = currentDistance / lastTouchDistance.current;
        const novoZoom = Math.min(Math.max(zoomRef.current * fator, 0.15), 4);
        const currentLocalX = currentCenter.x - rect.left;
        const currentLocalY = currentCenter.y - rect.top;
        const novoPanX = currentLocalX - mundoX * novoZoom;
        const novoPanY = currentLocalY - mundoY * novoZoom;
        const limite = travarCamera(novoPanX, novoPanY, novoZoom);
        setZoom(novoZoom);
        setPanX(limite.x);
        setPanY(limite.y);
      }
      lastTouchDistance.current = currentDistance;
      lastTouchCenter.current = currentCenter;
      return;
    }

    const p = obterPosicaoMundo(e);

    if (measuring.current && rulerRef.current) {
      const cx = Math.max(0, Math.min(p.x, MUNDO_W));
      const cy = Math.max(0, Math.min(p.y, MUNDO_H));
      setRuler({ start: rulerRef.current.start, end: { x: cx, y: cy }, kind: rulerRef.current.kind });
      return;
    }

    if (panning.current && startPan.current) {
      const nx = p.screenX - startPan.current.x;
      const ny = p.screenY - startPan.current.y;
      const limite = travarCamera(nx, ny, zoomRef.current);
      setPanX(limite.x);
      setPanY(limite.y);
      return;
    }

    if (!isMestre) {
      if (movingTokens.current && lastP.current && allowPlayerTokenMoveRef.current) {
        const dx = p.x - lastP.current.x;
        const dy = p.y - lastP.current.y;
        const movedId = selImgRef.current[0];
        const targetImg = movedId
          ? imagesRef.current.find(img => img.id === movedId && img.ownerUsername === username)
          : undefined;
        if (movedId && targetImg && startTokenPos.current[movedId]) {
          const nextX = Math.max(0, Math.min(Math.round(startTokenPos.current[movedId].x + dx), MUNDO_W - targetImg.w));
          const nextY = Math.max(0, Math.min(Math.round(startTokenPos.current[movedId].y + dy), MUNDO_H - targetImg.h));
          setImages(prev =>
            prev.map(img =>
              img.id === movedId && img.ownerUsername === username
                ? { ...img, x: nextX, y: nextY }
                : img,
            ),
          );
          if (broadcastRef.current && Date.now() - lastPlayerMoveSent.current > 60) {
            lastPlayerMoveSent.current = Date.now();
            void broadcastRef.current.send({
              type: "broadcast",
              event: "player_token_move",
              payload: { id: movedId, x: nextX, y: nextY, username },
            });
          }
        }
      }
      return;
    }

    if (fogging.current && fogAtual.current) {
      e.preventDefault();
      const cx = Math.max(0, Math.min(p.x, MUNDO_W));
      const cy = Math.max(0, Math.min(p.y, MUNDO_H));
      const pts = fogAtual.current.points;
      const prev = pts[pts.length - 1];
      if (Math.hypot(cx - prev.x, cy - prev.y) < 10) return;
      fogAtual.current.points.push({ x: cx, y: cy });
      renderizarTelaCompleta();
      return;
    }

    if (toolRef.current === "select") {
      if (resizingImg.current) {
        const { id, corner, startMouseX, startMouseY, startX, startY, startW, startH } = resizingImg.current;
        const dx = p.x - startMouseX;
        const dy = p.y - startMouseY;
        const freeStretch = !isTouchEvent(e) && e.shiftKey;
        const isLeft = corner === "nw" || corner === "sw";
        const isTop = corner === "nw" || corner === "ne";
        const anchorX = isLeft ? startX + startW : startX;
        const anchorY = isTop ? startY + startH : startY;
        const maxW = isLeft ? anchorX : MUNDO_W - anchorX;
        const maxH = isTop ? anchorY : MUNDO_H - anchorY;
        const rawW = isLeft ? startW - dx : startW + dx;
        const rawH = isTop ? startH - dy : startH + dy;

        let newW: number;
        let newH: number;
        if (freeStretch) {
          newW = Math.max(24, Math.min(rawW, maxW));
          newH = Math.max(24, Math.min(rawH, maxH));
        } else {
          const safeStartW = Math.max(1, startW);
          const safeStartH = Math.max(1, startH);
          const scaleW = rawW / safeStartW;
          const scaleH = rawH / safeStartH;
          const rawScale = Math.abs(scaleW - 1) >= Math.abs(scaleH - 1) ? scaleW : scaleH;
          const minScale = Math.max(24 / safeStartW, 24 / safeStartH);
          const maxScale = Math.min(maxW / safeStartW, maxH / safeStartH);
          const scale = Math.max(minScale, Math.min(rawScale, maxScale));
          newW = safeStartW * scale;
          newH = safeStartH * scale;
        }

        const nextW = Math.round(newW);
        const nextH = Math.round(newH);
        const nextX = Math.round(isLeft ? anchorX - nextW : anchorX);
        const nextY = Math.round(isTop ? anchorY - nextH : anchorY);

        setImages(prev => prev.map(img => (
          img.id === id ? { ...img, x: nextX, y: nextY, w: nextW, h: nextH } : img
        )));
        return;
      }

      if (movingTokens.current && lastP.current) {
        const dx = p.x - lastP.current.x;
        const dy = p.y - lastP.current.y;
        const snap = snapToGridRef.current;

        setImages(prev => prev.map(img => {
          if (selImgRef.current.includes(img.id) && startTokenPos.current[img.id]) {
            let nx = Math.round(startTokenPos.current[img.id].x + dx);
            let ny = Math.round(startTokenPos.current[img.id].y + dy);
            if (snap) {
              nx = Math.round(nx / SNAP_STEP) * SNAP_STEP;
              ny = Math.round(ny / SNAP_STEP) * SNAP_STEP;
            }
            nx = Math.max(0, Math.min(nx, MUNDO_W - img.w));
            ny = Math.max(0, Math.min(ny, MUNDO_H - img.h));
            return { ...img, x: nx, y: ny };
          }
          return img;
        }));
      } else if (selBoxRef.current && selStartMundo.current) {
        const start = selStartMundo.current;
        const cx = Math.max(0, Math.min(p.x, MUNDO_W));
        const cy = Math.max(0, Math.min(p.y, MUNDO_H));
        const startX = Math.max(0, Math.min(start.x, MUNDO_W));
        const startY = Math.max(0, Math.min(start.y, MUNDO_H));
        setSelBox({
          x: Math.min(startX, cx),
          y: Math.min(startY, cy),
          w: Math.abs(cx - startX),
          h: Math.abs(cy - startY),
        });
      } else if (!isTouchEvent(e) && selImgRef.current.length > 0) {
        const selectableImages = mapLockedRef.current
          ? imagesRef.current.filter(img => img.layer !== "map")
          : imagesRef.current;
        let foundCorner: ResizeCorner | null = null;
        for (const img of [...selectableImages].reverse()) {
          if (selImgRef.current.includes(img.id)) {
            const c = getResizeHandleAt(p.x, p.y, img, zoomRef.current);
            if (c) { foundCorner = c; break; }
          }
        }
        setHoverResizeCorner(prev => (prev === foundCorner ? prev : foundCorner));
      } else {
        setHoverResizeCorner(prev => (prev === null ? prev : null));
      }
      return;
    }

    if (!drawing.current || !linhaAtual.current || !lastP.current) return;
    e.preventDefault();

    const cx = Math.max(0, Math.min(p.x, MUNDO_W));
    const cy = Math.max(0, Math.min(p.y, MUNDO_H));
    const pts = linhaAtual.current.points;
    const prev = pts[pts.length - 1];
    if (Math.hypot(cx - prev.x, cy - prev.y) < 2) return;

    linhaAtual.current.points.push({ x: cx, y: cy });

    const canvas = drawRef.current;
    if (canvas) {
      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.save();
        ctx.translate(panXRef.current, panYRef.current);
        ctx.scale(zoomRef.current, zoomRef.current);
        ctx.beginPath();
        ctx.rect(0, 0, MUNDO_W, MUNDO_H);
        ctx.clip();
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        ctx.lineWidth = linhaAtual.current.tool === "eraser" ? linhaAtual.current.brush * 3 : linhaAtual.current.brush;
        ctx.strokeStyle = linhaAtual.current.tool === "eraser" ? "rgba(0,0,0,1)" : linhaAtual.current.color;
        ctx.globalCompositeOperation = linhaAtual.current.tool === "eraser" ? "destination-out" : "source-over";
        ctx.beginPath();
        ctx.moveTo(prev.x, prev.y);
        ctx.lineTo(cx, cy);
        ctx.stroke();
        ctx.restore();
      }
    }
  }, [bgRef, drawRef, isMestre, obterPosicaoMundo, renderizarTelaCompleta, travarCamera, username]);

  const onUp = useCallback((e: CanvasPointerEvent) => {
    if (isTouchEvent(e) && e.touches.length < 2) {
      lastTouchDistance.current = null;
      lastTouchCenter.current = null;
    }

    if (measuring.current) {
      measuring.current = false;
      setRuler(null);
    }

    if (resizingImg.current) {
      resizingImg.current = null;
    }

    if (!isMestre && movingTokens.current && allowPlayerTokenMoveRef.current) {
      const movedId = selImgRef.current[0];
      const moved = imagesRef.current.find(i => i.id === movedId && i.ownerUsername === username);
      if (moved && broadcastRef.current) {
        void broadcastRef.current.send({
          type: "broadcast",
          event: "player_token_move",
          payload: { id: moved.id, x: moved.x, y: moved.y, username },
        });
      }
    }

    panning.current = false;
    movingTokens.current = false;

    if (fogging.current && fogAtual.current) {
      const finished = fogAtual.current;
      fogAtual.current = null;
      fogging.current = false;
      setFogReveals(prev => [...prev, finished]);
    }

    const currentSelBox = selBoxRef.current;
    if (toolRef.current === "select" && currentSelBox) {
      const pool = mapLockedRef.current
        ? imagesRef.current.filter(img => img.layer !== "map")
        : imagesRef.current;
      const capturados = pool
        .filter(img =>
          img.x < currentSelBox.x + currentSelBox.w &&
          img.x + img.w > currentSelBox.x &&
          img.y < currentSelBox.y + currentSelBox.h &&
          img.y + img.h > currentSelBox.y,
        )
        .map(i => i.id);
      if (capturados.length > 0) setSelImg(capturados);
      setSelBox(null);
      selStartMundo.current = null;
    }

    if (drawing.current && linhaAtual.current) {
      setLinhas([...linhasRef.current, linhaAtual.current]);
      linhaAtual.current = null;
    }
    drawing.current = false;
  }, [isMestre, username]);

  // Upload direto para o Supabase Storage (mantendo proporção)
  const loadImg = useCallback(async (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    e.target.value = "";

    const tempUrl = URL.createObjectURL(f);
    const el = new Image();

    el.onload = async () => {
      const scale = Math.min(1, 500 / Math.max(el.width, el.height, 1));
      const w = Math.round(el.width * scale);
      const h = Math.round(el.height * scale);
      const x = Math.round((MUNDO_W - w) / 2);
      const y = Math.round((MUNDO_H - h) / 2);
      const id = mkId();

      const fileExt = f.name.split(".").pop() || "png";
      const filePath = `${lobbyId}/${id}.${fileExt}`;

      try {
        const { error } = await supabase.storage.from("canvas_images").upload(filePath, f);
        if (error) throw error;

        const { data } = supabase.storage.from("canvas_images").getPublicUrl(filePath);
        setImages(p => [...p, { id, dataUrl: data.publicUrl, x, y, w, h, layer: "token" }]);
        setTool("select");
        setSelImg([id]);
        onNotify?.("Imagem enviada para a mesa!", "success");
      } catch (err) {
        console.error("Falha ao subir a imagem para o Supabase Storage:", err);
        onNotify?.("A magia falhou! Não foi possível enviar a imagem.", "error");
      } finally {
        URL.revokeObjectURL(tempUrl);
      }
    };
    el.src = tempUrl;
  }, [lobbyId, onNotify]);

  return {
    tool: activeTool,
    setTool,
    color,
    setColor,
    brush,
    setBrush,
    eraserSize,
    setEraserSize,
    fogBrush,
    setFogBrush,
    linhas,
    setLinhas,
    images,
    setImages,
    selImg: activeSelImg,
    setSelImg,
    selBox,
    clearCv,
    loadImg,
    onDown,
    onMove,
    onUp,
    zoom,
    setZoom,
    panX,
    panY,
    resetCamera,
    showGrid,
    setShowGrid,
    snapToGrid,
    setSnapToGrid,
    mapLocked,
    setMapLocked,
    allowPlayerTokenMove,
    setAllowPlayerTokenMove,
    fogEnabled,
    setFogEnabled,
    fogReveals,
    resetFog,
    revealAllFog,
    deleteSelectedImages,
    updateSelectedImages,
    reorderSelectedImages,
    cloneSelectedImages,
    libraryItems,
    loadLibrary,
    addImageFromUrl,
    spawnTokenFromCharacter,
    exportCanvasPng,
    undoLastStroke,
    canUndo: activeTool === "fog_reveal" || activeTool === "fog_hide" ? fogReveals.length > 0 : linhas.length > 0,
    resizeCursor:
      activeTool === "select" && hoverResizeCorner
        ? (hoverResizeCorner === "nw" || hoverResizeCorner === "se" ? "nwse-resize" : "nesw-resize")
        : null,
    pingsCount: pings.length,
    simulatePing,
  };
}
