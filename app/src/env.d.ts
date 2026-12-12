// Types for values Vite puts into the app when it runs or builds.

interface ImportMetaEnv {
  /** Your Supabase project's address, e.g. https://abcd.supabase.co (public, safe to share) */
  readonly VITE_SUPABASE_URL?: string
  /** Supabase "publishable" key (public, safe to share: the database's locked tables and code checks protect the data) */
  readonly VITE_SUPABASE_PUBLISHABLE_KEY?: string
}
