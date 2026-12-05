/** Desktop-only copy for the QG account footer and its Remote states. */
const en = {
  signedIn: 'QG account', signedOut: 'Sign in with your QG account', balance: 'Balance', currency: 'R$',
  loading: 'Loading balance…', unavailable: 'Balance unavailable', retry: 'Try again',
  signOut: 'Sign out', signingOut: 'Signing out…', signOutFailed: 'Could not sign out.',
  connected: 'Connected', disconnected: 'Disconnected', signIn: 'Sign in',
  signedOutNotice: 'The key was removed from this device. It remains valid until you delete it on the Quebra-Galho website.',
} as const

const zh = {
  signedIn: 'QG 账户', signedOut: '使用 QG 账户登录', balance: '余额', currency: 'R$',
  loading: '正在加载余额…', unavailable: '余额不可用', retry: '重试',
  signOut: '退出登录', signingOut: '正在退出…', signOutFailed: '无法退出登录。',
  connected: '已连接', disconnected: '未连接', signIn: '登录',
  signedOutNotice: '密钥已从此设备移除。在 Quebra-Galho 网站删除之前，它仍然有效。',
} satisfies Record<keyof typeof en, string>

const ja = {
  signedIn: 'QG アカウント', signedOut: 'QG アカウントでログイン', balance: '残高', currency: 'R$',
  loading: '残高を読み込み中…', unavailable: '残高を取得できません', retry: '再試行',
  signOut: 'ログアウト', signingOut: 'ログアウト中…', signOutFailed: 'ログアウトできませんでした。',
  connected: '接続済み', disconnected: '未接続', signIn: 'ログイン',
  signedOutNotice: 'キーはこのデバイスから削除されました。Quebra-Galho のサイトで削除するまで有効です。',
} satisfies Record<keyof typeof en, string>

const es = {
  signedIn: 'Cuenta QG', signedOut: 'Iniciar sesión con la cuenta QG', balance: 'Saldo', currency: 'R$',
  loading: 'Cargando saldo…', unavailable: 'Saldo no disponible', retry: 'Reintentar',
  signOut: 'Cerrar sesión', signingOut: 'Cerrando sesión…', signOutFailed: 'No se pudo cerrar sesión.',
  connected: 'Conectado', disconnected: 'Desconectado', signIn: 'Iniciar sesión',
  signedOutNotice: 'La clave se eliminó de este dispositivo. Sigue vigente hasta que la elimines en el sitio de Quebra-Galho.',
} satisfies Record<keyof typeof en, string>

const fr = {
  signedIn: 'Compte QG', signedOut: 'Se connecter avec le compte QG', balance: 'Solde', currency: 'R$',
  loading: 'Chargement du solde…', unavailable: 'Solde indisponible', retry: 'Réessayer',
  signOut: 'Se déconnecter', signingOut: 'Déconnexion…', signOutFailed: 'Impossible de se déconnecter.',
  connected: 'Connecté', disconnected: 'Déconnecté', signIn: 'Se connecter',
  signedOutNotice: 'La clé a été retirée de cet appareil. Elle reste valide jusqu’à sa suppression sur le site de Quebra-Galho.',
} satisfies Record<keyof typeof en, string>

const de = {
  signedIn: 'QG-Konto', signedOut: 'Mit dem QG-Konto anmelden', balance: 'Guthaben', currency: 'R$',
  loading: 'Guthaben wird geladen…', unavailable: 'Guthaben nicht verfügbar', retry: 'Erneut versuchen',
  signOut: 'Abmelden', signingOut: 'Wird abgemeldet…', signOutFailed: 'Abmelden nicht möglich.',
  connected: 'Verbunden', disconnected: 'Nicht verbunden', signIn: 'Anmelden',
  signedOutNotice: 'Der Schlüssel wurde von diesem Gerät entfernt. Er bleibt gültig, bis du ihn auf der Quebra-Galho-Website löschst.',
} satisfies Record<keyof typeof en, string>

const ru = {
  signedIn: 'Аккаунт QG', signedOut: 'Войти с аккаунтом QG', balance: 'Баланс', currency: 'R$',
  loading: 'Загрузка баланса…', unavailable: 'Баланс недоступен', retry: 'Повторить',
  signOut: 'Выйти', signingOut: 'Выход…', signOutFailed: 'Не удалось выйти.',
  connected: 'Подключено', disconnected: 'Не подключено', signIn: 'Войти',
  signedOutNotice: 'Ключ удалён с этого устройства. Он остаётся действительным, пока вы не удалите его на сайте Quebra-Galho.',
} satisfies Record<keyof typeof en, string>

const pt = {
  signedIn: 'Conta QG', signedOut: 'Entrar com a conta QG', balance: 'Saldo', currency: 'R$',
  loading: 'Carregando saldo…', unavailable: 'Saldo indisponível', retry: 'Tentar novamente',
  signOut: 'Sair da conta', signingOut: 'Saindo…', signOutFailed: 'Não foi possível sair da conta.',
  connected: 'Conectado', disconnected: 'Desconectado', signIn: 'Entrar',
  signedOutNotice: 'A chave foi removida deste dispositivo. Ela continua válida até você excluí-la no site do Quebra-Galho.',
} satisfies Record<keyof typeof en, string>

/** Locale key union for the Desktop QG account footer. */
export type QgAccountKey = keyof typeof en
/** Desktop QG account footer dictionaries. */
export const qgAccount = { en, zh, ja, es, fr, de, ru, pt }
