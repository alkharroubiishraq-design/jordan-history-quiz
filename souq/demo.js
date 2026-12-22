// نسخة تجريبية ببضاعة وحسابات وهمية. بياناتها بمجلد لحالها وبتبلش من جديد كل مرة.
import { copyFileSync, rmSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp, hashPassword } from './server.js';

const here = dirname(fileURLToPath(import.meta.url)), dataDir = join(here, 'demo-data'), PASSWORD = 'demo-souq-123';
rmSync(dataDir, { recursive: true, force: true });
const { server, db } = await createApp({ dataDir, admin: { phone: '0790000000', password: PASSWORD } });
const password = await hashPassword(PASSWORD);
const user = (role, name, phone, city) => db.prepare(`INSERT INTO users (role,name,phone,password,city,status,created_at) VALUES (?,?,?,?,?,'active',?)`).run(role, name, phone, password, city, Date.now()).lastInsertRowid;
const shop = (name, phone, city, address, about) => db.prepare('INSERT INTO shops (owner_id,name,city,address,about) VALUES (?,?,?,?,?)').run(user('merchant', `صاحب ${name}`, phone, city), name, city, address, about).lastInsertRowid;
const image = file => {
  const path = `${createHash('md5').update(file).digest('hex')}${extname(file)}`;
  copyFileSync(join(here, 'demo', file), join(dataDir, 'uploads', path));
  return `/uploads/${path}`;
};

const kids = shop('دكان الصغار', '0780000001', 'عمّان', 'جبل الحسين، قرب دوّار فراس', 'أواعي أولاد من عمر سنتين لـ 12 سنة.');
const women = shop('بوتيك ياسمين', '0780000002', 'إربد', 'شارع الجامعة', 'فساتين وعبايات.');
const men = shop('خزانة', '0780000003', 'عمّان', 'الصويفية، شارع الوكالات', 'لبس يومي وأحذية.');
const buyer = user('customer', 'ليان الزبونة', '0791111111', 'عمّان');
const captain = user('captain', 'كابتن عمّان', '0770000001', 'عمّان');
user('captain', 'كابتن إربد', '0770000002', 'إربد');

const add = (shopId, file, name, category, price, old, sizes, color, tryon, about) => {
  const id = db.prepare('INSERT INTO products (shop_id,name,about,category,price,old_price,image,try_image,try_anchor,active,search,created_at) VALUES (?,?,?,?,?,?,?,?,?,1,?,?)')
    .run(shopId, name, about, category, price, old, image(`${file}.jpg`), tryon ? image(`${file}-try.png`) : null, tryon ? '[0.23,0.07,0.77,0.07]' : null,
      `${name} ${about} ${category}`.replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي'), Date.now()).lastInsertRowid;
  sizes.forEach((s, i) => db.prepare('INSERT INTO variants (product_id,size,color,stock) VALUES (?,?,?,?)').run(id, s, color, (i * 5 + 3) % 9 + 1));
};
add(men, 'watch', 'ساعة جلد كلاسيك', 'إكسسوارات', 24000, null, [''], '', false, 'سير جلد بنّي.');
add(men, 'jeans', 'بنطلون جينز مستقيم', 'رجالي', 16500, null, ['30', '32', '34', '36'], 'أزرق', false, 'قصّة مستقيمة.');
add(women, 'bag', 'شنطة كتف جلد', 'شنط', 19000, 25000, [''], 'بنّي', false, 'فيها جيب داخلي بسحّاب.');
add(women, 'abaya', 'عباية مطرّزة', 'نسائي', 32000, null, ['52', '54', '56'], 'أسود', false, 'تطريز ذهبي على الأكمام.');
add(men, 'shoe', 'كندرة رياضة خفيفة', 'أحذية', 21000, 28000, ['40', '41', '42', '43'], 'أبيض', false, 'نعل خفيف للمشي.');
add(men, 'hoodie', 'هودي قطن', 'رجالي', 14000, null, ['M', 'L', 'XL'], 'كحلي', false, 'مبطّن للشتوية.');
add(women, 'dress', 'فستان كلوش', 'نسائي', 22500, 30000, ['S', 'M', 'L'], 'خمري', false, 'بحزام على الخصر.');
add(women, 'blouse', 'بلوزة بأزرار', 'نسائي', 12500, null, ['S', 'M', 'L'], 'أخضر', true, 'قماش خفيف.');
add(kids, 'star', 'بلوزة النجمة للأولاد', 'أطفال', 6500, null, ['4', '6', '8', '10'], 'أحمر', true, 'قطن 100%.');
add(kids, 'kids', 'بلوزة مقلّمة للأولاد', 'أطفال', 5900, 7500, ['4', '6', '8', '10'], 'أصفر', true, 'قطن طري للصيف والشتا.');

// «دكان الصغار» خلصت فترته المجانية وعنده مبيعات من الشهر الماضي، حتى تبين فاتورته
const now = new Date(), lastMonth = Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 12, 9);
db.prepare('UPDATE shops SET trial_ends_at = ?').run(Date.now() + 60 * 86400e3);
db.prepare('UPDATE shops SET trial_ends_at = ? WHERE id = ?').run(lastMonth - 86400e3, kids);
for (const [subtotal, free] of [[13000, 0], [35400, 1], [6500, 0]]) {
  db.prepare(`INSERT INTO orders (customer_id,shop_id,captain_id,status,settled,subtotal,fee,customer_fee,shop_share,platform_share,commission,name,phone,city,area,address,created_at,updated_at,delivered_at)
    VALUES (?,?,?,'delivered',1,?,2000,?,?,?,?,'ليان الزبونة','0791111111','عمّان','خلدا','عمارة 12',?,?,?)`)
    .run(buyer, kids, captain, subtotal, free ? 0 : 2000, free * 1000, free * 1000, subtotal / 10, lastMonth, lastMonth, lastMonth);
}

// بيشتغل على هالجهاز بس، لأن كلمات السر التجريبية معروفة
const port = process.env.PORT ?? 3000;
server.listen(port, '127.0.0.1', () => console.log(`
  سوقنا التجريبي:  http://localhost:${port}/app/       زبون  0791111111
  المحلات:         http://localhost:${port}/merchant/  محل   0780000001
  الكباتن:         http://localhost:${port}/captain/   كابتن 0770000001
  الإدارة:         http://localhost:${port}/admin/     إدارة 0790000000
  كلمة السر للكل:  ${PASSWORD}`));
