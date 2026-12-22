// إعدادات السوق: عدّل القيم هون. كل المبالغ بالفلس (1 دينار = 1000 فلس).
export const APP_NAME = 'سوقنا';

export const CITIES = ['عمّان', 'إربد', 'الزرقاء', 'البلقاء', 'المفرق', 'جرش', 'عجلون', 'مادبا', 'الكرك', 'الطفيلة', 'معان', 'العقبة'];

export const CATEGORIES = ['نسائي', 'رجالي', 'أطفال', 'أحذية', 'شنط', 'إكسسوارات', 'تجميل', 'منزل'];

export const DELIVERY_FEE_SAME_CITY = 2000;
export const DELIVERY_FEE_OTHER_CITY = 3000;

export const deliveryFee = (from, to) => (from === to ? DELIVERY_FEE_SAME_CITY : DELIVERY_FEE_OTHER_CITY);

// نسبة المنصة من ثمن البضاعة، على الطلبات اللي تسلّمت بس
export const COMMISSION_PERCENT = 10;
// كل محل معفي من النسبة هالقد شهور من يوم موافقة الإدارة عليه
export const COMMISSION_FREE_MONTHS = 2;

// التوصيل مجاني للزبون إذا وصل طلبه من نفس المحل لهالمبلغ
export const FREE_DELIVERY_FROM = 30000;
// حصة المحل من تكلفة التوصيل المجاني، والباقي على المنصة
export const FREE_DELIVERY_SHOP_SHARE = 0.5;
