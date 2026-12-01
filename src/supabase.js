import { createClient } from '@supabase/supabase-js'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL?.trim()
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim()

export const hasSupabaseConfig = Boolean(supabaseUrl || supabaseAnonKey)
const isValidSupabaseUrl = (() => {
  if (!supabaseUrl) return false
  try {
    const parsedUrl = new URL(supabaseUrl)
    return parsedUrl.protocol === 'https:' || (parsedUrl.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(parsedUrl.hostname))
  } catch {
    return false
  }
})()
export const isSupabaseConfigured = Boolean(
  isValidSupabaseUrl
  && supabaseAnonKey
  && !supabaseUrl.includes('seu-projeto')
  && !supabaseAnonKey.includes('sua_chave'),
)

export const supabase = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey)
  : null
