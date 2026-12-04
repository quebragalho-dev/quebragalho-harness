/** Copy for the QG device grant, with English and Brazilian Portuguese variants. */
const english = {
  waiting: 'Approve sign-in in your browser', denied: 'Sign-in was denied', cancelled: 'Sign-in was cancelled',
  approved: 'Sign-in approved', openBrowser: 'Open browser',
  browserFailed: 'Could not open the browser. Open this address manually:',
  cancelFailed: 'Could not cancel sign-in. Try again.',
  keyMayExist: 'A key may have been created. If you approved sign-in, delete the key on the Quebra-Galho site.',
}
const portuguese: typeof english = {
  waiting: 'Autorize o login no navegador', denied: 'Login negado', cancelled: 'Login cancelado',
  approved: 'Login autorizado', openBrowser: 'Abrir navegador',
  browserFailed: 'Não foi possível abrir o navegador. Abra este endereço manualmente:',
  cancelFailed: 'Não foi possível cancelar o login. Tente novamente.',
  keyMayExist: 'Uma chave pode ter sido criada. Se você autorizou o login, apague a chave no site do Quebra-Galho.',
}

/**
 * Localize the device grant copy, using English where no translation is supplied.
 * @param locale - resolved Desktop locale id.
 * @returns Copy only; no account data.
 */
export function deviceLoginCopy(locale: string): typeof english {
  return locale === 'pt' ? portuguese : english
}
