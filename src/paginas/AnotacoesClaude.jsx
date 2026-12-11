// Anotações que o Claude deixou no projeto (via API). A equipe pode apagar.
import { useEffect, useState } from "react";
import { supabase } from "../supabase.js";

export default function AnotacoesClaude({ projetoId }) {
  const [l, setL] = useState([]);
  useEffect(() => {
    if (!projetoId) return undefined;
    let vivo = true;
    supabase.from("projeto_anotacoes").select("id,texto,autor,criado_em").eq("projeto_id", projetoId).order("criado_em", { ascending: false }).limit(30)
      .then(({ data }) => { if (vivo) setL(data || []); });
    return () => { vivo = false; };
  }, [projetoId]);
  if (!l.length) return null;
  const apagar = async id => { if (!window.confirm("Apagar esta anotação?")) return; const { error } = await supabase.from("projeto_anotacoes").delete().eq("id", id); if (!error) setL(x => x.filter(a => a.id !== id)); };
  return (
    <div style={{ border: "1px solid #e6ecf4", borderRadius: 10, padding: "10px 12px", background: "#f8fafc" }}>
      <div style={{ fontWeight: 700, fontSize: 13, color: "#0a2557", marginBottom: 6 }}>🤖 Anotações do Claude</div>
      {l.map(a => (
        <div key={a.id} style={{ display: "flex", gap: 8, fontSize: 13, padding: "6px 0", borderTop: "1px solid #eef2f7" }}>
          <div style={{ flex: 1, whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{a.texto}<div style={{ fontSize: 11, color: "#6b7a90", marginTop: 2 }}>{new Date(a.criado_em).toLocaleString("pt-BR")}</div></div>
          <button type="button" onClick={() => apagar(a.id)} title="Apagar" style={{ border: 0, background: "none", color: "#b91c1c", cursor: "pointer", fontSize: 15 }}>×</button>
        </div>
      ))}
    </div>
  );
}
