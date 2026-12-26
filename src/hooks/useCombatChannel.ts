// src/hooks/useCombatChannel.ts
import { useState, useEffect, useRef, useCallback } from "react";
import type { RealtimeChannel } from "@supabase/supabase-js";
import type { Combatant, CombatState } from "../types";
import { supabase } from "../lib/supabase";
import { playTurnSound } from "../utils/soundFx";

const mkId = () => Math.random().toString(36).slice(2) + Date.now().toString(36);

export const EMPTY_COMBAT: CombatState = {
  entries: [],
  turnIndex: 0,
  round: 1,
  active: false,
};

export const sortCombatEntries = (entries: Combatant[]): Combatant[] =>
  [...entries].sort((a, b) => b.init - a.init || a.name.localeCompare(b.name, "pt-BR"));

export interface PlayerInitPayload {
  name: string;
  init: number;
  ownerUsername: string;
  charId?: string | null;
}

export function useCombatChannel(
  lobbyId: string,
  isMestre: boolean,
  username: string,
  onNotify?: (msg: string, variant?: "info" | "success" | "warning" | "error") => void,
) {
  const [combat, setCombat] = useState<CombatState>(EMPTY_COMBAT);
  const channelRef = useRef<RealtimeChannel | null>(null);
  const combatRef = useRef<CombatState>(EMPTY_COMBAT);
  const onNotifyRef = useRef(onNotify);

  useEffect(() => {
    combatRef.current = combat;
  }, [combat]);

  useEffect(() => {
    onNotifyRef.current = onNotify;
  }, [onNotify]);

  const persistCombat = useCallback((next: CombatState) => {
    setCombat(next);
    combatRef.current = next;
    if (channelRef.current) {
      void channelRef.current.send({ type: "broadcast", event: "combat_sync", payload: next });
    }
    void supabase
      .from("combat_state")
      .upsert({
        lobby_id: lobbyId,
        entries: next.entries,
        turn_index: next.turnIndex,
        round: next.round,
        active: next.active,
        ts: Date.now(),
      })
      .then(({ error }) => {
        if (error) console.error("Erro ao salvar combate:", error);
      });
  }, [lobbyId]);

  // Hidrata estado inicial do combate ao entrar na sala
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const { data } = await supabase
          .from("combat_state")
          .select("entries, turn_index, round, active")
          .eq("lobby_id", lobbyId)
          .maybeSingle();
        if (!alive || !data) return;
        const loaded: CombatState = {
          entries: (data.entries as Combatant[] | null) ?? [],
          turnIndex: data.turn_index ?? 0,
          round: data.round ?? 1,
          active: Boolean(data.active),
        };
        setCombat(loaded);
        combatRef.current = loaded;
      } catch (err) {
        console.warn("Erro ao carregar estado de combate:", err);
      }
    })();
    return () => { alive = false; };
  }, [lobbyId]);

  // Canal sempre ativo enquanto estiver na sala (funciona em qualquer aba!)
  useEffect(() => {
    const canal = supabase.channel(`mesa_combat_${lobbyId}`);

    canal.on("broadcast", { event: "combat_sync" }, (msg) => {
      const next = msg.payload as CombatState | undefined;
      if (!next) return;
      const prev = combatRef.current;
      const nextTurnOwner = next.active ? next.entries[next.turnIndex]?.ownerUsername : undefined;
      const prevTurnOwner = prev.active ? prev.entries[prev.turnIndex]?.ownerUsername : undefined;
      const turnChanged =
        next.active &&
        (!prev.active || prev.turnIndex !== next.turnIndex || prev.round !== next.round || prevTurnOwner !== nextTurnOwner);

      if (turnChanged && nextTurnOwner === username) {
        playTurnSound();
        onNotifyRef.current?.("⚔️ É o seu turno no combate!", "info");
      }
      setCombat(next);
      combatRef.current = next;
    });

    if (isMestre) {
      canal.on("broadcast", { event: "player_init" }, (msg) => {
        const incoming = msg.payload as PlayerInitPayload | undefined;
        if (!incoming) return;
        const cur = combatRef.current;
        const existing = cur.entries.find(e => e.ownerUsername === incoming.ownerUsername && !e.isNpc);
        const updatedEntries = existing
          ? cur.entries.map(e => (e.id === existing.id ? { ...e, name: incoming.name, init: incoming.init } : e))
          : [...cur.entries, { id: mkId(), name: incoming.name, init: incoming.init, isNpc: false, ownerUsername: incoming.ownerUsername, charId: incoming.charId }];
        persistCombat({ ...cur, entries: sortCombatEntries(updatedEntries) });
        onNotifyRef.current?.(`🎲 ${incoming.name} entrou na iniciativa (${incoming.init})!`, "info");
      });
    }

    canal.subscribe((status) => {
      if (status === "SUBSCRIBED") {
        channelRef.current = canal;
      }
    });

    return () => {
      if (channelRef.current === canal) channelRef.current = null;
      void supabase.removeChannel(canal);
    };
  }, [lobbyId, isMestre, persistCombat, username]);

  const sendPlayerInit = useCallback((payload: PlayerInitPayload) => {
    if (channelRef.current) {
      void channelRef.current.send({
        type: "broadcast",
        event: "player_init",
        payload,
      });
    }
  }, []);

  return { combat, persistCombat, sendPlayerInit };
}
