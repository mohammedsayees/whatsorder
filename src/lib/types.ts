import type { OpeningHours } from "@/lib/opening-hours";

export type PaymentMethod =
  | "Cash on Delivery"
  | "Card on Delivery"
  | "UPI"
  | "Customer Credit"
  /** Paid by card on Stripe Checkout; set only by the signed Stripe webhook. */
  | "Online Payment";
export type FulfilmentType = "delivery" | "takeaway" | "car_pickup" | "dine_in";
export type CountryCode = "AE" | "IN";
export type ShiftMarketplaceChannel =
  | "talabat"
  | "noon"
  | "smiles"
  | "keeta"
  | "deliveroo";

export type RestaurantLocalization = {
  country_code: CountryCode;
  currency_code: "AED" | "INR";
  locale: "en-AE" | "en-IN";
  phone_country_code: "971" | "91";
  time_zone: "Asia/Dubai" | "Asia/Kolkata";
};

export type UserRole = "super_admin" | "restaurant_admin" | "staff";

export type RestaurantStatus =
  | "draft"
  | "onboarding"
  | "live"
  | "trial"
  | "paid"
  | "paused"
  | "cancelled";

// Plan codes mirror the billing engine subscription `code` values
// (starter / pro / multi_branch); `trial` is the pre-subscription state.
export type RestaurantPlan = "staff" | "trial" | "starter" | "pro" | "multi_branch";

export type OrderStatus =
  | "New"
  | "Accepted"
  | "Preparing"
  | "Ready to Serve"
  | "Out for Delivery"
  | "Completed"
  | "Cancelled";

export type PublicRestaurant = Partial<RestaurantLocalization> & {
  id: string;
  name: string;
  name_ar?: string | null;
  slug: string;
  logo_url: string | null;
  cover_image_url?: string | null;
  whatsapp_number: string;
  address: string | null;
  city?: string | null;
  subtitle?: string | null;
  address_ar?: string | null;
  subtitle_ar?: string | null;
  delivery_fee: number;
  minimum_order_amount: number;
  pickup_enabled?: boolean;
  car_pickup_enabled?: boolean;
  dine_in_enabled?: boolean;
  delivery_enabled?: boolean;
  scheduled_orders_enabled?: boolean;
  public_reviews_enabled?: boolean;
  accepting_orders?: boolean;
  status_notifications_enabled?: boolean;
  shift_marketplace_channels?: ShiftMarketplaceChannel[];
  /** Staff lock their cash count before seeing expected cash (default on). */
  blind_cash_count?: boolean;
  opening_hours_enabled?: boolean;
  opening_hours?: OpeningHours | null;
  latitude?: number | null;
  longitude?: number | null;
  delivery_radius_km?: number | null;
  // Instant demo stores (self-serve funnel): drives the demo banner and
  // "make this real" CTA on the customer PWA. Absent/false for real tenants.
  is_demo?: boolean;
  demo_expires_at?: string | null;
};

export type Restaurant = PublicRestaurant & {
  /** Most the `staff` role may discount an order, as % of its subtotal. */
  staff_discount_max_percent?: number;
  order_target_minutes?: Partial<Record<FulfilmentType, number>>;
  owner_name?: string | null;
  owner_email?: string | null;
  owner_email_verified_at?: string | null;
  owner_email_verification_due_at?: string | null;
  owner_phone?: string | null;
  daily_summary_enabled?: boolean;
  daily_summary_phone?: string | null;
  daily_summary_phones?: string[];
  status?: RestaurantStatus;
  plan?: RestaurantPlan;
  activated_at?: string | null;
  activation_order_id?: string | null;
  internal_notes?: string | null;
  jobs_only?: boolean;
  staff_only?: boolean;
  finance_enabled?: boolean;
  // Aggregator commission percentage (e.g. 27) used to compute "commission
  // kept". NULL/undefined → the app's labelled default applies.
  commission_rate?: number | null;
  is_active: boolean;
  /** Poster Studio brand colour (#rrggbb); null → derived from the logo. */
  poster_brand_color?: string | null;
  /** Poster Studio default theme (lib/poster/themes.ts); null → street_food. */
  poster_theme?: string | null;
  loyalty_enabled?: boolean;
  loyalty_stamps_required?: number;
  loyalty_reward_description?: string | null;
  loyalty_qualifying_min_amount?: number | null;
  referral_enabled?: boolean;
  referral_points_each?: number;
  referral_redeem_points?: number;
  referral_reward_value?: number;
  referral_min_order?: number;
  created_at: string;
  updated_at?: string;
};

export type MenuCategory = {
  id: string;
  restaurant_id: string;
  name: string;
  name_ar?: string | null;
  display_order: number;
  is_active: boolean;
  created_at: string;
  updated_at?: string;
};

export type MenuItem = {
  staff_only?: boolean;
  id: string;
  restaurant_id: string;
  category_id: string;
  name: string;
  name_ar?: string | null;
  description: string | null;
  description_ar?: string | null;
  price: number;
  image_url: string | null;
  is_available: boolean;
  is_featured: boolean;
  created_at: string;
  updated_at?: string;
};

export type MenuOffer = {
  id: string;
  restaurant_id: string;
  menu_item_id: string;
  title: string;
  title_ar: string | null;
  description: string | null;
  description_ar: string | null;
  promotional_price: number;
  max_quantity_per_order: number;
  starts_at: string | null;
  ends_at: string | null;
  display_order: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
};

// A reusable option group (restaurant-level). min_select = 1 && max_select = 1
// behaves as a single-choice variant (Size); anything else as multi-select
// add-ons. max_select null = unlimited.
export type MenuOptionGroup = {
  id: string;
  restaurant_id: string;
  name: string;
  name_ar?: string | null;
  min_select: number;
  max_select: number | null;
  display_order: number;
  created_at: string;
  updated_at?: string;
};

export type MenuOption = {
  id: string;
  restaurant_id: string;
  group_id: string;
  name: string;
  name_ar?: string | null;
  price_delta: number;
  is_available: boolean;
  display_order: number;
  created_at: string;
  updated_at?: string;
};

export type MenuItemOptionGroupLink = {
  id: string;
  restaurant_id: string;
  menu_item_id: string;
  group_id: string;
  display_order: number;
};

// The full option catalog for one restaurant, bundled so verification and UI
// take a single argument instead of three parallel arrays.
export type MenuOptionCatalog = {
  groups: MenuOptionGroup[];
  options: MenuOption[];
  links: MenuItemOptionGroupLink[];
};

// Customer-facing projections. Public menu rows cross an RSC boundary, so
// omit tenant keys, timestamps, and admin-only state that the browser never
// reads. Full menu records remain the source of truth for server-side pricing.
export type CustomerMenuCategory = Pick<
  MenuCategory,
  "id" | "name" | "name_ar"
>;

export type CustomerMenuItem = Pick<
  MenuItem,
  | "id"
  | "category_id"
  | "name"
  | "name_ar"
  | "description"
  | "description_ar"
  | "price"
  | "image_url"
  | "is_available"
  | "is_featured"
>;

export type CustomerMenuOffer = Pick<
  MenuOffer,
  | "id"
  | "menu_item_id"
  | "title"
  | "title_ar"
  | "description"
  | "description_ar"
  | "promotional_price"
  | "max_quantity_per_order"
>;

export type CustomerMenuOptionGroup = Pick<
  MenuOptionGroup,
  "id" | "name" | "name_ar" | "min_select" | "max_select" | "display_order"
>;

export type CustomerMenuOption = Pick<
  MenuOption,
  | "id"
  | "group_id"
  | "name"
  | "name_ar"
  | "price_delta"
  | "is_available"
  | "display_order"
>;

export type CustomerMenuItemOptionGroupLink = Pick<
  MenuItemOptionGroupLink,
  "menu_item_id" | "group_id" | "display_order"
>;

export type CustomerMenuOptionCatalog = {
  groups: CustomerMenuOptionGroup[];
  options: CustomerMenuOption[];
  links: CustomerMenuItemOptionGroupLink[];
};

// A selected option snapshot on a cart/order line. name/name_ar/price_delta
// are denormalized at verification time from DB truth, so historical orders
// keep rendering after options are renamed or deleted.
export type CartLineOption = {
  option_id: string;
  group_id: string;
  name: string;
  name_ar?: string | null;
  price_delta: number;
};

export type CartLine = {
  item_id: string;
  offer_id?: string | null;
  offer_max_quantity?: number | null;
  name: string;
  name_ar?: string | null;
  // Final unit price INCLUDING option deltas — every downstream money
  // computation is price * quantity, so deltas must already be baked in.
  price: number;
  quantity: number;
  options?: CartLineOption[];
};

export type OrderItem = CartLine;

export type Order = {
  punched_at?: string | null;
  order_started_at?: string | null;
  late_shift_entry?: boolean;
  origin_shift_id?: string | null;
  status_started_at?: string | null;
  closed_at?: string | null;
  id: string;
  restaurant_id: string;
  parent_order_id?: string | null;
  customer_id?: string | null;
  shift_id: string | null;
  customer_name: string;
  customer_phone: string;
  fulfilment_type: FulfilmentType;
  car_plate_number: string | null;
  car_description: string | null;
  table_number: string | null;
  delivery_area: string | null;
  delivery_address: string | null;
  delivery_latitude: number | null;
  delivery_longitude: number | null;
  delivery_google_maps_url: string | null;
  delivery_place_id: string | null;
  delivery_address_text: string | null;
  delivery_landmark: string | null;
  notes: string | null;
  payment_method: PaymentMethod | null;
  /** Stripe "Pay online" state; null for cash/card-on-collection orders. */
  online_payment_status?: "pending" | "paid" | "expired" | "failed" | "refunded" | null;
  items: OrderItem[];
  subtotal: number;
  delivery_fee: number;
  total: number;
  points_earned: number;
  points_redeemed: number;
  loyalty_discount: number;
  /** Order-level discount on the subtotal; 0/null when none. */
  discount_amount?: number;
  discount_type?: "percent" | "fixed" | null;
  discount_value?: number | null;
  discount_reason?: string | null;
  /** Customer promo code behind the discount (snapshot), if any. */
  promo_code?: string | null;
  status: OrderStatus;
  source?: "customer" | "staff" | "whatsapp_chat";
  whatsapp_message: string;
  consent_order_processing: boolean;
  consent_marketing: boolean;
  consent_timestamp: string;
  created_at: string;
  updated_at: string;
};

export type DeliveryRider = {
  id: string;
  restaurant_id: string;
  name: string;
  phone: string;
  is_active: boolean;
  created_at: string;
};

export type OrderRiderAssignment = {
  id: string;
  restaurant_id: string;
  order_id: string;
  rider_id: string;
  delivery_status: "sending" | "accepted" | "skipped" | "failed";
  delivery_reason: string | null;
  transport_message_id: string | null;
  created_at: string;
  picked_up_at?: string | null;
  outcome?: "delivered" | "failed" | null;
  failure_reason?: string | null;
  collected_method?: "Cash on Delivery" | "Card on Delivery" | null;
  method_changed?: boolean;
};

export type ShiftStatus = "open" | "closed";

export type ShiftFulfilmentSummary = Partial<
  Record<FulfilmentType, { orders: number; sales: number }>
>;

export type ShiftSummary = {
  completed_order_count: number;
  completed_sales: number;
  completed_cash_order_total: number;
  card_on_delivery_total: number;
  upi_total: number;
  cash_paid_out_total: number;
  other_income_total: number;
  cash_other_income_total: number;
  card_other_income_total: number;
  upi_other_income_total: number;
  bank_other_income_total: number;
  other_income_breakdown: Partial<Record<OtherIncomeCategory, number>>;
  cancelled_order_count: number;
  fulfilment_breakdown: ShiftFulfilmentSummary;
  expected_cash_amount: number;
};

export type RestaurantShift = {
  id: string;
  restaurant_id: string;
  shift_name: string;
  status: ShiftStatus;
  opening_cash_amount: number;
  cash_counted_amount: number | null;
  completed_order_count: number;
  completed_sales: number;
  completed_cash_order_total: number;
  card_on_delivery_total: number;
  upi_total: number;
  cash_paid_out_total: number;
  business_day_id: string | null;
  other_income_total: number;
  cash_other_income_total: number;
  card_other_income_total: number;
  upi_other_income_total: number;
  bank_other_income_total: number;
  other_income_breakdown: Partial<Record<OtherIncomeCategory, number>>;
  cancelled_order_count: number;
  fulfilment_breakdown: ShiftFulfilmentSummary;
  expected_cash_amount: number | null;
  difference_amount: number | null;
  card_terminal_total: number | null;
  card_difference_amount: number | null;
  upi_reported_total: number | null;
  upi_difference_amount: number | null;
  marketplace_sales: ShiftMarketplaceSale[];
  marketplace_sales_total: number;
  combined_operational_sales: number;
  close_report_snapshot: ShiftCloseReportSnapshot | null;
  close_report_generated_at: string | null;
  close_report_version: number;
  opened_by_user_id: string;
  closed_by_user_id: string | null;
  /** Blind count: counted cash locked before close; the close must use it. */
  declared_cash_counted_amount?: number | null;
  cash_count_declared_at?: string | null;
  cash_count_declared_by_user_id?: string | null;
  opened_at: string;
  closed_at: string | null;
  opening_note: string | null;
  closing_note: string | null;
  created_at: string;
  updated_at: string;
};

export type ShiftMarketplaceStatus = "entered" | "zero" | "unavailable";

export type ShiftMarketplaceSale = {
  channel: ShiftMarketplaceChannel;
  status: ShiftMarketplaceStatus;
  order_count: number | null;
  gross_sales: number | null;
  note: string | null;
};

export type ShiftCloseReportSnapshot = {
  schema_version: number;
  report_version: number;
  restaurant_id: string;
  restaurant_name: string;
  country_code: CountryCode;
  currency_code: "AED" | "INR";
  time_zone: "Asia/Dubai" | "Asia/Kolkata";
  shift_id: string;
  shift_name: string;
  opened_at: string;
  closed_at: string;
  opened_by_user_id: string;
  closed_by_user_id: string;
  opening_note: string | null;
  closing_note: string | null;
  opening_cash_amount: number;
  expected_cash_amount: number;
  cash_counted_amount: number;
  cash_difference_amount: number;
  expected_card_amount: number;
  card_terminal_total: number;
  card_difference_amount: number;
  expected_upi_amount: number;
  upi_reported_total: number | null;
  upi_difference_amount: number | null;
  completed_order_count: number;
  completed_sales: number;
  completed_cash_order_total: number;
  cash_paid_out_total: number;
  cancelled_order_count: number;
  fulfilment_breakdown: ShiftFulfilmentSummary;
  marketplace_sales: ShiftMarketplaceSale[];
  marketplace_sales_total: number;
  combined_operational_sales: number;
  other_income_total: number;
  cash_other_income_total: number;
  card_other_income_total: number;
  upi_other_income_total: number;
  bank_other_income_total: number;
  other_income_breakdown: Partial<Record<OtherIncomeCategory, number>>;
  /** Credit repayments: other income for drawer reconciliation, but the sale was already counted. */
  credit_repayment_total: number;
  combined_operational_receipts: number;
  report_generated_at: string;
  correction_reason: string | null;
  /**
   * Entries as they were when this version was written (voided ones included).
   * Null for versions written before itemized snapshots existed.
   */
  paid_outs: ShiftReportPaidOut[] | null;
  /** Suppliers paid with the business card: not from the till, not in any total. */
  card_paid_outs: ShiftReportPaidOut[] | null;
  other_income_entries: ShiftReportOtherIncomeEntry[] | null;
  /** Orders completed on customer credit in this shift; null on older versions. */
  credit_sales: ShiftReportCreditSale[] | null;
  /** Opening cash against the previous count; null on older versions. */
  opening_check: ShiftReportOpeningCheck | null;
};

export type ShiftReportOpeningCheck = {
  /** Null for a restaurant's first shift. */
  previous_cash_counted_amount: number | null;
  opening_cash_amount: number;
  difference: number | null;
  reason: string | null;
};

export type ShiftReportCreditSale = {
  order_id: string;
  /** Names are never stored in reports; look them up per tenant when shown. */
  customer_id: string | null;
  amount: number;
  due_date: string | null;
  completed_at: string;
};

export type ShiftReportPaidOut = {
  id: string;
  amount: number;
  reason: string;
  recorded_at: string;
  voided_at: string | null;
  void_reason: string | null;
};

export type ShiftReportOtherIncomeEntry = {
  id: string;
  category: string;
  payment_method: string;
  amount: number;
  description: string;
  reference: string | null;
  /** Set for customer credit repayments. */
  customer_id: string | null;
  recorded_at: string;
  voided_at: string | null;
  void_reason: string | null;
};

export type ShiftCloseReport = {
  id: string;
  restaurant_id: string;
  shift_id: string;
  version: number;
  snapshot: ShiftCloseReportSnapshot;
  correction_reason: string | null;
  created_by_user_id: string;
  created_at: string;
};

export type ShiftCashPaidOut = {
  id: string;
  restaurant_id: string;
  shift_id: string;
  amount: number;
  reason: string;
  recorded_by_user_id: string;
  recorded_at: string;
  voided_at?: string | null;
  voided_by_user_id?: string | null;
  void_reason?: string | null;
  vendor_id?: string | null;
  vendor_note?: string | null;
};

/** Same shape as a cash paid-out; paid with the business card, not the till. */
export type ShiftCardPaidOut = ShiftCashPaidOut;

export type OtherIncomeCategory =
  | "used_oil_sale"
  | "scrap_sale"
  | "supplier_rebate"
  | "rental_income"
  | "customer_credit_repayment"
  | "other"
  /** Money taken without an order; shown as sales, not other income. */
  | "unbilled_sale";

export type OtherIncomePaymentMethod =
  | "cash"
  | "card"
  | "upi"
  | "bank_transfer"
  | "other";

export type ShiftOtherIncomeEntry = {
  id: string;
  restaurant_id: string;
  shift_id: string;
  category: OtherIncomeCategory;
  amount: number;
  payment_method: OtherIncomePaymentMethod;
  description: string;
  reference: string | null;
  recorded_by_user_id: string;
  recorded_at: string;
  voided_at: string | null;
  voided_by_user_id: string | null;
  void_reason: string | null;
};

export type BusinessDayStatus = "open" | "closed";

export type BusinessDayShiftSnapshot = {
  id: string;
  name: string;
  opened_at: string;
  closed_at: string;
  completed_orders: number;
  sales: number;
  marketplace_sales: number;
  other_income: number;
  cash_paid_outs: number;
  opening_cash: number;
  expected_cash: number;
  cash_counted: number;
  cash_difference: number;
  report_version: number;
};

export type BusinessDayCloseReportSnapshot = RestaurantLocalization & {
  schema_version: number;
  report_version: number;
  business_day_id: string;
  business_date: string;
  restaurant_id: string;
  restaurant_name: string;
  opened_at: string;
  closed_at: string;
  report_generated_at: string;
  shift_count: number;
  completed_order_count: number;
  cancelled_order_count: number;
  whatsorder_sales: number;
  marketplace_sales: number;
  combined_operational_sales: number;
  other_income_total: number;
  cash_other_income_total: number;
  card_other_income_total: number;
  upi_other_income_total: number;
  bank_other_income_total: number;
  credit_repayment_total: number;
  total_operational_receipts: number;
  cash_order_sales: number;
  card_order_sales: number;
  upi_order_sales: number;
  cash_paid_out_total: number;
  net_cash_movement: number;
  cash_difference_total: number;
  card_difference_total: number;
  upi_difference_total: number;
  final_cash_counted: number;
  shifts: BusinessDayShiftSnapshot[];
  other_income_breakdown: Partial<Record<OtherIncomeCategory, number>>;
  /** Recorded when the day closed; null for days closed before credit reporting. */
  credit: BusinessDayCreditSummary | null;
};

export type BusinessDayCreditSummary = {
  sold_order_count: number;
  sold_total: number;
  collected_total: number;
  collected_by_method: Partial<Record<OtherIncomePaymentMethod, number>>;
  /** All customers, at the moment the day closed. */
  outstanding_at_close: number;
  overdue_at_close: number;
};

export type BusinessDay = {
  id: string;
  restaurant_id: string;
  business_date: string;
  status: BusinessDayStatus;
  opened_by_user_id: string;
  closed_by_user_id: string | null;
  opened_at: string;
  closed_at: string | null;
  close_report_snapshot: BusinessDayCloseReportSnapshot | null;
  close_report_generated_at: string | null;
  close_report_version: number;
  created_at: string;
  updated_at: string;
};

export type Customer = {
  id: string;
  restaurant_id: string;
  name: string;
  phone: string;
  delivery_area: string;
  delivery_address: string;
  default_latitude: number | null;
  default_longitude: number | null;
  default_google_maps_url: string | null;
  default_address_text: string | null;
  default_landmark: string | null;
  total_orders: number;
  total_spend: number;
  last_order_at: string | null;
  marketing_opt_in: boolean;
  consent_order_processing: boolean;
  consent_marketing: boolean;
  consent_timestamp: string | null;
  marketing_consent_updated_at?: string | null;
  marketing_consent_source?: string | null;
  marketing_consent_withdrawn_at?: string | null;
  loyalty_points_balance: number;
  lifetime_points_earned: number;
  created_at: string;
  updated_at: string;
};

export type CustomerCreditAccount = {
  id: string;
  restaurant_id: string;
  customer_id: string;
  is_enabled: boolean;
  credit_limit: number;
  terms_days: number;
  reminders_enabled: boolean;
  created_at: string;
  updated_at: string;
};

export type CustomerCreditEntryType =
  | "charge"
  | "payment"
  | "adjustment"
  | "write_off"
  | "reversal";

export type CustomerCreditPaymentMethod = OtherIncomePaymentMethod;

export type CustomerCreditEntry = {
  id: string;
  restaurant_id: string;
  account_id: string;
  order_id: string | null;
  entry_type: CustomerCreditEntryType;
  amount: number;
  due_date: string | null;
  payment_method: CustomerCreditPaymentMethod | null;
  note: string | null;
  actor_user_id: string | null;
  created_at: string;
};

export type CustomerCreditReminder = {
  id: string;
  restaurant_id: string;
  account_id: string;
  reminder_on: string;
  reminder_kind:
    | "due_tomorrow"
    | "due_today"
    | "overdue_3"
    | "overdue_7"
    | "overdue_weekly"
    | "manual";
  is_manual: boolean;
  balance_snapshot: number;
  overdue_snapshot: number;
  delivery_status: "sending" | "accepted" | "skipped" | "failed";
  delivery_reason: string | null;
  transport_message_id: string | null;
  sent_by_user_id: string | null;
  created_at: string;
};

export type CustomerCreditSummary = {
  account: CustomerCreditAccount;
  balance: number;
  overdue: number;
  available: number;
  oldestOutstandingDueDate: string | null;
  entries: CustomerCreditEntry[];
  lastReminder: CustomerCreditReminder | null;
};

export type CustomerCreditPortfolio = {
  enabled_customers: number;
  outstanding: number;
  overdue: number;
};

export type StaffCreditCustomerOption = {
  id: string;
  name: string;
  phone: string;
  balance: number;
  overdue: number;
  available: number;
  credit_limit: number;
  terms_days: number;
};

export type LoyaltyTransaction = {
  id: string;
  restaurant_id: string;
  customer_id: string;
  order_id: string | null;
  type: "earned" | "redeemed" | "adjusted" | "expired";
  points: number;
  description: string | null;
  created_at: string;
};

export type FeedbackModerationStatus = "pending" | "approved" | "hidden";

export type CustomerFeedback = {
  id: string;
  restaurant_id: string;
  order_id: string;
  rating: number;
  tags: string[];
  comment: string | null;
  customer_display_name: string;
  is_verified_order: boolean;
  moderation_status: FeedbackModerationStatus;
  restaurant_response: string | null;
  submitted_at: string;
  published_at: string | null;
};

export type PublicCustomerFeedback = Pick<
  CustomerFeedback,
  "id" | "rating" | "comment" | "customer_display_name"
>;

export type PublicFeedbackSummary = {
  averageRating: number | null;
  reviewCount: number;
  reviews: PublicCustomerFeedback[];
};

export type RestaurantUser = {
  id: string;
  restaurant_id: string;
  user_id: string | null;
  email: string;
  role: UserRole | "owner" | "manager";
  invited_at?: string | null;
  accepted_at?: string | null;
  created_at: string;
};

export type Profile = {
  id: string;
  email: string;
  full_name: string | null;
  role: UserRole;
  created_at: string;
  updated_at: string;
};

export type OnboardingTask = {
  id: string;
  restaurant_id: string;
  task_key: string;
  task_label: string;
  is_completed: boolean;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
};

export type OnboardingProgress = {
  tasks: OnboardingTask[];
  completed: number;
  total: number;
  activatedAt: string | null;
  activationOrderId: string | null;
};

export type SuperAdminRestaurant = Restaurant & {
  orders_count: number;
  customers_count: number;
  onboarding_completed: number;
  onboarding_total: number;
  last_order_at: string | null;
};

export type MenuWithCategories = {
  categories: MenuCategory[];
  items: MenuItem[];
};

export type Analytics = {
  todaysOrders: number;
  todaysRevenue: number;
  newOrders: number;
  completedOrders: number;
  repeatCustomers: number;
  averageOrderValue: number;
  topSellingItem: string;
};

export type DashboardTrendRange = "7d" | "30d" | "mtd";

export type DashboardTrendDay = {
  date: string;
  orders: number;
  sales: number;
};

export type DashboardTrend = {
  days: DashboardTrendDay[];
  monthOrders: number;
  monthSales: number;
  inProgressOrders: number;
  topItem: string | null;
  topItemQuantity: number;
};
