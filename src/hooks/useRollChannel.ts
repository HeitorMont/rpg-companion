// src/hooks/useRollChannel.ts
import { useEffect, useRef, useState, useCallback } from "react";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { supabase } from "../lib/supabase";
import type { AdvMode, RollBroadcast, RollLogRow } from "../types";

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
});

export function useRollChannel(lobbyId: string, userId: string, isMestre: boolean) {
  const [rolls, setRolls] = useState<RollBroadcast[]>([]);
  const [hasNew, setHasNew] = useState(false);
  const channelRef = useRef<RealtimeChannel | null>(null);
  const isSubscribedRef = useRef(false);
  const isMestreRef = useRef(isMestre);

  useEffect(() => {
    isMestreRef.current = isMestre;
  }, [isMestre]);

  // Hidrata as últimas 30 rolagens persistidas da sala (protegido por RLS no banco)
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

      if (incoming.isSecret && !isMestreRef.current) {
        return;
      }

      setRolls(prev => {
        if (incoming.id && prev.some(r => r.id === incoming.id)) {
          return prev;
        }
        return [incoming, ...prev].slice(0, 50);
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
    if (channelRef.current && isSubscribedRef.current) {
      void channelRef.current.send({
        type: "broadcast",
        event: "new_roll",
        payload,
      });
    } else if (!payload.isSecret || isMestreRef.current) {
      setRolls(prev => [payload, ...prev.filter(r => r.id !== payload.id)].slice(0, 50));
    }

    // Persiste no Postgres para sobreviver a F5 e jogadores que entram depois
    void supabase
      .from("roll_logs")
      .insert({
        id: payload.id,
        lobby_id: lobbyId,
        user_id: userId,
        char_name: payload.charName,
        dice: payload.dice,
        res: payload.res,
        attr: payload.attr || "",
        skill_name: payload.skillName || "",
        total: payload.total,
        bpd: payload.bpd,
        fb: payload.fb,
        is_crit: payload.isCrit,
        is_crit_fail: payload.isCritFail,
        is_secret: payload.isSecret,
        adv_mode: payload.advMode || "normal",
        created_at: Date.now(),
      })
      .then(({ error }) => {
        if (error) console.warn("Erro ao persistir rolagem:", error);
      });
  }, [lobbyId, userId]);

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

  return { rolls, hasNew, sendRoll, clearRolls, markRead };
}
