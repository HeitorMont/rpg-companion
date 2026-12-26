// src/hooks/useRollChannel.ts
import { useEffect, useRef, useState, useCallback } from "react";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { supabase } from "../lib/supabase";
import type { RollBroadcast } from "../types";

export function useRollChannel(lobbyId: string, isMestre: boolean) {
  const [rolls, setRolls] = useState<RollBroadcast[]>([]);
  const [hasNew, setHasNew] = useState(false);
  const channelRef = useRef<RealtimeChannel | null>(null);
  const isSubscribedRef = useRef(false);
  const isMestreRef = useRef(isMestre);

  useEffect(() => {
    isMestreRef.current = isMestre;
  }, [isMestre]);

  useEffect(() => {
    const canal = supabase.channel(`mesa_rolls_${lobbyId}`, {
      config: { broadcast: { self: true } },
    });

    canal.on("broadcast", { event: "new_roll" }, (msg) => {
      const incoming = msg.payload as RollBroadcast | undefined;
      if (!incoming) return;

      // 🛡️ Escudo do Mestre: rolagens secretas só aparecem para o Mestre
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
    } else {
      console.warn("Canal de rolagens ainda não está conectado; rolagem exibida apenas localmente.");
    }
  }, []);

  const clearRolls = useCallback(() => {
    setRolls([]);
    setHasNew(false);
  }, []);

  const markRead = useCallback(() => {
    setHasNew(false);
  }, []);

  return { rolls, hasNew, sendRoll, clearRolls, markRead };
}
