// src/components/HelpCenter.tsx
import { useState, useMemo } from "react";
import { I } from "../utils/constants";

interface FaqItem {
  q: string;
  a: string;
  category: "inicio" | "chat" | "mapa" | "combate" | "conta";
}

const COMMANDS: ReadonlyArray<{ cmd: string; example: string; desc: string }> = [
  { cmd: "/r <fórmula> [rótulo]", example: "/r 2d6+4 Espada Longa", desc: "Rola qualquer fórmula de dados direto do chat e registra no log da mesa." },
  { cmd: "/r d20+5 Percepção", example: "/r 1d20+5 Percepção", desc: "Aceita múltiplos dados (ex: /r 2d6+1d4+2) e detecta crítico/falha no 1d20." },
  { cmd: "/w <usuário ou herói> <texto>", example: "/w mestre achei uma passagem secreta", desc: "Envia um sussurro privado visível apenas para você, o destinatário (por @usuário ou nome do personagem) e o Mestre." },
  { cmd: "Mensagem normal", example: "Abro a porta lentamente com a tocha...", desc: "Fala no chat da mesa com o nome do seu personagem ativo (ou Mestre)." },
];

const SHORTCUTS: ReadonlyArray<{ keys: string; where: string; desc: string }> = [
  { keys: "Scroll / Pinça", where: "Mapa", desc: "Aproxima ou afasta o zoom no mapa tático (clique em 100% para resetar)." },
  { keys: "Botão do meio", where: "Mapa", desc: "Arrasta a câmera do mapa rapidamente sem precisar trocar de ferramenta." },
  { keys: "Ctrl + V", where: "Mapa (Mestre)", desc: "Cola uma imagem da área de transferência direto como token no mapa." },
  { keys: "Ctrl + Z", where: "Mapa (Mestre)", desc: "Desfaz o último traço de caneta/borracha ou pincelada de Névoa de Guerra." },
  { keys: "Ctrl + D", where: "Mapa (Mestre)", desc: "Clona os tokens selecionados auto-numerando (Goblin → Goblin 2)." },
  { keys: "Delete / Backspace", where: "Mapa (Mestre)", desc: "Exclui os tokens ou mapas selecionados (inclusive do Storage)." },
  { keys: "Shift + Redimensionar", where: "Mapa (Mestre)", desc: "Por padrão o resize mantém proporção; segure Shift para esticar livremente." },
];

const CANVAS_TOOLS: ReadonlyArray<{ icon: string; name: string; who: string; desc: string }> = [
  { icon: "✋", name: "Arrastar Mapa", who: "Todos", desc: "Move a câmera pelo tabuleiro 2000×2000." },
  { icon: "🖱️", name: "Selecionar / Mover", who: "Mestre + Jogador*", desc: "Mestre move qualquer item; jogador move apenas tokens vinculados ao seu usuário quando 🏃 estiver ativo." },
  { icon: "📍", name: "Ping", who: "Jogadores", desc: "Marca um ponto animado colorido no mapa com som para chamar atenção do grupo." },
  { icon: "📐", name: "Régua", who: "Mestre + Jogador", desc: "Arraste entre dois pontos para medir distância em quadrados (100px) e metros (1,5m/sq)." },
  { icon: "⭕", name: "Área de Magia", who: "Mestre + Jogador", desc: "Arraste do centro para medir o raio de magias em área (ex: Bola de Fogo)." },
  { icon: "✏️ / ⬜", name: "Caneta & Borracha", who: "Mestre", desc: "Desenhe paredes, trilhas e anotações sobre o mapa com cor e espessura ajustáveis." },
  { icon: "▦ / 🧲", name: "Grade & Imã (Snap)", who: "Mestre", desc: "Exibe a grade tática e encaixa tokens automaticamente ao arrastar." },
  { icon: "🔒", name: "Travar Fundo", who: "Mestre", desc: "Impede arrastar ou selecionar a imagem de fundo do mapa sem querer." },
  { icon: "🌫️", name: "Névoa de Guerra", who: "Mestre", desc: "Escurece o mapa inteiro para os jogadores (translúcido pro Mestre); use 👁️ Revelar e 🌑 Ocultar." },
  { icon: "🏷️", name: "Editor de Token", who: "Mestre", desc: "Com 1 token selecionado, defina nome, barra de HP, cor da borda e qual jogador pode movê-lo." },
  { icon: "📚 / 📸", name: "Biblioteca & PNG", who: "Mestre / Todos", desc: "Reutilize imagens já enviadas na sala ou baixe uma foto PNG da cena atual." },
];

const FAQS: ReadonlyArray<FaqItem> = [
  {
    category: "inicio",
    q: "Como convidar meus amigos direto para a minha mesa?",
    a: "No card da sua mesa na tela inicial (ou no topo quando estiver dentro da sala), clique em '🔗 Convite'. O link copiado já vem com '?lobby=...' — quando seu amigo abrir e logar, ele cai direto na sala.",
  },
  {
    category: "inicio",
    q: "Como funcionam os papéis Mestre, Jogador e Espectador?",
    a: "Apenas o dono da mesa (ou um Administrador) pode assumir como Mestre (1 por sala): ele controla mapa, névoa, iniciativa, clima, handouts, vê o painel '📜 Grupo' e escolhe em '👥 Sessão' se espectadores podem falar no chat e se a vida de NPCs fica visível. Jogadores usam sua ficha para rolar dados, editar o diário e mover seu token. Espectadores acompanham em modo somente leitura (e só falam no chat se o Mestre liberar).",
  },
  {
    category: "chat",
    q: "Como rolar dano direto de uma habilidade da minha ficha?",
    a: "Ao editar seu personagem, preencha o campo 'Dano' da habilidade com uma fórmula como '2d6+3' ou '1d8' e opcionalmente o 'Custo' (ex: '15 Mana'). Na aba '🎲 Dados', basta clicar em '🎲 Rolar' na habilidade: o sistema rola os dados no log global e já desconta sua Mana/Vigor automaticamente.",
  },
  {
    category: "chat",
    q: "O que é a Rolagem Secreta (Escudo do Mestre)?",
    a: "Marcando '🕵️ Rolagem Secreta', o resultado fica protegido no servidor (RLS) e aparece apenas para quem rolou e para o Mestre da sala — ideal para testes ocultos de percepção, furtividade ou ataques de inimigos.",
  },
  {
    category: "mapa",
    q: "Como permitir que um jogador mova o próprio token no mapa?",
    a: "Primeiro, garanta que o botão '🏃' esteja ativo na barra do mapa. Depois selecione o token do jogador (ou gere o token pelo avatar na aba '📜 Grupo' clicando em '♟️ Mapa'), clique em '🏷️ Token' e escolha o '@usuário' no seletor de dono. O jogador então usa a ferramenta '🖱️' para mover o próprio token.",
  },
  {
    category: "combate",
    q: "Como usar o Rastreador de Iniciativa e vida de monstros?",
    a: "Na aba '⚔️ Combate', o Mestre pode clicar em '👥 Importar Grupo' para trazer todos os jogadores online automaticamente (ou cada jogador clica em '🎲 Rolar Iniciativa') e adicionar NPCs/monstros marcando 'NPC/Monstro' + HP. Por padrão a vida de NPCs fica oculta no Mapa e no Combate, mas o Mestre pode torná-la visível em '👥 Sessão → Permissões da Mesa'.",
  },
  {
    category: "conta",
    q: "Meus dados ficam salvos se eu fechar o navegador ou der F5?",
    a: "Sim! Sua sessão (Supabase Auth), fichas, inventário, mesas, estado do mapa, névoa, diário da campanha, notas secretas do Mestre, iniciativa, rolagens, chat e sussurros ficam salvos no banco em nuvem.",
  },
  {
    category: "conta",
    q: "Como fazer backup ou compartilhar uma ficha com um amigo?",
    a: "Na aba '⚔️ Personagens', clique no botão '📤' para baixar a ficha em JSON. Para carregar em outra conta, basta clicar em '📥 Importar' na Armaria de Heróis.",
  },
];

export default function HelpCenter() {
  const [search, setSearch] = useState("");
  const [openFaqIdx, setOpenFaqIdx] = useState<number | null>(0);

  const q = search.trim().toLowerCase();

  const filteredCommands = useMemo(
    () => COMMANDS.filter(c => !q || `${c.cmd} ${c.example} ${c.desc}`.toLowerCase().includes(q)),
    [q],
  );
  const filteredTools = useMemo(
    () => CANVAS_TOOLS.filter(t => !q || `${t.name} ${t.who} ${t.desc}`.toLowerCase().includes(q)),
    [q],
  );
  const filteredShortcuts = useMemo(
    () => SHORTCUTS.filter(s => !q || `${s.keys} ${s.where} ${s.desc}`.toLowerCase().includes(q)),
    [q],
  );
  const filteredFaqs = useMemo(
    () => FAQS.filter(f => !q || `${f.q} ${f.a}`.toLowerCase().includes(q)),
    [q],
  );

  return (
    <div style={{ display: "grid", gap: "18px" }}>
      {/* Banner + Busca */}
      <div style={{ background: "linear-gradient(135deg, rgba(245,158,11,0.14), rgba(59,130,246,0.12))", border: "1px solid rgba(245,158,11,0.3)", borderRadius: "14px", padding: "18px 20px", display: "grid", gap: "12px" }}>
        <div>
          <h2 style={{ color: "#f59e0b", margin: 0, fontSize: "20px" }}>❓ Central de Ajuda & Guia da Mesa</h2>
          <p style={{ color: "#cbd5e1", fontSize: "13px", margin: "4px 0 0", lineHeight: 1.5 }}>
            Tudo o que você e seu grupo precisam saber para mestrar, jogar, usar comandos no chat e dominar o mapa tático.
          </p>
        </div>
        <div style={{ position: "relative" }}>
          <span style={{ position: "absolute", left: "12px", top: "50%", transform: "translateY(-50%)", color: "#64748b", fontSize: "14px" }}>🔍</span>
          <input
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Buscar ajuda (ex: /w, névoa, token, iniciativa, convite, senha...)"
            style={{ ...I, paddingLeft: "36px", background: "#0f172a" }}
          />
          {search && (
            <button onClick={() => setSearch("")} style={{ position: "absolute", right: "10px", top: "50%", transform: "translateY(-50%)", background: "transparent", border: "none", color: "#94a3b8", cursor: "pointer" }}>✕</button>
          )}
        </div>
      </div>

      {/* Comandos do Chat */}
      {filteredCommands.length > 0 && (
        <section style={{ background: "#1e293b", border: "1px solid #334155", borderRadius: "14px", padding: "16px", display: "grid", gap: "10px" }}>
          <h3 style={{ color: "#f59e0b", margin: 0, fontSize: "15px" }}>💬 Comandos do Chat & Dados</h3>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: "10px" }}>
            {filteredCommands.map(c => (
              <div key={c.cmd} style={{ background: "#0f172a", border: "1px solid #1e293b", borderRadius: "10px", padding: "11px 12px", display: "grid", gap: "5px" }}>
                <code style={{ color: "#60a5fa", fontWeight: "bold", fontSize: "13px" }}>{c.cmd}</code>
                <div style={{ fontSize: "12px", color: "#cbd5e1", lineHeight: 1.45 }}>{c.desc}</div>
                <div style={{ fontSize: "11px", color: "#64748b", fontFamily: "monospace", background: "#111827", padding: "4px 7px", borderRadius: "6px" }}>
                  Ex: {c.example}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Ferramentas do Mapa */}
      {filteredTools.length > 0 && (
        <section style={{ background: "#1e293b", border: "1px solid #334155", borderRadius: "14px", padding: "16px", display: "grid", gap: "10px" }}>
          <h3 style={{ color: "#f59e0b", margin: 0, fontSize: "15px" }}>🗺️ Ferramentas do Mapa Tático</h3>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: "8px" }}>
            {filteredTools.map(t => (
              <div key={t.name} style={{ background: "#0f172a", border: "1px solid #1e293b", borderRadius: "10px", padding: "10px 12px", display: "flex", gap: "10px", alignItems: "flex-start" }}>
                <span style={{ fontSize: "20px", lineHeight: 1 }}>{t.icon}</span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "6px", marginBottom: "2px" }}>
                    <strong style={{ fontSize: "13px", color: "#f8fafc" }}>{t.name}</strong>
                    <span style={{ fontSize: "10px", color: "#f59e0b", background: "rgba(245,158,11,0.12)", padding: "1px 6px", borderRadius: "8px", whiteSpace: "nowrap" }}>{t.who}</span>
                  </div>
                  <div style={{ fontSize: "12px", color: "#94a3b8", lineHeight: 1.45 }}>{t.desc}</div>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Atalhos de Teclado */}
      {filteredShortcuts.length > 0 && (
        <section style={{ background: "#1e293b", border: "1px solid #334155", borderRadius: "14px", padding: "16px", display: "grid", gap: "10px" }}>
          <h3 style={{ color: "#f59e0b", margin: 0, fontSize: "15px" }}>⌨️ Atalhos Rápidos</h3>
          <div style={{ display: "grid", gap: "6px" }}>
            {filteredShortcuts.map(s => (
              <div key={s.keys} style={{ display: "flex", alignItems: "center", gap: "10px", background: "#0f172a", borderRadius: "8px", padding: "8px 12px", flexWrap: "wrap" }}>
                <kbd style={{ background: "#1e293b", border: "1px solid #475569", borderRadius: "6px", padding: "3px 8px", fontSize: "11px", fontWeight: "bold", color: "#fbbf24", fontFamily: "monospace", minWidth: "135px", textAlign: "center" }}>
                  {s.keys}
                </kbd>
                <span style={{ fontSize: "11px", color: "#60a5fa", fontWeight: "bold", minWidth: "96px" }}>{s.where}</span>
                <span style={{ fontSize: "12px", color: "#cbd5e1", flex: 1 }}>{s.desc}</span>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Perguntas Frequentes */}
      {filteredFaqs.length > 0 && (
        <section style={{ background: "#1e293b", border: "1px solid #334155", borderRadius: "14px", padding: "16px", display: "grid", gap: "8px" }}>
          <h3 style={{ color: "#f59e0b", margin: 0, fontSize: "15px" }}>📖 Dúvidas Frequentes (FAQ)</h3>
          {filteredFaqs.map((f, idx) => {
            const isOpen = openFaqIdx === idx || Boolean(q);
            return (
              <div key={f.q} style={{ background: "#0f172a", border: `1px solid ${isOpen ? "#f59e0b55" : "#1e293b"}`, borderRadius: "10px", overflow: "hidden" }}>
                <button
                  type="button"
                  onClick={() => setOpenFaqIdx(isOpen ? null : idx)}
                  style={{ width: "100%", background: "none", border: "none", color: "#f8fafc", padding: "11px 14px", textAlign: "left", cursor: "pointer", display: "flex", justifyContent: "space-between", alignItems: "center", gap: "10px", fontWeight: "bold", fontSize: "13px" }}
                >
                  <span>{f.q}</span>
                  <span style={{ color: "#f59e0b", fontSize: "11px" }}>{isOpen ? "▲" : "▼"}</span>
                </button>
                {isOpen && (
                  <div style={{ padding: "0 14px 12px", fontSize: "13px", color: "#94a3b8", lineHeight: 1.6, borderTop: "1px solid #1e293b", paddingTop: "10px" }}>
                    {f.a}
                  </div>
                )}
              </div>
            );
          })}
        </section>
      )}

      {filteredCommands.length === 0 && filteredTools.length === 0 && filteredShortcuts.length === 0 && filteredFaqs.length === 0 && (
        <div style={{ textAlign: "center", padding: "36px", background: "#1e293b", borderRadius: "14px", color: "#64748b" }}>
          Nenhum tópico encontrado para "{search}".
        </div>
      )}
    </div>
  );
}
