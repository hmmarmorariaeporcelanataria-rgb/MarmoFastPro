import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App.jsx'
import './index.css'

class AppErrorBoundary extends React.Component {
  state = { error: null }

  static getDerivedStateFromError(error) {
    return { error }
  }

  componentDidCatch(error, info) {
    console.error('Falha ao renderizar o MarmoFast.', error, info.componentStack)
  }

  render() {
    if (this.state.error) {
      return (
        <main className="grid min-h-screen place-items-center bg-[#f5f6f4] p-6">
          <section className="w-full max-w-xl rounded-2xl border border-red-200 bg-white p-6 shadow-sm">
            <h1 className="font-heading text-lg font-extrabold text-red-800">O MarmoFast encontrou um erro ao abrir esta tela.</h1>
            <p className="mt-3 break-words rounded-lg bg-red-50 p-3 font-mono text-xs text-red-800">{this.state.error.message || 'Erro inesperado de renderização.'}</p>
            <p className="mt-3 text-xs leading-relaxed text-gray-500">O detalhe técnico foi registrado no console do navegador. Recarregue o app após corrigir o erro.</p>
            <button type="button" className="btn-secondary mt-5" onClick={() => window.location.reload()}>Recarregar aplicação</button>
          </section>
        </main>
      )
    }
    return this.props.children
  }
}

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <AppErrorBoundary>
      <App />
    </AppErrorBoundary>
  </React.StrictMode>,
)
