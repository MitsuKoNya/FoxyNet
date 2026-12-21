'use strict';

// Тесты профилей, маршрутов, zapret и управления движками (на подставных процессах).
const test = require('node:test');
// поддельные .exe и файлы релизов для Windows — на macOS эти проверки не запускаются
const WIN_ONLY = process.platform === 'darwin' && 'проверка поведения под Windows';
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');

const P = require('../src/profiles');
const M = require('../src/mihomo-config');
const Z = require('../src/zapret');
const { Engines } = require('../src/engines');

function makeKey(obj) {
  const json = Buffer.from(JSON.stringify(obj));
  const len = Buffer.alloc(4); len.writeUInt32BE(json.length);
  return 'vpn://' + Buffer.concat([len, zlib.deflateSync(json)]).toString('base64url');
}
const AWG3_CONF = `[Interface]
Address = 10.8.1.5/32
DNS = $PRIMARY_DNS, $SECONDARY_DNS
PrivateKey = cHJpdmF0ZQ==
Jc = 5
Jmin = 10
Jmax = 50
S1 = 12
S2 = 12
S3 = 12
S4 = 12
H1 = 1
H2 = 2
H3 = 3
H4 = 4
I1 = <r 2><b 0x8580>
HeaderProtectionKey = AAAA
RekeyAfterTime = 100-120
RandomTrailers = on
DisableCookies = on

[Peer]
PublicKey = cHVibGlj
PresharedKey = cHNr
AllowedIPs = 0.0.0.0/0, ::/0
Endpoint = 203.0.113.7:36413
PersistentKeepalive = 25-35
`;
const KEY = makeKey({ description: 'FoxyNet', defaultContainer: 'amnezia-awg2', dns1: '1.1.1.1', dns2: '1.0.0.1',
  containers: [{ container: 'amnezia-awg2', awg: { protocol_version: '3.1', last_config: JSON.stringify({ config: AWG3_CONF, mtu: '1280' }) } }] });

test('ключ AmneziaWG 3.1 → прокси mihomo', () => {
  const r = P.parse(KEY);
  assert.strictEqual(r.label, 'AmneziaWG 3.1');
  const p = r.proxy, o = p['amnezia-wg-option'];
  assert.strictEqual(p.type, 'wireguard'); assert.strictEqual(p.server, '203.0.113.7'); assert.strictEqual(p.port, 36413);
  assert.strictEqual(p.ip, '10.8.1.5'); assert.strictEqual(p.mtu, 1280); assert.strictEqual(p['persistent-keepalive'], 25);
  assert.strictEqual(o.version, 3); assert.strictEqual(o['header-protection-key'], 'AAAA');
  assert.strictEqual(o['random-trailers'], true); assert.strictEqual(o['disable-cookies'], true);
  assert.strictEqual(o.i1, '<r 2><b 0x8580>'); assert.strictEqual(o.h1, '1'); assert.strictEqual(o['rekey-after-time'], '100-120');
});

test('ссылки VLESS / VMess / Trojan / SS / Hysteria2 / TUIC / WireGuard', () => {
  const v = P.parse('vless://11111111-2222-3333-4444-555555555555@ex.com:443?type=tcp&security=reality&pbk=PUB&sid=ab&sni=www.microsoft.com&fp=chrome&flow=xtls-rprx-vision#%D0%A4%D0%B8%D0%BD%D0%BB%D1%8F%D0%BD%D0%B4%D0%B8%D1%8F');
  assert.strictEqual(v.name, 'Финляндия'); assert.strictEqual(v.proxy['reality-opts']['public-key'], 'PUB'); assert.strictEqual(v.proxy.flow, 'xtls-rprx-vision');
  const ws = P.parse('vless://id@ex.com:443?type=ws&security=tls&path=%2Fws&host=cdn.ex.com#w').proxy;
  assert.deepStrictEqual(ws['ws-opts'], { path: '/ws', headers: { Host: 'cdn.ex.com' } });
  const vm = P.parse('vmess://' + Buffer.from(JSON.stringify({ v: '2', ps: 'VM', add: 'a.com', port: '8443', id: 'u', aid: '0', net: 'grpc', path: 'svc', tls: 'tls', sni: 'a.com' })).toString('base64')).proxy;
  assert.strictEqual(vm.network, 'grpc'); assert.strictEqual(vm['grpc-opts']['grpc-service-name'], 'svc'); assert.strictEqual(vm.port, 8443);
  assert.strictEqual(P.parse('trojan://pass@t.com:443?sni=t.com#T').proxy.password, 'pass');
  const ss = P.parse('ss://' + Buffer.from('aes-256-gcm:pw').toString('base64') + '@s.com:8388#SS').proxy;
  assert.strictEqual(ss.cipher, 'aes-256-gcm'); assert.strictEqual(ss.password, 'pw');
  const ss2 = P.parse('ss://' + Buffer.from('chacha20-ietf-poly1305:pw@s.com:8388').toString('base64') + '#Old').proxy;
  assert.strictEqual(ss2.server, 's.com');
  const hy = P.parse('hy2://secret@h.com:443?sni=h.com&obfs=salamander&obfs-password=x&insecure=1#H').proxy;
  assert.strictEqual(hy.type, 'hysteria2'); assert.strictEqual(hy.obfs, 'salamander'); assert.strictEqual(hy['skip-cert-verify'], true);
  const tu = P.parse('tuic://uuid:pw@tu.com:443?congestion_control=bbr&alpn=h3&sni=tu.com#T').proxy;
  assert.strictEqual(tu['congestion-controller'], 'bbr'); assert.deepStrictEqual(tu.alpn, ['h3']);
  const wg = P.parse('wireguard://cHJpdg%3D%3D@w.com:51820?publickey=cHVi&address=10.0.0.2%2F32#WG');
  assert.strictEqual(wg.label, 'WireGuard'); assert.strictEqual(wg.proxy['private-key'], 'cHJpdg==');
  assert.throws(() => P.parse('http://example.com'));
});

test('подписка: base64 со списком ссылок, флаги стран', () => {
  const list = ['vless://id@a.com:443?security=tls#%F0%9F%87%AB%F0%9F%87%AE%20Helsinki', 'trojan://p@b.com:443#B', 'bad://x'].join('\n');
  const r = P.parseSubscription(Buffer.from(list).toString('base64'));
  assert.strictEqual(r.items.length, 2); assert.strictEqual(r.bad, 1);
  assert.strictEqual(P.countryOf(r.items[0].name), 'FI');
});

test('маршруты: правила для каждого режима', () => {
  const routes = (mode) => M.buildRules({ mode, sites: ['YouTube.com', '*.discord.gg', '1.2.3.0/24', 'пример.рф', 'bad,rule'], apps: ['C:\\T\\Telegram.exe'] });
  assert.strictEqual(routes('all').at(-1), 'MATCH,FOXYNET');
  const noru = routes('noru');
  assert.ok(noru.includes('DOMAIN-SUFFIX,youtube.com,DIRECT'));
  assert.ok(noru.includes('DOMAIN-SUFFIX,discord.gg,DIRECT'));
  assert.ok(noru.includes('IP-CIDR,1.2.3.0/24,DIRECT,no-resolve'));
  assert.ok(noru.includes('DOMAIN-SUFFIX,xn--e1afmkfd.xn--p1ai,DIRECT'));
  assert.ok(noru.includes('PROCESS-NAME,Telegram.exe,DIRECT'));
  assert.ok(noru.includes('GEOIP,ru,DIRECT')); assert.strictEqual(noru.at(-1), 'MATCH,FOXYNET');
  assert.ok(!noru.some(r => r.includes('bad')));
  const bl = routes('blocked');
  assert.ok(bl.includes('GEOSITE,ru-blocked,FOXYNET')); assert.strictEqual(bl.at(-1), 'MATCH,DIRECT');
  assert.strictEqual(routes('only').at(-1), 'MATCH,DIRECT');
  assert.ok(routes('except').includes('PROCESS-NAME,Telegram.exe,DIRECT'));
  const cfg = M.buildConfig({ proxy: P.parse(KEY).proxy, routes: { mode: 'all', sites: [], apps: [] }, controllerPort: 1, secret: 's' });
  assert.strictEqual(cfg.proxies[0].name, 'FOXYNET'); assert.strictEqual(cfg['find-process-mode'], 'off');
});

// ---------- zapret ----------
const BAT = `@echo off
set "BIN=%~dp0bin\\"
start "zapret: %~n0" /min "%BIN%winws.exe" --wf-tcp=80,443,%GameFilterTCP% --wf-udp=443,%GameFilterUDP% ^
--filter-udp=443 --hostlist="%LISTS%list-general.txt" --hostlist="%LISTS%list-general-user.txt" --ipset="%LISTS%ipset-all.txt" --dpi-desync=fake --new ^
--filter-tcp=443 --dpi-desync-split-seqovl-pattern="%BIN%tls_clienthello_www_google_com.bin" --dpi-desync=multisplit
`;
function fakeZapret(root) {
  const z = path.join(root, 'zapret');
  fs.mkdirSync(path.join(z, 'bin'), { recursive: true }); fs.mkdirSync(path.join(z, 'lists'), { recursive: true });
  fs.writeFileSync(path.join(z, 'general.bat'), BAT);
  fs.writeFileSync(path.join(z, 'general (ALT2).bat'), BAT);
  fs.writeFileSync(path.join(z, 'general (ALT).bat'), BAT);
  fs.writeFileSync(path.join(z, 'lists', 'ipset-all.txt'), '203.0.113.113/32\n');
  fs.writeFileSync(path.join(z, 'lists', 'ipset-all.txt.backup'), '1.0.0.0/24\n1.1.1.0/24\n');
  fs.writeFileSync(path.join(z, 'lists', 'list-general.txt'), 'discord.com\nyoutube.com\n');
  return z;
}

test('zapret: стратегии из .bat и подстановка путей', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'z-'));
  const z = fakeZapret(root);
  const st = Z.loadStrategies(z);
  assert.deepStrictEqual(st.map(s => s.name), ['Стандартная', 'ALT', 'ALT 2']);
  const ud = path.join(root, 'user');
  Z.prepareUserLists(ud, { ipset: 'list' }, path.join(z, 'lists'));
  const args = Z.buildArgs(st[0], { binDir: path.join(z, 'bin'), listsDir: path.join(z, 'lists'), userDir: ud, game: 'udp' });
  assert.strictEqual(args[0], '--wf-tcp=80,443,12'); assert.strictEqual(args[1], '--wf-udp=443,1024-65535');
  assert.ok(args.includes('--hostlist=' + path.join(ud, 'list-general-user.txt')));
  assert.ok(args.includes('--ipset=' + path.join(ud, 'ipset-mode.txt')));
  assert.strictEqual(fs.readFileSync(path.join(ud, 'ipset-mode.txt'), 'utf8'), '1.0.0.0/24\n1.1.1.0/24\n');
  assert.ok(args.includes('--dpi-desync-split-seqovl-pattern=' + path.join(z, 'bin') + path.sep + 'tls_clienthello_www_google_com.bin'));
  assert.ok(!args.some(a => a.includes('%') || a.includes('"')));
});

// zapret 2.0: winws2.exe, Lua-стратегии, многострочная команда и переменные YouTube WS
const BAT2 = `@echo off
set "BIN=%~dp0bin\\"
set "LISTS=%~dp0lists\\"
set "LUA=%~dp0lua\\"
cd /d %BIN%

start "zapret: %~n0" /min "%BIN%winws2.exe" --wf-tcp-out=80,443,%GameFilterTCP% --wf-udp-out=443,%GameFilterUDP% %YoutubeWSOptions% ^

--lua-init=@"%LUA%blobs.lua" ^
--lua-init=@"%LUA%zapret-lib.lua" ^
--template=i ^
--new ^
%YoutubeWSProfile% ^
--name="Domain Quic" ^
--filter-udp=443 --hostlist="%LISTS%list-general.txt" ^
--payload=quic_initial ^
--lua-desync=fake:blob=quic_google:repeats=6
`;
function fakeZapret2(root) {
  const z = path.join(root, 'zapret2');
  fs.mkdirSync(path.join(z, 'bin'), { recursive: true });
  fs.mkdirSync(path.join(z, 'lists'), { recursive: true });
  fs.mkdirSync(path.join(z, 'lua'), { recursive: true });
  fs.writeFileSync(path.join(z, 'general.bat'), BAT2);
  fs.writeFileSync(path.join(z, 'general (ALT14).bat'), BAT2);
  fs.writeFileSync(path.join(z, 'bin', 'winws2.exe'), 'x');
  fs.writeFileSync(path.join(z, 'lists', 'list-general.txt'), 'youtube.com\n');
  return z;
}

test('zapret 2.0: winws2, Lua, YouTube WS и пустые переменные', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'z2-'));
  const z = fakeZapret2(root);
  const st = Z.loadStrategies(z);
  assert.deepStrictEqual(st.map(s => s.name), ['Стандартная', 'ALT 14']);
  assert.strictEqual(Z.engineFiles(z).exe, 'winws2.exe');
  const binDir = path.join(z, 'bin'), listsDir = path.join(z, 'lists'), luaDir = path.join(z, 'lua'), ud = path.join(root, 'user');
  const args = Z.buildArgs(st[0], { binDir, listsDir, luaDir, userDir: ud, game: 'tcp', youtubeWs: true });
  assert.strictEqual(args[0], '--wf-tcp-out=80,443,1024-65535');
  assert.strictEqual(args[1], '--wf-udp-out=443,12');
  assert.ok(args.includes('--lua-init=@' + path.join(luaDir, 'blobs.lua')));
  assert.ok(args.includes('--lua-init=@' + path.join(luaDir, 'wssize-compensate.lua')));
  assert.ok(args.includes('--name=GooglevideoWS'));
  assert.ok(args.includes('--lua-desync=multidisorder:pos=1,midsld-1:ip_id=zero'));
  assert.ok(!args.includes(''));
  assert.ok(args.includes('--name=Domain Quic'));
  const off = Z.buildArgs(st[0], { binDir, listsDir, luaDir, userDir: ud, game: 'off', youtubeWs: false });
  assert.ok(!off.some(a => a.includes('GooglevideoWS') || a.includes('wssize')));
  assert.ok(!off.includes(''));
  const old = fakeZapret(root);
  assert.strictEqual(Z.engineFiles(old).exe, 'winws.exe');
});

// ---------- движки на подставных процессах ----------
function fakeExe(file, js) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, '#!' + process.execPath + '\n' + js);
  fs.chmodSync(file, 0o755);
}
const FAKE_MIHOMO = `
const fs=require('fs');const http=require('http');
const cfg=JSON.parse(fs.readFileSync(process.argv[process.argv.indexOf('-f')+1],'utf8'));
if(cfg.proxies[0].server==='crash'){console.log('time="x" level=fatal msg="Parse config error: bad proxy"');process.exit(1);}
const [,port]=cfg['external-controller'].split(':');
http.createServer((q,s)=>{if(q.headers.authorization!=='Bearer '+cfg.secret){s.statusCode=401;return s.end();}
 s.setHeader('content-type','application/json');
 if(q.url==='/version')return s.end('{"version":"fake"}');
 if(q.url==='/connections')return s.end('{"downloadTotal":1000,"uploadTotal":200}');
 if(q.url.startsWith('/proxies/FOXYNET/delay'))return s.end('{"delay":42}');
 s.statusCode=404;s.end();}).listen(+port,'127.0.0.1',()=>console.log('time="x" level=info msg="[TUN] Tun adapter listening at: FOXYNET"'));
`;

test('VPN: запуск, статистика, задержка, остановка и падение движка', { skip: WIN_ONLY, timeout: 30000 }, async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'e-'));
  fakeExe(path.join(root, 'engines', 'mihomo', 'mihomo.exe'), FAKE_MIHOMO);
  const e = new Engines({ enginesDir: path.join(root, 'engines'), dataDir: path.join(root, 'data') });
  const states = []; e.on('state', s => states.push(s.status));
  const proxy = P.parse(KEY).proxy;
  await e.startVpn({ proxy, routes: { mode: 'all', sites: [], apps: [] }, strict: false });
  assert.strictEqual(e.state.status, 'on');
  assert.deepStrictEqual(await e.stats(), { down: 1000, up: 200 });
  assert.strictEqual(await e.delay(), 42);
  const written = JSON.parse(fs.readFileSync(path.join(root, 'data', 'mihomo', 'config.json'), 'utf8'));
  assert.strictEqual(written.proxies[0]['amnezia-wg-option'].version, 3);
  await e.stop();
  assert.strictEqual(e.state.status, 'off');
  assert.deepStrictEqual(states.slice(0, 2), ['connecting', 'on']);
  await assert.rejects(e.startVpn({ proxy: { ...proxy, server: 'crash' }, routes: { mode: 'all', sites: [], apps: [] } }), /Parse config error/);
  assert.strictEqual(e.state.status, 'error');
});

test('обход DPI: запуск winws с аргументами стратегии и сбой при раннем выходе', { skip: WIN_ONLY, timeout: 30000 }, async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'd-'));
  const z = fakeZapret(path.join(root, 'engines'));
  const argsFile = path.join(root, 'args.json');
  fakeExe(path.join(z, 'bin', 'winws.exe'), `require('fs').writeFileSync(${JSON.stringify(argsFile)}, JSON.stringify(process.argv.slice(2))); setInterval(()=>{},1000);`);
  const e = new Engines({ enginesDir: path.join(root, 'engines'), dataDir: path.join(root, 'data') });
  const st = await e.startDpi({ strategy: 'general (ALT2).bat', game: 'off', ipset: 'none' });
  assert.strictEqual(st.name, 'ALT 2'); assert.strictEqual(e.state.status, 'on');
  const args = JSON.parse(fs.readFileSync(argsFile, 'utf8'));
  assert.strictEqual(args[0], '--wf-tcp=80,443,12');
  assert.strictEqual(fs.readFileSync(path.join(root, 'data', 'zapret', 'ipset-mode.txt'), 'utf8').trim(), '203.0.113.113/32');
  await e.stop(); assert.strictEqual(e.state.mode, 'off');
  fakeExe(path.join(z, 'bin', 'winws.exe'), `console.log('error opening filter: Access is denied'); process.exit(5);`);
  await assert.rejects(e.startDpi({ strategy: 'general.bat', game: 'off', ipset: 'none' }), /Access is denied/);
});

test('форматы как в Happ: ssr, socks, hysteria, anytls, Clash YAML, sing-box, Xray, ссылки на подписку', () => {
  const ssr = P.parse('ssr://' + Buffer.from('s.com:8388:auth_aes128_md5:aes-256-cfb:tls1.2_ticket_auth:' + Buffer.from('pw').toString('base64url') + '/?remarks=' + Buffer.from('SSR сервер').toString('base64url')).toString('base64url'));
  assert.strictEqual(ssr.proxy.type, 'ssr'); assert.strictEqual(ssr.proxy.password, 'pw'); assert.strictEqual(ssr.name, 'SSR сервер');
  const so = P.parse('socks5://user:pa%40ss@10.0.0.1:1080#Дом');
  assert.deepStrictEqual([so.proxy.type, so.proxy.username, so.proxy.password, so.name], ['socks5', 'user', 'pa@ss', 'Дом']);
  assert.strictEqual(P.parse('socks://' + Buffer.from('u:p').toString('base64') + '@h.com:1080').proxy.username, 'u');
  const hy = P.parse('hysteria://h.com:443?auth=x&peer=h.com&upmbps=20&downmbps=100&insecure=1#H1').proxy;
  assert.strictEqual(hy.type, 'hysteria'); assert.strictEqual(hy.down, '100 Mbps');
  assert.strictEqual(P.parse('anytls://pw@a.com:443?sni=a.com#A').proxy.type, 'anytls');
  const yaml = `# Clash
mixed-port: 7890
proxies:
  - name: "🇩🇪 Germany"
    type: vless
    server: de.ex.com
    port: 443
    uuid: 11111111-2222-3333-4444-555555555555
    tls: true
    network: ws
    ws-opts:
      path: /ws
      headers:
        Host: cdn.ex.com
  - {name: 'NL ss', type: ss, server: nl.ex.com, port: 8388, cipher: aes-256-gcm, password: "p#1"}
  - name: bad
    type: unknowntype
    server: x
    port: 1
proxy-groups:
  - name: G
    type: select
    proxies: [a, b]
`;
  const ys = P.parseSubscription(yaml);
  assert.strictEqual(ys.items.length, 2); assert.strictEqual(ys.bad, 1);
  const de = P.parse(ys.items[0].link).proxy;
  assert.strictEqual(de['ws-opts'].headers.Host, 'cdn.ex.com'); assert.strictEqual(P.parse(ys.items[1].link).proxy.password, 'p#1');
  const sb = P.parseSubscription(JSON.stringify({ outbounds: [
    { type: 'vless', tag: 'SB', server: 'v.com', server_port: 443, uuid: 'u', flow: 'xtls-rprx-vision', tls: { enabled: true, server_name: 'v.com', reality: { enabled: true, public_key: 'PK', short_id: 'ab' }, utls: { fingerprint: 'chrome' } } },
    { type: 'hysteria2', tag: 'HY', server: 'h.com', server_port: 443, password: 'p', tls: { enabled: true, server_name: 'h.com' } },
    { type: 'direct', tag: 'direct' } ] }));
  assert.strictEqual(sb.items.length, 2);
  assert.strictEqual(P.parse(sb.items[0].link).proxy['reality-opts']['public-key'], 'PK');
  const xr = P.parseSubscription(JSON.stringify([{ remarks: 'XR', outbounds: [{ protocol: 'vless', settings: { vnext: [{ address: 'x.com', port: 443, users: [{ id: 'u', flow: 'xtls-rprx-vision' }] }] }, streamSettings: { network: 'tcp', security: 'reality', realitySettings: { serverName: 'x.com', publicKey: 'PK', shortId: '1', fingerprint: 'chrome' } } }] }]));
  assert.strictEqual(xr.items[0].name, 'XR');
  assert.strictEqual(P.subscriptionUrl('happ://add/https://sub.ex.com/abc'), 'https://sub.ex.com/abc');
  assert.strictEqual(P.subscriptionUrl('https://sub.ex.com/abc'), 'https://sub.ex.com/abc');
  assert.strictEqual(P.subscriptionUrl('vless://x'), null);
});

test('macOS, обход DPI: списки zapret → правила mihomo, стратегии tpws', () => {
  const T = require('../src/tpws');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'tpws-'));
  const lists = path.join(root, 'lists'), user = path.join(root, 'user');
  fs.mkdirSync(lists); fs.mkdirSync(user);
  fs.writeFileSync(path.join(lists, 'list-general.txt'), 'discord.com\n# комментарий\nyoutube.com\n');
  fs.writeFileSync(path.join(lists, 'list-google.txt'), 'googlevideo.com\n');
  fs.writeFileSync(path.join(lists, 'list-exclude.txt'), 'pages.dev\n');
  fs.writeFileSync(path.join(user, 'ipset-mode.txt'), '1.2.3.0/24\n203.0.113.113/32\n');
  const f = T.writeRuleFiles(path.join(root, 'm'), { listsDir: lists, userDir: user, ipset: 'list' });
  assert.deepStrictEqual(fs.readFileSync(f.domains, 'utf8').split('\n'), ['+.discord.com', '+.youtube.com', '+.googlevideo.com']);
  assert.strictEqual(fs.readFileSync(f.exclude, 'utf8'), '+.pages.dev');
  assert.strictEqual(fs.readFileSync(f.ips, 'utf8'), '1.2.3.0/24', 'заглушка «IPSet выключен» не попадает в правила');
  const cfg = M.buildDpiConfig({ controllerPort: 1, secret: 's', tpwsPort: 2, files: f, ipset: 'list' });
  assert.deepStrictEqual(cfg.proxies, [{ name: 'DPI', type: 'socks5', server: '127.0.0.1', port: 2, udp: false }]);
  assert.strictEqual(cfg.dns['enhanced-mode'], 'redir-host', 'tpws сам ищет адрес сайта — fake-ip нельзя');
  const r = cfg.rules;
  assert.ok(r.indexOf('RULE-SET,dpi-exclude,DIRECT') < r.indexOf('RULE-SET,dpi-domains,DPI'));
  assert.ok(r.includes('RULE-SET,dpi-ip,DPI,no-resolve') && r[r.length - 1] === 'MATCH,DIRECT');
  assert.ok(r.indexOf('AND,((NETWORK,UDP),(DST-PORT,443),(RULE-SET,dpi-domains)),REJECT') < r.indexOf('NETWORK,UDP,DIRECT'), 'QUIC к сайтам из списков режется');
  assert.ok(M.buildDpiConfig({ controllerPort: 1, secret: 's', tpwsPort: 2, files: f, ipset: 'any' }).rules.includes('AND,((NETWORK,TCP),(DST-PORT,80/443)),DPI'));
  const a = T.args(T.STRATEGIES[0], { port: 5, bindAddr: '192.168.1.2' });
  assert.deepStrictEqual(a.slice(0, 4), ['--socks', '--bind-addr=127.0.0.1', '--port=5', '--connect-bind-addr=192.168.1.2']);
  assert.strictEqual(new Set(T.STRATEGIES.map(s => s.id)).size, T.STRATEGIES.length);
});

test('macOS, голос Discord: UDP-ретранслятор SOCKS5 с «обманками» перед первым пакетом', { timeout: 10000 }, async () => {
  const { UdpRelay, parseUdp, packUdp } = require('../src/udprelay');
  const net = require('net'), dgram = require('dgram');
  assert.deepStrictEqual(parseUdp(packUdp('1.2.3.4', 50001, Buffer.from('hi'))), { host: '1.2.3.4', port: 50001, data: Buffer.from('hi') });
  // «сервер»: считает пакеты и отвечает эхом на настоящие
  const srv = dgram.createSocket('udp4'); const got = [];
  await new Promise(r => srv.bind(0, '127.0.0.1', r));
  srv.on('message', (m, ri) => { got.push(m); if (m.toString() !== '\0'.repeat(m.length)) srv.send(Buffer.concat([Buffer.from('re:'), m]), ri.port, ri.address); });
  const relay = new UdpRelay({ bindAddr: '127.0.0.1', fakes: 3, fakeSize: 8 });
  const port = await relay.start();
  const c = net.connect(port, '127.0.0.1');
  const read = (n) => new Promise(r => { let b = Buffer.alloc(0); const f = (d) => { b = Buffer.concat([b, d]); if (b.length >= n) { c.off('data', f); r(b); } }; c.on('data', f); });
  await new Promise(r => c.once('connect', r));
  c.write(Buffer.from([5, 1, 0])); assert.deepStrictEqual([...(await read(2))], [5, 0]);
  c.write(Buffer.from([5, 3, 0, 1, 0, 0, 0, 0, 0, 0])); const rep = await read(10);
  assert.strictEqual(rep[1], 0);
  const u = dgram.createSocket('udp4');
  const answers = [];
  u.on('message', (m) => answers.push(parseUdp(m)));
  const sp = srv.address().port;
  u.send(packUdp('127.0.0.1', sp, Buffer.from('one')), rep.readUInt16BE(8), '127.0.0.1');
  await new Promise(r => setTimeout(r, 200));
  u.send(packUdp('127.0.0.1', sp, Buffer.from('two')), rep.readUInt16BE(8), '127.0.0.1');
  await new Promise(r => setTimeout(r, 300));
  assert.deepStrictEqual(got.map(String), ['\0'.repeat(8), '\0'.repeat(8), '\0'.repeat(8), 'one', 'two'], 'обманки — только перед первым пакетом');
  assert.deepStrictEqual(answers.map(a => [a.port, String(a.data)]), [[sp, 're:one'], [sp, 're:two']]);
  const cfg = M.buildDpiConfig({ controllerPort: 1, secret: 's', tpwsPort: 2, udpPort: 3, files: { domains: 'a', exclude: 'b', ips: 'c' } });
  assert.ok(cfg.rules.indexOf('AND,((NETWORK,UDP),(DST-PORT,19294-19344/50000-50100)),DPI-UDP') < cfg.rules.indexOf('NETWORK,UDP,DIRECT'));
  u.close(); c.destroy(); relay.stop(); srv.close();
});
