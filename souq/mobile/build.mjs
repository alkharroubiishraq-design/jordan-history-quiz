// بيجهّز مشروع أندرويد وآيفون لكل تطبيق من نفس ملفات الموقع.
//   SOUQ_API=https://عنوان-السيرفر node build.mjs [app|merchant|captain] [android|ios]
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url)), pub = join(here, '../public');
const APPS = {
  app: { id: 'jo.souqna.app', name: 'سوقنا', camera: 'لتجربة القطعة عليك أو على ابنك مباشرة. ما منحفظ ولا منرفع أي صورة.', color: '#b3123f' },
  merchant: { id: 'jo.souqna.merchant', name: 'سوقنا للمحلات', camera: 'لتصوير بضاعتك وعرضها للزبائن.', color: '#175c73' },
  captain: { id: 'jo.souqna.captain', name: 'سوقنا كابتن', color: '#14663f' },
};
const [onlyApp, onlyPlatform] = process.argv.slice(2);
if (onlyApp && !APPS[onlyApp] || onlyPlatform && !['android', 'ios'].includes(onlyPlatform)) throw new Error('الاستخدام: node build.mjs [app|merchant|captain] [android|ios]');
const api = new URL(process.env.SOUQ_API ?? '').origin;
if (!api.startsWith('https://')) throw new Error('SOUQ_API لازم يبدأ بـ https://');

function patch(file, pairs) {
  let s = readFileSync(file, 'utf8');
  for (const [from, to] of pairs) {
    if (!s.includes(from)) throw new Error(`${file}: ما لقينا ${from}`);
    s = s.replace(from, to);
  }
  writeFileSync(file, s);
}

for (const [key, app] of Object.entries(APPS)) {
  if (onlyApp && key !== onlyApp) continue;
  const dir = join(here, 'build', key), www = join(dir, 'www');
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(www, { recursive: true });
  cpSync(join(pub, key), join(www, key), { recursive: true });
  cpSync(join(pub, 'assets'), join(www, 'assets'), { recursive: true });
  // كل تطبيق بياخذ نموذج الذكاء الاصطناعي اللي بيستخدمه بس
  if (key === 'captain') rmSync(join(www, 'assets/vision'), { recursive: true });
  else rmSync(join(www, 'assets/vision', key === 'app' ? 'segment.task' : 'pose.task'));
  if (key !== 'app') rmSync(join(www, 'assets/tryon.js'));
  cpSync(join(www, key, 'index.html'), join(www, 'index.html'));
  writeFileSync(join(www, 'api.js'), `globalThis.SOUQ_API = ${JSON.stringify(api)};\n`);
  // نفس حماية الموقع: التطبيق ما بيتصل إلا بسيرفرنا، حتى مكتبة تتبّع الجسم ما بتقدر تبعت إشي لبرا
  const csp = `default-src 'self'; script-src 'self' 'wasm-unsafe-eval' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' ${api} blob: data:; media-src 'self' blob:; connect-src 'self' ${api}`;
  patch(join(www, 'index.html'), [
    ['<meta charset="utf-8">', `<meta charset="utf-8">\n<meta http-equiv="Content-Security-Policy" content="${csp}">\n<script src="/api.js"></script>`],
    [`<link rel="manifest" href="/${key}/app.webmanifest">\n`, ''],
  ]);

  writeFileSync(join(dir, 'package.json'), JSON.stringify({ name: `souq-${key}`, version: '0.1.0', private: true, dependencies: JSON.parse(readFileSync(join(here, 'package.json'))).dependencies }));
  writeFileSync(join(dir, 'capacitor.config.json'), JSON.stringify({ appId: app.id, appName: app.name, webDir: 'www', backgroundColor: '#ffffff', server: { androidScheme: 'https' } }, null, 2));
  symlinkSync(join(here, 'node_modules'), join(dir, 'node_modules'));
  mkdirSync(join(dir, 'assets'));
  cpSync(join(pub, `assets/icon-${key}.png`), join(dir, 'assets/logo.png'));
  const run = (bin, ...args) => execFileSync(join(here, 'node_modules/.bin', bin), args, { cwd: dir, stdio: 'inherit' });

  for (const platform of ['android', 'ios']) {
    if (onlyPlatform && platform !== onlyPlatform) continue;
    run('cap', 'add', platform);
    run('capacitor-assets', 'generate', `--${platform}`, '--iconBackgroundColor', app.color, '--splashBackgroundColor', app.color, '--splashBackgroundColorDark', app.color, '--logoSplashScale', '0.3');
    if (!app.camera) continue;
    if (platform === 'android') {
      patch(join(dir, 'android/app/src/main/AndroidManifest.xml'), [['</manifest>', '    <uses-permission android:name="android.permission.CAMERA" />\n    <uses-feature android:name="android.hardware.camera" android:required="false" />\n</manifest>']]);
    } else {
      patch(join(dir, 'ios/App/App/Info.plist'), [['<key>CFBundleDisplayName</key>', `<key>NSCameraUsageDescription</key>\n\t<string>${app.camera}</string>\n\t<key>NSPhotoLibraryUsageDescription</key>\n\t<string>لاختيار صور البضاعة.</string>\n\t<key>CFBundleDisplayName</key>`]]);
    }
  }
}
