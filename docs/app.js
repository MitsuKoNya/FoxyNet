(() => {
  'use strict';

  const STORAGE_KEY = 'foxynet-lang';
  const SUPPORTED_LANGS = ['ru', 'en'];

  const translations = {
    ru: {
      'meta.title': 'FoxyNet — минималистичный VPN-клиент для Windows, macOS, Linux, Android и Android TV',
      'meta.description': 'FoxyNet {version} — чёрно-белый VPN-клиент с профилями и подписками, гибкими маршрутами, обходом DPI и раздельным VPN на Android. Скачать для Windows, macOS, Linux, Android и Android TV.',
      'og.title': 'FoxyNet — VPN, который выглядит иначе',
      'og.description': 'Минималистичный чёрно-белый VPN-клиент для Windows, macOS, Linux, Android и Android TV. Версия {version}.',

      'a11y.skip': 'Перейти к содержанию',
      'a11y.brand': 'FoxyNet — на главную',
      'a11y.nav': 'Основная навигация',
      'a11y.lang': 'Язык сайта',
      'a11y.downloadHero': 'Скачать FoxyNet {version} с GitHub Releases',
      'a11y.githubHero': 'Открыть FoxyNet на GitHub',
      'a11y.platforms': 'Поддерживаемые платформы',
      'a11y.stats': 'FoxyNet в цифрах',
      'a11y.protocols': 'Поддерживаемые протоколы',
      'a11y.dlWindows': 'Скачать FoxyNet {version} для Windows с GitHub Releases',
      'a11y.dlMacos': 'Скачать FoxyNet {version} для macOS с GitHub Releases',
      'a11y.dlLinux': 'Скачать FoxyNet {version} для Linux с GitHub Releases',
      'a11y.dlAndroid': 'Скачать FoxyNet {version} для Android с GitHub Releases',
      'a11y.dlAndroidTv': 'Скачать FoxyNet {version} для Android TV с GitHub Releases',
      'a11y.releases': 'Открыть все релизы FoxyNet на GitHub',
      'a11y.sourceGithub': 'Открыть репозиторий MitsuKoNya/FoxyNet на GitHub',
      'a11y.sourceReleases': 'Открыть все релизы FoxyNet на GitHub',
      'a11y.licenseText': 'Открыть текст лицензии GNU GPL v3.0 на GitHub',
      'a11y.licenseNotice': 'Открыть уведомление об авторстве на GitHub',
      'a11y.thirdParty': 'Открыть список сторонних компонентов на GitHub',

      'nav.features': 'Возможности',
      'nav.download': 'Скачать',
      'nav.license': 'Лицензия',
      'nav.github': 'GitHub',

      'hero.badgePrefix': 'Версия',
      'hero.badgeSuffix': 'уже доступна',
      'hero.title1': 'VPN, который',
      'hero.title2': 'выглядит иначе',
      'hero.lead': 'Минималистичный чёрно-белый VPN-клиент для Windows, macOS, Linux, Android и Android TV. Свои профили и подписки, гибкие маршруты и обход DPI — всё в одном приложении.',
      'hero.download': 'Скачать',

      'stats.platforms': 'платформы',
      'stats.protocols': 'протоколов',
      'stats.dpi': 'инструмента для обхода DPI',
      'stats.split': 'режима раздельного VPN',

      'features.eyebrow': 'Возможности',
      'features.title': 'Всё нужное. Ничего лишнего.',
      'features.lead': 'Строгий чёрно-белый интерфейс и только нужные функции: от профилей и маршрутов до обхода DPI и раздельного VPN.',
      'gallery.features.caption': 'Профили, маршруты и обход DPI в одном окне',
      'gallery.android.caption': 'Тот же минимализм на Android и Android TV',

      'features.profiles.title': 'Профили и подписки',
      'features.profiles.desc': 'Добавляйте свои ключи, конфигурации и ссылки на подписки. Поддерживаются популярные протоколы — от AmneziaWG и WireGuard до VLESS, Hysteria 2 и TUIC.',

      'features.routes.title': 'Маршруты',
      'features.routes.desc': 'Решайте, какой трафик идёт через VPN, а какой — напрямую. Гибкие правила для сайтов, IP-адресов и подсетей.',
      'features.routes.tag1': 'Весь трафик',
      'features.routes.tag2': 'Кроме российских',
      'features.routes.tag3': 'Только заблокированные',
      'features.routes.tag4': 'Свои сайты и IP',

      'features.dpi.title': 'Обход DPI',
      'features.dpi.desc': 'Глубокая инспекция пакетов не помеха: на каждой платформе работает свой инструмент, а на Windows доступен автоподбор стратегий.',

      'features.split.title': 'Раздельный VPN на Android',
      'features.split.desc': 'Выбирайте, какие приложения ходят через VPN. Два режима: только выбранные приложения или все, кроме выбранных.',
      'features.split.tag1': 'Только выбранные',
      'features.split.tag2': 'Все, кроме выбранных',

      'features.updates.title': 'Автообновление',
      'features.updates.desc': 'Приложение и движки проверяют GitHub Releases. Автообновление по умолчанию выключено и включается в настройках: Windows, macOS и Linux устанавливают обновление на месте, Android передаёт APK системному установщику.',

      'features.ui.title': 'Чёрно-белый минимализм',
      'features.ui.desc': 'Никаких лишних красок и отвлекающих элементов. Только чёрный, белый и понятная типографика — интерфейс не мешает главному.',
      'features.ui.tag1': 'Монохром',
      'features.ui.tag2': 'RU / EN',

      'download.eyebrow': 'Скачать',
      'download.title': 'Один клиент. Все платформы.',
      'download.leadPrefix': 'Актуальная версия —',
      'download.leadSuffix': '. Выберите свою платформу — сборка скачается напрямую с GitHub Releases.',

      'download.windows.meta': 'Установщик',
      'download.windows.desc': 'Запустите установщик и следуйте подсказкам мастера. Для работы VPN и обхода DPI приложению понадобятся права администратора.',
      'download.windows.cta': 'Скачать для Windows',

      'download.macos.meta': 'Apple Silicon',
      'download.macos.desc': 'Распакуйте архив, запустите «Install FoxyNet.command» и следуйте подсказкам. Если macOS блокирует запуск — нажмите правой кнопкой → «Открыть».',
      'download.macos.cta': 'Скачать для macOS',
      'download.linux.meta': 'Ubuntu / Linux x64',
      'download.linux.desc': 'Распакуйте архив и запустите «Install FoxyNet.sh» — приложение установится в домашнюю папку и появится в меню. Для VPN и обхода DPI Ubuntu один раз спросит пароль администратора.',
      'download.linux.cta': 'Скачать для Linux',

      'download.android.meta': 'Телефон',
      'download.android.desc': 'Скачайте APK на телефон и откройте файл. Разрешите установку из неизвестных источников, когда система об этом попросит.',
      'download.android.cta': 'Скачать для Android',

      'download.androidtv.meta': 'Телевизор',
      'download.androidtv.desc': 'Скачайте APK для Android TV, установите его на телевизор или приставку и разрешите установку из неизвестных источников.',
      'download.androidtv.cta': 'Скачать для Android TV',

      'download.footnotePrefix': 'Сборка скачается напрямую с GitHub Releases · версия',
      'download.footnoteSuffix': 'обновляется автоматически',
      'download.footnoteLink': 'Все релизы',

      'source.eyebrow': 'Исходники и сборка',
      'source.title': 'Открытый код. Понятная сборка.',
      'source.lead': 'FoxyNet развивается открыто: исходники, скрипты сборки и релизы — в репозитории MitsuKoNya/FoxyNet на GitHub.',
      'source.foldersLabel': 'Структура репозитория',
      'source.desktop.desc': 'Исходники и скрипты сборки для Windows, macOS и Linux на Electron.',
      'source.android.desc': 'Приложение для Android и Android TV: Java, WebView-интерфейс, mihomo и ByeDPI.',
      'source.promo.desc': 'Промо-материалы на русском и английском: кадры 16:9 и квадрат.',
      'source.build.title': 'Релизы',
      'source.build.desc': 'Релизы собираются под Windows, macOS, Linux, Android и Android TV.',
      'source.github': 'Открыть на GitHub',
      'source.releases': 'Все релизы',

      'license.eyebrow': 'Лицензия и авторство',
      'license.title': 'Открытый код с уважением к авторству.',
      'license.lead': 'FoxyNet — свободное программное обеспечение под GNU GPL v3.0. Исходный код открыт, а авторство и лицензии сторонних компонентов сохраняются.',
      'license.code.kicker': 'Исходный код FoxyNet',
      'license.code.text': 'Исходный код FoxyNet распространяется под GNU GPL v3.0. При использовании, изменении или распространении кода сохраняйте указание авторства (© 2026 MitsuKoNya) и ссылку на оригинальный репозиторий (https://github.com/MitsuKoNya/FoxyNet). Производные работы — под той же лицензией GPL-3.0.',
      'license.owner.label': 'Правообладатель',
      'license.repo.label': 'Оригинальный репозиторий',
      'license.thirdParty.kicker': 'Сторонние компоненты',
      'license.thirdParty.title': 'Под своими лицензиями',
      'license.thirdParty.text': 'Сторонние компоненты (mihomo, ByeDPI, zapret, TG WS Proxy, Manrope и др.) распространяются под своими лицензиями. Полный список — в THIRD_PARTY_NOTICES.md.',
      'license.actions.license': 'Текст лицензии (GPL-3.0)',
      'license.actions.notice': 'Уведомление об авторстве',
      'license.actions.thirdParty': 'Сторонние компоненты',

      'footer.releases': 'Релизы',
      'footer.top': 'Наверх',
      'footer.licenseAria': 'Открыть файл LICENSE на GitHub',
      'footer.thirdPartyAria': 'Открыть файл THIRD_PARTY_NOTICES.md на GitHub',
      'footer.avatarAria': 'Открыть профиль MitsuKoNya на GitHub'
    },

    en: {
      'meta.title': 'FoxyNet — a minimalist VPN client for Windows, macOS, Linux, Android and Android TV',
      'meta.description': 'FoxyNet {version} is a black-and-white VPN client with profiles and subscriptions, flexible routing, DPI bypass and split tunneling on Android. Download it for Windows, macOS, Linux, Android and Android TV.',
      'og.title': 'FoxyNet — A VPN that looks different',
      'og.description': 'A minimalist black-and-white VPN client for Windows, macOS, Linux, Android and Android TV. Version {version}.',

      'a11y.skip': 'Skip to content',
      'a11y.brand': 'FoxyNet — home',
      'a11y.nav': 'Main navigation',
      'a11y.lang': 'Site language',
      'a11y.downloadHero': 'Download FoxyNet {version} from GitHub Releases',
      'a11y.githubHero': 'Open FoxyNet on GitHub',
      'a11y.platforms': 'Supported platforms',
      'a11y.stats': 'FoxyNet at a glance',
      'a11y.protocols': 'Supported protocols',
      'a11y.dlWindows': 'Download FoxyNet {version} for Windows from GitHub Releases',
      'a11y.dlMacos': 'Download FoxyNet {version} for macOS from GitHub Releases',
      'a11y.dlLinux': 'Download FoxyNet {version} for Linux from GitHub Releases',
      'a11y.dlAndroid': 'Download FoxyNet {version} for Android from GitHub Releases',
      'a11y.dlAndroidTv': 'Download FoxyNet {version} for Android TV from GitHub Releases',
      'a11y.releases': 'Open all FoxyNet releases on GitHub',
      'a11y.sourceGithub': 'Open the MitsuKoNya/FoxyNet repository on GitHub',
      'a11y.sourceReleases': 'Open all FoxyNet releases on GitHub',
      'a11y.licenseText': 'Open the GNU GPL v3.0 license text on GitHub',
      'a11y.licenseNotice': 'Open the attribution notice on GitHub',
      'a11y.thirdParty': 'Open the third-party notices on GitHub',

      'nav.features': 'Features',
      'nav.download': 'Download',
      'nav.license': 'License',
      'nav.github': 'GitHub',

      'hero.badgePrefix': 'Version',
      'hero.badgeSuffix': 'is out now',
      'hero.title1': 'A VPN that',
      'hero.title2': 'looks different',
      'hero.lead': 'A minimalist black-and-white VPN client for Windows, macOS, Linux, Android and Android TV. Your own profiles and subscriptions, flexible routing and DPI bypass — all in one app.',
      'hero.download': 'Download',

      'stats.platforms': 'platforms',
      'stats.protocols': 'protocols',
      'stats.dpi': 'DPI bypass tools',
      'stats.split': 'split VPN modes',

      'features.eyebrow': 'Features',
      'features.title': 'Everything you need. Nothing extra.',
      'features.lead': 'A strict black-and-white interface and only the features you need — from profiles and routing to DPI bypass and split tunneling.',
      'gallery.features.caption': 'Profiles, routing and DPI bypass in one window',
      'gallery.android.caption': 'The same minimal look on Android and Android TV',

      'features.profiles.title': 'Profiles & subscriptions',
      'features.profiles.desc': 'Add your own keys, configs and subscription links. Popular protocols are supported, from AmneziaWG and WireGuard to VLESS, Hysteria 2 and TUIC.',

      'features.routes.title': 'Routing',
      'features.routes.desc': 'Decide which traffic goes through the VPN and which goes direct. Flexible rules for websites, IP addresses and subnets.',
      'features.routes.tag1': 'All traffic',
      'features.routes.tag2': 'All except Russian',
      'features.routes.tag3': 'Blocked only',
      'features.routes.tag4': 'Custom sites & IPs',

      'features.dpi.title': 'DPI bypass',
      'features.dpi.desc': 'Deep packet inspection is not a dead end: each platform uses its own dedicated tool, and Windows adds automatic strategy selection.',

      'features.split.title': 'Split tunneling on Android',
      'features.split.desc': 'Choose which apps go through the VPN. Two modes: only selected apps, or everything except selected apps.',
      'features.split.tag1': 'Selected only',
      'features.split.tag2': 'All except selected',

      'features.updates.title': 'Automatic updates',
      'features.updates.desc': 'The app and its engines check GitHub Releases. Updates are off by default and can be enabled in Settings: Windows, macOS and Linux install in place, while Android passes the APK to the system installer.',

      'features.ui.title': 'Black-and-white minimalism',
      'features.ui.desc': 'No distracting colours or clutter. Just black, white and clear typography — the interface stays out of your way.',
      'features.ui.tag1': 'Monochrome',
      'features.ui.tag2': 'RU / EN',

      'download.eyebrow': 'Download',
      'download.title': 'One client. Every platform.',
      'download.leadPrefix': 'The current version is',
      'download.leadSuffix': '. Pick your platform — the build downloads directly from GitHub Releases.',

      'download.windows.meta': 'Installer',
      'download.windows.desc': 'Run the installer and follow the setup wizard. The app needs administrator rights for the VPN and DPI bypass.',
      'download.windows.cta': 'Download for Windows',

      'download.macos.meta': 'Apple Silicon',
      'download.macos.desc': 'Unzip the archive, run “Install FoxyNet.command” and follow the prompts. If macOS blocks it, right-click → Open.',
      'download.macos.cta': 'Download for macOS',
      'download.linux.meta': 'Ubuntu / Linux x64',
      'download.linux.desc': 'Unpack the archive and run “Install FoxyNet.sh” — the app installs into your home folder and appears in the app menu. Ubuntu asks for the administrator password once for the VPN and DPI bypass.',
      'download.linux.cta': 'Download for Linux',

      'download.android.meta': 'Phone',
      'download.android.desc': 'Download the APK to your phone and open the file. Allow installs from unknown sources when the system asks.',
      'download.android.cta': 'Download for Android',

      'download.androidtv.meta': 'TV',
      'download.androidtv.desc': 'Download the Android TV APK, install it on your TV or set-top box, and allow installs from unknown sources.',
      'download.androidtv.cta': 'Download for Android TV',

      'download.footnotePrefix': 'Builds download directly from GitHub Releases · version',
      'download.footnoteSuffix': 'updates automatically',
      'download.footnoteLink': 'All releases',

      'source.eyebrow': 'Source & build',
      'source.title': 'Open code. Clear builds.',
      'source.lead': 'FoxyNet is developed in the open: source code, build scripts and releases live in the MitsuKoNya/FoxyNet repository on GitHub.',
      'source.foldersLabel': 'Repository layout',
      'source.desktop.desc': 'Electron sources and build scripts for Windows, macOS and Linux.',
      'source.android.desc': 'Android and Android TV app: Java, WebView UI, mihomo and ByeDPI.',
      'source.promo.desc': 'Promo materials in Russian and English: 16:9 and square formats.',
      'source.build.title': 'Releases',
      'source.build.desc': 'Releases are built for Windows, macOS, Linux, Android and Android TV.',
      'source.github': 'Open on GitHub',
      'source.releases': 'All releases',

      'license.eyebrow': 'License & attribution',
      'license.title': 'Open code, with respect for authorship.',
      'license.lead': 'FoxyNet is free software under GNU GPL v3.0. The source code is open, and authorship and third-party licenses are always preserved.',
      'license.code.kicker': 'FoxyNet source code',
      'license.code.text': 'FoxyNet source code is distributed under GNU GPL v3.0. When you use, modify or redistribute the code, keep the attribution (© 2026 MitsuKoNya) and a link to the original repository (https://github.com/MitsuKoNya/FoxyNet). Derivative works must stay under the same GPL-3.0 license.',
      'license.owner.label': 'Copyright holder',
      'license.repo.label': 'Original repository',
      'license.thirdParty.kicker': 'Third-party components',
      'license.thirdParty.title': 'Under their own licenses',
      'license.thirdParty.text': 'Third-party components (mihomo, ByeDPI, zapret, TG WS Proxy, Manrope and others) are distributed under their own licenses. The full list is in THIRD_PARTY_NOTICES.md.',
      'license.actions.license': 'License text (GPL-3.0)',
      'license.actions.notice': 'Attribution notice',
      'license.actions.thirdParty': 'Third-party notices',

      'footer.releases': 'Releases',
      'footer.top': 'Back to top',
      'footer.licenseAria': 'Open the LICENSE file on GitHub',
      'footer.thirdPartyAria': 'Open THIRD_PARTY_NOTICES.md on GitHub',
      'footer.avatarAria': 'Open the MitsuKoNya profile on GitHub'
    }
  };

  const RELEASE_API_URL = 'https://api.github.com/repos/MitsuKoNya/FoxyNet/releases/latest';
  const FALLBACK_VERSION = '2.2.0';
  const FALLBACK_DOWNLOADS = {
    windows: 'https://github.com/MitsuKoNya/FoxyNet/releases/latest/download/FoxyNet-Setup-2.2.0.exe',
    macos: 'https://github.com/MitsuKoNya/FoxyNet/releases/latest/download/FoxyNet-2.2.0-arm64-mac.zip',
    linux: 'https://github.com/MitsuKoNya/FoxyNet/releases/latest/download/FoxyNet-2.2.0-linux-x64.tar.gz',
    android: 'https://github.com/MitsuKoNya/FoxyNet/releases/latest/download/FoxyNet-2.2.0-phone.apk',
    androidtv: 'https://github.com/MitsuKoNya/FoxyNet/releases/latest/download/FoxyNet-2.2.0-tv.apk'
  };
  const DOWNLOAD_PATTERNS = {
    windows: [/^FoxyNet-Setup-.*\.exe$/i],
    macos: [/^FoxyNet-.*-arm64-mac\.zip$/i, /^FoxyNet-.*mac.*\.zip$/i],
    linux: [/^FoxyNet-.*-linux-x64\.tar\.gz$/i],
    android: [/^FoxyNet-.*-phone\.apk$/i],
    androidtv: [/^FoxyNet-.*-tv\.apk$/i]
  };

  const root = document.documentElement;
  const langButtons = Array.from(document.querySelectorAll('.lang-btn'));
  const promoImages = Array.from(document.querySelectorAll('img[data-src-ru][data-src-en]'));
  const downloadLinks = Array.from(document.querySelectorAll('[data-download]'));
  const primaryDownloadLink = document.querySelector('[data-download-primary]');
  const versionElements = Array.from(document.querySelectorAll('[data-release-version]'));
  const releasePill = document.querySelector('.release-pill');
  const metaDescription = document.querySelector('meta[name="description"]');
  const ogTitle = document.querySelector('meta[property="og:title"]');
  const ogDescription = document.querySelector('meta[property="og:description"]');

  function normalizeLang(value) {
    return SUPPORTED_LANGS.includes(value) ? value : null;
  }

  function detectLang() {
    try {
      const saved = normalizeLang(window.localStorage.getItem(STORAGE_KEY));
      if (saved) return saved;
    } catch (error) {
      // Storage can be unavailable in private or hardened browser modes.
    }

    const languages = Array.isArray(navigator.languages) && navigator.languages.length
      ? navigator.languages
      : [navigator.language || ''];

    return String(languages[0] || '').toLowerCase().startsWith('ru') ? 'ru' : 'en';
  }

  function detectDownloadPlatform() {
    const uaDataPlatform = navigator.userAgentData && typeof navigator.userAgentData.platform === 'string'
      ? navigator.userAgentData.platform
      : '';
    const platform = typeof navigator.platform === 'string' ? navigator.platform : '';
    const userAgent = typeof navigator.userAgent === 'string' ? navigator.userAgent : '';
    const allSignals = `${uaDataPlatform} ${platform} ${userAgent}`;

    // Android comes first: its navigator.platform is usually "Linux ...", and TV builds need the TV APK.
    if (/android/i.test(uaDataPlatform) || /android/i.test(platform) || /android/i.test(userAgent)) {
      return /tv|leanback/i.test(allSignals) ? 'androidtv' : 'android';
    }

    // 1. User-Agent Client Hints platform, when the browser exposes it.
    if (uaDataPlatform) {
      if (/windows/i.test(uaDataPlatform)) return 'windows';
      if (/mac/i.test(uaDataPlatform)) return 'macos';
      if (/linux|cros/i.test(uaDataPlatform)) return 'linux';
    }

    // 2. navigator.platform, unless the UA already names another desktop OS explicitly.
    if (/^win/i.test(platform)) return 'windows';
    if (/^mac/i.test(platform) && !/linux|x11/i.test(userAgent)) return 'macos';
    if (/linux/i.test(platform)) return 'linux';

    // 3. User-Agent string.
    if (/windows/i.test(userAgent)) return 'windows';
    if (/macintosh/i.test(userAgent)
      || (/mac os x/i.test(userAgent) && !/iphone|ipad|ipod/i.test(userAgent))) {
      return 'macos';
    }
    if (/linux|x11/i.test(userAgent)) return 'linux';

    // Unknown platforms fall back to the Windows installer, like the static hero link.
    return 'windows';
  }

  const primaryDownloadPlatform = detectDownloadPlatform();

  function withVersion(template) {
    return typeof template === 'string' ? template.replace(/\{version\}/g, currentVersion) : '';
  }

  function applyLanguage(lang) {
    const dict = translations[lang];
    if (!dict) return;

    root.lang = lang;
    root.dataset.lang = lang;

    document.querySelectorAll('[data-i18n]').forEach((element) => {
      const value = dict[element.dataset.i18n];
      if (typeof value === 'string') {
        element.textContent = withVersion(value);
      }
    });

    document.querySelectorAll('[data-i18n-aria-label]').forEach((element) => {
      const value = dict[element.dataset.i18nAriaLabel];
      if (typeof value === 'string') {
        element.setAttribute('aria-label', withVersion(value));
      }
    });

    promoImages.forEach((image) => {
      const nextSrc = lang === 'ru' ? image.dataset.srcRu : image.dataset.srcEn;
      const nextAlt = lang === 'ru' ? image.dataset.altRu : image.dataset.altEn;

      if (nextSrc && image.getAttribute('src') !== nextSrc) {
        image.setAttribute('src', nextSrc);
      }
      if (nextAlt) {
        image.setAttribute('alt', withVersion(nextAlt));
      }
    });

    document.title = dict['meta.title'] || document.title;
    if (metaDescription) metaDescription.setAttribute('content', withVersion(dict['meta.description'] || ''));
    if (ogTitle) ogTitle.setAttribute('content', dict['og.title'] || '');
    if (ogDescription) ogDescription.setAttribute('content', withVersion(dict['og.description'] || ''));

    langButtons.forEach((button) => {
      const isActive = button.dataset.lang === lang;
      button.classList.toggle('is-active', isActive);
      button.setAttribute('aria-pressed', isActive ? 'true' : 'false');
    });
  }

  function applyVersion(version) {
    if (typeof version !== 'string' || !version) return;

    currentVersion = version;
    versionElements.forEach((element) => {
      element.textContent = currentVersion;
    });
    applyLanguage(currentLang);
  }

  function setDownloadLinks(downloads) {
    downloadLinks.forEach((link) => {
      const platform = link.dataset.download;
      const url = (downloads && downloads[platform]) || FALLBACK_DOWNLOADS[platform];
      if (url) link.setAttribute('href', url);
    });

    if (primaryDownloadLink) {
      const url = (downloads && downloads[primaryDownloadPlatform]) || FALLBACK_DOWNLOADS[primaryDownloadPlatform];
      if (url) primaryDownloadLink.setAttribute('href', url);
    }
  }

  function findAssetUrl(assets, patterns) {
    if (!Array.isArray(assets)) return '';

    for (const pattern of patterns) {
      const asset = assets.find((item) => item
        && typeof item.name === 'string'
        && pattern.test(item.name)
        && typeof item.browser_download_url === 'string'
        && /^https:\/\//i.test(item.browser_download_url));

      if (asset) return asset.browser_download_url;
    }

    return '';
  }

  function resolveDownloads(assets) {
    const downloads = {};

    Object.keys(DOWNLOAD_PATTERNS).forEach((platform) => {
      downloads[platform] = findAssetUrl(assets, DOWNLOAD_PATTERNS[platform]) || FALLBACK_DOWNLOADS[platform];
    });

    return downloads;
  }

  let currentLang = detectLang();
  let currentVersion = FALLBACK_VERSION;
  setDownloadLinks(FALLBACK_DOWNLOADS);
  applyVersion(FALLBACK_VERSION);

  langButtons.forEach((button) => {
    button.addEventListener('click', () => {
      const nextLang = normalizeLang(button.dataset.lang);
      if (!nextLang || nextLang === currentLang) return;

      currentLang = nextLang;
      applyLanguage(nextLang);

      try {
        window.localStorage.setItem(STORAGE_KEY, nextLang);
      } catch (error) {
        // The language still applies for the current page view.
      }
    });
  });

  // Warm up a language's promo images as soon as the user aims at its switch.
  const preloadedSources = new Set();

  function preloadLanguage(lang) {
    if (!lang) return;

    promoImages.forEach((image) => {
      const src = lang === 'ru' ? image.dataset.srcRu : image.dataset.srcEn;
      if (!src || preloadedSources.has(src)) return;

      preloadedSources.add(src);
      const preload = new Image();
      preload.src = src;
    });
  }

  langButtons.forEach((button) => {
    const warm = () => preloadLanguage(normalizeLang(button.dataset.lang));
    button.addEventListener('pointerenter', warm, { passive: true });
    button.addEventListener('focus', warm);
    button.addEventListener('touchstart', warm, { passive: true });
  });

  window.addEventListener('storage', (event) => {
    if (event.key !== STORAGE_KEY) return;

    const nextLang = normalizeLang(event.newValue);
    if (nextLang && nextLang !== currentLang) {
      currentLang = nextLang;
      applyLanguage(nextLang);
    }
  });

  // Pull the latest release once on page load. On any failure the static 2.2.0 fallback stays active.
  async function loadLatestRelease() {
    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    const timeoutId = controller ? window.setTimeout(() => controller.abort(), 8000) : null;

    try {
      const response = await fetch(RELEASE_API_URL, {
        headers: { Accept: 'application/vnd.github+json' },
        cache: 'no-store',
        ...(controller ? { signal: controller.signal } : {})
      });

      if (!response.ok) throw new Error(`GitHub API responded with ${response.status}`);

      const release = await response.json();
      const version = release && typeof release.tag_name === 'string'
        ? release.tag_name.trim().replace(/^v/i, '')
        : '';

      if (!version) throw new Error('Latest release has no version');

      applyVersion(version);
      setDownloadLinks(resolveDownloads(release.assets));

      if (releasePill && typeof release.html_url === 'string' && /^https:\/\//i.test(release.html_url)) {
        releasePill.setAttribute('href', release.html_url);
      }
    } catch (error) {
      // Offline, rate limit or API error: keep fallback version and direct download links.
    } finally {
      if (timeoutId !== null) window.clearTimeout(timeoutId);
    }
  }

  loadLatestRelease();

  // Reveal on scroll. Without JavaScript (or with reduced motion) everything stays visible.
  const revealItems = Array.from(document.querySelectorAll('.reveal'));

  if (revealItems.length) {
    const reduceMotion = typeof window.matchMedia === 'function'
      && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (reduceMotion || !('IntersectionObserver' in window)) {
      revealItems.forEach((item) => item.classList.add('is-visible'));
    } else {
      root.classList.add('js');

      const revealObserver = new IntersectionObserver((entries, observer) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          entry.target.classList.add('is-visible');
          observer.unobserve(entry.target);
        });
      }, {
        threshold: 0.08,
        rootMargin: '0px 0px -5% 0px'
      });

      revealItems.forEach((item) => revealObserver.observe(item));
    }
  }

  // Sticky header state and the thin reading-progress line under it.
  const header = document.querySelector('.site-header');
  let scrollTicking = false;

  function updateScrollState() {
    const scrollTop = window.pageYOffset || root.scrollTop || 0;
    const scrollableHeight = root.scrollHeight - window.innerHeight;
    const progress = scrollableHeight > 0
      ? Math.min(1, Math.max(0, scrollTop / scrollableHeight))
      : 0;

    if (header) {
      header.classList.toggle('is-scrolled', scrollTop > 8);
      header.style.setProperty('--progress', progress.toFixed(4));
    }

    scrollTicking = false;
  }

  function requestScrollUpdate() {
    if (scrollTicking) return;
    scrollTicking = true;
    window.requestAnimationFrame(updateScrollState);
  }

  window.addEventListener('scroll', requestScrollUpdate, { passive: true });
  window.addEventListener('resize', requestScrollUpdate, { passive: true });
  updateScrollState();
})();
