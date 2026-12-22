// إعدادات السوق: عدّل القيم هون. كل المبالغ بالفلس (1 دينار = 1000 فلس).
export const APP_NAME = 'سوقنا';

export const CITIES = ['عمّان', 'إربد', 'الزرقاء', 'البلقاء', 'المفرق', 'جرش', 'عجلون', 'مادبا', 'الكرك', 'الطفيلة', 'معان', 'العقبة'];

export const CATEGORIES = ['نسائي', 'رجالي', 'أطفال', 'أحذية', 'شنط', 'إكسسوارات', 'تجميل', 'منزل'];

export const DELIVERY_FEE_SAME_CITY = 2000;
export const DELIVERY_FEE_OTHER_CITY = 3000;

export const deliveryFee = (from, to) => (from === to ? DELIVERY_FEE_SAME_CITY : DELIVERY_FEE_OTHER_CITY);
