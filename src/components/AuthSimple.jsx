import { useState } from 'react'
import { supabase } from '../supabase'

export default function AuthSimple() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState('')
  const [errorMessage, setErrorMessage] = useState('')

  const handleAuth = async (event) => {
    event.preventDefault()
    if (!supabase) {
      setErrorMessage('Supabase não está configurado. Confira as variáveis de ambiente.')
      return
    }

    setLoading(true)
    setMessage('')
    setErrorMessage('')

    try {
      const { error: signInError } = await supabase.auth.signInWithPassword({ email, password })
      if (!signInError) return

      if (signInError.code !== 'invalid_credentials') {
        throw signInError
      }

      const { data, error: signUpError } = await supabase.auth.signUp({ email, password })
      if (signUpError) throw signUpError

      if (!data.session && data.user?.identities?.length === 0) {
        setErrorMessage('Este e-mail já pode ter uma conta. Confira a senha e tente novamente.')
        return
      }

      if (data.session) {
        setMessage('Conta criada e acesso iniciado.')
      } else {
        setMessage('Cadastro criado. Confira seu e-mail para confirmar a conta e depois entre.')
      }
    } catch (error) {
      console.error('Não foi possível autenticar no Supabase.', error)
      setErrorMessage(error.message || 'Não foi possível entrar. Tente novamente.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <main className="grid min-h-screen place-items-center bg-[#f5f6f4] p-6">
      <section className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-xl">
        <h1 className="text-center text-lg font-bold text-gray-800">Acessar o MarmoFast</h1>
        <p className="mt-2 text-center text-xs text-gray-500">Entre para sincronizar seus dados com segurança.</p>
        <form onSubmit={handleAuth} className="mt-5 flex flex-col gap-3">
          <label className="text-xs font-semibold text-gray-600">
            E-mail
            <input
              type="email"
              autoComplete="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              className="mt-1 w-full rounded-xl border border-gray-200 p-3 text-sm focus:border-slate-800 focus:outline-none"
              required
            />
          </label>
          <label className="text-xs font-semibold text-gray-600">
            Senha
            <input
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              className="mt-1 w-full rounded-xl border border-gray-200 p-3 text-sm focus:border-slate-800 focus:outline-none"
              required
            />
          </label>
          {errorMessage && <p role="alert" className="rounded-lg bg-red-50 p-3 text-xs text-red-700">{errorMessage}</p>}
          {message && <p role="status" className="rounded-lg bg-green-50 p-3 text-xs text-green-700">{message}</p>}
          <button
            type="submit"
            disabled={loading}
            className="rounded-xl bg-slate-900 py-3 font-bold text-white shadow-md transition hover:bg-slate-800 disabled:cursor-wait disabled:opacity-60"
          >
            {loading ? 'A processar...' : 'Entrar / Criar conta'}
          </button>
        </form>
      </section>
    </main>
  )
}
