/** Client copy for the Desktop QG account notice; the Host only returns its ID. */
const en = {
  'key-still-valid': 'The key was removed from this device. It remains valid until you delete it on the Quebra-Galho website.',
}

const pt = {
  'key-still-valid': 'A chave foi removida deste dispositivo. Ela continua válida até você excluí-la no site do Quebra-Galho.',
} satisfies Record<keyof typeof en, string>

/** The QG settings view uses pt for Brazilian Portuguese and en as the fallback. */
export const qgAccountNotices = { en, pt }
