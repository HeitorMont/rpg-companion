// src/hooks/useCanvas.ts
import { useState, useRef, useEffect, useCallback, useLayoutEffect } from "react";
import type { ChangeEvent, MouseEvent as ReactMouseEvent, RefObject, TouchEvent as ReactTouchEvent } from "react";
import type { RealtimeChannel } from "@supabase/supabase-js";
import type { CanvasTool, ImageObj, Linha, PingObj, SelectionBox } from "../types";
import { supabase } from "../lib/supabase";
import {
  MUNDO_W,
  MUNDO_H,
  TEMPO_PING,
  clampCamera,
  getPinchCenter,
  getPinchDistance,
  isOverResizeHandle,
  renderCanvasFrame,
} from "../utils/canvasRender";

const mkId = () => Math.random().toString(36).slice(2) + Date.now().toString(36);
const EMPTY_IDS: string[] = [];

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
}

const isTouchEvent = (e: CanvasPointerEvent): e is ReactTouchEvent<HTMLDivElement> => "touches" in e;

export function useCanvas(lobbyId: string, isMestre: boolean, tab: string, refs: CanvasDomRefs) {
  const { bgRef, drawRef, fgRef, contRef } = refs;

  const [tool, setTool] = useState<CanvasTool>(isMestre ? "pen" : "pan");
  const [color, setColor] = useState("#ef4444");
  const [brush, setBrush] = useState(5);
  const [linhas, setLinhas] = useState<Linha[]>([]);
  const [images, setImages] = useState<ImageObj[]>([]);
  const [selImg, setSelImg] = useState<string[]>([]);
  const [selBox, setSelBox] = useState<SelectionBox | null>(null);
  const [showGrid, setShowGrid] = useState(false);
  const [pings, setPings] = useState<PingObj[]>([]);

  const [zoom, setZoom] = useState(1);
  const [panX, setPanX] = useState(0);
  const [panY, setPanY] = useState(0);

  // Deriva ferramenta/seleção efetiva para jogadores sem chamar setState dentro de useEffect
  const activeTool: CanvasTool = !isMestre && tool !== "pan" && tool !== "ping" ? "pan" : tool;
  const activeSelImg = isMestre ? selImg : EMPTY_IDS;

  const drawing = useRef(false);
  const panning = useRef(false);
  const movingTokens = useRef(false);
  const hydratedRef = useRef(false);

  const resizingImg = useRef<{
    id: string;
    startMouseX: number;
    startMouseY: number;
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
  const imageCache = useRef<Map<string, HTMLImageElement>>(new Map());

  const lastTouchDistance = useRef<number | null>(null);
  const lastTouchCenter = useRef<{ x: number; y: number } | null>(null);

  const lastP = useRef<{ x: number; y: number } | null>(null);
  const startPan = useRef<{ x: number; y: number } | null>(null);
  const startTokenPos = useRef<Record<string, { x: number; y: number }>>({});
  const selStartMundo = useRef<{ x: number; y: number } | null>(null);
  const linhaAtual = useRef<Linha | null>(null);

  const broadcastRef = useRef<RealtimeChannel | null>(null);
  const lastBroadcast = useRef(0);
  const lastSentState = useRef<{ images: ImageObj[]; linhas: Linha[]; showGrid: boolean } | null>(null);

  useLayoutEffect(() => { zoomRef.current = zoom; }, [zoom]);
  useLayoutEffect(() => { panXRef.current = panX; }, [panX]);
  useLayoutEffect(() => { panYRef.current = panY; }, [panY]);
  useLayoutEffect(() => { linhasRef.current = linhas; }, [linhas]);
  useLayoutEffect(() => { imagesRef.current = images; }, [images]);
  useLayoutEffect(() => { selImgRef.current = activeSelImg; }, [activeSelImg]);
  useLayoutEffect(() => { toolRef.current = activeTool; }, [activeTool]);
  useLayoutEffect(() => { selBoxRef.current = selBox; }, [selBox]);
  useLayoutEffect(() => { showGridRef.current = showGrid; }, [showGrid]);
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

  // Helper de trava de câmera
  const travarCamera = useCallback((alvoX: number, alvoY: number, zoomAtual: number) => {
    const cv = bgRef.current;
    const telaW = cv ? cv.width : window.innerWidth;
    const telaH = cv ? cv.height : window.innerHeight;
    return clampCamera(alvoX, alvoY, zoomAtual, telaW, telaH);
  }, [bgRef]);

  // Renderização completa delegada para função pura
  const renderizarTelaCompleta = useCallback(() => {
    const bg = bgRef.current;
    const draw = drawRef.current;
    const fg = fgRef.current;
    if (!bg || !draw || !fg) return;

    const redraw = () => {
      const b = bgRef.current;
      const d = drawRef.current;
      const f = fgRef.current;
      if (!b || !d || !f) return;
      renderCanvasFrame({
        bg: b,
        draw: d,
        fg: f,
        zoom: zoomRef.current,
        panX: panXRef.current,
        panY: panYRef.current,
        images: imagesRef.current,
        linhas: linhasRef.current,
        linhaAtual: linhaAtual.current,
        isDrawing: drawing.current,
        showGrid: showGridRef.current,
        pings: pingsRef.current,
        isMestre,
        tool: toolRef.current,
        selImg: selImgRef.current,
        selBox: selBoxRef.current,
        imageCache: imageCache.current,
        onImageLoaded: redraw,
      });
    };

    redraw();
  }, [bgRef, drawRef, fgRef, isMestre]);

  useEffect(() => {
    renderizarTelaCompleta();
  }, [linhas, images, zoom, panX, panY, selBox, showGrid, activeSelImg, activeTool, renderizarTelaCompleta]);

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
          .select("images, drawings, show_grid")
          .eq("lobby_id", lobbyId)
          .maybeSingle();

        if (!active) return;
        if (data) {
          const loadedImages = (data.images as ImageObj[] | null) ?? [];
          const loadedLinhas = (data.drawings as Linha[] | null) ?? [];
          const loadedGrid = Boolean(data.show_grid);
          setImages(loadedImages);
          setLinhas(loadedLinhas);
          setShowGrid(loadedGrid);
          lastSentState.current = { images: loadedImages, linhas: loadedLinhas, showGrid: loadedGrid };
        }
      } catch (err) {
        console.warn("Erro ao carregar estado do canvas:", err);
      } finally {
        if (active) hydratedRef.current = true;
      }
    })();

    return () => { active = false; };
  }, [isMestre, lobbyId]);

  // Motor de sincronização em tempo real do Mestre (envia apenas o que mudou no broadcast)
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

        if (Object.keys(payload).length > 0) {
          void broadcastRef.current.send({
            type: "broadcast",
            event: "canvas_fast",
            payload,
          });
          lastSentState.current = { images, linhas, showGrid };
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
            ts: Date.now(),
          });
        if (error) console.error("Erro ao salvar no Supabase:", error);
      } catch (e) {
        console.error("Falha na sincronia do Canvas:", e);
      }
    }, 2000);

    return () => {
      if (tFast) clearTimeout(tFast);
      clearTimeout(tSlow);
    };
  }, [images, linhas, showGrid, isMestre, lobbyId]);

  // Canal de sincronia ao vivo (jogadores recebem atualizações + pings de todos)
  useEffect(() => {
    let active = true;

    if (!isMestre && tab === "tela") {
      (async () => {
        try {
          const { data } = await supabase
            .from("canvas_state")
            .select("images, drawings, show_grid")
            .eq("lobby_id", lobbyId)
            .maybeSingle();
          if (!active || !data) return;
          if (data.images) setImages(data.images as ImageObj[]);
          if (data.drawings) setLinhas(data.drawings as Linha[]);
          if (data.show_grid !== undefined) setShowGrid(Boolean(data.show_grid));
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
      });
    }

    canal.on("broadcast", { event: "canvas_ping" }, (msg) => {
      const payload = msg.payload as PingObj | undefined;
      if (!payload) return;
      const pingSeguro: PingObj = { ...payload, ts: Date.now() };
      setPings(prev => [...prev, pingSeguro]);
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
  }, [isMestre, tab, lobbyId]);

  // ResizeObserver
  useEffect(() => {
    const container = contRef.current;
    if ((tab !== "mestre" && tab !== "tela") || !container) return;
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
  }, [tab, bgRef, drawRef, fgRef, contRef, renderizarTelaCompleta]);

  // Zoom via scroll do mouse
  useEffect(() => {
    const el = contRef.current;
    if (!el || (tab !== "mestre" && tab !== "tela")) return;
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
  }, [tab, contRef, travarCamera]);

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

  const undoLastStroke = useCallback(() => {
    setLinhas(prev => (prev.length > 0 ? prev.slice(0, -1) : prev));
  }, []);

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
    linhasRef.current = [];
    imageCache.current.clear();

    if (broadcastRef.current) {
      void broadcastRef.current.send({
        type: "broadcast",
        event: "canvas_fast",
        payload: { images: [], drawings: [], showGrid: showGridRef.current },
      });
      lastSentState.current = { images: [], linhas: [], showGrid: showGridRef.current };
    }

    try {
      await supabase.from("canvas_state").upsert({
        lobby_id: lobbyId,
        drawings: [],
        images: [],
        show_grid: showGridRef.current,
        ts: Date.now(),
      });
    } catch (err) {
      console.error("Erro ao limpar canvas no servidor:", err);
    }
  }, [deleteImagesFromStorage, lobbyId]);

  // Atalhos de teclado do Mestre (Ctrl+Z desfaz traço, Delete/Backspace apaga tokens selecionados)
  useEffect(() => {
    if (!isMestre || tab !== "mestre") return;
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)) {
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        undoLastStroke();
      } else if ((e.key === "Delete" || e.key === "Backspace") && selImgRef.current.length > 0) {
        e.preventDefault();
        void deleteSelectedImages();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isMestre, tab, undoLastStroke, deleteSelectedImages]);

  // Colar imagem com Ctrl+V (Mestre)
  useEffect(() => {
    if (!isMestre || tab !== "mestre") return;
    const handlePaste = async (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (let i = 0; i < items.length; i++) {
        if (items[i].type.indexOf("image") !== -1) {
          const blob = items[i].getAsFile();
          if (!blob) continue;

          const tempUrl = URL.createObjectURL(blob);
          const img = new Image();

          img.onload = async () => {
            const w = Math.min(img.width, 300);
            const h = Math.min(img.height, 300);
            const x = 100;
            const y = 100;
            const id = mkId();
            const filePath = `${lobbyId}/${id}.png`;

            try {
              const { error } = await supabase.storage.from("canvas_images").upload(filePath, blob);
              if (error) throw error;

              const { data } = supabase.storage.from("canvas_images").getPublicUrl(filePath);
              setImages(prev => [...prev, { id, x, y, w, h, dataUrl: data.publicUrl, layer: "token" }]);
            } catch (err) {
              console.error("Falha ao colar e enviar imagem:", err);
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
  }, [isMestre, tab, lobbyId]);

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
      const agora = Date.now();
      if (agora - lastPingTs.current < TEMPO_PING) return;
      lastPingTs.current = agora;
      dispararPing(p.x, p.y, color);
      return;
    }

    const isMiddleMouse = !isTouchEvent(e) && e.button === 1;
    if (toolRef.current === "pan" || isMiddleMouse) {
      e.preventDefault();
      panning.current = true;
      startPan.current = { x: p.screenX - panXRef.current, y: p.screenY - panYRef.current };
      return;
    }
    if (!isMestre) return;

    if (toolRef.current === "select") {
      for (const img of [...imagesRef.current].reverse()) {
        if (selImgRef.current.includes(img.id) && isOverResizeHandle(p.x, p.y, img, zoomRef.current)) {
          resizingImg.current = {
            id: img.id,
            startMouseX: p.x,
            startMouseY: p.y,
            startW: img.w,
            startH: img.h,
          };
          return;
        }
      }

      const tokenClicado = [...imagesRef.current].reverse().find(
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
    linhaAtual.current = { tool: toolRef.current, color, brush, points: [{ x: cx, y: cy }] };
  }, [brush, color, dispararPing, isMestre, obterPosicaoMundo]);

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

    if (panning.current && startPan.current) {
      const nx = p.screenX - startPan.current.x;
      const ny = p.screenY - startPan.current.y;
      const limite = travarCamera(nx, ny, zoomRef.current);
      setPanX(limite.x);
      setPanY(limite.y);
      return;
    }
    if (!isMestre) return;

    if (toolRef.current === "select") {
      if (resizingImg.current) {
        const { id, startMouseX, startMouseY, startW, startH } = resizingImg.current;
        const dx = p.x - startMouseX;
        const dy = p.y - startMouseY;
        setImages(prev => prev.map(img => {
          if (img.id !== id) return img;
          const newW = Math.max(20, Math.min(startW + dx, MUNDO_W - img.x));
          const newH = Math.max(20, Math.min(startH + dy, MUNDO_H - img.y));
          return { ...img, w: Math.round(newW), h: Math.round(newH) };
        }));
        return;
      }

      if (movingTokens.current && lastP.current) {
        const dx = p.x - lastP.current.x;
        const dy = p.y - lastP.current.y;
        setImages(prev => prev.map(img => {
          if (selImgRef.current.includes(img.id) && startTokenPos.current[img.id]) {
            let nx = Math.round(startTokenPos.current[img.id].x + dx);
            let ny = Math.round(startTokenPos.current[img.id].y + dy);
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
  }, [bgRef, drawRef, isMestre, obterPosicaoMundo, travarCamera]);

  const onUp = useCallback((e: CanvasPointerEvent) => {
    if (isTouchEvent(e) && e.touches.length < 2) {
      lastTouchDistance.current = null;
      lastTouchCenter.current = null;
    }

    if (resizingImg.current) {
      resizingImg.current = null;
    }

    panning.current = false;
    movingTokens.current = false;

    const currentSelBox = selBoxRef.current;
    if (toolRef.current === "select" && currentSelBox) {
      const capturados = imagesRef.current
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
  }, []);

  // Upload direto para o Supabase Storage ao carregar via botão
  const loadImg = useCallback(async (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    e.target.value = "";

    const tempUrl = URL.createObjectURL(f);
    const el = new Image();

    el.onload = async () => {
      const w = Math.min(el.width, 500);
      const h = Math.min(el.height, 500);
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
      } catch (err) {
        console.error("Falha ao subir a imagem para o Supabase Storage:", err);
        alert("A magia falhou! A imagem não pôde ser enviada para a mesa.");
      } finally {
        URL.revokeObjectURL(tempUrl);
      }
    };
    el.src = tempUrl;
  }, [lobbyId]);

  return {
    tool: activeTool,
    setTool,
    color,
    setColor,
    brush,
    setBrush,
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
    deleteSelectedImages,
    undoLastStroke,
    canUndo: linhas.length > 0,
    pingsCount: pings.length,
    simulatePing,
  };
}
