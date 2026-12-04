/** Desktop-specific actions override the same keys in the English and Brazilian Portuguese Plugins dictionaries. */
import { de, en, es, fr, ja, pt, ru, zh, type PluginManagerLocaleKey } from '../locales.ts'

const messages = {
  restartNotice: { en: 'Quit and reopen QG Code to apply the change. {reason}', pt: 'Encerre e abra o QG Code novamente para aplicar a alteração. {reason}' },
  restartReasonPackageMoved: { en: 'A package changed location or replaces one provided by QG Code. Uninstall it before installing from a different location.', pt: 'Um pacote mudou de local ou substitui outro fornecido pelo QG Code. Desinstale-o antes de instalar de outra origem.' },
  restartReasonHostModule: { en: 'The change affects modules already loaded by QG Code.', pt: 'A alteração afeta módulos já carregados pelo QG Code.' },
  restartReasonModuleComparison: { en: 'QG Code could not compare the loaded plugins with their files.', pt: 'O QG Code não conseguiu comparar os plugins carregados com seus arquivos.' },
  installGuideIdHint: { en: 'Enter the npm package name published by the plugin author.', pt: 'Informe o nome do pacote npm publicado pelo autor do plugin.' },
  installUpgradeNotice: { en: 'Official plugins offer Update when their version differs from QG Code. For other plugins, uninstall and reinstall them.', pt: 'Plugins oficiais oferecem a opção Atualizar quando a versão difere da do QG Code. Para outros plugins, desinstale e instale novamente.' },
  installProblemShipped: { en: 'This plugin is updated with QG Code.', pt: 'Este plugin é atualizado com o QG Code.' },
  installBundledTitle: { en: 'Included with QG Code', pt: 'Incluído no QG Code' },
  sourceTargetSpec: { en: 'Source for this QG Code version', pt: 'Origem para esta versão do QG Code' },
  sourceTargetVersion: { en: 'Version for this QG Code release', pt: 'Versão para esta edição do QG Code' },
  versionsBlocked: { en: 'Newer versions need a QG Code update', pt: 'Versões mais recentes exigem uma atualização do QG Code' },
  versionsBlockedDetail: { en: '{version} needs {peers}; QG Code is at {runtime}', pt: '{version} exige {peers}; o QG Code está na versão {runtime}' },
  updateLostDetail: { en: 'The connection to QG Code was interrupted: {reason}. Refresh the plugin list to check the installed version.', pt: 'A conexão com o QG Code foi interrompida: {reason}. Atualize a lista de plugins para verificar a versão instalada.' },
  installDoneRestart: { en: 'Installed. Quit and reopen QG Code to load it. {reason}', pt: 'Instalado. Encerre e abra o QG Code novamente para carregá-lo. {reason}' },
  installFailurePnpmMissing: { en: 'The bundled package manager could not start. Check your QG Code installation before retrying.', pt: 'O gerenciador de pacotes incluído no aplicativo não iniciou. Verifique a instalação do QG Code antes de tentar novamente.' },
  reasonStopProfile: { en: 'Disable the bundle in Plugins, quit and reopen QG Code, then uninstall it. If it is still in use, check which entries depend on it.', pt: 'Desative o pacote em Plugins, encerre e abra o QG Code novamente. Depois desinstale o pacote. Se ainda estiver em uso, verifique quais entradas dependem dele.' },
  reasonIncompatibleVersion: { en: '{plugin} is incompatible with QG Code {runtime} (requires {requirements}); running it may cause crashes or data loss.', pt: '{plugin} é incompatível com o QG Code {runtime} (exige {requirements}); executá-lo pode causar travamentos ou perda de dados.' },
  reasonIncompatibleVersionUnnamed: { en: 'This plugin is incompatible with QG Code; running it may cause crashes or data loss.', pt: 'Este plugin é incompatível com o QG Code; executá-lo pode causar travamentos ou perda de dados.' },
  reasonIncompatibleInstall: { en: 'Install a plugin version compatible with this QG Code release.', pt: 'Instale uma versão do plugin compatível com esta versão do QG Code.' },
  reasonIncompatibleInstalled: { en: 'Uninstall it and install a version compatible with this QG Code release.', pt: 'Desinstale o plugin e instale uma versão compatível com esta versão do QG Code.' },
} satisfies Partial<Record<PluginManagerLocaleKey, Record<'en' | 'pt', string>>>

const upstream = { zh, en, ja, es, fr, de, ru, pt }

/**
 * Select localized Plugins guidance before interpolation of package names and error details.
 * @param desktop Whether the client is hosted by the Desktop application.
 * @returns Dictionaries to register for this client.
 */
export function pluginManagerDictionaries(desktop: boolean): Record<keyof typeof upstream, Record<PluginManagerLocaleKey, string>> {
  if (!desktop) return upstream
  const actions = (language: 'en' | 'pt') => Object.fromEntries(Object.entries(messages).map(([key, text]) => [key, text[language]]))
  const brand = (base: Record<PluginManagerLocaleKey, string>) => ({ ...base, ...Object.fromEntries(
    Object.entries(base).filter(([, text]) => text.includes('DSH')).map(([key, text]) => [key, text.replace(/\bDSH\b/gu, 'QG Code')]),
  ) })
  return { zh: brand(zh), en: { ...en, ...actions('en') }, ja: brand(ja), es: brand(es),
    fr: brand(fr), de: brand(de), ru: brand(ru), pt: { ...pt, ...actions('pt') } }
}
