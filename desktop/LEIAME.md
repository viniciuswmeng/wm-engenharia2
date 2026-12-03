# WM Engenharia — app de computador (Windows)

Janela do sistema online que fica na bandeja do Windows (chamadas, "chamar atenção" e alertas chegam com a janela fechada).
O app não guarda código do sistema: sempre carrega https://sistema.wmengenhariaintegrada.com.br, então atualiza sozinho.

Gerar o instalador (Linux com nsis instalado):

    npm i
    npx electron-builder --win dir --x64
    node icone-exe.mjs
    makensis instalador.nsi      # → dist/WM-Engenharia-Instalador-<versão>.exe
