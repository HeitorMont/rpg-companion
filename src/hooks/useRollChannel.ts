// src/hooks/useRollChannel.ts
import { useEffect, useRef, useState, useCallback } from "react";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { supabase } from "../lib/supabase";
import type { AdvMode, RollBroadcast, RollLogRow } from "../types";
import { parseDiceFormula, rollParsedFormula } from "../utils/diceFormula";
import { playCritFailSound, playCritSound, playRollSound } from "../utils/soundFx";

const rowToBroadcast = (row: RollLogRow): RollBroadcast => ({
  id: row.id,
  charName: row.char_name,
  dice: row.dice,
  res: Array.isArray(row.res) ? row.res : [],
  attr: row.attr || "",
  skillName: row.skill_name || undefined,
  advMode: (row.adv_mode === "advantage" || row.adv_mode === "disadvantage" ? row.adv_mode : "normal") as AdvMode,
  total: row.total,
  bpd: row.bpd,
  fb: row.fb,
  isCrit: row.is_crit,
  isCritFail: row.is_crit_fail,
  isSecret: row.is_secret,
  entryKind: (row.entry_kind === "chat" || row.entry_kind === "whisper" ? row.entry_kind : "roll"),
  message: row.message || undefined,
  senderUsername: row.sender_username || undefined,
  whisperTo: row.whisper_to || undefined,
});

export function useRollChannel(
  lobbyId: string,
  userId: string,
  username: string,
  isMestre: boolean,
  activeCharName?: string,
) {
  const [rolls, setRolls] = useState<RollBroadcast[]>([]);
  const [hasNew, setHasNew] = useState(false);
  const channelRef = useRef<RealtimeChannel | null>(null);
  const isSubscribedRef = useRef(false);
  const isMestreRef = useRef(isMestre);
  const usernameRef = useRef(username.toLowerCase());
  const charNameRef = useRef((activeCharName || "").trim().toLowerCase());

  useEffect(() => {
    isMestreRef.current = isMestre;
    usernameRef.current = username.toLowerCase();
    charNameRef.current = (activeCharName || "").trim().toLowerCase();
  }, [isMestre, username, activeCharName]);

  // Hidrata as últimas 30 rolagens persistidas da sala
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const { data, error } = await supabase
          .from("roll_logs")
          .select("*")
          .eq("lobby_id", lobbyId)
          .order("created_at", { ascending: false })
          .limit(30);

        if (!active || error || !data) return;
        setRolls((data as RollLogRow[]).map(rowToBroadcast));
      } catch (err) {
        console.warn("Erro ao carregar histórico de rolagens:", err);
      }
    })();
    return () => { active = false; };
  }, [lobbyId, isMestre]);

  useEffect(() => {
    const canal = supabase.channel(`mesa_rolls_${lobbyId}`, {
      config: { broadcast: { self: true } },
    });

    canal.on("broadcast", { event: "new_roll" }, (msg) => {
      const incoming = msg.payload as RollBroadcast | undefined;
      if (!incoming) return;

      if (incoming.entryKind === "whisper") {
        const target = (incoming.whisperTo || "").replace(/^@/, "").trim().toLowerCase();
        const sender = (incoming.senderUsername || "").toLowerCase();
        const me = usernameRef.current;
        const myChar = charNameRef.current;
        const canSee =
          sender === me ||
          target === me ||
          (Boolean(myChar) && target === myChar) ||
          isMestreRef.current;
        if (!canSee) return;
      } else if (incoming.isSecret) {
        const sender = (incoming.senderUsername || "").toLowerCase();
        if (!isMestreRef.current && sender !== usernameRef.current) return;
      }

      setRolls(prev => {
        if (incoming.id && prev.some(r => r.id === incoming.id)) {
          return prev;
        }
        return [incoming, ...prev].slice(0, 60);
      });
      setHasNew(true);
    });

    canal.on("broadcast", { event: "clear_rolls" }, () => {
      setRolls([]);
      setHasNew(false);
    });

    canal.subscribe((status) => {
      if (status === "SUBSCRIBED") {
        channelRef.current = canal;
        isSubscribedRef.current = true;
      } else if (status === "CLOSED" || status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
        isSubscribedRef.current = false;
      }
    });

    return () => {
      isSubscribedRef.current = false;
      channelRef.current = null;
      void supabase.removeChannel(canal);
    };
  }, [lobbyId]);

  const sendRoll = useCallback((payload: RollBroadcast) => {
    const fullPayload: RollBroadcast = {
      ...payload,
      entryKind: payload.entryKind || "roll",
      senderUsername: payload.senderUsername || usernameRef.current,
    };

    if (channelRef.current && isSubscribedRef.current) {
      void channelRef.current.send({
        type: "broadcast",
        event: "new_roll",
        payload: fullPayload,
      });
    } else if (!fullPayload.isSecret || isMestreRef.current) {
      setRolls(prev => [fullPayload, ...prev.filter(r => r.id !== fullPayload.id)].slice(0, 60));
    }

    // Persiste rolagens, mensagens de chat e sussurros no histórico da mesa
    void supabase
      .from("roll_logs")
      .insert({
        id: fullPayload.id,
        lobby_id: lobbyId,
        user_id: userId,
        char_name: fullPayload.charName,
        dice: fullPayload.dice || "",
        res: fullPayload.res || [],
        attr: fullPayload.attr || "",
        skill_name: fullPayload.skillName || "",
        total: fullPayload.total || 0,
        bpd: fullPayload.bpd || 0,
        fb: fullPayload.fb || 0,
        is_crit: Boolean(fullPayload.isCrit),
        is_crit_fail: Boolean(fullPayload.isCritFail),
        is_secret: Boolean(fullPayload.isSecret),
        adv_mode: fullPayload.advMode || "normal",
        entry_kind: fullPayload.entryKind || "roll",
        message: fullPayload.message || "",
        sender_username: fullPayload.senderUsername || usernameRef.current,
        whisper_to: fullPayload.whisperTo || "",
        created_at: Date.now(),
      })
      .then(({ error }) => {
        if (error) console.warn("Erro ao persistir item no log:", error);
      });
  }, [lobbyId, userId]);

  const sendChatCommand = useCallback((
    rawInput: string,
    charName: string,
    options?: { spectatorOnly?: boolean },
  ): { ok: boolean; info?: string } => {
    const text = rawInput.trim();
    if (!text) return { ok: false };

    if (options?.spectatorOnly && (text.startsWith("/r ") || text.startsWith("/roll ") || text.startsWith("/w "))) {
      return { ok: false, info: "Espectadores podem enviar apenas mensagens de chat (sem /r ou /w)." };
    }

    // Comando /r <fórmula> [rótulo]
    if (text.startsWith("/r ") || text.startsWith("/roll ")) {
      const rest = text.replace(/^\/r(?:oll)?\s+/i, "").trim();
      const firstSpace = rest.indexOf(" ");
      const formulaStr = firstSpace === -1 ? rest : rest.slice(0, firstSpace);
      const labelNote = firstSpace === -1 ? "" : rest.slice(firstSpace + 1).trim();
      const parsed = parseDiceFormula(formulaStr);
      if (!parsed) {
        return { ok: false, info: "Fórmula inválida. Exemplo: /r 2d6+3 ataque" };
      }
      const res = rollParsedFormula(parsed);
      if (res.isCrit) playCritSound();
      else if (res.isFail) playCritFailSound();
      else playRollSound();

      sendRoll({
        id: Date.now() + Math.floor(Math.random() * 1000),
        charName,
        dice: res.label,
        res: res.rolls,
        attr: "",
        skillName: labelNote || undefined,
        total: res.total,
        bpd: 0,
        fb: res.flatBonus,
        isCrit: res.isCrit,
        isCritFail: res.isFail,
        isSecret: false,
        entryKind: "roll",
      });
      return { ok: true };
    }

    // Comando /w <alvo> <mensagem> (sussurro)
    if (text.startsWith("/w ")) {
      const rest = text.slice(3).trim();
      const sp = rest.indexOf(" ");
      if (sp === -1) {
        return { ok: false, info: "Uso: /w mestre sua mensagem secreta" };
      }
      const target = rest.slice(0, sp).trim().replace(/^@/, "");
      const message = rest.slice(sp + 1).trim();
      if (!target || !message) return { ok: false };

      sendRoll({
        id: Date.now() + Math.floor(Math.random() * 1000),
        charName,
        dice: "",
        res: [],
        attr: "",
        total: 0,
        bpd: 0,
        fb: 0,
        isCrit: false,
        isCritFail: false,
        isSecret: true,
        entryKind: "whisper",
        message,
        whisperTo: target,
        senderUsername: usernameRef.current,
      });
      return { ok: true };
    }

    // Mensagem normal em personagem
    sendRoll({
      id: Date.now() + Math.floor(Math.random() * 1000),
      charName,
      dice: "",
      res: [],
      attr: "",
      total: 0,
      bpd: 0,
      fb: 0,
      isCrit: false,
      isCritFail: false,
      isSecret: false,
      entryKind: "chat",
      message: text,
      senderUsername: usernameRef.current,
    });
    return { ok: true };
  }, [sendRoll]);

  const clearRolls = useCallback(() => {
    setRolls([]);
    setHasNew(false);
    if (isMestreRef.current) {
      void supabase
        .from("roll_logs")
        .delete()
        .eq("lobby_id", lobbyId)
        .then(({ error }) => {
          if (error) console.warn("Erro ao limpar roll_logs:", error);
        });
      if (channelRef.current && isSubscribedRef.current) {
        void channelRef.current.send({ type: "broadcast", event: "clear_rolls", payload: {} });
      }
    }
  }, [lobbyId]);

  const markRead = useCallback(() => {
    setHasNew(false);
  }, []);

  return { rolls, hasNew, sendRoll, sendChatCommand, clearRolls, markRead };
}
