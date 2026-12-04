import { useEffect, useRef, useState } from "react";
import { Send, Sparkles } from "lucide-react";
import { msgErro, supabase } from "../lib/supabase";
import { useAuth } from "../auth/AuthProvider";
import { lerErroFuncao } from "../lib/funcoes";

interface Msg { autor: "usuario" | "assistente" | "erro"; texto: string }

const SUGESTOES = [
  "Quais materiais estão com estoque baixo?",
  "O que ainda falta retornar dos projetos em andamento?",
  "Quantas grades estão livres para a próxima corrida?",
  "Quem registrou as últimas saídas de material?",
];

export function Assistente() {
  const { perfil } = useAuth();
  const chave = `estoque-assistente-sessao-${perfil?.id}`;
  const [sessaoId, setSessaoId] = useState<string | null>(() => localStorage.getItem(chave));
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [texto, setTexto] = useState("");
  const [pensando, setPensando] = useState(false);
  const fim = useRef<HTMLDivElement>(null);

  useEffect(() => { fim.current?.scrollIntoView({ behavior: "smooth" }); }, [msgs, pensando]);

  function novaConversa() {
    localStorage.removeItem(chave);
    setSessaoId(null);
    setMsgs([]);
  }

  async function enviar(pergunta: string) {
    const q = pergunta.trim();
    if (!q || pensando) return;
    setTexto("");
    setMsgs((m) => [...m, { autor: "usuario", texto: q }]);
    setPensando(true);
    const { data, error } = await supabase.functions.invoke("estoque-assistente", {
      body: { mensagem: q, sessao_id: sessaoId },
    });
    setPensando(false);
    if (error || data?.erro) {
      const t = data?.erro ?? (await lerErroFuncao(error)) ?? msgErro(error);
      return setMsgs((m) => [...m, { autor: "erro", texto: t }]);
    }
    if (data.sessao_id && data.sessao_id !== sessaoId) {
      setSessaoId(data.sessao_id);
      localStorage.setItem(chave, data.sessao_id);
    }
    setMsgs((m) => [...m, { autor: "assistente", texto: data.resposta || "(sem resposta)" }]);
  }

  return (
    <div className="chat">
      <div className="cabecalho">
        <h1><Sparkles size={22} /> Assistente IA</h1>
        <button className="btn" onClick={novaConversa}>Nova conversa</button>
      </div>
      <p className="ajuda">Pergunte sobre estoque, projetos e movimentações. O assistente só consulta dados (não registra saídas nem retornos) e enxerga apenas o que seu perfil pode ver.</p>

      <div className="chat-msgs cartao">
        {msgs.length === 0 && (
          <div className="sugestoes">
            {SUGESTOES.map((s) => <button key={s} className="btn" onClick={() => enviar(s)}>{s}</button>)}
          </div>
        )}
        {msgs.map((m, i) => <div key={i} className={`msg ${m.autor}`}>{m.texto}</div>)}
        {pensando && <div className="msg assistente pensando">Consultando o estoque...</div>}
        <div ref={fim} />
      </div>

      <form className="chat-entrada" onSubmit={(e) => { e.preventDefault(); enviar(texto); }}>
        <input value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Digite sua pergunta..." disabled={pensando} />
        <button className="btn primario" disabled={pensando || !texto.trim()}><Send size={18} /></button>
      </form>
    </div>
  );
}
