/** Desktop-only copy overlays for every shipped UI language. */

const product = 'QG Code'
const examplePlugin = 'example-plugin'

/** English Desktop copy overrides. */
export const en = {
  'common.brand.localBuild': product, 'sidebar.brand.name': product,
  'settings.models.keyHelp': 'Saved credentials are used first. Environment fallbacks shown here, in order: {env}. Sources are launch environment and the current workspace .env.',
  'shortcuts.web-document': 'this site’s shortcut settings in localStorage',
  'creationRecommendations.sourceRetained': 'Undo keeps the source files in the original workspace.',
  'conversation.error.sessionInUse': 'This session is already in use. Quit other running application instances and try again.',
  'model.error.sessionInUse': 'This session is already in use. Quit other running application instances and try again.',
  'pluginManager.installSpecPlaceholder': examplePlugin, 'pluginManager.installGuideIdExample': examplePlugin,
  'pluginManager.installGuideIdHint': 'Enter the npm package name published by the plugin author.',
  'pluginManager.reasonStopProfile': 'This profile runs without HMR. Stop it before uninstalling the package from a terminal.',
  'entryCustomization.createPrompt.sidebar': 'Create a plugin with a left sidebar entry.',
  'entryCustomization.createPrompt.conversation': 'Create a conversation view plugin.',
  'entryCustomization.createPrompt.rightbar': 'Create a plugin with a right sidebar entry.',
} as const

/** Simplified Chinese Desktop copy overrides. */
export const zh = {
  'common.brand.localBuild': product, 'sidebar.brand.name': product,
  'settings.models.keyHelp': '优先使用已保存的凭据。此处显示的环境后备按以下顺序排列：{env}。来源依次为启动环境和当前工作区的 .env。',
  'shortcuts.web-document': '当前网站的快捷键本地存储',
  'creationRecommendations.sourceRetained': '撤销后，源码仍保留在原工作区中',
  'conversation.error.sessionInUse': '当前会话已被占用。请退出其他正在运行的应用实例后重试。',
  'model.error.sessionInUse': '当前会话已被占用。请退出其他正在运行的应用实例后重试。',
  'pluginManager.installSpecPlaceholder': examplePlugin, 'pluginManager.installGuideIdExample': examplePlugin,
  'pluginManager.installGuideIdHint': '请输入插件的 npm 包名，例如 @author/plugin。',
  'pluginManager.reasonStopProfile': '此配置未启用 HMR；请先停止它，再从终端卸载该包。',
  'entryCustomization.createPrompt.sidebar': '创建一个带左侧栏入口的插件。',
  'entryCustomization.createPrompt.conversation': '创建一个会话视图插件。',
  'entryCustomization.createPrompt.rightbar': '创建一个带右侧栏入口的插件。',
} as const

/** Japanese Desktop copy overrides. */
export const ja = {
  'common.brand.localBuild': product, 'sidebar.brand.name': product,
  'settings.models.keyHelp': '保存済みの認証情報が優先されます。以下に示す環境変数のフォールバック（この順）: {env}。参照元は起動環境と現在のワークスペースの .env です。',
  'shortcuts.web-document': 'このサイトの localStorage 内のショートカット設定',
  'creationRecommendations.sourceRetained': '元に戻しても、ソースファイルは元のワークスペースに残ります。',
  'conversation.error.sessionInUse': 'このセッションは使用中です。他のアプリを終了してから再試行してください。',
  'model.error.sessionInUse': 'このセッションは使用中です。他のアプリを終了してから再試行してください。',
  'pluginManager.installSpecPlaceholder': examplePlugin, 'pluginManager.installGuideIdExample': examplePlugin,
  'pluginManager.installGuideIdHint': 'プラグインの npm パッケージ名を入力してください（例: @author/plugin）。',
  'pluginManager.reasonStopProfile': 'このプロファイルでは HMR が無効です。停止してからターミナルでパッケージを削除してください。',
  'entryCustomization.createPrompt.sidebar': '左サイドバーにエントリを持つプラグインを作成します。',
  'entryCustomization.createPrompt.conversation': '会話ビュープラグインを作成します。',
  'entryCustomization.createPrompt.rightbar': '右サイドバーにエントリを持つプラグインを作成します。',
} as const

/** Spanish Desktop copy overrides. */
export const es = {
  'common.brand.localBuild': product, 'sidebar.brand.name': product,
  'settings.models.keyHelp': 'Las credenciales guardadas se utilizan primero. Las alternativas de entorno se muestran aquí, en orden: {env}. Las fuentes son el entorno de inicio y el .env del espacio de trabajo actual.',
  'shortcuts.web-document': 'la configuración de atajos del almacenamiento local de este sitio',
  'creationRecommendations.sourceRetained': 'Deshacer conserva los archivos fuente en el espacio de trabajo original.',
  'conversation.error.sessionInUse': 'Esta sesión ya está en uso. Cierra las demás instancias de la aplicación y vuelve a intentarlo.',
  'model.error.sessionInUse': 'Esta sesión ya está en uso. Cierra las demás instancias de la aplicación y vuelve a intentarlo.',
  'pluginManager.installSpecPlaceholder': examplePlugin, 'pluginManager.installGuideIdExample': examplePlugin,
  'pluginManager.installGuideIdHint': 'Introduce el nombre del paquete npm del complemento, por ejemplo @author/plugin.',
  'pluginManager.reasonStopProfile': 'Este perfil no usa HMR. Deténlo antes de desinstalar el paquete desde una terminal.',
  'entryCustomization.createPrompt.sidebar': 'Cree un complemento con una entrada en la barra lateral izquierda.',
  'entryCustomization.createPrompt.conversation': 'Cree un complemento de vista de conversación.',
  'entryCustomization.createPrompt.rightbar': 'Cree un complemento con una entrada en la barra lateral derecha.',
} as const

/** French Desktop copy overrides. */
export const fr = {
  'common.brand.localBuild': product, 'sidebar.brand.name': product,
  'settings.models.keyHelp': "Les informations d'identification enregistrées sont utilisées en premier. Solutions de secours d’environnement affichées ici, dans l’ordre : {env}. Les sources sont l'environnement de lancement et le fichier .env de l’espace de travail actuel.",
  'shortcuts.web-document': 'les raccourcis du stockage local de ce site',
  'creationRecommendations.sourceRetained': 'L’annulation conserve les fichiers source dans l’espace de travail d’origine.',
  'conversation.error.sessionInUse': "Cette session est déjà utilisée. Fermez les autres instances de l'application et réessayez.",
  'model.error.sessionInUse': "Cette session est déjà utilisée. Fermez les autres instances de l'application et réessayez.",
  'pluginManager.installSpecPlaceholder': examplePlugin, 'pluginManager.installGuideIdExample': examplePlugin,
  'pluginManager.installGuideIdHint': 'Saisissez le nom du paquet npm du plugin, par exemple @author/plugin.',
  'pluginManager.reasonStopProfile': 'Ce profil ne prend pas en charge HMR. Arrêtez-le avant de désinstaller le paquet depuis un terminal.',
  'entryCustomization.createPrompt.sidebar': 'Créez un plugin avec une entrée dans la barre latérale gauche.',
  'entryCustomization.createPrompt.conversation': "Créez un plugin d'affichage de conversation.",
  'entryCustomization.createPrompt.rightbar': 'Créez un plugin avec une entrée dans la barre latérale droite.',
} as const

/** German Desktop copy overrides. */
export const de = {
  'common.brand.localBuild': product, 'sidebar.brand.name': product,
  'settings.models.keyHelp': 'Gespeicherte Anmeldeinformationen werden zuerst verwendet. Hier werden Umgebungs-Fallbacks in der Reihenfolge angezeigt: {env}. Quellen sind die Startumgebung und die .env-Datei des aktuellen Arbeitsbereichs.',
  'shortcuts.web-document': 'die lokalen Tastenkürzeleinstellungen dieser Website',
  'creationRecommendations.sourceRetained': 'Beim Rückgängigmachen bleiben die Quelldateien im ursprünglichen Arbeitsbereich erhalten.',
  'conversation.error.sessionInUse': 'Diese Sitzung wird bereits verwendet. Beenden Sie andere Anwendungsinstanzen und versuchen Sie es erneut.',
  'model.error.sessionInUse': 'Diese Sitzung wird bereits verwendet. Beenden Sie andere Anwendungsinstanzen und versuchen Sie es erneut.',
  'pluginManager.installSpecPlaceholder': examplePlugin, 'pluginManager.installGuideIdExample': examplePlugin,
  'pluginManager.installGuideIdHint': 'Geben Sie den npm-Paketnamen des Plugins ein, zum Beispiel @author/plugin.',
  'pluginManager.reasonStopProfile': 'Dieses Profil verwendet kein HMR. Beenden Sie es, bevor Sie das Paket im Terminal deinstallieren.',
  'entryCustomization.createPrompt.sidebar': 'Erstellen Sie ein Plugin mit einem Eintrag in der linken Seitenleiste.',
  'entryCustomization.createPrompt.conversation': 'Erstellen Sie ein Plugin für die Konversationsansicht.',
  'entryCustomization.createPrompt.rightbar': 'Erstellen Sie ein Plugin mit einem Eintrag in der rechten Seitenleiste.',
} as const

/** Russian Desktop copy overrides. */
export const ru = {
  'common.brand.localBuild': product, 'sidebar.brand.name': product,
  'settings.models.keyHelp': 'Сохраненные учетные данные используются в первую очередь. Здесь показаны резервные варианты среды в порядке: {env}. Источниками являются среда запуска и файл .env текущего рабочего пространства.',
  'shortcuts.web-document': 'настройки сочетаний клавиш в localStorage этого сайта',
  'creationRecommendations.sourceRetained': 'При отмене исходные файлы сохраняются в исходном рабочем пространстве.',
  'conversation.error.sessionInUse': 'Этот сеанс уже используется. Закройте другие экземпляры приложения и повторите попытку.',
  'model.error.sessionInUse': 'Этот сеанс уже используется. Закройте другие экземпляры приложения и повторите попытку.',
  'pluginManager.installSpecPlaceholder': examplePlugin, 'pluginManager.installGuideIdExample': examplePlugin,
  'pluginManager.installGuideIdHint': 'Введите имя npm-пакета плагина, например @author/plugin.',
  'pluginManager.reasonStopProfile': 'В этом профиле HMR отключён. Остановите его перед удалением пакета в терминале.',
  'entryCustomization.createPrompt.sidebar': 'Создайте плагин с записью на левой боковой панели.',
  'entryCustomization.createPrompt.conversation': 'Создайте плагин просмотра диалога.',
  'entryCustomization.createPrompt.rightbar': 'Создайте плагин с записью на правой боковой панели.',
} as const

/** Brazilian Portuguese Desktop copy overrides. */
export const pt = {
  'common.brand.localBuild': product, 'sidebar.brand.name': product,
  'settings.models.keyHelp': 'As credenciais salvas são usadas primeiro. Fallbacks de ambiente mostrados aqui, em ordem: {env}. As fontes são o ambiente de inicialização e o .env do espaço de trabalho atual.',
  'shortcuts.web-document': 'as configurações de atalhos no armazenamento local deste site',
  'creationRecommendations.sourceRetained': 'Desfazer mantém os arquivos de origem no espaço de trabalho original.',
  'conversation.error.sessionInUse': 'Esta sessão já está em uso. Feche as outras instâncias do aplicativo e tente novamente.',
  'model.error.sessionInUse': 'Esta sessão já está em uso. Feche as outras instâncias do aplicativo e tente novamente.',
  'pluginManager.installSpecPlaceholder': examplePlugin, 'pluginManager.installGuideIdExample': examplePlugin,
  'pluginManager.installGuideIdHint': 'Informe o nome do pacote npm do plug-in, como @author/plugin.',
  'pluginManager.reasonStopProfile': 'Este perfil não usa HMR. Pare-o antes de desinstalar o pacote pelo terminal.',
  'entryCustomization.createPrompt.sidebar': 'Crie um plug-in com uma entrada na barra lateral esquerda.',
  'entryCustomization.createPrompt.conversation': 'Crie um plug-in de visualização de conversa.',
  'entryCustomization.createPrompt.rightbar': 'Crie um plug-in com uma entrada na barra lateral direita.',
} as const
