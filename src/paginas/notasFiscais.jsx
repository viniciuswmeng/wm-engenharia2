// Aba "Notas fiscais": pedidos de nota (do Pix e manuais), emissão pelo app do Windows,
// certificado A1 e dados fiscais da WM. Só gestores; a confirmação continua sendo do aprovador.
import { Card } from "../nucleo.jsx";
import PedidosClaude from "../seguranca/PedidosClaude.jsx";
import CertificadoNfse from "../seguranca/CertificadoNfse.jsx";
import ConfigFiscal from "../contratos/ConfigFiscal.jsx";

export function NotasFiscais() {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <Card><PedidosClaude /></Card>
      <Card><CertificadoNfse /></Card>
      <Card><ConfigFiscal /></Card>
    </div>
  );
}
