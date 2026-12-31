import { createApi, fetchBaseQuery, BaseQueryFn, FetchArgs, FetchBaseQueryError } from "@reduxjs/toolkit/query/react";
import dotenv from "dotenv";
import Cookies from "js-cookie";
import { Paginated, Product, Company, CheckoutResponse, CheckoutFormData, PickupLocation, DeliveryLocation, Cart, GuestOrderResponse, GuestPlaceOrderArgs, LipaNaMpesaResponse, UserSubscription, InitiateMpesaStkPushSubscriptionResponse } from "@/Types";
import { getResolvedBackendUrl, probeAndResolveBackendUrl } from "@/utils/backendConfig";
import {
  getShopAccessToken,
  getShopRefreshToken,
  isJwtExpiredOrExpiringSoon,
  refreshShopAuthTokens,
} from "@/utils/authTokens";


dotenv.config();

export const getBaseUrl = () => getResolvedBackendUrl();

// Pre-warm dynamic backend detection in development
if (typeof window !== "undefined") {
  probeAndResolveBackendUrl().catch(() => {});
}

const dynamicBaseQuery: BaseQueryFn<
  string | FetchArgs,
  unknown,
  FetchBaseQueryError
> = async (args, api, extraOptions) => {
  const currentBaseUrl = getBaseUrl();
  const rawBaseQuery = fetchBaseQuery({ baseUrl: currentBaseUrl });
  let result = await rawBaseQuery(args, api, extraOptions);

  // Auto-probe candidate ports if connection refused on local dev
  if (result.error && (result.error.status === "FETCH_ERROR" || result.error.status === 0)) {
    if (typeof window !== "undefined" && (window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1")) {
      const discoveredUrl = await probeAndResolveBackendUrl();
      if (discoveredUrl && discoveredUrl !== currentBaseUrl) {
        const retryBaseQuery = fetchBaseQuery({ baseUrl: discoveredUrl });
        result = await retryBaseQuery(args, api, extraOptions);
      }
    }
  }

  return result;
};

const AUTH_SKIP_REFRESH_PATHS = [
  "users/api/token/refresh/",
  "users/login/",
  "users/register/",
  "auth/send-reset-otp/",
  "auth/verify-reset-otp/",
];

function isAuthSkipPath(url: string): boolean {
  const normalized = url.replace(/^\/+/, "");
  return AUTH_SKIP_REFRESH_PATHS.some((p) => normalized.startsWith(p));
}

function hasAuthorizationHeader(args: string | FetchArgs): boolean {
  if (typeof args === "string" || !args.headers) return false;
  if (args.headers instanceof Headers) {
    return args.headers.has("Authorization") || args.headers.has("authorization");
  }
  if (Array.isArray(args.headers)) {
    return args.headers.some(([k]) => k.toLowerCase() === "authorization");
  }
  return Object.keys(args.headers).some((k) => k.toLowerCase() === "authorization");
}

function cloneArgsWithToken(args: string | FetchArgs, accessToken: string): string | FetchArgs {
  if (typeof args === "string") {
    return {
      url: args,
      headers: { Authorization: `Bearer ${accessToken}` },
    };
  }
  const existingHeaders =
    args.headers instanceof Headers
      ? Object.fromEntries(args.headers.entries())
      : Array.isArray(args.headers)
      ? Object.fromEntries(args.headers)
      : { ...(args.headers as Record<string, string> | undefined) };

  delete existingHeaders["authorization"];
  existingHeaders["Authorization"] = `Bearer ${accessToken}`;

  return {
    ...args,
    headers: existingHeaders,
  };
}

const baseQueryWithReauth: BaseQueryFn<
  string | FetchArgs,
  unknown,
  FetchBaseQueryError
> = async (args, api, extraOptions) => {
  const reqUrl = typeof args === "string" ? args : args.url || "";
  const skipAuthRefresh = isAuthSkipPath(reqUrl);
  let requestArgs: string | FetchArgs = args;

  if (!skipAuthRefresh && hasAuthorizationHeader(args)) {
    const currentAccess = getShopAccessToken();
    const refreshToken = getShopRefreshToken();

    if ((!currentAccess || isJwtExpiredOrExpiringSoon(currentAccess, 300)) && refreshToken) {
      const proactive = await refreshShopAuthTokens();
      if (proactive.status === "ok") {
        requestArgs = cloneArgsWithToken(args, proactive.access);
      }
    } else if (currentAccess) {
      requestArgs = cloneArgsWithToken(args, currentAccess);
    }
  }

  let result = await dynamicBaseQuery(requestArgs, api, extraOptions);

  if (result.error && !skipAuthRefresh) {
    const errorStatus = result.error.status;
    const errorData = result.error.data as any;
    const isTokenExpired =
      errorStatus === 401 ||
      errorData?.code === "token_not_valid" ||
      (errorData?.detail &&
        typeof errorData.detail === "string" &&
        (errorData.detail.includes("token_not_valid") ||
          errorData.detail.toLowerCase().includes("token is invalid or expired")));

    if (isTokenExpired && getShopRefreshToken()) {
      const refreshRes = await refreshShopAuthTokens();
      if (refreshRes.status === "ok") {
        result = await dynamicBaseQuery(
          cloneArgsWithToken(requestArgs, refreshRes.access),
          api,
          extraOptions
        );
      }
    }
  }

  return result;
};

export const AuthApi = createApi({
  reducerPath: "AuthApi",
  baseQuery: baseQueryWithReauth,

  endpoints: (builder) => ({
    getUser: builder.query({
      query: (token) => ({
        url: `users/get_user_details/?token=${token}`,
        method: "GET",
        headers: {
          Authorization: `Bearer ${token}`,
        },
      }),
    }),
    userRegistration: builder.mutation({
      query: data => ({
        url: 'users/register/',
        method: 'POST',
        body: data.body
      })
    }),
    userLogin: builder.mutation({
      query: data => ({
        url: 'users/login/',
        method: 'POST',
        body: data.body
      })
    }),
    getCompanyBySlug: builder.query({
      query: (slug) => ({
        url: `companies/slug/${slug}/`,
        method: "GET",
      }),
    }),
    getCompanyCategories: builder.query<Array<{ id: number; name: string }>, string>({
      query: (companySlugOrId) => ({
        url: `companies/${companySlugOrId}/categories/`,
        method: "GET",
      }),
    }),
    getProducts: builder.query<Paginated<Product>, { company?: string; category?: string; page?: number; page_size?: number; search?: string; on_sale?: boolean; }>({
      query: ({ company, category, page, page_size, search, on_sale }) => {
        const params = new URLSearchParams();
        if (company) {
          params.append('company', company);
        }
        if (category) {
          params.append('category', category);
        }
        if (page) {
          params.append('page', page.toString());
        }
        if (page_size) {
          params.append('page_size', page_size.toString());
        }
        if (search) {
          params.append('search', search);
        }
        if (on_sale) {
          params.append('on_sale', 'true');
        }
        const queryString = params.toString();
        return {
          url: `/products/all/${queryString ? `?${queryString}` : ''}`,
          method: "GET"
        };
      },
    }),
    getProduct: builder.query({
      query: (slug) => ({
        url: `products/singleproduct/${slug}/`,
        method: "GET"
      }),
    }),
    addToCart: builder.mutation({
      query: (data) => {
        const shopname = data?.shopname || Cookies.get("shopname") || "techend";
        const token = data?.token || Cookies.get("access");
        const body: Record<string, any> = {
          quantity: data.quantity || 1,
        };
        if (data.is_customized !== undefined) {
          body.is_customized = Boolean(data.is_customized);
        }
        if (data.customization_notes !== undefined) {
          body.customization_notes = data.customization_notes;
        }

        return {
          url: `cart/add/${data.product}/${shopname}/`,
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
          },
          body,
        };
      },
    }),
    updateCartItemCustomization: builder.mutation<
      Cart,
      {
        productId: number | string;
        companyName: string;
        is_customized: boolean;
        customization_notes?: string;
        token?: string;
        sessionId?: string | null;
      }
    >({
      query: ({ productId, companyName, is_customized, customization_notes, token, sessionId }) => {
        const headers: Record<string, string> = {};
        if (token) {
          headers.Authorization = `Bearer ${token}`;
        }
        const body: Record<string, any> = { is_customized };
        if (customization_notes !== undefined) {
          body.customization_notes = customization_notes;
        }
        if (sessionId) {
          body.session_id = sessionId;
        }
        return {
          url: `cart/item/customize/${productId}/${companyName}/`,
          method: "POST",
          headers,
          body,
        };
      },
    }),
    addProductQtyToCart: builder.mutation({
      query: data => ({
        url: `cart/item/update/${data.product}/${data.product_action_symbol}/${data.shopname}/`,
        method: "POST",
        headers: {
          Authorization: `Bearer ${data.token}`,
        },
      }),
    }),
    removeProductFromCart: builder.mutation({
      query: data => ({
        url: `cart/item/delete/${data.product}/${data.shopname}/`,
        method: "DELETE",
        headers: {
          Authorization: `Bearer ${data.token}`,
        },
      }),
    }),
    getCart: builder.query({
      query: ({ token, company_name }) => ({
        url: `cart/${company_name}/`,
        method: "GET",
        headers: {
          Authorization: `Bearer ${token}`,
        },
      }),
    }),
    addToCartGuest: builder.mutation<
      Cart,
      {
        productId: string;
        quantity: number;
        sessionId: string;
        companyName: string;
        is_customized?: boolean;
        customization_notes?: string;
      }
    >({
      query: ({ productId, quantity, sessionId, companyName, is_customized, customization_notes }) => {
        const body: Record<string, any> = {
          quantity,
          session_id: sessionId,
          company_slug: companyName,
        };
        if (is_customized !== undefined) {
          body.is_customized = Boolean(is_customized);
        }
        if (customization_notes !== undefined) {
          body.customization_notes = customization_notes;
        }
        return {
          url: `cart/add/${productId}/${companyName}/`,
          method: "POST",
          body,
        };
      },
    }),
    getCartGuest: builder.query<Cart, {session_id:string, company_name:string}>({
      query: ({session_id, company_name}) => `/cart/session/${session_id}/${company_name}/`,
    }),
    placeOrderGuest: builder.mutation<GuestOrderResponse, GuestPlaceOrderArgs>({
      query: ({ sessionId, email, company_name, ...rest }) => ({
        url: `/cart/guest-checkout/${company_name}/`,
        method: "POST",
        body: { session_id: sessionId, email, ...rest },
      }),
    }),
    checkoutCart: builder.mutation<CheckoutResponse, { body: CheckoutFormData; token: string; company_name: string }>({
      query: data => ({
        url: `cart/checkout/${data.company_name}/`,
        method: "POST",
        headers: {
          Authorization: `Bearer ${data.token}`,
        },
        body: {
          firstName: data.body.firstName,
          lastName: data.body.lastName,
          phoneNumber: data.body.phoneNumber,
          postal_code: data.body.postal_code,
          address: data.body.address,
          city: data.body.city,
          state: data.body.state,
          country: data.body.country,
          payment_method: data.body.payment_method,
          pickup_location: data.body.pickup_location,
          delivery_location: data.body.delivery_location,
          send_email_updates: data.body.send_email_updates,
          payment_marked_by_customer: Boolean(data.body.payment_marked_by_customer),
          ...(data.body.customer_payment_reference
            ? { customer_payment_reference: data.body.customer_payment_reference }
            : {}),
        }
      }),
    }),
    lipaNaMpesa: builder.mutation<LipaNaMpesaResponse, { order_id: string; token: string; session_id?: string }>({
      query: ({ order_id, token, session_id }) => ({
        url: `cart/lipa-na-mpesa/${order_id}/`,
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
        },
        body: session_id ? { session_id } : undefined,
      }),
    }),
    getOrderById: builder.query({
      query: ({ order_id, token }) => ({
        url: `cart/orders/${order_id}/`,
        method: "GET",
        headers: {
          Authorization: `Bearer ${token}`,
        },
      }),
    }),
    trackOrder: builder.query<
      any,
      { order_id: string | number; token?: string; receipt_token?: string; email?: string }
    >({
      query: ({ order_id, token, receipt_token, email }) => {
        const headers: Record<string, string> = {};
        if (token) {
          headers.Authorization = `Bearer ${token}`;
        }
        const params = new URLSearchParams();
        if (receipt_token) params.append("token", receipt_token);
        if (email) params.append("email", email);
        const qs = params.toString();
        return {
          url: `cart/orders/${order_id}/track/${qs ? `?${qs}` : ""}`,
          method: "GET",
          headers,
        };
      },
    }),
    getCheckoutHistory: builder.query({
      query: data => ({
        url: `cart/orders/past/`,
        method: "GET",
        headers: {
          Authorization: `Bearer ${data.token}`,
        },
      }),
    }),
    rateProduct: builder.mutation<any, { product_id: number; rating: number; token: string }>({
      query: ({ product_id, rating, token }) => ({
        url: `products/rate/${product_id}/`,
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
        },
        body: { rating },
      }),
    }),
    getPickupLocations: builder.query<PickupLocation[], { company_slug: string; token?: string }>({
      query: ({ company_slug, token }) => ({
        url: `companies/${company_slug}/pickup-locations/`,
        method: "GET",
        headers: token ? {
          Authorization: `Bearer ${token}`,
        } : undefined,
      }),
    }),
    getDeliveryLocations: builder.query<DeliveryLocation[], { company_slug: string; token?: string }>({
      query: ({ company_slug, token }) => ({
        url: `companies/${company_slug}/delivery-locations/`,
        method: "GET",
        headers: token ? {
          Authorization: `Bearer ${token}`,
        } : undefined,
      }),
    }),
    getPlatformStats: builder.query<{ total_merchants: number; total_volume: number; uptime: string }, void>({
      query: () => "companies/platform-stats/",
    }),
    getCompany: builder.query({
      query: (token) => ({
        url: `companies/my/status/`,
        method: "GET",
        headers: {
          Authorization: `Bearer ${token}`,
        },
      }),
    }),
    createCompany: builder.mutation({
      query: (data) => ({
        url: `companies/my/create/`,
        method: "POST",
        headers: {
          Authorization: `Bearer ${data.token}`,
        },
        body: data.body,
      }),
    }),
    updateCompany: builder.mutation({
      query: (data) => ({
        url: `companies/my/onboard/`,
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${data.token}`,
        },
        body: data.body,
      }),
    }),
    getCompanies: builder.query<Paginated<Company>, { page?: number; page_size?: number }>({
      query: ({ page = 1, page_size = 10 }) => ({
        url: `companies/all/?page=${page}&page_size=${page_size}`,
        method: "GET"
      }),
    }),
    requestPasswordReset: builder.mutation({
      query: data => ({
        url: `auth/send-reset-otp/`,
        method: "POST",
        body:  data.body
      }),
    }),
    confirmPasswordReset: builder.mutation({
      query: data => ({
        url: `auth/verify-reset-otp/`,
        method: "POST",
        body: data.body
      }),
    }),
    createPickupLocation: builder.mutation<PickupLocation, { company_slug: string; token: string; body: Partial<PickupLocation> }>({ // New mutation
      query: ({ company_slug, token, body }) => ({
        url: `companies/${company_slug}/pickup-locations/`,
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
        },
        body,
      }),
    }),
    createContactMessage: builder.mutation({
      query: (data) => ({
        url: `api/contact/`,
        method: "POST",
        body: data.body,
      }),
    }),
    updatePaymentStatus: builder.mutation({
      query: ({ token, pk }) => ({
        url: `cart/update-payment-status/${pk}/`,
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${token}`,
        },
        body: {
          payment_status: "Paid",
        },
      }),
    }),
    markOrderPaymentMade: builder.mutation<
      {
        detail: string;
        order_id: number;
        payment_status: string;
        payment_marked_by_customer: boolean;
        payment_marked_at?: string;
        customer_payment_reference?: string | null;
        alert_sent?: boolean;
      },
      {
        order_id: string | number;
        token?: string;
        payment_method?: string;
        payment_reference?: string;
        receipt_token?: string;
        email?: string;
      }
    >({
      query: ({ order_id, token, payment_method, payment_reference, receipt_token, email }) => ({
        url: `cart/orders/${order_id}/mark-payment-made/`,
        method: "POST",
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        body: {
          ...(payment_method ? { payment_method } : {}),
          ...(payment_reference ? { payment_reference } : {}),
          ...(receipt_token ? { receipt_token } : {}),
          ...(email ? { email } : {}),
        },
      }),
    }),
    createSubscription: builder.mutation<UserSubscription, { plan_id: number; token: string; plan: { name: string; price: string; duration_days: number } }>({
      query: ({ plan_id, token, plan }) => ({
        url: `subscriptions/my-subscriptions/`,
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
        },
        body: { plan_id, plan },
      }),
    }),
    initiateMpesaStkPushSubscription: builder.mutation<InitiateMpesaStkPushSubscriptionResponse, { phone_number: string; user_subscription_id: number; duration_months: number; token: string }>({
      query: ({ phone_number, user_subscription_id, duration_months, token }) => ({
        url: `subscriptions/lipa-na-mpesa/`,
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
        },
        body: { phone_number, user_subscription_id, duration_months },
      }),
    }),
    getActiveSubscription: builder.query<UserSubscription, { token: string }>({
      query: ({ token }) => ({
        url: `subscriptions/my-subscriptions/active/`,
        method: "GET",
        headers: {
          Authorization: `Bearer ${token}`,
        },
      }),
    }),
    checkReturnClientDiscount: builder.mutation<
      any,
      { company_slug: string; email?: string; phone?: string; subtotal?: number; token?: string }
    >({
      query: ({ company_slug, email, phone, subtotal, token }) => ({
        url: `companies/${company_slug}/return-client-discount/check/`,
        method: "POST",
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        body: { email, phone, subtotal },
      }),
    }),
  })
});
export const {
  useGetUserQuery,
  useUserRegistrationMutation,
  useUserLoginMutation,
  useGetCompanyBySlugQuery,
  useGetCompanyCategoriesQuery,
  useGetProductsQuery,
  useGetProductQuery,
  useAddToCartMutation,
  useAddProductQtyToCartMutation,
  useRemoveProductFromCartMutation,
  useGetCartQuery,
  useCheckoutCartMutation,
  useLipaNaMpesaMutation, // Added
  useGetOrderByIdQuery, // Added
  useTrackOrderQuery,
  useLazyTrackOrderQuery,
  useGetCheckoutHistoryQuery,
  useGetCompanyQuery,
  useCreateCompanyMutation,
  useUpdateCompanyMutation,
  useGetCompaniesQuery,
  useRequestPasswordResetMutation,
  useConfirmPasswordResetMutation,
  useGetPickupLocationsQuery,
  useGetDeliveryLocationsQuery,
  useCreatePickupLocationMutation,
  useCreateContactMessageMutation,
  useUpdatePaymentStatusMutation,
  useMarkOrderPaymentMadeMutation,
  useCreateSubscriptionMutation,
  useInitiateMpesaStkPushSubscriptionMutation,
  useAddToCartGuestMutation,
  useGetCartGuestQuery,
  usePlaceOrderGuestMutation,
  useGetActiveSubscriptionQuery, // New hook
  useRateProductMutation,
  useGetPlatformStatsQuery,
  useCheckReturnClientDiscountMutation,
  useUpdateCartItemCustomizationMutation,
}: any = AuthApi;

export const getProducts = async (args: { company?: string; category?: string; page?: number; page_size?: number; search?: string; on_sale?: boolean; }) => {
  const params = new URLSearchParams();
  if (args.company) {
    params.append('company', args.company);
  }
  if (args.category) {
    params.append('category', args.category);
  }
  if (args.page) {
    params.append('page', args.page.toString());
  }
  if (args.page_size) {
    params.append('page_size', args.page_size.toString());
  }
  if (args.search) {
    params.append('search', args.search);
  }
  if (args.on_sale) {
    params.append('on_sale', 'true');
  }
  const queryString = params.toString();
  const response = await fetch(`${getBaseUrl()}products/all/${queryString ? `?${queryString}` : ''}`);
  if (!response.ok) {
    throw new Error('Failed to fetch products');
  }
  return response.json();
};

export const getCompanyBySlug = async (slug: string) => {
  const response = await fetch(`${getBaseUrl()}companies/slug/${slug}/`);
  if (!response.ok) {
    throw new Error('Failed to fetch company by slug');
  }
  return response.json();
};

export const getCompanies = async (args: { page?: number; page_size?: number } = {}) => {
  const params = new URLSearchParams();
  if (args.page) {
    params.append('page', args.page.toString());
  }
  if (args.page_size) {
    params.append('page_size', args.page_size.toString());
  }
  const queryString = params.toString();
  const response = await fetch(`${getBaseUrl()}companies/all/${queryString ? `?${queryString}` : ''}`);
  if (!response.ok) {
    throw new Error('Failed to fetch companies');
  }
  return response.json();
};