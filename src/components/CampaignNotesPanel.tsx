// src/components/CampaignNotesPanel.tsx
import { useState, useEffect, useRef, memo } from "react";
import type { ChangeEvent } from "react";
import type { RealtimeChannel } from "@supabase/supabase-js";
import type { HandoutPayload, SceneState, TimeOfDay, WeatherType } from "../types";
import { supabase } from "../lib/supabase";
import { I, TIMES_OF_DAY, WEATHERS } from "../utils/constants";
import { useToast } from "../hooks/useToast";

interface CampaignNotesPanelProps {
  lobbyId: string;
  username: string;
  isMestre: boolean;
  isEsp?: boolean;
  scene: SceneState;
  onUpdateScene: (next: SceneState) => void;
  onShowHandout: (payload: HandoutPayload) => void;
}

const CampaignNotesPanel = memo(function CampaignNotesPanel({
  lobbyId,
  username,
  isMestre,
  isEsp = false,
  scene,
  onUpdateScene,
  onShowHandout,
}: CampaignNotesPanelProps) {
  const { showToast } = useToast();
  const [sharedNotes, setSharedNotes] = useState("");
  const [sharedDirty, setSharedDirty] = useState(false);
  const [pendingRemote, setPendingRemote] = useState<{ text: string; by: string } | null>(null);
  const [secretNotes, setSecretNotes] = useState("");
  const [savingShared, setSavingShared] = useState(false);
  const [savingSecret, setSavingSecret] = useState(false);

  const [handoutTitle, setHandoutTitle] = useState("");
  const [handoutUrl, setHandoutUrl] = useState("");
  const [uploadingHandout, setUploadingHandout] = useState(false);
  const handoutFileRef = useRef<HTMLInputElement | null>(null);
  const notesChanRef = useRef<RealtimeChannel | null>(null);
  const sharedDirtyRef = useRef(false);

  useEffect(() => {
    sharedDirtyRef.current = sharedDirty;
  }, [sharedDirty]);

  // Carrega diário compartilhado + notas secretas do Mestre
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const { data: shared } = await supabase
          .from("lobby_notes")
          .select("shared_notes")
          .eq("lobby_id", lobbyId)
          .maybeSingle();
        if (active && shared) {
          setSharedNotes((shared.shared_notes as string) ?? "");
          setSharedDirty(false);
          setPendingRemote(null);
        }
        if (isMestre) {
          const { data: gm } = await supabase
            .from("lobby_gm_notes")
            .select("secret_notes")
            .eq("lobby_id", lobbyId)
            .maybeSingle();
          if (active && gm) {
            setSecretNotes((gm.secret_notes as string) ?? "");
          }
        }
      } catch (err) {
        console.warn("Erro ao carregar diário:", err);
      }
    })();

    const canal = supabase.channel(`mesa_notes_${lobbyId}`);
    canal.on("broadcast", { event: "shared_notes_sync" }, (msg) => {
      const payload = msg.payload as { text?: string; by?: string } | undefined;
      if (payload?.text === undefined) return;
      if (isEsp || !sharedDirtyRef.current) {
        setSharedNotes(payload.text);
        setPendingRemote(null);
      } else {
        setPendingRemote({ text: payload.text, by: payload.by || "outro jogador" });
      }
    });
    canal.subscribe((status) => {
      if (status === "SUBSCRIBED") notesChanRef.current = canal;
    });

    return () => {
      active = false;
      notesChanRef.current = null;
      void supabase.removeChannel(canal);
    };
  }, [lobbyId, isMestre, isEsp]);

  const handleSaveShared = async () => {
    setSavingShared(true);
    try {
      const { error } = await supabase.from("lobby_notes").upsert({
        lobby_id: lobbyId,
        shared_notes: sharedNotes,
        updated_by: username,
        ts: Date.now(),
      });
      if (error) throw error;
      setSharedDirty(false);
      setPendingRemote(null);
      if (notesChanRef.current) {
        void notesChanRef.current.send({
          type: "broadcast",
          event: "shared_notes_sync",
          payload: { text: sharedNotes, by: username },
        });
      }
      showToast("Diário compartilhado salvo!", "success");
    } catch {
      showToast("Erro ao salvar o diário da mesa.", "error");
    }
    setSavingShared(false);
  };

  const handleSaveSecret = async () => {
    setSavingSecret(true);
    try {
      const { error } = await supabase.from("lobby_gm_notes").upsert({
        lobby_id: lobbyId,
        secret_notes: secretNotes,
        ts: Date.now(),
      });
      if (error) throw error;
      showToast("Notas secretas salvas!", "success");
    } catch {
      showToast("Erro ao salvar notas secretas.", "error");
    }
    setSavingSecret(false);
  };

  const handleHandoutUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = "";
    setUploadingHandout(true);
    try {
      const ext = file.name.split(".").pop() || "png";
      const filePath = `${lobbyId}/handout_${Date.now()}.${ext}`;
      const { error } = await supabase.storage.from("canvas_images").upload(filePath, file);
      if (error) throw error;
      const { data } = supabase.storage.from("canvas_images").getPublicUrl(filePath);
      setHandoutUrl(data.publicUrl);
      if (!handoutTitle.trim()) {
        setHandoutTitle(file.name.replace(/\.[^.]+$/, ""));
      }
      showToast("Imagem do Handout pronta para exibir!", "success");
    } catch {
      showToast("Erro ao enviar imagem do Handout.", "error");
    }
    setUploadingHandout(false);
  };

  const handleBroadcastHandout = () => {
    const url = handoutUrl.trim();
    if (!url) {
      showToast("Envie uma imagem ou cole um link antes de exibir.", "warning");
      return;
    }
    onShowHandout({
      id: `${Date.now()}`,
      title: handoutTitle.trim() || "Documento da Aventura",
      imageUrl: url,
      sender: username,
    });
    showToast("Handout enviado para a tela de todos!", "success");
  };

  return (
    <div style={{ maxWidth: "480px", margin: "0 auto", display: "grid", gap: "14px" }}>
      {/* Relógio & Clima da Cena (Mestre edita; jogadores veem o selo no topo) */}
      {isMestre && (
        <div style={{ background: "#1e293b", border: "1px solid #334155", borderRadius: "12px", padding: "12px", display: "grid", gap: "10px" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <span style={{ color: "#f59e0b", fontSize: "12px", fontWeight: "bold", letterSpacing: "0.4px" }}>🌤️ RELÓGIO & CLIMA DA CENA</span>
            <label style={{ display: "flex", alignItems: "center", gap: "5px", fontSize: "11px", color: "#cbd5e1", cursor: "pointer" }}>
              <input
                type="checkbox"
                checked={scene.showBanner}
                onChange={e => onUpdateScene({ ...scene, showBanner: e.target.checked })}
                style={{ accentColor: "#f59e0b" }}
              />
              Mostrar no topo
            </label>
          </div>

          <div style={{ display: "flex", gap: "5px", flexWrap: "wrap" }}>
            {TIMES_OF_DAY.map(t => {
              const active = scene.timeOfDay === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => onUpdateScene({ ...scene, timeOfDay: t.id as TimeOfDay, showBanner: true })}
                  style={{ flex: 1, minWidth: "74px", background: active ? "#f59e0b" : "#0f172a", color: active ? "#111" : "#94a3b8", border: `1px solid ${active ? "#f59e0b" : "#334155"}`, borderRadius: "7px", padding: "5px 4px", fontSize: "11px", fontWeight: "bold", cursor: "pointer" }}
                >
                  {t.icon} {t.label}
                </button>
              );
            })}
          </div>

          <div style={{ display: "flex", gap: "5px", flexWrap: "wrap" }}>
            {WEATHERS.map(w => {
              const active = scene.weather === w.id;
              return (
                <button
                  key={w.id}
                  type="button"
                  onClick={() => onUpdateScene({ ...scene, weather: w.id as WeatherType, showBanner: true })}
                  style={{ background: active ? "#3b82f6" : "#0f172a", color: active ? "#fff" : "#94a3b8", border: `1px solid ${active ? "#3b82f6" : "#334155"}`, borderRadius: "7px", padding: "4px 8px", fontSize: "11px", fontWeight: "bold", cursor: "pointer" }}
                >
                  {w.icon} {w.label}
                </button>
              );
            })}
          </div>

          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", background: "#0f172a", borderRadius: "8px", padding: "6px 10px" }}>
            <span style={{ fontSize: "12px", color: "#cbd5e1", fontWeight: "bold" }}>📅 Dia da Aventura</span>
            <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
              <button type="button" onClick={() => onUpdateScene({ ...scene, dayCount: Math.max(1, scene.dayCount - 1) })} style={{ background: "#1e293b", border: "1px solid #334155", color: "#e2e8f0", borderRadius: "5px", width: "26px", height: "26px", cursor: "pointer" }}>−</button>
              <span style={{ fontWeight: "bold", fontSize: "14px", color: "#f59e0b", minWidth: "46px", textAlign: "center" }}>Dia {scene.dayCount}</span>
              <button type="button" onClick={() => onUpdateScene({ ...scene, dayCount: scene.dayCount + 1, showBanner: true })} style={{ background: "#1e293b", border: "1px solid #334155", color: "#e2e8f0", borderRadius: "5px", width: "26px", height: "26px", cursor: "pointer" }}>+</button>
            </div>
          </div>
        </div>
      )}

      {/* Handouts — Mostrar Imagem pra Todos (Mestre) */}
      {isMestre && (
        <div style={{ background: "#1e293b", border: "1px solid #334155", borderRadius: "12px", padding: "12px", display: "grid", gap: "8px" }}>
          <div style={{ color: "#c084fc", fontSize: "12px", fontWeight: "bold", letterSpacing: "0.4px" }}>📢 HANDOUT (MOSTRAR PARA TODOS)</div>
          <input
            style={{ ...I, fontSize: "13px", padding: "7px 10px" }}
            value={handoutTitle}
            onChange={e => setHandoutTitle(e.target.value)}
            placeholder="Título (ex: Carta do Barão, Retrato de NPC...)"
          />
          <div style={{ display: "flex", gap: "6px" }}>
            <input
              style={{ ...I, fontSize: "12px", padding: "7px 10px", flex: 1 }}
              value={handoutUrl}
              onChange={e => setHandoutUrl(e.target.value)}
              placeholder="URL da imagem ou suba um arquivo →"
            />
            <button
              type="button"
              onClick={() => handoutFileRef.current?.click()}
              disabled={uploadingHandout}
              style={{ background: "#0f172a", color: "#94a3b8", border: "1px solid #334155", borderRadius: "8px", padding: "6px 10px", cursor: "pointer", fontSize: "12px", flexShrink: 0 }}
            >
              {uploadingHandout ? "⏳" : "🖼️ Subir"}
            </button>
            <input ref={handoutFileRef} type="file" accept="image/*" style={{ display: "none" }} onChange={e => void handleHandoutUpload(e)} />
          </div>
          <button
            type="button"
            onClick={handleBroadcastHandout}
            style={{ background: "#a855f7", color: "#fff", border: "none", borderRadius: "8px", padding: "8px", fontSize: "13px", fontWeight: "bold", cursor: "pointer" }}
          >
            📢 Exibir em Tela Cheia para o Grupo
          </button>
        </div>
      )}

      {/* Diário Compartilhado da Campanha */}
      <div style={{ background: "#1e293b", border: "1px solid #334155", borderRadius: "12px", padding: "12px", display: "grid", gap: "8px" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <span style={{ color: "#f59e0b", fontSize: "12px", fontWeight: "bold" }}>📖 DIÁRIO COMPARTILHADO</span>
          {isEsp ? (
            <span style={{ fontSize: "10px", color: "#94a3b8", background: "#0f172a", border: "1px solid #334155", borderRadius: "10px", padding: "2px 8px" }}>
              👁️ Somente leitura
            </span>
          ) : (
            <button
              type="button"
              onClick={() => void handleSaveShared()}
              disabled={savingShared}
              style={{ background: "#22c55e", color: "#111", border: "none", borderRadius: "6px", padding: "4px 10px", fontSize: "11px", fontWeight: "bold", cursor: "pointer" }}
            >
              {savingShared ? "Salvando..." : "💾 Salvar"}
            </button>
          )}
        </div>
        {pendingRemote && !isEsp && (
          <div style={{ background: "rgba(245, 158, 11, 0.12)", border: "1px solid rgba(245, 158, 11, 0.45)", borderRadius: "8px", padding: "8px 10px", display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px", flexWrap: "wrap" }}>
            <span style={{ fontSize: "11px", color: "#fde68a" }}>
              ⚡ <strong>@{pendingRemote.by}</strong> salvou o diário enquanto você editava.
            </span>
            <div style={{ display: "flex", gap: "5px" }}>
              <button
                type="button"
                onClick={() => {
                  setSharedNotes(pendingRemote.text);
                  setSharedDirty(false);
                  setPendingRemote(null);
                  showToast("Versão mais recente carregada.", "info");
                }}
                style={{ background: "#f59e0b", color: "#111", border: "none", borderRadius: "6px", padding: "3px 8px", fontSize: "11px", fontWeight: "bold", cursor: "pointer" }}
              >
                Carregar
              </button>
              <button
                type="button"
                onClick={() => setPendingRemote(null)}
                style={{ background: "transparent", color: "#94a3b8", border: "1px solid #475569", borderRadius: "6px", padding: "3px 7px", fontSize: "11px", cursor: "pointer" }}
              >
                Manter meu texto
              </button>
            </div>
          </div>
        )}
        <textarea
          style={{ ...I, minHeight: "140px", resize: "vertical", fontSize: "13px", lineHeight: 1.55, opacity: isEsp ? 0.85 : 1 }}
          value={sharedNotes}
          readOnly={isEsp}
          onChange={e => {
            if (isEsp) return;
            setSharedNotes(e.target.value);
            setSharedDirty(true);
          }}
          placeholder={isEsp ? "Nenhuma anotação no diário da mesa ainda." : "Pistas encontradas, missões ativas, NPCs conhecidos, resumo da última sessão..."}
        />
      </div>

      {/* Notas Secretas do Mestre */}
      {isMestre && (
        <div style={{ background: "rgba(88, 28, 135, 0.16)", border: "1px solid rgba(168, 85, 247, 0.4)", borderRadius: "12px", padding: "12px", display: "grid", gap: "8px" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <span style={{ color: "#c084fc", fontSize: "12px", fontWeight: "bold" }}>🕵️ NOTAS SECRETAS DO MESTRE</span>
            <button
              type="button"
              onClick={() => void handleSaveSecret()}
              disabled={savingSecret}
              style={{ background: "#a855f7", color: "#fff", border: "none", borderRadius: "6px", padding: "4px 10px", fontSize: "11px", fontWeight: "bold", cursor: "pointer" }}
            >
              {savingSecret ? "Salvando..." : "💾 Salvar"}
            </button>
          </div>
          <textarea
            style={{ ...I, minHeight: "120px", resize: "vertical", fontSize: "13px", lineHeight: 1.55 }}
            value={secretNotes}
            onChange={e => setSecretNotes(e.target.value)}
            placeholder="Segredos da campanha, armadilhas, estatísticas de chefes (apenas o Mestre vê)..."
          />
        </div>
      )}
    </div>
  );
});

export default CampaignNotesPanel;
