import './atualizacao.js'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import './tema-escuro.css'

// Aplica o tema salvo antes de desenhar a tela (evita piscar claro→escuro)
try { if (localStorage.getItem('wm-tema') === 'escuro') document.documentElement.dataset.tema = 'escuro'; } catch { /* sem storage */ }
import App from './App.jsx'

// App do Windows (instalador WM): clicar em qualquer notificação traz a janela do WM para a frente,
// mesmo com ela fechada na bandeja (no navegador o próprio Chrome/Edge já faz isso).
if (typeof window !== 'undefined' && window.wmDesktop?.app && window.Notification && window.wmDesktop.mostrar) {
  const N = window.Notification;
  class NotificacaoWM extends N {
    constructor(titulo, opcoes) {
      super(titulo, opcoes);
      this.addEventListener('click', () => { try { window.wmDesktop.mostrar(); } catch { /* ok */ } });
    }
  }
  Object.defineProperty(NotificacaoWM, 'permission', { get: () => N.permission });
  NotificacaoWM.requestPermission = (...a) => N.requestPermission(...a);
  window.Notification = NotificacaoWM;
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
