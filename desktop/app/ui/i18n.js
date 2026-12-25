'use strict';
/* FoxyNet — языки интерфейса. Исходные строки — русские; для английского берём перевод из EN.
   t('Строка {0}', x) — перевод строки из app.js; tm(msg) — перевод сообщений главного процесса;
   translateDom() — перевод статичной разметки (текст, placeholder, title). */

// в демо-режиме (браузер) язык можно задать адресом: index.html?lang=en
const LANG = (window.foxynet && window.foxynet.lang) || new URLSearchParams(location.search).get('lang') || (/^ru\b/i.test(navigator.language) ? 'ru' : 'en');
document.documentElement.lang = LANG;

const EN = {
  // приветствие и общее
  'Начать': 'Get started',
  'Подключение': 'Connection', 'Профили': 'Profiles', 'Маршруты': 'Routes', 'Обход DPI': 'DPI bypass', 'Раздача': 'Sharing',
  'Журнал': 'Log', 'Настройки': 'Settings', 'Назад': 'Back',
  'Для VPN и обхода DPI нужны права администратора': 'VPN and DPI bypass require administrator rights',
  'Перезапустить с правами': 'Restart as administrator',
  // главная
  'Выберите режим — одновременно работает только один.': 'Choose a mode — only one runs at a time.',
  'Выкл': 'Off', 'Вкл/выкл': 'On/off', 'Отключено': 'Disconnected', 'Трафик идёт напрямую': 'Traffic goes directly',
  'Режим': 'Mode', 'Время': 'Time', 'Получено': 'Received', 'Отправлено': 'Sent',
  'Активный профиль': 'Active profile', 'Сменить': 'Change', 'Профиль': 'Profile', 'Протокол': 'Protocol',
  'IP сервера': 'Server IP', 'Пинг': 'Ping', 'Доступность': 'Availability', 'Проверить': 'Check',
  'Автоподбор DPI': 'DPI auto-pick', 'Найти стратегию, при которой работают YouTube и Discord': 'Find a strategy that makes YouTube and Discord work',
  'Тест': 'Test', 'Стоп': 'Stop', 'Подключение…': 'Connecting…', 'Запуск обхода…': 'Starting bypass…',
  'VPN подключён': 'VPN connected', 'Обход активен': 'Bypass active', 'Ошибка': 'Error', 'Стратегия: {0}': 'Strategy: {0}',
  'не открывается': 'not reachable', '{0} мс': '{0} ms', '— мс': '— ms', 'нет': 'none', 'Добавить ключ': 'Add key',
  // профили
  'Ваши VPN-ключи и подписки. Активен один профиль.': 'Your VPN keys and subscriptions. One profile is active.',
  'Автоматическая проверка пинга': 'Automatic ping check',
  'Автопинг: выкл': 'Auto-ping: off', 'Автопинг: 1 мин': 'Auto-ping: 1 min', 'Автопинг: 5 мин': 'Auto-ping: 5 min', 'Автопинг: 15 мин': 'Auto-ping: 15 min',
  'Пинг всех': 'Ping all', '+ Добавить': '+ Add', 'Поиск по названию, стране, IP…': 'Search by name, country, IP…',
  'Мои профили': 'My profiles', 'Локальная сеть': 'Local network', 'Подписка': 'Subscription', 'Через устройство в сети': 'Via a device on the network',
  'подписка': 'subscription', 'активный': 'active', '{0} серв. · обновлено {1}': '{0} servers · updated {1}', 'Обновить': 'Update',
  'Удалить': 'Delete', 'Удалить подписку': 'Delete subscription', 'Пусто': 'Empty', 'Ничего не найдено': 'Nothing found',
  'Пинг UDP-протоколов виден только при подключении': 'Ping for UDP protocols is shown only while connected',
  'Добавьте свой VPN-ключ': 'Add your VPN key',
  'Ключ Amnezia (vpn://), ссылка VLESS / Trojan / Hysteria 2 и др., файл .conf или подписка. Один ключ — одно устройство: для каждого устройства нужен свой ключ AmneziaWG.':
    'Amnezia key (vpn://), VLESS / Trojan / Hysteria 2 link, etc., a .conf file or a subscription. One key — one device: each device needs its own AmneziaWG key.',
  'Активный профиль: {0}': 'Active profile: {0}', 'Обновляю подписку…': 'Updating subscription…', 'Подписка обновлена': 'Subscription updated',
  'Пинг проверяется каждые {0} мин': 'Ping is checked every {0} min', 'Автопинг выключен': 'Auto-ping is off',
  'Рядом в сети': 'Nearby on the network', 'Делится VPN · {0}': 'Sharing VPN · {0}', 'Подключиться': 'Connect',
  // добавление профиля
  'Добавить профиль': 'Add profile', 'Ссылка / ключ': 'Link / key', 'Файл': 'File',
  'Ключ или ссылка: vpn://, vless://, vmess://, trojan://, ss://, ssr://, hy2://, hysteria://, tuic://, anytls://, socks5://, wireguard:// — или ссылка на подписку (https://, happ://add/…)':
    'Key or link: vpn://, vless://, vmess://, trojan://, ss://, ssr://, hy2://, hysteria://, tuic://, anytls://, socks5://, wireguard:// — or a subscription link (https://, happ://add/…)',
  'Можно несколько строк. Подписки: список ссылок, base64, Clash YAML, sing-box JSON, Xray JSON.': 'Multiple lines are allowed. Subscriptions: list of links, base64, Clash YAML, sing-box JSON, Xray JSON.',
  'Ключи Amnezia (vpn://), VLESS, VMess, Trojan, Shadowsocks, Hysteria 2, TUIC, WireGuard. Можно несколько строк.': 'Amnezia keys (vpn://), VLESS, VMess, Trojan, Shadowsocks, Hysteria 2, TUIC, WireGuard. Multiple lines are allowed.',
  'Из буфера обмена': 'From clipboard', 'Добавить': 'Add', 'Название подписки': 'Subscription name',
  'https://… или happ://add/… — любые форматы подписок': 'https://… or happ://add/… — any subscription format', 'Импортировать': 'Import',
  'Выберите файл': 'Choose a file', '.conf WireGuard / AmneziaWG, .txt со ссылками, .yaml (Clash), .json (sing-box / Xray)': '.conf WireGuard / AmneziaWG, .txt with links, .yaml (Clash), .json (sing-box / Xray)',
  ' и ещё {0}': ' and {0} more', 'Нет доступа к буферу — вставьте Ctrl+V': 'No clipboard access — paste with Ctrl+V',
  'Подписка добавлена: {0} серв.': 'Subscription added: {0} servers', 'Добавлено профилей: {0}': 'Profiles added: {0}', 'Профиль добавлен': 'Profile added',
  'Загрузка…': 'Loading…', 'Серверов из подписки: {0}': 'Servers from subscription: {0}', ' · пропущено: {0}': ' · skipped: {0}',
  'Файл слишком большой': 'File is too large', 'Профиль добавлен из файла': 'Profile added from file',
  // маршруты
  'Что пускать через VPN. Работает для любого профиля, изменения применяются сразу.': 'What goes through the VPN. Works with any profile, changes apply instantly.',
  'Умные режимы': 'Smart modes', 'авто-списки': 'auto lists', 'Весь трафик': 'All traffic', 'Всё через VPN': 'Everything via VPN',
  'Кроме российских': 'Except Russian', '.ru, Госуслуги, банки — напрямую': '.ru, Gosuslugi, banks — direct',
  'Только заблокированные': 'Blocked only', 'Через VPN только то, что блокируют в РФ': 'Only what is blocked in Russia goes via VPN',
  'Свои правила': 'Custom rules', 'Только выбранные': 'Selected only', 'Ваш список — через VPN, остальное напрямую': 'Your list via VPN, the rest direct',
  'Все, кроме выбранных': 'All except selected', 'Ваш список — напрямую': 'Your list goes direct',
  'Сайты': 'Sites', 'Поддомены включаются автоматически. Можно указать IP или подсеть.': 'Subdomains are included automatically. You can enter an IP or a subnet.',
  'Приложения': 'Apps', 'Поиск по приложениям': 'Search apps', 'Выбрать .exe': 'Choose .exe',
  'В режиме «Весь трафик» весь трафик идёт через VPN — списки не используются.': 'In “All traffic” mode everything goes via VPN — lists are not used.',
  'весь трафик': 'all traffic', 'кроме российских': 'except Russian', 'только заблокированные': 'blocked only', 'только выбранные': 'selected only', 'все, кроме выбранных': 'all except selected',
  'Весь трафик через VPN': 'All traffic via VPN', 'Российские сайты — напрямую': 'Russian sites go direct', 'Через VPN только заблокированное': 'Only blocked content via VPN',
  'Через VPN только ваш список': 'Only your list via VPN',
  'доп. напрямую': 'extra direct', 'доп. через VPN': 'extra via VPN', 'через VPN': 'via VPN', 'напрямую': 'direct',
  'Российские сайты и IP — напрямую': 'Russian sites and IPs go direct', 'Зоны .ru .рф .su, category-ru, Госуслуги, банки, geoip:ru': '.ru .рф .su zones, category-ru, Gosuslugi, banks, geoip:ru',
  'Заблокированные в РФ — через VPN': 'Blocked in Russia goes via VPN', 'ru-blocked (antifilter + re:filter), YouTube, Discord, Telegram': 'ru-blocked (antifilter + re:filter), YouTube, Discord, Telegram',
  'обновлено {0}': 'updated {0}', 'скачаются при подключении (~90 МБ)': 'will download on connect (~90 MB)', 'Список пуст': 'List is empty',
  'Убрать': 'Remove', 'Добавьте программу кнопкой «Выбрать .exe»': 'Add a program with “Choose .exe”', '{0} выбрано': '{0} selected',
  'Списки обновлены': 'Lists updated', 'Маршруты изменены — переподключаю VPN': 'Routes changed — reconnecting VPN',
  // DPI
  'Стратегии zapret от flowseal · без VPN, трафик идёт напрямую': 'zapret strategies by flowseal · no VPN, traffic goes directly',
  'Стратегия': 'Strategy', 'Стандартная': 'Standard', 'Автоподбор': 'Auto-pick', 'Перебрать стратегии и выбрать ту, с которой открываются YouTube и Discord': 'Try strategies and pick one that opens YouTube and Discord',
  'Запустить': 'Run', 'Параметры': 'Options', 'Игровой фильтр': 'Game filter', 'Порты 1024–65535 для игр': 'Ports 1024–65535 for games',
  'YouTube WS': 'YouTube WS', 'Профиль zapret 2.0 для загрузки видео с YouTube': 'zapret 2.0 profile for YouTube video playback',
  'Выключен': 'Off', 'TCP и UDP': 'TCP and UDP', 'Только TCP': 'TCP only', 'Только UDP': 'UDP only',
  'Обход по спискам IP-адресов': 'Bypass by IP address lists', 'По списку': 'By list', 'Любые IP': 'Any IP', 'Списки': 'Lists',
  'Обновить список IP': 'Update IP list', 'Стратегии не найдены — нет папки engines/zapret': 'No strategies found — engines/zapret folder is missing',
  '{0} доменов': '{0} domains', '{0} подсетей': '{0} subnets', 'любые IP': 'any IP', 'выключен': 'off',
  'Стратегия DPI: {0}': 'DPI strategy: {0}', 'Останавливаю…': 'Stopping…', 'Начинаю…': 'Starting…', 'Автоподбор стратегии DPI': 'DPI strategy auto-pick',
  'VPN временно выключен на время теста': 'VPN is paused during the test',
  'Готово: {0} — YouTube и Discord открываются': 'Done: {0} — YouTube and Discord open', 'Найдена рабочая стратегия: {0}': 'Working strategy found: {0}',
  'Автоподбор: {0}': 'Auto-pick: {0}', 'Остановлено': 'Stopped', 'Не нашлось стратегии, при которой открываются и YouTube, и Discord': 'No strategy found that opens both YouTube and Discord',
  'Автоподбор: рабочая стратегия не найдена (проверено {0})': 'Auto-pick: no working strategy found ({0} tried)',
  'Проверяю «{0}» ({1}/{2})…': 'Checking “{0}” ({1}/{2})…', 'Список IP обновлён: {0}': 'IP list updated: {0}',
  // раздача
  'Поделиться своим VPN с другими устройствами — сам ключ при этом никому не передаётся': 'Share your VPN with other devices — the key itself is never shared',
  'VPN в локальной сети': 'VPN on the local network', 'Выключено': 'Off', 'Имя в сети': 'Network name', 'Адрес': 'Address',
  'Пароль для подключения': 'Connection password', 'Новый случайный': 'New random', 'Сохранить': 'Save',
  'Компьютеры с FoxyNet в этой сети сами увидят ваш ПК во вкладке «Профили» и подключатся по паролю. Работает, пока у вас включён VPN.':
    'Computers with FoxyNet on this network will see your PC in the “Profiles” tab and connect with the password. Works while your VPN is on.',
  'Точка доступа Wi-Fi': 'Wi-Fi hotspot', 'Проверяю…': 'Checking…', 'Сеть': 'Network', 'Подключено': 'Connected', 'Пароль Wi-Fi': 'Wi-Fi password',
  'Телефоны и любые устройства подключаются к Wi-Fi «FoxyNet» и выходят в интернет через этот ПК — с VPN, если он включён. Нужен модуль Wi-Fi.':
    'Phones and other devices join the “FoxyNet” Wi-Fi and go online through this PC — with VPN if it is on. Requires a Wi-Fi adapter.',
  'Раздаётся — устройства в сети видят этот ПК': 'Sharing — devices on the network can see this PC', 'Включится вместе с VPN': 'Will turn on with the VPN',
  'Пароль изменён': 'Password changed', 'Пароль Wi-Fi сохранён — выключите и включите точку доступа': 'Wi-Fi password saved — turn the hotspot off and on',
  'Пароль Wi-Fi сохранён': 'Wi-Fi password saved', 'Раздача начнётся, когда вы включите VPN': 'Sharing will start when you turn on the VPN',
  'Демо': 'Demo', 'Не удалось проверить: {0}': 'Could not check: {0}', 'Работает · сеть «{0}»': 'Running · network “{0}”', 'Выключено · адаптер {0}': 'Off · adapter {0}',
  '{0} из {1}': '{0} of {1}', 'Включаю…': 'Turning on…', 'Выключаю…': 'Turning off…', 'Точка доступа FoxyNet включена': 'FoxyNet hotspot is on',
  'Подключиться к {0}': 'Connect to {0}', 'Введите пароль, который показан на том компьютере в «Раздаче».': 'Enter the password shown on that computer under “Sharing”.',
  'Пароль': 'Password', 'Отмена': 'Cancel', 'Проверяю пароль…': 'Checking password…', 'Подключено к {0}': 'Connected to {0}', 'VPN через устройство в сети: {0}': 'VPN via network device: {0}',
  // telegram
  'TG WS Proxy от flowseal · ускоряет Telegram Desktop без VPN': 'TG WS Proxy by flowseal · speeds up Telegram Desktop without VPN',
  'Telegram-прокси': 'Telegram proxy', 'Тип': 'Type', 'Версия': 'Version', 'Подключить в Telegram': 'Connect in Telegram', 'Скопировать ссылку': 'Copy link',
  'Как это работает': 'How it works', 'Работает': 'Running', 'Запуск…': 'Starting…', 'Telegram-прокси запущен': 'Telegram proxy started',
  'Готово — нажмите «Подключить в Telegram»': 'Done — click “Connect in Telegram”', 'Сначала включите Telegram-прокси': 'Turn on the Telegram proxy first',
  'Ссылка скопирована — отправьте её себе в Telegram и нажмите': 'Link copied — send it to yourself in Telegram and tap it',
  // журнал, настройки, обновления
  'События службы FoxyNet': 'FoxyNet service events', 'Поведение приложения': 'App behavior', 'Поведение FoxyNet и обновления': 'FoxyNet behavior and updates', 'Приложение': 'App',
  'Язык': 'Language', 'Язык интерфейса': 'Interface language', 'Language': 'Язык', 'Как в системе': 'System default',
  'Запускать с Windows': 'Start with Windows', 'Открывать при входе в систему': 'Open at login', 'В строке меню, без окна': 'In the menu bar, no window',
  'Выбрать приложение': 'Choose app', 'Добавьте программу кнопкой «Выбрать приложение»': 'Add a program with “Choose app”',
  'Нужны права администратора для VPN — macOS спросит пароль': 'VPN needs administrator rights — macOS will ask for your password',
  'Обход DPI на Mac пока недоступен': 'DPI bypass is not available on Mac yet', 'Свёрнуто в трей, с правами администратора': 'Minimized to tray, as administrator',
  'Включить VPN': 'Turn on VPN', 'Выключить VPN': 'Turn off VPN', 'Включить обход DPI': 'Turn on DPI bypass', 'Выключить обход DPI': 'Turn off DPI bypass', 'Восстанавливать режим': 'Restore mode', 'Включать последний режим при запуске': 'Turn on the last mode at startup',
  'Строгая маршрутизация': 'Strict routing', 'Программы не смогут обойти VPN, пока он включён': 'Programs cannot bypass the VPN while it is on',
  'Обновления': 'Updates', 'Проверить сейчас': 'Check now', 'Автообновление': 'Auto-update',
  'Проверка при запуске и каждые 6 часов, установка автоматически. По умолчанию выключено': 'Checked at startup and every 6 hours, installed automatically. Off by default',
  'Приложение и движки: проверка при запуске и каждые 6 часов, установка автоматически. По умолчанию выключено': 'App and engines: checked at startup and every 6 hours, installed automatically. Off by default',
  'Версия приложения': 'App version', 'Автообновление': 'Auto-update', 'Автообновление движков': 'Engine auto-update',
  'Исходный код, релизы, промо-материалы и обновления FoxyNet — в репозитории на GitHub.': 'Source code, releases, promo materials and FoxyNet updates are on GitHub.', 'Открыть GitHub': 'Open GitHub',
  'Приложение: проверка при запуске и каждые 6 часов, установка APK через GitHub Releases. По умолчанию выключено': 'App: checked at startup and every 6 hours, APK installed via GitHub Releases. Off by default',
  'Обход DPI ByeDPI': 'ByeDPI bypass',
  'Доступно обновление {0}': 'Update available: {0}', 'Не удалось установить обновление': 'Could not install the update',
  // раздельный VPN (Android) и встроенные списки
  'встроенные списки': 'built-in lists',
  'Раздельный VPN': 'Split VPN', 'выключен': 'off', 'только выбранные': 'selected only', 'кроме выбранных': 'all except selected',
  'Только выбранные': 'Selected only', 'Все, кроме выбранных': 'All except selected',
  'Все приложения выходят через VPN': 'All apps go through the VPN',
  'Выбранные приложения — через VPN, остальные напрямую': 'Selected apps use VPN, others go direct',
  'Выбранные приложения — напрямую, остальные через VPN': 'Selected apps go direct, others use VPN',
  'Поиск приложений': 'Search apps', 'Сбросить': 'Reset', '{0} прил.': '{0} apps',
  'Список приложений недоступен': 'App list is unavailable',
  'Выберите «Только выбранные» или «Все, кроме выбранных», чтобы пускать через VPN не все приложения.': 'Choose “Selected only” or “All except selected” to route only some apps through the VPN.',
  'Изменения применяются сразу — при включённом VPN он переподключится.': 'Changes apply instantly — if the VPN is on, it will reconnect.',
  // стратегии DPI Android (ByeDPI)
  'Disorder 1': 'Disorder 1', 'Disorder 1 + TTL 5': 'Disorder 1 + TTL 5', 'Split 1': 'Split 1',
  'Fake + Disorder': 'Fake + Disorder', 'OOB 1': 'OOB 1', 'Disorder + OOB': 'Disorder + OOB',
  'Обновления через VPN': 'Updates via VPN', 'Если напрямую не скачивается': 'If direct download fails',
  'Спрашивать': 'Ask', 'Всегда разрешать': 'Always allow', 'Никогда': 'Never',
  'Обновления не скачиваются': 'Updates fail to download',
  'Разрешить использовать VPN для загрузки обновлений? Будет использован активный профиль, только на время загрузки.': 'Allow using the VPN to download updates? The active profile will be used only during the download.',
  'Да, сейчас': 'Yes, now', 'Да, всегда': 'Yes, always', 'Нет': 'No', 'Напрямую не получилось скачать: {0}.': 'Could not download directly: {0}.',
  'VPN-движок mihomo': 'mihomo VPN engine', 'VPN-движок': 'VPN engine', 'списки сайтов РФ': 'Russian site lists', 'список IP zapret': 'zapret IP list',
  'встроенная версия': 'built-in version', 'Проверяю…': 'Checking…', 'Обновлено: {0}': 'Updated: {0}', 'Не удалось проверить: {0}': 'Could not check: {0}', 'Всё актуально': 'Everything is up to date',
  'скачивается {0}%': 'downloading {0}%', 'Права не выданы — VPN и обход DPI не смогут запуститься': 'Rights not granted — VPN and DPI bypass will not start',
  'Автозапуск настраивается с правами администратора': 'Autostart requires administrator rights', 'Не удалось изменить автозапуск': 'Could not change autostart',
  // режимы
  'Подождите, идёт переключение': 'Please wait, switching', 'Нужны права администратора': 'Administrator rights required',
  'Сначала добавьте свой VPN-ключ': 'Add your VPN key first', 'VPN: подключаю «{0}», маршруты — {1}': 'VPN: connecting “{0}”, routes — {1}',
  'Обход DPI: запускаю стратегию {0}': 'DPI bypass: starting strategy {0}', 'Отключаю': 'Disconnecting', 'Обход DPI активен': 'DPI bypass active',
  'Восстанавливаю режим: {0}': 'Restoring mode: {0}', 'Загружаю списки РФ: {0} МБ': 'Downloading Russian lists: {0} MB', '{0} из {1}': '{0} of {1}',
  'FoxyNet {0} запущен': 'FoxyNet {0} started', ' (демо-режим в браузере)': ' (demo mode in browser)', 'Ошибка запуска: {0}': 'Startup error: {0}',
  'только что': 'just now', '{0} мин назад': '{0} min ago', '{0} ч назад': '{0} h ago', '{0} дн назад': '{0} d ago',
  'Б': 'B', 'КБ': 'KB', 'МБ': 'MB', 'ГБ': 'GB',
  // трей
  'VPN включён': 'VPN on', 'Обход DPI включён': 'DPI bypass on', 'Открыть FoxyNet': 'Open FoxyNet', 'Выход': 'Quit',

  // сообщения главного процесса
  'Шифрование Windows недоступно': 'Windows encryption is unavailable',
  'Нет VPN-профиля — добавьте свой ключ во вкладке «Профили»': 'No VPN profile — add your key in the “Profiles” tab',
  'Нужна ссылка http(s)://': 'An http(s):// link is required', 'В подписке нет поддерживаемых серверов': 'The subscription has no supported servers',
  'Неверная ссылка': 'Invalid link', 'Неизвестный режим': 'Unknown mode', 'Автоподбор уже идёт': 'Auto-pick is already running', 'Пустая ссылка': 'Empty link', 'Подписка не найдена': 'Subscription not found',
  'Профиль не найден': 'Profile not found', 'Пароль: от 6 латинских символов, без пробелов': 'Password: at least 6 Latin characters, no spaces',
  'Порт: от 1024 до 65000': 'Port: 1024 to 65000', 'Пароль Wi-Fi: от 8 до 63 латинских символов': 'Wi-Fi password: 8 to 63 Latin characters',
  'Устройство пропало из сети': 'The device left the network',
  'Это не ключ Amnezia (нужен vpn://)': 'This is not an Amnezia key (vpn:// required)', 'Ключ повреждён': 'The key is corrupted',
  'В ключе нет ни одного протокола': 'The key has no protocols', 'В ключе нет профиля AmneziaWG': 'The key has no AmneziaWG profile', 'В ключе нет конфигурации': 'The key has no configuration',
  'в архиве нет mihomo.exe': 'mihomo.exe is missing from the archive', 'не удалось распаковать архив': 'could not unpack the archive',
  'файл скачался не полностью': 'the file was not fully downloaded', 'контрольная сумма не совпала': 'checksum mismatch', 'новая версия неполная': 'the new version is incomplete',
  'Не найден движок VPN (engines/mihomo)': 'VPN engine not found (engines/mihomo)', 'Распаковываю движок VPN…': 'Unpacking VPN engine…',
  'Не удалось распаковать движок VPN — проверьте карантин антивируса': 'Could not unpack the VPN engine — check your antivirus quarantine',
  'Проверяю списки сайтов РФ…': 'Checking Russian site lists…', 'Списки сайтов РФ обновлены': 'Russian site lists updated',
  'Списки РФ не обновились — используются прошлые': 'Russian lists did not update — using previous ones', 'VPN не запущен': 'VPN is not running',
  'VPN для обновлений не запустился': 'VPN for updates did not start', 'Не найдены стратегии zapret (engines/zapret)': 'zapret strategies not found (engines/zapret)',
  'Найден другой запущенный zapret (winws.exe) — останавливаю его': 'Another running zapret (winws.exe) found — stopping it',
  'Найден другой запущенный zapret (winws2.exe) — останавливаю его': 'Another running zapret (winws2.exe) found — stopping it',
  'tpws из zapret · без VPN, сайты из списков zapret и голос Discord идут напрямую': 'tpws from zapret · no VPN, sites from zapret lists and Discord voice go directly',
  'Сеть сменилась — перезапускаю tpws': 'Network changed — restarting tpws', 'Нет подключения к сети': 'No network connection',
  'Не найден tpws (engines/tpws)': 'tpws not found (engines/tpws)', 'tpws не открыл порт': 'tpws did not open its port',
  'Обход DPI остановился (tpws)': 'DPI bypass stopped (tpws)', 'Списки zapret (flowseal)': 'zapret lists (flowseal)',
  'Новости, обновления FoxyNet и других проектов студии — первыми в нашем канале.': 'News and updates on FoxyNet and other studio projects — first in our channel.', 'Telegram-канал': 'Telegram channel', 'Движок не запустился': 'Engine did not start',
  'Не удалось скопировать TG WS Proxy': 'Could not copy TG WS Proxy',
  'Список IP пустой или повреждён': 'The IP list is empty or corrupted', 'YAML: ошибка в {…}': 'YAML: error in {…}', 'YAML: ошибка в […]': 'YAML: error in […]',
  'Неверная ссылка socks': 'Invalid socks link', 'Windows не ответила вовремя': 'Windows did not respond in time', 'неверный ответ Windows': 'invalid response from Windows',
  'Только Windows': 'Windows only', 'На этом компьютере нет модуля Wi-Fi': 'This computer has no Wi-Fi adapter',
  'Windows не разрешает раздачу с текущего подключения к интернету': 'Windows does not allow sharing from the current internet connection',
  'Устройство не отвечает': 'The device is not responding', 'Устройство не принимает вход по паролю': 'The device does not accept password login', 'Неверный пароль': 'Wrong password',
  'В конфигурации нет ключей или адреса сервера': 'The configuration has no keys or server address', 'Неверная ссылка vmess://': 'Invalid vmess:// link',
  'В ключе Amnezia нет AmneziaWG или XRay': 'The Amnezia key has no AmneziaWG or XRay',
  'Это ссылка на подписку — добавьте её во вкладке «Подписка»': 'This is a subscription link — add it in the “Subscription” tab',
  'Формат не поддерживается': 'Format not supported', 'В ссылке нет адреса сервера': 'The link has no server address',
  'Не удалось прочитать подписку: неизвестный формат': 'Could not read the subscription: unknown format',
  'встроенную': 'the built-in one',
  'Передача данных': 'Traffic',
  'Доступно обновление': 'Update available',
  'Включён': 'On',
  '0 Б': '0 B',
  'Русский': 'Russian',
  'Обход DPI может работать медленно или не работать вовсе — это зависит от провайдера и выбранной стратегии.': 'DPI bypass may work slowly or not work at all — it depends on your ISP and the selected strategy.',
  'Ошибка VPN': 'VPN error',
  'Таймаут загрузки': 'Download timed out',
  'Таймаут загрузки обновления': 'Update download timed out',
  'Обход DPI не запустился': 'DPI bypass did not start',
  'VPN не запустился': 'VPN did not start',
  'Обход DPI не запустился вовремя': 'DPI bypass did not start in time',
  'VPN не запустился вовремя': 'VPN did not start in time',
  'Список IP не используется на Android': 'The IP list is not used on Android',
  'Списки сайтов встроены в приложение Android': 'Site lists are built into the Android app',
  'Telegram-прокси доступен только на Windows': 'Telegram proxy is available on Windows only',
  'Раздача доступна только на Windows и macOS': 'Sharing is available on Windows and macOS only',
  'Точка доступа доступна только на Windows': 'Hotspot is available on Windows only',
  'В релизе не указана версия': 'The release has no version specified',
  'Не найден профиль VPN': 'VPN profile not found',
  'Несовместимое ядро mihomo': 'Incompatible mihomo core',
  'Ядро VPN не ответило': 'VPN core did not respond',
  'VPN разрешение не выдано': 'VPN permission was not granted',
  'ByeDPI не запустился': 'ByeDPI did not start',
  'файл обновления скачался не полностью': 'the update file was not fully downloaded',
  'контрольная сумма обновления не совпала': 'update checksum mismatch',
  'Автообновление не поддерживается на этой системе': 'Auto-update is not supported on this system',
  'в образе нет приложения': 'the disk image has no app',
  'не удалось скопировать приложение': 'could not copy the app',
  'Движок VPN не запустился': 'VPN engine did not start',
  'неверные параметры': 'invalid parameters',
  'TG WS Proxy не запустился': 'TG WS Proxy did not start',
  'Не найдены стратегии DPI': 'DPI strategies not found',
  'Автообновление недоступно': 'Auto-update is unavailable',
  'Установка обновления доступна только в собранной версии': 'Update installation is only available in the packaged app',
  'Устанавливаю обновление FoxyNet и перезапускаю…': 'Installing FoxyNet update and restarting…',
  'Загружаю списки сайтов РФ через VPN…': 'Downloading Russian site lists via VPN…',
  'Скачиваю обновление FoxyNet {0}…': 'Downloading FoxyNet {0} update…',
  'Запускаю установку FoxyNet {0}…': 'Installing FoxyNet {0} update…',
  'Мой сервер': 'My server',
  'неизвестная ошибка': 'unknown error',
  'Максим · LAPTOP-7Q': 'Maxim · LAPTOP-7Q',
  'tpws из zapret · без VPN, сайты из списков zapret идут напрямую': 'tpws from zapret · no VPN, sites from zapret lists go directly',
  'В трее, без окна': 'In the tray, no window',
  'Нужны права администратора для VPN — Ubuntu запросит пароль': 'VPN needs administrator rights — Ubuntu will ask for your password',
  'Нет прав на обновление — установите FoxyNet через Install FoxyNet.sh в домашнюю папку': 'No permission to update — install FoxyNet with Install FoxyNet.sh into your home folder',
  'не найден pkexec (установите policykit-1)': 'pkexec not found (install policykit-1)',
};

// Сообщения вида «Префикс: подробности» — переводим префикс и подробности отдельно
const EN_PREFIX = [
  ['Telegram-прокси: ', 'Telegram proxy: '], ['Подписка ответила ', 'Subscription responded '], ['Движок остановился: ', 'Engine stopped: '],
  ['Обход DPI запущен: ', 'DPI bypass started: '], ['Скачиваю обновления через VPN: ', 'Downloading updates via VPN: '],
  ['VPN для обновлений не запустился: ', 'VPN for updates did not start: '], ['Не удалось скачать обновления: ', 'Could not download updates: '],
  ['Поиск устройств в сети: ', 'Network device discovery: '], ['Нет связи с устройством: ', 'Cannot reach the device: '],
  ['Неизвестный режим маршрутов: ', 'Unknown routing mode: '], ['Неверный адрес сервера: ', 'Invalid server address: '], ['Не удалось выдать права VPN-движку: ', 'Could not grant rights to the VPN engine: '],
  ['Плагин Shadowsocks не поддерживается: ', 'Shadowsocks plugin not supported: '], ['Тип не поддерживается: ', 'Type not supported: '],
  ['TG WS Proxy остановился (код ', 'TG WS Proxy stopped (code '], ['TG WS Proxy не открыл порт ', 'TG WS Proxy did not open port '],
  ['Wi-Fi: ', 'Wi-Fi: '],
  ['Обход DPI: стратегия ', 'DPI bypass: strategy '], ['tpws остановился: ', 'tpws stopped: '], ['tpws не запустился: ', 'tpws did not start: '],
  ['В релизе нет APK для ', 'The release has no APK for '],
  ['не удалось открыть образ: ', 'Could not mount the disk image: '],
  ['Скачиваю списки через VPN: ', 'Downloading lists via VPN: '],
  ['Списки через VPN не скачались: ', 'Could not download lists via VPN: '],
];
const EN_RE = [
  [/^Точка доступа: раздаю интернет с «(.*)»(.*)$/, (m) => `Hotspot: sharing internet from “${m[1]}”${m[2]}`],
  [/^Обновление (\S+): (.*)$/, (m) => `Update ${m[1]}: ${tm(m[2])}`],
  [/^(.*): версия (\S+) не запустилась — вернул (.*)$/, (m) => `${tm(m[1])}: version ${m[2]} failed to start — rolled back to ${tm(m[3])}`],
  [/^в релизе (\S+) нет файла (.*)$/, (m) => `release ${m[1]} has no file ${m[2]}`],
  [/^(.*): скачиваю (\S+)…$/, (m) => `${tm(m[1])}: downloading ${m[2]}…`],
  [/^(.*): установлена версия (\S+)$/, (m) => `${tm(m[1])}: installed version ${m[2]}`],
  [/^Не удалось скачать списки (\S+): (.*)$/, (m) => `Could not download lists ${m[1]}: ${tm(m[2])}`],
  [/^Порт (\d+) занят — закройте другой TG WS Proxy$/, (m) => `Port ${m[1]} is busy — close the other TG WS Proxy`],
  [/^Неизвестная переменная (\S+) в стратегии (.*)$/, (m) => `Unknown variable ${m[1]} in strategy ${m[2]}`],
  [/^Автоподбор: (.*) — работает$/, (m) => `Auto-pick: ${m[1]} — works`],
  [/^Автоподбор: (.*) — не подходит$/, (m) => `Auto-pick: ${m[1]} — not suitable`],
  [/^Автоподбор: (.*)$/, (m) => `Auto-pick: ${tm(m[1])}`],
  [/^код (\S+)$/, (m) => `code ${m[1]}`],
  [/^(\S+) завершился сразу после запуска$/, (m) => `${m[1]} exited right after launch`],
  [/^Обновление FoxyNet (\S+) скачано$/, (m) => `FoxyNet update ${m[1]} downloaded`],
];
Object.assign(EN, { 'Обход DPI (zapret, flowseal)': 'DPI bypass (zapret, flowseal)', 'Telegram-прокси (tg-ws-proxy)': 'Telegram proxy (tg-ws-proxy)' });

const fill = (s, a) => s.replace(/\{(\d+)\}/g, (_, i) => a[i] ?? '');
function t(ru, ...a) { return fill(LANG === 'en' && EN[ru] != null ? EN[ru] : ru, a); }

function tm(msg) {
  if (LANG !== 'en' || msg == null) return msg;
  const s = String(msg);
  if (EN[s] != null) return EN[s];
  for (const [ru, en] of EN_PREFIX) if (s.startsWith(ru)) return en + tm(s.slice(ru.length));
  for (const [re, fn] of EN_RE) { const m = s.match(re); if (m) return fn(m); }
  return s;
}

// Перевод разметки: текстовые узлы, placeholder и title; блоки data-en — целиком
function translateDom(root = document.body) {
  if (LANG !== 'en') return;
  root.querySelectorAll('[data-en]').forEach(el => { el.innerHTML = el.dataset.en; });
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n; (n = w.nextNode());) {
    const raw = n.nodeValue, k = raw.trim();
    if (k && EN[k] != null) n.nodeValue = raw.replace(k, EN[k]);
  }
  root.querySelectorAll('[placeholder],[title],[aria-label]').forEach(el => {
    for (const a of ['placeholder', 'title', 'aria-label']) { const v = el.getAttribute(a); if (v && EN[v] != null) el.setAttribute(a, EN[v]); }
  });
}
