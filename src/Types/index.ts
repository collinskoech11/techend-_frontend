export interface CompanyData {
  name: string;
  description: string;
  logo_image: File | null;
  website: string;
  contact_email: string;
  contact_phone: string;
  id_number: string;
  id_front_image: File | null;
  id_back_image: File | null;
  business_registration_number: string;
  business_permit_image: File | null;
  tax_pin_number: string;
  tax_certificate_image: File | null;
  utility_bill_image: File | null;
  lease_agreement_image: File | null;
  postal_address: string;
  physical_address: string;
  country: string;
  city: string;
  state: string;
  postal_code: string;
  primary_color: string;
  secondary_color: string;
  accent_color: string;
  acceptTerms: boolean;
}

export interface YourChildProps {
  token: string | undefined;
  nextStep: () => void;
  prevStep: () => void;
  steps: string[];
  activeStep: number;
  companyData: CompanyData;
  setCompanyData: React.Dispatch<React.SetStateAction<CompanyData>>;
  companyExists?: boolean | undefined;
  refetchCompany: () => void;
  triggerRerender: () => void;
};

export interface Paginated<T> {
  count: number;
  next: string | null;
  previous: string | null;
  results: T[];
}

export interface ProductImageItem {
  id: number;
  image_url: string;
  alt_text?: string;
}

export interface ProductVideoItem {
  id: number;
  video_url: string;
  title?: string;
}

export interface Product {
  rating: number;
  reviews_count: number;
  slug: any;
  title: string;
  id: number;
  name: string;
  description: string;
  price: number;
  image: string;
  main_image: string;
  extra_images?: ProductImageItem[];
  images?: string[];
  extra_videos?: ProductVideoItem[];
  video_url?: string;
  category: string;
  company: string;
  company_slug?: string;
  sluggified_name: string;
  on_sale: boolean;
  discounted_price: number;
  is_customizable?: boolean;
  customization_price?: number | string;
  customization_description?: string | null;
  stock: number;
  quantity?: number;
  // Add other product properties here
}

export interface CartItem {
  id: number;
  product: Product;
  quantity: number;
  is_customized?: boolean;
  customization_price?: number | string;
  effective_customization_price?: number;
  customization_notes?: string | null;
  unit_price?: number;
  line_total?: number;
}

export interface Cart {
  id: number;
  created_at: string;
  items: CartItem[];
}

export interface ManualPaymentOption {
  type: "mpesa_till" | "mpesa_paybill" | "mpesa_send_money" | "pochi_la_biashara";
  label: string;
  till_number?: string;
  paybill_number?: string;
  account_number?: string | null;
  phone_number?: string;
}

export interface Company {
  id: number;
  name: string;
  sluggified_name: string;
  description: string;
  logo_image: string;
  kyc_approved: boolean;
  city?: string;
  country?: string;
  physical_address?: string;
  contact_email?: string;
  contact_phone?: string;
  payment_method?: string;
  mpesa_till_number?: string;
  mpesa_paybill_number?: string;
  mpesa_account_number?: string;
  mpesa_phone_number?: string;
  has_mpesa_credentials?: boolean;
  has_manual_payment_options?: boolean;
  manual_payment_options?: ManualPaymentOption[];
}

export interface CompanyCardProps {
  company: Company;
}
export interface PickupLocation {
  id: number;
  name: string;
  address: string;
  city: string;
  state: string;
  postal_code: string;
  country: string;
  delivery_fee: number;
  company: number;
  gmaps_link?: string; // Add this field
}

export interface DeliveryLocation {
  id: number;
  route: string;
  location_name: string;
  delivery_fee: number;
}

export interface CheckoutResponse {
  id: number;
  user: number;
  cart: Cart;
  firstName: string;
  lastName: string;
  phoneNumber: string;
  address: string;
  city: string;
  state: string;
  postal_code: string;
  country: string;
  payment_method: string;
  payment_status: string;
  shipping_status: string;
  total_amount: string;
  company: number;
  pickup_location: PickupLocation | null;
  delivery_location: DeliveryLocation | null;
  delivery_fee: string;
  created_at: string;
}

export type CheckoutFormData = {
  firstName: string;
  lastName: string;
  phoneNumber: string;
  address: string;
  city: string;
  state: string;
  postal_code: string;
  country: string;
  payment_method: string;
  pickup_location?: number | null;
  delivery_location?: number | null;
  send_email_updates?: boolean;
  payment_marked_by_customer?: boolean;
  customer_payment_reference?: string;
};

export interface GuestOrderResponse {
  order_id: string;
  user_email: string;
  generated_password: string;
  email?: string;
  password?: string;
  receipt_token?: string;
  payment_status?: string;
  payment_marked_by_customer?: boolean;
}

export interface GuestPlaceOrderArgs extends CheckoutFormData {
  sessionId: string;
  email: string;
  company_name: string;
}

export interface LipaNaMpesaResponse {
  message: string;
  // Add any other fields if the backend returns them, e.g., transaction_id
}

export interface SubscriptionPlan {
  id: number;
  name: string;
  price: string;
  duration_days: number;
}

export interface UserSubscription {
  id: number;
  plan: SubscriptionPlan;
  user: number;
  start_date: string;
  end_date: string | null;
  is_active: boolean;
  payment_status: "pending" | "paid" | "failed";
  mpesa_checkout_request_id: string | null;
  mpesa_receipt_code: string | null;
  created_at: string;
  updated_at: string;
}

export interface CreateSubscriptionRequest {
  plan_id: number;
  plan: {
    name: string;
    price: string;
    duration_days: number;
  };
}

export interface InitiateMpesaStkPushSubscriptionRequest {
  phone_number: string;
  user_subscription_id: number;
  duration_months: number;
}

export interface InitiateMpesaStkPushSubscriptionResponse {
  detail: string;
  checkout_request_id: string;
}
