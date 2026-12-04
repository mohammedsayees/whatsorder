// Customer-facing text needed by the menu page's first load. The menu page
// is the customer bundle's tightest budget (scripts/bundle-budget.mjs), so its
// first-load components import this core instead of the full dictionary in
// customer-i18n.ts, which adds the checkout/account/thank-you text on top.
// TypeScript rejects any key a core consumer reads that isn't here.

export type CustomerLanguage = "en" | "ar";

export const customerLanguageStorageKey = "whatsorder-language";

export const customerLanguageLabels: Record<CustomerLanguage, string> = {
  en: "English",
  ar: "العربية"
};

export const customerCoreTranslations = {
  en: {
    add: "Add",
    addMore: "Add more",
    bestSeller: "Best Seller",
    bestSellers: "Best Sellers",
    browseCategories: "Browse categories",
    carPickupHelp: "Park nearby and we’ll bring the order to your car when it’s ready.",
    customize: "Customize",
    customerReviews: "What customers say",
    delivery: "Delivery",
    dineIn: "Dine In",
    dineInHelp: "Order from your table and we’ll prepare it for dine-in service.",
    freshCafeFavourites: "Fresh cafe favourites",
    goBack: "Go back",
    hours: "Hours",
    itemInCart: "item in cart",
    itemAvailable: "item available",
    itemsInCart: "items in cart",
    itemsAvailable: "items available",
    menuBeingPrepared: "Menu is being prepared",
    menuBeingPreparedHint: "This restaurant has not published menu items yet. Check back shortly.",
    offer: "Offer",
    offerMaximum: "Maximum",
    priceFrom: "from",
    remove: "Remove",
    switchLanguage: "Switch to Arabic",
    searchMenu: "Search menu",
    myAccount: "My account",
    shareMenu: "Share menu",
    specialOffers: "Special offers",
    unavailable: "Currently unavailable",
    viewCart: "View cart",
    verifiedFeedback: "Verified feedback from completed orders",
    verifiedOrder: "Verified order",
    carPickupShort: "To car",
    clearSearch: "Clear search",
    closed: "Closed",
    closedNow: "Closed now",
    deliveryFee: "Delivery fee",
    freeDelivery: "Free delivery",
    howToReceive: "How would you like your order?",
    minimumOrder: "Min. order",
    minutesShort: "min",
    startGroupOrder: "Ordering for your office? Start a group order",
    prepTimeLabel: "Usually ready in",
    noSearchResults: "No items match your search",
    notAcceptingOrders: "This restaurant is temporarily not accepting new orders.",
    openingHours: "Opening hours",
    openNow: "Open now",
    orderClosedHint: "The restaurant is currently closed. Please order during opening hours.",
    pickupFrom: "Pick up from",
    table: "Table",
    takeawayShort: "Pickup"
  },
  ar: {
    add: "إضافة",
    addMore: "إضافة المزيد",
    bestSeller: "الأكثر مبيعاً",
    bestSellers: "الأكثر مبيعاً",
    browseCategories: "تصفح الأقسام",
    carPickupHelp: "أوقف سيارتك بالقرب من المطعم وسنحضر الطلب إليك عند جاهزيته.",
    customize: "تخصيص",
    customerReviews: "آراء العملاء",
    delivery: "التوصيل",
    dineIn: "داخل المطعم",
    dineInHelp: "اطلب من طاولتك وسنجهز الطلب للتقديم داخل المطعم.",
    freshCafeFavourites: "وجبات ومشروبات طازجة",
    goBack: "رجوع",
    hours: "الساعات",
    itemInCart: "صنف في السلة",
    itemAvailable: "صنف متاح",
    itemsInCart: "أصناف في السلة",
    itemsAvailable: "أصناف متاحة",
    menuBeingPrepared: "القائمة قيد التجهيز",
    menuBeingPreparedHint: "لم يقم المطعم بنشر الأصناف بعد. يرجى المحاولة لاحقا.",
    offer: "عرض",
    offerMaximum: "الحد الأقصى",
    priceFrom: "من",
    remove: "إزالة",
    switchLanguage: "التبديل إلى الإنجليزية",
    searchMenu: "البحث في القائمة",
    myAccount: "حسابي",
    shareMenu: "مشاركة القائمة",
    specialOffers: "عروض خاصة",
    unavailable: "غير متوفر حاليا",
    viewCart: "عرض السلة",
    verifiedFeedback: "آراء موثقة من طلبات مكتملة",
    verifiedOrder: "طلب موثق",
    carPickupShort: "إلى السيارة",
    clearSearch: "مسح البحث",
    closed: "مغلق",
    closedNow: "مغلق الآن",
    deliveryFee: "رسوم التوصيل",
    freeDelivery: "توصيل مجاني",
    howToReceive: "كيف تريد استلام طلبك؟",
    minimumOrder: "الحد الأدنى",
    minutesShort: "دقيقة",
    startGroupOrder: "تطلب لزملائك؟ ابدأ طلباً جماعياً",
    prepTimeLabel: "عادةً جاهز خلال",
    noSearchResults: "لا توجد أصناف مطابقة لبحثك",
    notAcceptingOrders: "المطعم لا يستقبل طلبات جديدة حالياً.",
    openingHours: "ساعات العمل",
    openNow: "مفتوح الآن",
    orderClosedHint: "المطعم مغلق حالياً. يرجى الطلب خلال ساعات العمل.",
    pickupFrom: "الاستلام من",
    table: "طاولة",
    takeawayShort: "استلام"
  }
} as const;

export function getCustomerLanguage(value: FormDataEntryValue | string | null): CustomerLanguage {
  return value === "ar" ? "ar" : "en";
}

export function getTextDirection(language: CustomerLanguage) {
  return language === "ar" ? "rtl" : "ltr";
}
