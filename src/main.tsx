import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'

// LGPD: versões intermediárias do sistema gravaram no navegador uma cópia da planilha de cargas
// (dados de produtores). Esta versão não grava nada; aqui a cópia antiga é apagada.
try { indexedDB.deleteDatabase('harvest-auditoria') } catch { /* navegador sem IndexedDB */ }

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
