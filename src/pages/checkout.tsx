"use client";

import React, { useEffect, useState, useRef, useMemo } from "react";
import { useRouter } from "next/router";
import {
  useCheckoutCartMutation,
  useGetCartQuery,
  useGetCompanyBySlugQuery,
  usePlaceOrderGuestMutation,
  useLipaNaMpesaMutation,
  useGetOrderByIdQuery,
  useGetPickupLocationsQuery,
  useGetDeliveryLocationsQuery,
  useCheckReturnClientDiscountMutation,
  useMarkOrderPaymentMadeMutation,
} from "@/Api/services";
import { GuestOrderResponse, ManualPaymentOption } from "@/Types";
import {
  ManualPaymentDetailsCard,
  getCompanyManualPaymentOptions,
  getPaymentMethodDisplayLabel,
  isManualPaymentMethod,
} from "@/Components/ManualPaymentCard";
import Cookies from "js-cookie";
import toast from "react-hot-toast";
import { useForm, Controller } from "react-hook-form";
import { z } from "zod";
import { useCart } from "@/contexts/CartContext";
import { downloadOrderReceiptPdf } from "@/utils/receiptPdf";
import {
  saveLocalOrder,
  updateLocalOrder,
  getLocalOrders,
  LocalSavedOrder,
  LocalOrderItem,
} from "@/utils/localOrders";
import {
  OrderProgressDetails,
  RecentLocalOrdersBanner,
} from "@/Components/LocalOrderProgressModal";
import {
  Breadcrumbs,
  Link,
  Typography,
  TextField,
  Button,
  RadioGroup,
  Radio,
  FormControl,
  Paper,
  Box,
  useTheme,
  Dialog,
  DialogTitle,
  DialogContent,
  IconButton,
  Stepper,
  Step,
  StepLabel,
  CircularProgress,
  Container,
  Stack,
  alpha,
  styled,
  Chip,
  Divider,
  Autocomplete,
  FormControlLabel,
  Checkbox,
  Alert,
} from "@mui/material";
import CloseIcon from '@mui/icons-material/Close';
import LocationOnIcon from '@mui/icons-material/LocationOn';
import LockOutlinedIcon from '@mui/icons-material/LockOutlined';
import PhoneIphoneIcon from '@mui/icons-material/PhoneIphone';
import AccountBalanceWalletIcon from '@mui/icons-material/AccountBalanceWallet';
import AccountBalanceIcon from '@mui/icons-material/AccountBalance';
import PaymentsIcon from '@mui/icons-material/Payments';
import NotificationsActiveIcon from '@mui/icons-material/NotificationsActive';
import MyLocationIcon from '@mui/icons-material/MyLocation';
import MapIcon from '@mui/icons-material/Map';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import LocalShippingIcon from '@mui/icons-material/LocalShipping';
import StorefrontIcon from '@mui/icons-material/Storefront';

// ForwardRef Grid wrapper honoring MUI v5 size prop
const Grid = React.forwardRef<HTMLDivElement, any>(function Grid(props, ref) {
  const { size, children, ...rest } = props;
  if (size && typeof size === "object") {
    return <Box ref={ref} sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", md: "1fr 380px" }, gap: 4 }} {...rest}>{children}</Box>;
  }
  return <Box ref={ref} {...rest}>{children}</Box>;
});

const CheckoutStepCard = styled(Paper)(({ theme }) => ({
  borderRadius: "24px",
  backgroundColor: "#ffffff",
  border: `1px solid ${alpha(theme.palette.divider, 0.1)}`,
  boxShadow: "0 10px 30px rgba(0,0,0,0.04)",
  padding: theme.spacing(4),
  [theme.breakpoints.down("sm")]: {
    padding: theme.spacing(2.5),
  },
}));

const SummarySideCard = styled(Paper)(({ theme }) => ({
  borderRadius: "24px",
  backgroundColor: "#ffffff",
  border: `1px solid ${alpha(theme.palette.divider, 0.1)}`,
  boxShadow: "0 12px 32px rgba(0,0,0,0.05)",
  padding: theme.spacing(3.5),
  position: "sticky",
  top: 90,
}));

const formatPhoneNumber = (phoneNumber?: string | null): string => {
  if (!phoneNumber) return "";
  const digitsOnly = phoneNumber.replace(/\D/g, '');
  if (!digitsOnly) return "";
  if (digitsOnly.startsWith("254")) {
    return digitsOnly;
  }
  if (digitsOnly.startsWith("0")) {
    return "254" + digitsOnly.substring(1);
  }
  return "254" + digitsOnly;
};

const extractErrorMessage = (error: any): string => {
  if (!error) return "An unexpected error occurred.";
  if (typeof error === "string") return error;
  if (error.status === "FETCH_ERROR") {
    return "Network error — please check your internet connection and try again.";
  }
  if (error.data) {
    if (typeof error.data === "string") {
      const trimmed = error.data.trim();
      if (trimmed.startsWith("<!") || trimmed.startsWith("<html")) {
        return "Server encountered an error while placing your order. Please try again in a moment.";
      }
      return trimmed || "An unexpected error occurred.";
    }
    if (Array.isArray(error.data) && error.data.length > 0) {
      return String(error.data[0]);
    }
    if (error.data.error) return typeof error.data.error === "string" ? error.data.error : JSON.stringify(error.data.error);
    if (error.data.detail) return typeof error.data.detail === "string" ? error.data.detail : JSON.stringify(error.data.detail);
    if (Array.isArray(error.data.non_field_errors) && error.data.non_field_errors.length > 0) return String(error.data.non_field_errors[0]);
    const firstKey = Object.keys(error.data)[0];
    if (firstKey) {
      const val = error.data[firstKey];
      if (Array.isArray(val) && val.length > 0) return `${firstKey}: ${val[0]}`;
      if (typeof val === "string") return `${firstKey}: ${val}`;
    }
  }
  return error.message || "An unexpected error occurred.";
};

const buildLocalSavedOrderSnapshot = ({
  orderId,
  shopSlug,
  shopName,
  formData,
  cartData,
  response,
  itemsSubtotal,
  deliveryFee,
  discountAmount,
  discountLabel,
}: {
  orderId: string | number;
  shopSlug: string;
  shopName: string;
  formData: any;
  cartData: any;
  response: any;
  itemsSubtotal: number;
  deliveryFee: number;
  discountAmount: number;
  discountLabel?: string;
}): LocalSavedOrder => {
  const items: LocalOrderItem[] = (cartData?.items || []).map((item: any) => {
    const basePrice = item.product?.on_sale
      ? parseFloat(item.product.discounted_price)
      : parseFloat(item.product?.price || 0);
    const customFee = item.is_customized
      ? parseFloat(
          item.effective_customization_price ??
            item.customization_price ??
            item.product?.customization_price ??
            0
        )
      : 0;
    const unitPrice = basePrice + customFee;
    const quantity = parseInt(item.quantity, 10) || 1;
    return {
      id: item.id ?? item.product?.id ?? Math.random(),
      productId: item.product?.id,
      title: item.product?.title || "Item",
      image: item.product?.main_image || item.product?.image || "",
      quantity,
      unitPrice,
      lineTotal: unitPrice * quantity,
      isCustomized: Boolean(item.is_customized),
      customizationFee: customFee,
      customizationNotes: item.customization_notes || "",
    };
  });

  const computedTotal = Math.max(0, itemsSubtotal - discountAmount) + deliveryFee;
  const totalAmount =
    response?.total_amount !== undefined && !isNaN(Number(response.total_amount))
      ? Number(response.total_amount)
      : computedTotal;
  const paymentStatus =
    response?.payment_status ||
    (formData?.payment_marked_by_customer ? "Awaiting Confirmation" : "Pending");
  const isPaid = paymentStatus === "Paid";

  return {
    orderId: String(orderId),
    shopSlug,
    shopName: shopName || shopSlug,
    createdAt: new Date().toISOString(),
    customerName: `${formData?.firstName || ""} ${formData?.lastName || ""}`.trim() || "Customer",
    customerEmail: response?.user_email || response?.email || formData?.email || "",
    customerPhone: formData?.phoneNumber || "",
    fulfillmentType: formData?.fulfillmentType === "pickup" ? "pickup" : "delivery",
    pickupLocationName: formData?.pickupLocationName || undefined,
    deliveryLocationName: formData?.deliveryLocationName || undefined,
    address: formData?.address || "",
    city: formData?.city || "",
    pinnedLocation: formData?.pinnedLocation || "",
    paymentMethod: formData?.payment_method || "",
    paymentStatus,
    shippingStatus: "Pending",
    paymentMarkedByCustomer: Boolean(
      response?.payment_marked_by_customer || formData?.payment_marked_by_customer
    ),
    customerPaymentReference: (formData?.customer_payment_reference || "").trim() || undefined,
    itemsSubtotal,
    discountAmount,
    discountLabel: discountLabel || undefined,
    deliveryFee,
    totalAmount,
    paidAmount: isPaid ? totalAmount : 0,
    balance: isPaid ? 0 : totalAmount,
    receiptToken: response?.receipt_token || formData?.receiptToken || undefined,
    items,
  };
};

// --- Map Pinning Widget --- //
const MapPinWidget = ({ value, onChange }: { value: string; onChange: (val: string) => void }) => {
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [pinning, setPinning] = useState(false);

  useEffect(() => {
    if (value) {
      const match = value.match(/Lat:\s*([-\d.]+),\s*Lng:\s*([-\d.]+)/);
      if (match) {
        setCoords({ lat: parseFloat(match[1]), lng: parseFloat(match[2]) });
      }
    }
  }, [value]);

  const handleMapClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    
    // Simulate Kenya/Nairobi coordinates based on click
    const lat = -1.2921 - ((y - rect.height / 2) * 0.0002);
    const lng = 36.8219 + ((x - rect.width / 2) * 0.0002);
    
    setCoords({ lat, lng });
    onChange(`Lat: ${lat.toFixed(6)}, Lng: ${lng.toFixed(6)}`);
  };

  const handleGetLocation = () => {
    if (navigator.geolocation) {
      setPinning(true);
      navigator.geolocation.getCurrentPosition(
        (position) => {
          const lat = position.coords.latitude;
          const lng = position.coords.longitude;
          setCoords({ lat, lng });
          onChange(`Lat: ${lat.toFixed(6)}, Lng: ${lng.toFixed(6)}`);
          setPinning(false);
          toast.success("Location pinned from GPS!");
        },
        () => {
          setPinning(false);
          toast.error("Could not obtain location. Pin manually on the map.");
        }
      );
    } else {
      toast.error("GPS location is not supported by your browser.");
    }
  };

  return (
    <Box sx={{ mt: 1 }}>
      <Typography variant="body2" sx={{ fontWeight: 600, mb: 1, color: "text.secondary" }}>
        Pin Location on Map
      </Typography>
      
      <Box 
        onClick={handleMapClick}
        sx={{
          height: 180,
          borderRadius: "16px",
          position: "relative",
          cursor: "crosshair",
          overflow: "hidden",
          border: "2px solid rgba(0,0,0,0.06)",
          backgroundImage: "linear-gradient(rgba(135, 206, 235, 0.3) 1px, transparent 1px), linear-gradient(90deg, rgba(135, 206, 235, 0.3) 1px, transparent 1px)",
          backgroundSize: "20px 20px",
          backgroundColor: "#f4fbf4",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          transition: "border-color 0.2s",
          "&:hover": {
            borderColor: "primary.main"
          }
        }}
      >
        <Box sx={{ position: "absolute", width: "100%", height: "100%", opacity: 0.6, pointerEvents: "none" }}>
          <Box sx={{ position: "absolute", top: "25%", left: "15%", width: "25%", height: "35%", borderRadius: "50%", backgroundColor: "#e2f0d9" }} />
          <Box sx={{ position: "absolute", top: "60%", left: "65%", width: "20%", height: "25%", borderRadius: "40%", backgroundColor: "#e2f0d9" }} />
          <Box sx={{ position: "absolute", top: "45%", left: 0, width: "100%", height: "6px", backgroundColor: "#b4c6e7", transform: "skewY(-8deg)" }} />
        </Box>

        {coords ? (
          <Box 
            sx={{
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              position: "absolute",
              transform: "translateY(-16px)",
              pointerEvents: "none"
            }}
          >
            <LocationOnIcon color="primary" sx={{ fontSize: 36, filter: "drop-shadow(0px 3px 6px rgba(0,0,0,0.2))" }} />
            <Box sx={{ backgroundColor: "rgba(24, 24, 27, 0.9)", color: "#fff", px: 1, py: 0.5, borderRadius: "6px", fontSize: "9px", mt: 0.5, whiteSpace: "nowrap" }}>
              Pinned: {coords.lat.toFixed(4)}, {coords.lng.toFixed(4)}
            </Box>
          </Box>
        ) : (
          <Stack spacing={1} alignItems="center" sx={{ zIndex: 1, px: 2, textAlign: "center" }}>
            <MapIcon sx={{ color: "text.secondary", fontSize: 28 }} />
            <Typography variant="caption" sx={{ color: "text.secondary" }}>
              Click anywhere on map grid to drop a pin marker
            </Typography>
          </Stack>
        )}
      </Box>

      <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", mt: 1.5 }}>
        <Button 
          variant="outlined" 
          size="small" 
          startIcon={pinning ? <CircularProgress size={14} /> : <MyLocationIcon />}
          onClick={handleGetLocation}
          sx={{ borderRadius: "20px", textTransform: "none", fontWeight: 700 }}
        >
          Use Current GPS
        </Button>
        {coords && (
          <Typography variant="caption" sx={{ color: "text.secondary", fontWeight: 600 }}>
            Coordinates: {coords.lat.toFixed(6)}, {coords.lng.toFixed(6)}
          </Typography>
        )}
      </Box>
    </Box>
  );
};

interface CheckoutPaymentOption {
  value: string;
  label: string;
  desc: string;
  icon: any;
  isManual: boolean;
  manualOption?: ManualPaymentOption;
}

const buildShopPaymentOptions = (companyData: any): CheckoutPaymentOption[] => {
  const options: CheckoutPaymentOption[] = [];
  const hasMpesaStk = Boolean(companyData?.has_mpesa_credentials);
  const manualOptions = getCompanyManualPaymentOptions(companyData);

  if (hasMpesaStk) {
    options.push({
      value: "mpesa",
      label: "M-Pesa STK Push",
      desc: "Pay instantly via your Safaricom SIM card push notifications",
      icon: PhoneIphoneIcon,
      isManual: false,
    });
  }

  manualOptions.forEach((opt) => {
    if (opt.type === "mpesa_till") {
      options.push({
        value: "mpesa_till",
        label: opt.label || "M-Pesa Buy Goods (Till)",
        desc: `Pay directly to Till Number ${opt.till_number} via Lipa na M-Pesa`,
        icon: StorefrontIcon,
        isManual: true,
        manualOption: opt,
      });
    } else if (opt.type === "mpesa_paybill") {
      options.push({
        value: "mpesa_paybill",
        label: opt.label || "M-Pesa Paybill",
        desc: `Paybill ${opt.paybill_number}${opt.account_number ? ` • Account: ${opt.account_number}` : ""} — Pay via M-Pesa Paybill`,
        icon: AccountBalanceIcon,
        isManual: true,
        manualOption: opt,
      });
    } else if (opt.type === "pochi_la_biashara") {
      options.push({
        value: "pochi_la_biashara",
        label: opt.label || "Pochi la Biashara",
        desc: `Send directly to Pochi number ${opt.phone_number}`,
        icon: AccountBalanceWalletIcon,
        isManual: true,
        manualOption: opt,
      });
    } else {
      options.push({
        value: "mpesa_send_money",
        label: opt.label || "M-Pesa Send Money",
        desc: `Send directly to M-Pesa phone number ${opt.phone_number}`,
        icon: PhoneIphoneIcon,
        isManual: true,
        manualOption: opt,
      });
    }
  });

  if (options.length === 0) {
    options.push({
      value: "pay_on_delivery",
      label: "Arrange Payment with Shop",
      desc: "This shop has not configured online or manual M-Pesa payment details yet. You can place your order and settle payment directly with the shop.",
      icon: PaymentsIcon,
      isManual: false,
    });
  }

  return options;
};

// --- Order Successful Component --- //
const OrderSuccessScreen = ({ 
  orderId, 
  guestEmail, 
  guestPassword, 
  receiptToken,
  cartData, 
  formData, 
  shopname, 
  paymentStatus,
  companyData,
}: { 
  orderId: string; 
  guestEmail?: string; 
  guestPassword?: string; 
  receiptToken?: string;
  cartData: any; 
  formData: any; 
  shopname: string; 
  paymentStatus?: string;
  companyData?: any;
}) => {
  const router = useRouter();
  const theme = useTheme();
  const [isDownloadingReceipt, setIsDownloadingReceipt] = useState(false);
  const [markOrderPaymentMade, { isLoading: isMarkingPayment }] = useMarkOrderPaymentMadeMutation();

  const initialMarked = Boolean(
    formData?.payment_marked_by_customer ||
    paymentStatus === "Awaiting Confirmation"
  );
  const [hasMarkedPayment, setHasMarkedPayment] = useState<boolean>(initialMarked);
  const [localPaymentStatus, setLocalPaymentStatus] = useState<string>(
    paymentStatus || (initialMarked ? "Awaiting Confirmation" : "Pending")
  );
  const [paymentReferenceInput, setPaymentReferenceInput] = useState<string>(
    formData?.customer_payment_reference || ""
  );

  useEffect(() => {
    if (paymentStatus) {
      setLocalPaymentStatus(paymentStatus);
      if (paymentStatus === "Awaiting Confirmation") {
        setHasMarkedPayment(true);
      }
    }
  }, [paymentStatus]);

  const itemsSubtotal = useMemo(() => {
    if (!cartData) return 0;
    let subtotal = 0;
    if (cartData.items && Array.isArray(cartData.items)) {
      cartData.items.forEach((item: any) => {
        const basePrice = item.product.on_sale ? parseFloat(item.product.discounted_price) : parseFloat(item.product.price);
        const customFee = item.is_customized
          ? parseFloat(item.effective_customization_price ?? item.customization_price ?? item.product?.customization_price ?? 0)
          : 0;
        subtotal += (basePrice + customFee) * parseInt(item.quantity);
      });
      return subtotal;
    }
    if (typeof cartData.total === "number") return cartData.total;
    const parsed = parseFloat(cartData.total);
    return isNaN(parsed) ? 0 : parsed;
  }, [cartData]);

  const deliveryFee = formData?.deliveryFee || 0;
  const discountAmount = Number(formData?.discountAmount || 0);
  const discountLabel = formData?.discountLabel || "Return Client Discount";
  const orderTotal = Math.max(0, itemsSubtotal - discountAmount) + deliveryFee;

  const isPaid = localPaymentStatus === "Paid";
  const amountPaid = isPaid ? orderTotal : 0;
  const balance = orderTotal - amountPaid;

  const manualOptions = useMemo(() => getCompanyManualPaymentOptions(companyData), [companyData]);
  const activeManualOption = useMemo(() => {
    if (!manualOptions.length) return null;
    return manualOptions.find((o) => o.type === formData?.payment_method) || manualOptions[0];
  }, [manualOptions, formData?.payment_method]);

  const showManualPaymentAction = !isPaid && Boolean(activeManualOption || isManualPaymentMethod(formData?.payment_method));

  const handleMarkPaymentMade = async () => {
    try {
      const res = await markOrderPaymentMade({
        order_id: orderId,
        token: Cookies.get("access") || undefined,
        receipt_token: receiptToken || formData?.receiptToken || undefined,
        email: guestEmail || formData?.email || undefined,
        payment_method: formData?.payment_method || activeManualOption?.type,
        payment_reference: paymentReferenceInput.trim() || undefined,
      }).unwrap();
      setHasMarkedPayment(true);
      setLocalPaymentStatus(res?.payment_status || "Awaiting Confirmation");
      updateLocalOrder(orderId, {
        paymentStatus: res?.payment_status || "Awaiting Confirmation",
        paymentMarkedByCustomer: true,
        customerPaymentReference: paymentReferenceInput.trim() || undefined,
      });
      toast.success(res?.detail || "Shop owner/manager has been alerted to verify your payment!");
    } catch (err: any) {
      toast.error(extractErrorMessage(err));
    }
  };

  const downloadReceipt = async () => {
    if (isDownloadingReceipt) return;
    setIsDownloadingReceipt(true);
    try {
      const fulfillmentType: "pickup" | "delivery" =
        formData?.fulfillmentType === "pickup" ? "pickup" : "delivery";
      const fulfillmentDetail =
        fulfillmentType === "pickup"
          ? `Pickup Store: ${formData?.pickupLocationName || "Shop Location"}`
          : `Delivery Area: ${formData?.deliveryLocationName || "Standard Delivery"}`;

      const parsedItems = (cartData?.items || []).map((item: any) => {
        const basePrice = item.product.on_sale
          ? parseFloat(item.product.discounted_price)
          : parseFloat(item.product.price);
        const customFee = item.is_customized
          ? parseFloat(
              item.effective_customization_price ??
                item.customization_price ??
                item.product?.customization_price ??
                0
            )
          : 0;
        const unitPrice = basePrice + customFee;
        const quantity = parseInt(item.quantity, 10) || 1;
        const customizationNote = item.is_customized
          ? `Customized (+Kes ${customFee.toLocaleString()}/unit)${
              item.customization_notes ? ` - ${item.customization_notes}` : ""
            }`
          : undefined;
        return {
          title: item.product.title || "Item",
          quantity,
          unitPrice,
          lineTotal: unitPrice * quantity,
          customizationNote,
        };
      });

      const resolvedAddress = [formData?.address, formData?.city].filter(Boolean).join(", ");
      const resolvedEmail = guestEmail || formData?.email || "";

      await downloadOrderReceiptPdf({
        orderId,
        authToken: Cookies.get("access") || null,
        receiptToken: receiptToken || formData?.receiptToken || null,
        guestEmail: resolvedEmail || null,
        fallbackData: {
          orderId,
          shopName: shopname,
          customerName: `${formData?.firstName || ""} ${formData?.lastName || ""}`.trim() || "Valued Customer",
          customerPhone: formData?.phoneNumber || "",
          customerEmail: resolvedEmail,
          paymentMethod: getPaymentMethodDisplayLabel(formData?.payment_method || ""),
          paymentStatus: localPaymentStatus || (isPaid ? "Paid" : "Pending"),
          fulfillmentType,
          fulfillmentDetail,
          address: resolvedAddress,
          pinnedLocation: formData?.pinnedLocation || "",
          items: parsedItems,
          itemsSubtotal,
          discountAmount,
          discountLabel,
          deliveryFee,
          orderTotal,
          amountPaid,
          balance,
          isWhitelabeled: Boolean(companyData?.is_whitelabeled),
          primaryColor: companyData?.primary_color || null,
          accentColor: companyData?.secondary_color || companyData?.accent_color || null,
        },
      });
      toast.success("Receipt PDF downloaded!");
    } catch (err) {
      console.error("Failed to download receipt PDF:", err);
      toast.error("Could not download receipt PDF. Please try again.");
    } finally {
      setIsDownloadingReceipt(false);
    }
  };

  return (
    <Box sx={{ display: "flex", justifyContent: "center", width: "100%", py: 4 }}>
      <Paper sx={{ p: { xs: 3, md: 5 }, borderRadius: "28px", boxShadow: "0 15px 40px rgba(0,0,0,0.06)", border: "1px solid rgba(0,0,0,0.04)", width: "100%", maxWidth: "800px" }}>
        {/* Success Icon */}
        <Box sx={{ display: "flex", justifyContent: "center", mb: 3 }}>
          <Box sx={{
            width: 80,
            height: 80,
            borderRadius: "50%",
            backgroundColor: "rgba(16, 185, 129, 0.1)",
            color: "#10b981",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}>
            <CheckCircleIcon sx={{ fontSize: 50 }} />
          </Box>
        </Box>

        <Typography variant="h3" align="center" sx={{ fontWeight: 900, color: "#18181b", fontSize: { xs: "1.8rem", md: "2.4rem" }, mb: 1 }}>
          Order Placed Successfully!
        </Typography>
        <Typography variant="body1" align="center" sx={{ color: "#71717a", maxWidth: 520, mx: "auto", mb: 2.5 }}>
          {isPaid
            ? "Thank you for your purchase. Your payment is confirmed and your order is being processed."
            : hasMarkedPayment
            ? "We have notified the shop owner/manager to verify your payment. Once confirmed, your order will be marked as Paid."
            : "Thank you for your order. Please complete payment using the shop's payment details below and let the shop know once paid."}
        </Typography>

        <Box sx={{ display: "flex", justifyContent: "center", mb: 3 }}>
          <Chip
            label={
              isPaid
                ? "Payment Confirmed (Paid)"
                : hasMarkedPayment
                ? "Awaiting Shop Payment Confirmation"
                : "Payment Pending"
            }
            color={isPaid ? "success" : hasMarkedPayment ? "warning" : "default"}
            sx={{ fontWeight: 800, px: 1.5, py: 0.5, borderRadius: "999px" }}
          />
        </Box>

        {/* Manual Payment Instructions & Customer Confirmation Action */}
        {showManualPaymentAction && (
          <Box sx={{ mb: 4 }}>
            {hasMarkedPayment ? (
              <Alert
                severity="success"
                icon={<NotificationsActiveIcon />}
                sx={{ borderRadius: "16px", p: 2, border: "1px solid rgba(16,185,129,0.3)" }}
              >
                <Typography variant="subtitle2" sx={{ fontWeight: 800, mb: 0.5 }}>
                  Payment Notification Sent to Shop!
                </Typography>
                <Typography variant="body2">
                  The shop owner/manager has been alerted to check your payment for Order #{orderId}. Once verified, your order will be marked as <strong>Paid</strong> and your official receipt will be emailed to you.
                </Typography>
                {paymentReferenceInput.trim() && (
                  <Typography variant="caption" sx={{ display: "block", mt: 1, fontWeight: 700 }}>
                    Submitted M-Pesa Reference: {paymentReferenceInput.trim()}
                  </Typography>
                )}
              </Alert>
            ) : (
              <Paper
                variant="outlined"
                sx={{
                  p: 3,
                  borderRadius: "18px",
                  borderColor: alpha(theme.palette.primary.main, 0.35),
                  backgroundColor: "#fff",
                }}
              >
                <Stack spacing={2.5}>
                  {activeManualOption && (
                    <ManualPaymentDetailsCard
                      option={activeManualOption}
                      amount={orderTotal}
                      orderId={orderId}
                      shopName={companyData?.name || shopname}
                    />
                  )}
                  <Box>
                    <Typography variant="subtitle2" sx={{ fontWeight: 800, color: "#18181b", mb: 1 }}>
                      Done paying? Alert the shop to confirm your payment
                    </Typography>
                    <TextField
                      fullWidth
                      size="small"
                      label="M-Pesa Confirmation Code / Reference (Optional)"
                      placeholder="e.g. SHK4X9P2LM"
                      value={paymentReferenceInput}
                      onChange={(e) => setPaymentReferenceInput(e.target.value)}
                      helperText="Adding your M-Pesa code helps the shop owner verify your payment faster."
                      InputProps={{ sx: { borderRadius: "10px" } }}
                      sx={{ mb: 2 }}
                    />
                    <Button
                      variant="contained"
                      size="large"
                      fullWidth
                      disabled={isMarkingPayment}
                      startIcon={
                        isMarkingPayment ? (
                          <CircularProgress size={18} color="inherit" />
                        ) : (
                          <CheckCircleIcon />
                        )
                      }
                      onClick={handleMarkPaymentMade}
                      sx={{
                        borderRadius: "12px",
                        textTransform: "none",
                        fontWeight: 800,
                        py: 1.4,
                        backgroundColor: theme.palette.primary.main,
                        "&:hover": { backgroundColor: theme.palette.primary.dark },
                      }}
                    >
                      {isMarkingPayment
                        ? "Alerting Shop Owner..."
                        : "I Have Made the Payment"}
                    </Button>
                  </Box>
                </Stack>
              </Paper>
            )}
          </Box>
        )}

        {/* Guest credentials card */}
        {guestEmail && guestPassword && (
          <Paper variant="outlined" sx={{ p: 3, mb: 4, borderRadius: "16px", borderColor: "rgba(16, 185, 129, 0.3)", backgroundColor: "#f8fdf8" }}>
            <Typography variant="subtitle2" sx={{ fontWeight: 800, color: "#2e7d32", mb: 1.5, textTransform: "uppercase", fontSize: "0.75rem", letterSpacing: "0.05em" }}>
              Account Created Successfully
            </Typography>
            <Typography variant="body2" sx={{ color: "#2e7d32", mb: 2 }}>
              A customer account has been set up for you. Use the credentials below to log in next time and track your order:
            </Typography>
            <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" }, gap: 2 }}>
              <Box>
                <Typography variant="caption" sx={{ color: "text.secondary", display: "block" }}>Username/Email</Typography>
                <Typography variant="body2" sx={{ fontWeight: 700 }}>{guestEmail}</Typography>
              </Box>
              <Box>
                <Typography variant="caption" sx={{ color: "text.secondary", display: "block" }}>Temporary Password</Typography>
                <Typography variant="body2" sx={{ fontWeight: 700, fontFamily: "monospace", letterSpacing: "0.05em" }}>{guestPassword}</Typography>
              </Box>
            </Box>
          </Paper>
        )}

        {/* Order Details Summary */}
        <Paper variant="outlined" sx={{ p: 3, mb: 4, borderRadius: "16px", borderColor: "rgba(0,0,0,0.06)", backgroundColor: "#fafafa" }}>
          <Stack spacing={2.5} divider={<Divider />}>
            {/* Financial Details */}
            <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr 1fr", sm: discountAmount > 0 ? "repeat(5, 1fr)" : "repeat(4, 1fr)" }, gap: 2, textAlign: "center", py: 1 }}>
              <Box>
                <Typography variant="caption" sx={{ color: "text.secondary", display: "block" }}>Subtotal</Typography>
                <Typography variant="body1" sx={{ fontWeight: 700 }}>Kes {itemsSubtotal.toLocaleString()}</Typography>
              </Box>
              {discountAmount > 0 && (
                <Box>
                  <Typography variant="caption" sx={{ color: "#047857", fontWeight: 700, display: "block" }}>{discountLabel}</Typography>
                  <Typography variant="body1" sx={{ fontWeight: 800, color: "#047857" }}>- Kes {discountAmount.toLocaleString()}</Typography>
                </Box>
              )}
              <Box>
                <Typography variant="caption" sx={{ color: "text.secondary", display: "block" }}>Delivery Fee</Typography>
                <Typography variant="body1" sx={{ fontWeight: 700 }}>{deliveryFee > 0 ? `Kes ${deliveryFee.toLocaleString()}` : "FREE"}</Typography>
              </Box>
              <Box>
                <Typography variant="caption" sx={{ color: "text.secondary", display: "block" }}>Order Total</Typography>
                <Typography variant="body1" sx={{ fontWeight: 800 }}>Kes {orderTotal.toLocaleString()}</Typography>
              </Box>
              <Box>
                <Typography variant="caption" sx={{ color: "text.secondary", display: "block" }}>Amount Paid</Typography>
                <Typography variant="body1" sx={{ fontWeight: 800, color: "#10b981" }}>Kes {amountPaid.toLocaleString()}</Typography>
              </Box>
            </Box>

            {/* Reference info */}
            <Box>
              <Typography variant="caption" sx={{ color: "text.secondary", display: "block" }}>Order Reference</Typography>
              <Typography variant="body1" sx={{ fontWeight: 800 }}>#{orderId}</Typography>
            </Box>

            {/* Fulfillment / Delivery destination */}
            <Box>
              <Typography variant="subtitle2" sx={{ fontWeight: 800, color: "#71717a", mb: 0.5, textTransform: "uppercase", fontSize: "0.75rem" }}>
                Fulfillment Details
              </Typography>
              <Typography variant="body2" sx={{ fontWeight: 700 }}>
                {formData?.fulfillmentType === "pickup" ? "Store Pickup" : "Doorstep Delivery"}
              </Typography>
              {formData?.fulfillmentType === "pickup" ? (
                <Typography variant="body2" sx={{ color: "text.secondary" }}>
                  Store: {formData?.pickupLocationName || "Physical Shop Store"}
                </Typography>
              ) : (
                <>
                  {formData?.deliveryLocationName && (
                    <Typography variant="body2" sx={{ color: "text.secondary" }}>
                      Delivery Zone: {formData.deliveryLocationName}
                    </Typography>
                  )}
                  <Typography variant="body2" sx={{ color: "text.secondary" }}>
                    {formData?.address}, {formData?.city}
                  </Typography>
                </>
              )}
              {formData?.pinnedLocation && (
                <Typography variant="caption" sx={{ color: "text.secondary", mt: 0.5, display: "block" }}>
                  Coordinates: {formData.pinnedLocation}
                </Typography>
              )}
            </Box>

            {/* Items list */}
            <Box>
              <Typography variant="subtitle2" sx={{ fontWeight: 800, color: "#71717a", mb: 1.5, textTransform: "uppercase", fontSize: "0.75rem" }}>
                Purchased Items
              </Typography>
              <Stack spacing={1.5}>
                {cartData?.items?.map((item: any) => {
                  const basePrice = item.product.on_sale ? parseFloat(item.product.discounted_price) : parseFloat(item.product.price);
                  const customFee = item.is_customized
                    ? parseFloat(item.effective_customization_price ?? item.customization_price ?? item.product?.customization_price ?? 0)
                    : 0;
                  const price = basePrice + customFee;
                  return (
                    <Box key={item.id} sx={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                      <Box>
                        <Typography variant="body2" sx={{ fontWeight: 700 }}>{item.product.title}</Typography>
                        <Typography variant="caption" sx={{ color: "text.secondary", display: "block" }}>
                          Qty: {item.quantity}
                          {item.is_customized ? ` • Customized (+Kes ${customFee.toLocaleString()}/unit)` : ""}
                        </Typography>
                        {item.is_customized && item.customization_notes && (
                          <Typography variant="caption" sx={{ color: "text.secondary", fontStyle: "italic", display: "block" }}>
                            Note: {item.customization_notes}
                          </Typography>
                        )}
                      </Box>
                      <Typography variant="body2" sx={{ fontWeight: 700 }}>
                        Kes {(price * item.quantity).toLocaleString()}
                      </Typography>
                    </Box>
                  );
                })}
              </Stack>
            </Box>
          </Stack>
        </Paper>

        <Stack direction={{ xs: "column", sm: "row" }} spacing={2} justifyContent="center">
          <Button
            variant="contained"
            size="large"
            sx={{ borderRadius: "12px", textTransform: "none", fontWeight: 800, px: 4 }}
            onClick={() => router.push(`/shop/${shopname}`)}
          >
            Continue Shopping
          </Button>
          <Button
            variant="outlined"
            size="large"
            sx={{ borderRadius: "12px", textTransform: "none", fontWeight: 700, px: 4 }}
            onClick={downloadReceipt}
            disabled={isDownloadingReceipt}
            startIcon={isDownloadingReceipt ? <CircularProgress size={16} color="inherit" /> : undefined}
          >
            {isDownloadingReceipt ? "Preparing PDF..." : "Download Receipt"}
          </Button>
          <Button
            variant="outlined"
            size="large"
            sx={{ borderRadius: "12px", textTransform: "none", fontWeight: 700, px: 4 }}
            onClick={() => router.push("/orderhistory")}
          >
            Track Order Progress
          </Button>
        </Stack>
        <Typography variant="caption" align="center" sx={{ display: "block", color: "#71717a", mt: 2 }}>
          Your order details have been saved in this browser so you can return anytime to check order progress.
        </Typography>
      </Paper>
    </Box>
  );
};

// --- Safe Zod Resolver --- //
const safeZodResolver = <T extends z.ZodType<any, any>>(schema: T) => async (values: any) => {
  try {
    const result = await schema.safeParseAsync(values);
    if (result.success) {
      return { values: result.data, errors: {} };
    }
    const errors: Record<string, any> = {};
    for (const issue of (result.error.issues || [])) {
      const path = issue.path.join(".");
      if (!errors[path]) {
        errors[path] = {
          type: issue.code,
          message: issue.message,
        };
      }
    }
    return { values: {}, errors };
  } catch (err: any) {
    console.error("Resolver safeParseAsync error:", err);
    return { values: {}, errors: { _global: { type: "custom", message: err?.message || "Validation failed" } } };
  }
};

const step0AuthSchema = z.object({
  firstName: z.string().min(2, "First name is required"),
  lastName: z.string().min(2, "Last name is required"),
  phoneNumber: z.string().refine((val) => !val || val.trim().length === 0 || val.replace(/\D/g, '').length >= 7, {
    message: "Phone number must be at least 7 digits",
  }),
});

const step0GuestSchema = z.object({
  email: z.string().email("Please enter a valid email address"),
  firstName: z.string().min(2, "First name is required"),
  lastName: z.string().min(2, "Last name is required"),
  phoneNumber: z.string().refine((val) => !val || val.trim().length === 0 || val.replace(/\D/g, '').length >= 7, {
    message: "Phone number must be at least 7 digits",
  }),
});

// --- Authenticated Checkout Schema --- //
const checkoutSchema = z.object({
  firstName: z.string().min(2, "First name is required"),
  lastName: z.string().min(2, "Last name is required"),
  phoneNumber: z.string().refine((val) => !val || val.trim().length === 0 || val.replace(/\D/g, '').length >= 7, {
    message: "Phone number must be at least 7 digits",
  }),
  fulfillmentType: z.enum(["delivery", "pickup"]),
  delivery_location: z.number().nullable().optional(),
  pickup_location: z.number().nullable().optional(),
  address: z.string().optional(),
  city: z.string().optional(),
  payment_method: z.string().min(2, "Payment method is required"),
  pinnedLocation: z.string().optional(),
  send_email_updates: z.boolean().optional(),
  payment_marked_by_customer: z.boolean().optional(),
  customer_payment_reference: z.string().optional(),
}).superRefine((data, ctx) => {
  if (data.fulfillmentType === "delivery") {
    if (!data.address || typeof data.address !== "string" || data.address.trim().length < 3) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Delivery address must be at least 3 characters",
        path: ["address"],
      });
    }
    if (!data.city || typeof data.city !== "string" || data.city.trim().length < 2) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "City is required",
        path: ["city"],
      });
    }
  } else if (data.fulfillmentType === "pickup") {
    if (!data.pickup_location) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Please select a pickup store location",
        path: ["pickup_location"],
      });
    }
  }
});

type CheckoutFormData = z.infer<typeof checkoutSchema>;

const AuthenticatedCheckout = () => {
  const router = useRouter();
  const { refetch: refetchContextCart } = useCart();
  const [checkoutFx, { isLoading }] = useCheckoutCartMutation();
  const [lipaNaMpesaFx] = useLipaNaMpesaMutation();
  const [checkReturnDiscount] = useCheckReturnClientDiscountMutation();
  const [returnDiscount, setReturnDiscount] = useState<any | null>(null);
  const [shopname, setShopName] = useState(Cookies.get("shopname") || "techend");
  const [localOrders, setLocalOrders] = useState<LocalSavedOrder[]>([]);
  const theme = useTheme();
  
  const [activeStep, setActiveStep] = useState(0);
  const [isStepLoading, setIsStepLoading] = useState(false);
  const steps = ['Your Details', 'Fulfillment & Address', 'Payment Method', 'Review & Pay'];

  // M-Pesa states
  const [isMpesaPaymentInitiated, setIsMpesaPaymentInitiated] = useState(false);
  const [mpesaOrderId, setMpesaOrderId] = useState<string | null>(null);
  const [showMpesaModal, setShowMpesaModal] = useState(false);
  const pollCountRef = useRef(0);
  const pollIntervalRef = useRef<NodeJS.Timeout | null>(null);
  const [isProcessingMpesa, setIsProcessingMpesa] = useState(false);

  // Success screen states
  const [successOrder, setSuccessOrder] = useState<{ orderId: string; formData: any; cartData: any; paymentStatus?: string } | null>(null);
  const [lastSubmittedFormData, setLastSubmittedFormData] = useState<any>(null);
  const [lastCartData, setLastCartData] = useState<any>(null);

  useEffect(() => {
    const queryShop = typeof router.query.shop === "string" ? router.query.shop : (typeof router.query.shopname === "string" ? router.query.shopname : null);
    if (queryShop) {
      setShopName(queryShop);
      Cookies.set("shopname", queryShop, { expires: 7, sameSite: "Lax" });
      return;
    }
    const cookieShop = Cookies.get("shopname");
    if (cookieShop) {
      setShopName(cookieShop);
    }
  }, [router.query]);

  const handleNext = React.useCallback(() => setActiveStep((prev) => prev + 1), []);
  const handleBack = React.useCallback(() => setActiveStep((prev) => prev - 1), []);

  const { data: companyData, isLoading: companyDataLoading } = useGetCompanyBySlugQuery(shopname);

  const { data: pickupLocations, isLoading: pickupLocationsLoading } = useGetPickupLocationsQuery(
    { company_slug: shopname, token: Cookies.get("access") },
    { skip: !shopname }
  );

  const { data: deliveryLocations, isLoading: deliveryLocationsLoading } = useGetDeliveryLocationsQuery(
    { company_slug: shopname, token: Cookies.get("access") },
    { skip: !shopname }
  );

  const { register, handleSubmit, formState: { errors }, setValue, watch, control, setError, clearErrors } = useForm<CheckoutFormData>({
    resolver: safeZodResolver(checkoutSchema),
    defaultValues: {
      firstName: "",
      lastName: "",
      phoneNumber: "",
      payment_method: "mpesa",
      pinnedLocation: "",
      fulfillmentType: "delivery",
      delivery_location: null,
      pickup_location: null,
      send_email_updates: false,
      payment_marked_by_customer: false,
      customer_payment_reference: "",
    },
  });

  const hasMpesaStkCredentials = Boolean(companyData?.has_mpesa_credentials);
  const availablePaymentOptions = useMemo(
    () => buildShopPaymentOptions(companyData),
    [companyData]
  );

  const currentPaymentMethod = watch("payment_method");

  useEffect(() => {
    if (!companyData || availablePaymentOptions.length === 0) return;
    const isCurrentValid = availablePaymentOptions.some((opt) => opt.value === currentPaymentMethod);
    if (!isCurrentValid) {
      setValue("payment_method", availablePaymentOptions[0].value);
    }
  }, [companyData, availablePaymentOptions, currentPaymentMethod, setValue]);

  const selectedPaymentOption = useMemo(
    () => availablePaymentOptions.find((opt) => opt.value === currentPaymentMethod) || availablePaymentOptions[0],
    [availablePaymentOptions, currentPaymentMethod]
  );

  const { data: cart_data, isLoading: cartLoading } = useGetCartQuery({ token: Cookies.get("access"), company_name: shopname });

  useEffect(() => {
    const syncLocal = () => setLocalOrders(getLocalOrders(shopname));
    syncLocal();
    window.addEventListener("sj-local-orders-updated", syncLocal);
    return () => window.removeEventListener("sj-local-orders-updated", syncLocal);
  }, [shopname]);

  const { data: mpesaOrderDetails, refetch: refetchMpesaOrder } = useGetOrderByIdQuery(
    { order_id: mpesaOrderId!, token: Cookies.get("access") },
    { skip: !isMpesaPaymentInitiated || !mpesaOrderId }
  );

  useEffect(() => {
    if (mpesaOrderDetails?.payment_status === "Paid") {
      toast.success("M-Pesa Payment Confirmed!");
      setShowMpesaModal(false);
      setIsMpesaPaymentInitiated(false);
      if (pollIntervalRef.current) {
        clearInterval(pollIntervalRef.current);
        pollIntervalRef.current = null;
      }
      setSuccessOrder({
        orderId: mpesaOrderId!,
        formData: lastSubmittedFormData,
        cartData: lastCartData,
      });
      updateLocalOrder(mpesaOrderId!, {
        paymentStatus: "Paid",
        paidAmount: totalAmount,
        balance: 0,
      });
      setMpesaOrderId(null);
    }
  }, [mpesaOrderDetails, mpesaOrderId, lastSubmittedFormData, lastCartData]);

  useEffect(() => {
    if (isMpesaPaymentInitiated && mpesaOrderId) {
      if (pollIntervalRef.current) {
        clearInterval(pollIntervalRef.current);
      }
      pollCountRef.current = 0;
      pollIntervalRef.current = setInterval(() => {
        if (pollCountRef.current >= 5) {
          if (pollIntervalRef.current) {
            clearInterval(pollIntervalRef.current);
            pollIntervalRef.current = null;
          }
          toast.error("M-Pesa payment timed out. Please try again.");
          setShowMpesaModal(false);
          setIsMpesaPaymentInitiated(false);
          setMpesaOrderId(null);
          return;
        }
        refetchMpesaOrder();
        pollCountRef.current += 1;
      }, 3000);
    } else {
      if (pollIntervalRef.current) {
        clearInterval(pollIntervalRef.current);
        pollIntervalRef.current = null;
      }
    }
    return () => {
      if (pollIntervalRef.current) {
        clearInterval(pollIntervalRef.current);
      }
    };
  }, [isMpesaPaymentInitiated, mpesaOrderId, refetchMpesaOrder]);

  const selectedFulfillmentType = watch("fulfillmentType") || "delivery";
  const selectedDeliveryLocId = watch("delivery_location");
  const selectedPickupLocId = watch("pickup_location");

  const selectedDeliveryLocation = useMemo(() => {
    return deliveryLocations?.find((d) => d.id === selectedDeliveryLocId) || null;
  }, [deliveryLocations, selectedDeliveryLocId]);

  const selectedPickupLocation = useMemo(() => {
    return pickupLocations?.find((p) => p.id === selectedPickupLocId) || null;
  }, [pickupLocations, selectedPickupLocId]);

  const activeDeliveryFee = useMemo(() => {
    if (selectedFulfillmentType === "pickup") {
      return selectedPickupLocation?.delivery_fee ? parseFloat(selectedPickupLocation.delivery_fee.toString()) : 0;
    }
    if (selectedDeliveryLocation?.delivery_fee) {
      return parseFloat(selectedDeliveryLocation.delivery_fee.toString());
    }
    return 0;
  }, [selectedFulfillmentType, selectedPickupLocation, selectedDeliveryLocation]);

  const itemsSubtotal = useMemo(() => {
    if (!cart_data) return 0;
    let subtotal = 0;
    cart_data.items?.forEach((item: any) => {
      const basePrice = item.product.on_sale
        ? parseFloat(item.product.discounted_price)
        : parseFloat(item.product.price);
      const customFee = item.is_customized
        ? parseFloat(item.effective_customization_price ?? item.customization_price ?? item.product?.customization_price ?? 0)
        : 0;
      subtotal += (basePrice + customFee) * parseInt(item.quantity);
    });
    return subtotal;
  }, [cart_data]);

  const watchedPhone = watch("phoneNumber");

  useEffect(() => {
    if (!shopname || itemsSubtotal <= 0) {
      setReturnDiscount(null);
      return;
    }
    const timer = setTimeout(async () => {
      try {
        const authToken = Cookies.get("access");
        const res = await checkReturnDiscount({
          company_slug: shopname,
          phone: watchedPhone || undefined,
          subtotal: itemsSubtotal,
          token: authToken || undefined,
        }).unwrap();
        setReturnDiscount(res);
      } catch {
        setReturnDiscount(null);
      }
    }, 350);
    return () => clearTimeout(timer);
  }, [shopname, watchedPhone, itemsSubtotal, checkReturnDiscount]);

  const returnDiscountAmount = returnDiscount?.eligible ? Number(returnDiscount.discount_amount || 0) : 0;

  const totalAmount = useMemo(() => {
    return Math.max(0, itemsSubtotal - returnDiscountAmount) + activeDeliveryFee;
  }, [itemsSubtotal, returnDiscountAmount, activeDeliveryFee]);

  const onSubmit = async (formData: CheckoutFormData) => {
    try {
      const formattedPhoneNumber = formatPhoneNumber(formData.phoneNumber);
      const selectedPickupStore = pickupLocations?.find((p) => p.id === formData.pickup_location);
      const selectedDeliveryLoc = deliveryLocations?.find((d) => d.id === formData.delivery_location);

      const combinedAddress = formData.fulfillmentType === "pickup"
        ? (selectedPickupStore?.address || "Store Pickup")
        : (formData.address || "") + (formData.pinnedLocation ? ` [Map: ${formData.pinnedLocation}]` : "");

      const isManualSelected = isManualPaymentMethod(formData.payment_method);
      const orderPayload = {
        firstName: formData.firstName,
        lastName: formData.lastName,
        phoneNumber: formattedPhoneNumber,
        address: combinedAddress,
        city: formData.fulfillmentType === "pickup" ? (selectedPickupStore?.city || "Store Pickup") : (formData.city || "Nairobi"),
        state: "Kenya",
        country: "Kenya",
        postal_code: "00100",
        payment_method: formData.payment_method,
        pickup_location: formData.fulfillmentType === "pickup" ? (formData.pickup_location || null) : null,
        delivery_location: formData.fulfillmentType === "delivery" ? (formData.delivery_location || null) : null,
        send_email_updates: !!formData.send_email_updates,
        payment_marked_by_customer: isManualSelected ? Boolean(formData.payment_marked_by_customer) : false,
        customer_payment_reference: isManualSelected ? (formData.customer_payment_reference || "").trim() || undefined : undefined,
      };

      const enrichedFormData = {
        ...formData,
        deliveryFee: activeDeliveryFee,
        pickupLocationName: selectedPickupStore?.name,
        deliveryLocationName: selectedDeliveryLoc?.location_name,
      };

      const response = await checkoutFx({
        body: orderPayload,
        token: Cookies.get("access") || "",
        company_name: shopname,
      }).unwrap();

      const appliedDiscountAmount =
        response?.discount_amount !== undefined
          ? Number(response.discount_amount)
          : returnDiscountAmount;
      const appliedDiscountLabel =
        response?.discount_label || returnDiscount?.label || "Return Client Discount";
      const receiptFormData = {
        ...enrichedFormData,
        discountAmount: appliedDiscountAmount,
        discountLabel: appliedDiscountLabel,
        receiptToken: response?.receipt_token,
      };

      const savedSnapshot = buildLocalSavedOrderSnapshot({
        orderId: response.order_id,
        shopSlug: shopname,
        shopName: companyData?.name || shopname,
        formData: receiptFormData,
        cartData: cart_data,
        response,
        itemsSubtotal,
        deliveryFee: activeDeliveryFee,
        discountAmount: appliedDiscountAmount,
        discountLabel: appliedDiscountLabel,
      });
      saveLocalOrder(savedSnapshot);
      refetchContextCart?.();

      if (formData.payment_method === "mpesa" && hasMpesaStkCredentials) {
        setLastSubmittedFormData(receiptFormData);
        setLastCartData(cart_data);
        setIsProcessingMpesa(true);
        setMpesaOrderId(response.order_id);
        await lipaNaMpesaFx({ order_id: response.order_id, token: Cookies.get("access") || "" }).unwrap();
        setIsProcessingMpesa(false);
        setIsMpesaPaymentInitiated(true);
        setShowMpesaModal(true);
        toast.success("STK Push sent to your phone. Please complete the payment.");
      } else {
        toast.success(
          orderPayload.payment_marked_by_customer
            ? "Order placed! Shop owner/manager has been alerted to verify your payment."
            : "Order Placed Successfully!"
        );
        setSuccessOrder({
          orderId: response.order_id,
          formData: receiptFormData,
          cartData: cart_data,
          paymentStatus: response?.payment_status,
        });
      }
    } catch (error: any) {
      setIsProcessingMpesa(false);
      const msg = extractErrorMessage(error);
      toast.error(msg);
    }
  };

  const onInvalid = (formErrors: any) => {
    const firstKey = Object.keys(formErrors || {})[0];
    const firstMsg = firstKey ? formErrors[firstKey]?.message : null;
    toast.error(firstMsg || "Please complete all required checkout fields.");
  };

  if (successOrder) {
    return (
      <OrderSuccessScreen 
        orderId={successOrder.orderId}
        receiptToken={successOrder.formData?.receiptToken}
        cartData={successOrder.cartData}
        formData={successOrder.formData}
        shopname={shopname}
        paymentStatus={mpesaOrderDetails?.payment_status || successOrder.paymentStatus}
        companyData={companyData}
      />
    );
  }

  if (!cartLoading && (!cart_data?.items || cart_data.items.length === 0) && localOrders.length > 0 && !isMpesaPaymentInitiated) {
    return (
      <Box sx={{ maxWidth: 820, mx: "auto", py: 2 }}>
        <Paper
          sx={{
            p: { xs: 3, md: 4 },
            borderRadius: "24px",
            border: "1px solid rgba(16,185,129,0.25)",
            boxShadow: "0 12px 32px rgba(0,0,0,0.04)",
          }}
        >
          <Alert severity="success" sx={{ mb: 3, borderRadius: "14px" }}>
            <Typography variant="subtitle2" sx={{ fontWeight: 800 }}>
              Your order has already been placed!
            </Typography>
            <Typography variant="body2">
              Your bag is empty because this order was already submitted. View its live progress below or continue shopping.
            </Typography>
          </Alert>
          <OrderProgressDetails
            order={localOrders[0]}
            onOrderUpdated={(updated) =>
              setLocalOrders((prev) =>
                prev.map((o) => (String(o.orderId) === String(updated.orderId) ? updated : o))
              )
            }
            onOrderRemoved={(removedId) =>
              setLocalOrders((prev) => prev.filter((o) => String(o.orderId) !== String(removedId)))
            }
          />
          <Box sx={{ mt: 3, display: "flex", gap: 2, flexWrap: "wrap" }}>
            <Button
              variant="contained"
              onClick={() => router.push(`/shop/${shopname}`)}
              sx={{ borderRadius: "12px", textTransform: "none", fontWeight: 800 }}
            >
              Continue Shopping
            </Button>
            <Button
              variant="outlined"
              onClick={() => router.push("/orderhistory")}
              sx={{ borderRadius: "12px", textTransform: "none", fontWeight: 700 }}
            >
              View All Orders
            </Button>
          </Box>
        </Paper>
      </Box>
    );
  }

  const getStepContent = (step: number) => {
    switch (step) {
      case 0:
        return (
          <Stack spacing={3}>
            <Box sx={{ borderBottom: "2px solid #f4f4f5", pb: 2 }}>
              <Typography variant="h5" sx={{ fontWeight: 800, color: "#18181b" }}>
                Your Contact Details
              </Typography>
              <Typography variant="body2" sx={{ color: "#71717a", mt: 0.5 }}>
                Provide your name and contact phone number for the order.
              </Typography>
            </Box>
            
            <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" }, gap: 2.5 }}>
              <TextField
                fullWidth
                label="First Name"
                variant="outlined"
                {...register("firstName")}
                error={!!errors.firstName}
                helperText={errors.firstName?.message}
                InputProps={{ sx: { borderRadius: "12px" } }}
              />
              <TextField
                fullWidth
                label="Last Name"
                variant="outlined"
                {...register("lastName")}
                error={!!errors.lastName}
                helperText={errors.lastName?.message}
                InputProps={{ sx: { borderRadius: "12px" } }}
              />
            </Box>
            <TextField
              fullWidth
              label="Phone Number (Optional - required for M-Pesa)"
              variant="outlined"
              {...register("phoneNumber")}
              error={!!errors.phoneNumber}
              helperText={errors.phoneNumber?.message || "Optional for card/PayPal, required for M-Pesa push"}
              InputProps={{ sx: { borderRadius: "12px" } }}
              placeholder="e.g. 0712345678"
            />
            
            <Box sx={{ display: 'flex', justifyContent: 'flex-end', mt: 1 }}>
              <Button 
                variant="contained" 
                size="large"
                disabled={isStepLoading}
                startIcon={isStepLoading ? <CircularProgress size={18} color="inherit" /> : null}
                onClick={async () => {
                  setIsStepLoading(true);
                  try {
                    const parseResult = step0AuthSchema.safeParse({
                      firstName: watch("firstName"),
                      lastName: watch("lastName"),
                      phoneNumber: watch("phoneNumber"),
                    });
                    await new Promise((resolve) => setTimeout(resolve, 350));
                    if (!parseResult.success) {
                      let firstMsg = "";
                      for (const issue of parseResult.error.issues) {
                        const fieldName = issue.path[0] as keyof CheckoutFormData;
                        if (!firstMsg) firstMsg = issue.message;
                        setError(fieldName, { type: issue.code, message: issue.message });
                      }
                      toast.error(firstMsg || "Please enter your first and last name.");
                      return;
                    }
                    clearErrors(["firstName", "lastName", "phoneNumber"]);
                    handleNext();
                  } catch (e) {
                    console.error("Step navigation error:", e);
                    toast.error("Validation error. Please verify your details.");
                  } finally {
                    setIsStepLoading(false);
                  }
                }}
                sx={{ borderRadius: "12px", textTransform: "none", fontWeight: 700, px: 4 }}
              >
                {isStepLoading ? "Checking..." : "Next Step"}
              </Button>
            </Box>
          </Stack>
        );
      case 1:
        return (
          <Stack spacing={3}>
            <Box sx={{ borderBottom: "2px solid #f4f4f5", pb: 2 }}>
              <Typography variant="h5" sx={{ fontWeight: 800, color: "#18181b" }}>
                Fulfillment & Address
              </Typography>
              <Typography variant="body2" sx={{ color: "#71717a", mt: 0.5 }}>
                Choose your preferred fulfillment method and specify the delivery or pickup details.
              </Typography>
            </Box>

            {/* Fulfillment Type Toggle (Delivery vs Store Pickup) */}
            <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" }, gap: 2 }}>
              {/* Doorstep Delivery Card */}
              <Box
                onClick={() => {
                  setValue("fulfillmentType", "delivery");
                  setValue("pickup_location", null);
                  clearErrors(["pickup_location"]);
                }}
                sx={{
                  border: "2px solid",
                  borderColor: selectedFulfillmentType === "delivery" ? theme.palette.primary.main : "rgba(0,0,0,0.08)",
                  borderRadius: "16px",
                  p: 2.5,
                  display: "flex",
                  alignItems: "flex-start",
                  gap: 2,
                  backgroundColor: selectedFulfillmentType === "delivery" ? alpha(theme.palette.primary.main, 0.04) : "#ffffff",
                  cursor: "pointer",
                  transition: "all 0.2s",
                  "&:hover": { borderColor: theme.palette.primary.main },
                }}
              >
                <Radio checked={selectedFulfillmentType === "delivery"} sx={{ p: 0.5 }} />
                <Box sx={{ flexGrow: 1 }}>
                  <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                    <LocalShippingIcon sx={{ fontSize: "1.3rem", color: selectedFulfillmentType === "delivery" ? theme.palette.primary.main : "text.secondary" }} />
                    <Typography variant="subtitle1" sx={{ fontWeight: 800, color: "#18181b" }}>Doorstep Delivery</Typography>
                  </Box>
                  <Typography variant="caption" sx={{ color: "text.secondary", mt: 0.5, display: "block" }}>
                    Delivered directly to your home or office address
                  </Typography>
                </Box>
              </Box>

              {/* Store Pickup Card */}
              <Box
                onClick={() => {
                  setValue("fulfillmentType", "pickup");
                  setValue("delivery_location", null);
                  clearErrors(["address", "city"]);
                  if (pickupLocations && pickupLocations.length > 0 && !watch("pickup_location")) {
                    const firstStore = pickupLocations[0];
                    setValue("pickup_location", firstStore.id);
                    setValue("address", firstStore.address || "Store Pickup");
                    setValue("city", firstStore.city || "Store Pickup");
                  }
                }}
                sx={{
                  border: "2px solid",
                  borderColor: selectedFulfillmentType === "pickup" ? theme.palette.primary.main : "rgba(0,0,0,0.08)",
                  borderRadius: "16px",
                  p: 2.5,
                  display: "flex",
                  alignItems: "flex-start",
                  gap: 2,
                  backgroundColor: selectedFulfillmentType === "pickup" ? alpha(theme.palette.primary.main, 0.04) : "#ffffff",
                  cursor: "pointer",
                  transition: "all 0.2s",
                  "&:hover": { borderColor: theme.palette.primary.main },
                }}
              >
                <Radio checked={selectedFulfillmentType === "pickup"} sx={{ p: 0.5 }} />
                <Box sx={{ flexGrow: 1 }}>
                  <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                    <StorefrontIcon sx={{ fontSize: "1.3rem", color: selectedFulfillmentType === "pickup" ? theme.palette.primary.main : "text.secondary" }} />
                    <Typography variant="subtitle1" sx={{ fontWeight: 800, color: "#18181b" }}>Store Pickup</Typography>
                  </Box>
                  <Typography variant="caption" sx={{ color: "text.secondary", mt: 0.5, display: "block" }}>
                    {pickupLocations && pickupLocations.length > 0 ? "Collect directly from a shop store" : "Collect in person from the store"}
                  </Typography>
                </Box>
              </Box>
            </Box>

            {/* When Doorstep Delivery is selected */}
            {selectedFulfillmentType === "delivery" && (
              <Stack spacing={2.5}>
                {deliveryLocationsLoading ? (
                  <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                    <CircularProgress size={18} />
                    <Typography variant="caption">Loading delivery routes...</Typography>
                  </Box>
                ) : deliveryLocations && deliveryLocations.length > 0 ? (
                  <Box>
                    <Typography variant="body2" sx={{ fontWeight: 600, mb: 1, color: "text.secondary" }}>
                      Select Delivery Area / Route (Calculates exact delivery fee)
                    </Typography>
                    <Autocomplete
                      options={deliveryLocations}
                      isOptionEqualToValue={(option, value) => option.id === value.id}
                      getOptionLabel={(option) =>
                        `${option.location_name} — Kes ${parseFloat(option.delivery_fee?.toString() || '0').toLocaleString()}`
                      }
                      filterOptions={(options, state) => {
                        const q = state.inputValue.trim().toLowerCase();
                        if (!q) return options;
                        return options.filter(
                          (o) =>
                            (o.location_name || "").toLowerCase().includes(q) ||
                            (o.route || "").toLowerCase().includes(q)
                        );
                      }}
                      value={deliveryLocations.find((d) => d.id === watch("delivery_location")) || null}
                      onChange={(_, newValue) => {
                        setValue("delivery_location", newValue ? newValue.id : null);
                        if (newValue && !watch("city")) {
                          setValue("city", newValue.location_name);
                        }
                      }}
                      slotProps={{
                        paper: {
                          elevation: 8,
                          sx: {
                            backgroundColor: "#ffffff !important",
                            borderRadius: "14px",
                            border: "1px solid #e4e4e7",
                            mt: 0.75,
                            boxShadow: "0 14px 36px rgba(15, 23, 42, 0.16)",
                          },
                        },
                        popper: {
                          sx: { zIndex: 1500 },
                        },
                      }}
                      ListboxProps={{
                        sx: {
                          backgroundColor: "#ffffff",
                          maxHeight: 280,
                          py: 0.5,
                        },
                      }}
                      renderOption={(props, option) => {
                        const { key, ...optionProps } = props as any;
                        const fee = parseFloat(option.delivery_fee?.toString() || "0");
                        return (
                          <Box
                            component="li"
                            key={option.id ?? key}
                            {...optionProps}
                            sx={{
                              display: "flex !important",
                              alignItems: "center",
                              justifyContent: "space-between",
                              gap: 1.5,
                              py: "10px !important",
                              px: "14px !important",
                              borderBottom: "1px solid #f4f4f5",
                              backgroundColor: "#ffffff",
                              "&:last-of-type": { borderBottom: "none" },
                              "&:hover": { backgroundColor: "#f8fafc !important" },
                            }}
                          >
                            <Box sx={{ minWidth: 0, flex: 1 }}>
                              <Typography
                                variant="body2"
                                sx={{ fontWeight: 700, color: "#18181b", textTransform: "capitalize" }}
                                noWrap
                              >
                                {option.location_name}
                              </Typography>
                              {option.route && (
                                <Typography
                                  variant="caption"
                                  sx={{ color: "#71717a", display: "block" }}
                                  noWrap
                                >
                                  {option.route}
                                </Typography>
                              )}
                            </Box>
                            <Chip
                              label={fee > 0 ? `Kes ${fee.toLocaleString()}` : "FREE"}
                              size="small"
                              sx={{
                                flexShrink: 0,
                                fontWeight: 700,
                                fontSize: "0.75rem",
                                backgroundColor: alpha(theme.palette.primary.main, 0.1),
                                color: theme.palette.primary.main,
                              }}
                            />
                          </Box>
                        );
                      }}
                      renderInput={(params) => (
                        <TextField
                          {...params}
                          placeholder="Search your delivery zone / estate (e.g. Kilimani, Westlands, Nairobi CBD...)"
                          variant="outlined"
                          InputProps={{
                            ...params.InputProps,
                            sx: { borderRadius: "12px", backgroundColor: "#ffffff" },
                          }}
                          helperText={
                            selectedDeliveryLocation
                              ? `Selected: ${selectedDeliveryLocation.location_name} (Delivery Fee: Kes ${parseFloat(selectedDeliveryLocation.delivery_fee?.toString() || '0').toLocaleString()})`
                              : "Choose your area to calculate delivery fee"
                          }
                        />
                      )}
                    />
                  </Box>
                ) : null}

                <TextField
                  fullWidth
                  label="Street / Apartment / Delivery Address"
                  variant="outlined"
                  {...register("address")}
                  error={!!errors.address}
                  helperText={errors.address?.message || "e.g. Apartment 4B, Kilimani Road, Gate 3"}
                  InputProps={{ sx: { borderRadius: "12px" } }}
                />

                <TextField
                  fullWidth
                  label="City"
                  variant="outlined"
                  {...register("city")}
                  error={!!errors.city}
                  helperText={errors.city?.message}
                  InputProps={{ sx: { borderRadius: "12px" } }}
                  placeholder="e.g. Nairobi"
                />

                <Controller
                  name="pinnedLocation"
                  control={control}
                  render={({ field }) => (
                    <MapPinWidget value={field.value || ""} onChange={field.onChange} />
                  )}
                />
              </Stack>
            )}

            {/* When Store Pickup is selected */}
            {selectedFulfillmentType === "pickup" && (
              <Stack spacing={2}>
                <Typography variant="body2" sx={{ fontWeight: 600, color: "text.secondary" }}>
                  Select Pickup Store Location
                </Typography>

                {pickupLocationsLoading ? (
                  <CircularProgress size={24} />
                ) : pickupLocations && pickupLocations.length > 0 ? (
                  <RadioGroup
                    value={watch("pickup_location") || ""}
                    onChange={(e) => {
                      const storeId = parseInt(e.target.value);
                      setValue("pickup_location", storeId);
                      const store = pickupLocations.find((p) => p.id === storeId);
                      if (store) {
                        setValue("address", store.address || "Store Pickup");
                        setValue("city", store.city || "Store Pickup");
                      }
                    }}
                  >
                    <Stack spacing={1.5}>
                      {pickupLocations.map((store) => {
                        const isSelected = watch("pickup_location") === store.id;
                        const fee = store.delivery_fee ? parseFloat(store.delivery_fee.toString()) : 0;
                        return (
                          <Box
                            key={store.id}
                            onClick={() => {
                              setValue("pickup_location", store.id);
                              setValue("address", store.address || "Store Pickup");
                              setValue("city", store.city || "Store Pickup");
                            }}
                            sx={{
                              border: "2px solid",
                              borderColor: isSelected ? theme.palette.primary.main : "rgba(0,0,0,0.08)",
                              borderRadius: "14px",
                              p: 2,
                              display: "flex",
                              alignItems: "center",
                              gap: 2,
                              backgroundColor: isSelected ? alpha(theme.palette.primary.main, 0.04) : "#ffffff",
                              cursor: "pointer",
                            }}
                          >
                            <Radio checked={isSelected} value={store.id} sx={{ p: 0.5 }} />
                            <Box sx={{ flexGrow: 1 }}>
                              <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                                <Typography variant="subtitle2" sx={{ fontWeight: 800 }}>
                                  {store.name}
                                </Typography>
                                <Chip
                                  label={fee > 0 ? `Kes ${fee.toLocaleString()}` : "FREE"}
                                  size="small"
                                  color={fee > 0 ? "default" : "success"}
                                  variant="outlined"
                                  sx={{ fontWeight: 700 }}
                                />
                              </Box>
                              {store.address && (
                                <Typography variant="body2" sx={{ color: "text.secondary", mt: 0.25 }}>
                                  {store.address}{store.city ? `, ${store.city}` : ""}
                                </Typography>
                              )}
                              {store.phone_number && (
                                <Typography variant="caption" sx={{ color: "text.secondary", display: "block", mt: 0.25 }}>
                                  Contact: {store.phone_number}
                                </Typography>
                              )}
                            </Box>
                          </Box>
                        );
                      })}
                    </Stack>
                  </RadioGroup>
                ) : (
                  <Paper sx={{ p: 2.5, borderRadius: "12px", backgroundColor: "#fff8e1", border: "1px solid #ffe082" }}>
                    <Typography variant="body2" sx={{ color: "#b78103", fontWeight: 600 }}>
                      No dedicated store pickup locations configured for this shop. You can pick up directly at the shop's main premises or select Doorstep Delivery above.
                    </Typography>
                  </Paper>
                )}

                {errors.pickup_location && (
                  <Typography variant="caption" color="error">
                    {errors.pickup_location.message}
                  </Typography>
                )}
              </Stack>
            )}

            <Box sx={{ display: 'flex', justifyContent: 'space-between', mt: 1 }}>
              <Button variant="outlined" onClick={handleBack} sx={{ borderRadius: "12px", textTransform: "none" }}>
                Back
              </Button>
              <Button 
                variant="contained" 
                size="large"
                onClick={async () => {
                  setIsStepLoading(true);
                  try {
                    if (selectedFulfillmentType === "delivery") {
                      const addressVal = watch("address");
                      const cityVal = watch("city");
                      let hasError = false;
                      
                      if (!addressVal || typeof addressVal !== "string" || addressVal.trim().length < 3) {
                        setError("address", { type: "manual", message: "Delivery address must be at least 3 characters" });
                        hasError = true;
                      } else {
                        clearErrors("address");
                      }
                      
                      if (!cityVal || typeof cityVal !== "string" || cityVal.trim().length < 2) {
                        setError("city", { type: "manual", message: "City is required" });
                        hasError = true;
                      } else {
                        clearErrors("city");
                      }

                      await new Promise((resolve) => setTimeout(resolve, 350));
                      if (!hasError) {
                        handleNext();
                      } else {
                        toast.error("Please enter your delivery street and city.");
                      }
                    } else {
                      if (pickupLocations && pickupLocations.length > 0 && !watch("pickup_location")) {
                        setError("pickup_location", { type: "manual", message: "Please select a pickup store" });
                        toast.error("Please select a store pickup location.");
                        return;
                      }
                      clearErrors(["pickup_location", "address", "city"]);
                      await new Promise((resolve) => setTimeout(resolve, 350));
                      handleNext();
                    }
                  } finally {
                    setIsStepLoading(false);
                  }
                }}
                disabled={isStepLoading}
                startIcon={isStepLoading ? <CircularProgress size={18} color="inherit" /> : null}
                sx={{ borderRadius: "12px", textTransform: "none", fontWeight: 700, px: 4 }}
              >
                {isStepLoading ? "Checking..." : "Next Step"}
              </Button>
            </Box>
          </Stack>
        );
      case 2:
        return (
          <Stack spacing={3}>
            <Box sx={{ borderBottom: "2px solid #f4f4f5", pb: 2 }}>
              <Typography variant="h5" sx={{ fontWeight: 800, color: "#18181b" }}>
                Select Payment Method
              </Typography>
              <Typography variant="body2" sx={{ color: "#71717a", mt: 0.5 }}>
                {hasMpesaStkCredentials
                  ? "Choose how you would like to settle this order securely."
                  : "Use the shop's configured payment option below to settle your order."}
              </Typography>
            </Box>

            {companyDataLoading ? (
              <Box sx={{ display: "flex", alignItems: "center", gap: 2, py: 3 }}>
                <CircularProgress size={24} />
                <Typography variant="body2" color="text.secondary">
                  Loading shop payment options...
                </Typography>
              </Box>
            ) : (
              <>
                <FormControl component="fieldset" fullWidth>
                  <RadioGroup
                    row
                    name="auth_payment_method"
                    value={watch("payment_method")}
                    onChange={(e) => setValue("payment_method", e.target.value)}
                  >
                    <Box sx={{ display: "grid", gridTemplateColumns: "1fr", gap: 2, width: "100%" }}>
                      {availablePaymentOptions.map((pm) => {
                        const isSelected = watch("payment_method") === pm.value;
                        const IconComponent = pm.icon;
                        return (
                          <Box
                            key={pm.value}
                            onClick={() => setValue("payment_method", pm.value)}
                            sx={{
                              border: "2px solid",
                              borderColor: isSelected ? theme.palette.primary.main : "rgba(0,0,0,0.08)",
                              borderRadius: "16px",
                              p: 2.5,
                              display: "flex",
                              alignItems: "flex-start",
                              gap: 2,
                              backgroundColor: isSelected ? alpha(theme.palette.primary.main, 0.03) : "#ffffff",
                              cursor: "pointer",
                              transition: "all 0.2s",
                              "&:hover": { borderColor: theme.palette.primary.main },
                            }}
                          >
                            <Radio checked={isSelected} sx={{ p: 0.5 }} />
                            <Box sx={{ flexGrow: 1 }}>
                              <Box sx={{ display: "flex", alignItems: "center", gap: 1, flexWrap: "wrap" }}>
                                <IconComponent sx={{ fontSize: "1.3rem", color: isSelected ? theme.palette.primary.main : "text.secondary" }} />
                                <Typography variant="body1" sx={{ fontWeight: 800, color: "#18181b" }}>{pm.label}</Typography>
                                {pm.isManual && (
                                  <Chip
                                    label="Direct to Shop"
                                    size="small"
                                    sx={{ fontWeight: 700, height: 22, fontSize: "0.7rem" }}
                                  />
                                )}
                              </Box>
                              <Typography variant="caption" sx={{ color: "text.secondary", mt: 0.5, display: "block" }}>{pm.desc}</Typography>
                            </Box>
                          </Box>
                        );
                      })}
                    </Box>
                  </RadioGroup>
                </FormControl>

                {hasMpesaStkCredentials && watch("payment_method") === "mpesa" && (
                  <Box sx={{ mt: 1 }}>
                    <Typography variant="body2" sx={{ fontWeight: 600, color: "text.secondary", mb: 0.5 }}>
                      M-Pesa Phone Number (for STK Push prompt)
                    </Typography>
                    <TextField
                      fullWidth
                      variant="outlined"
                      placeholder="e.g. 0712345678 or 254712345678"
                      {...register("phoneNumber")}
                      error={!!errors.phoneNumber}
                      helperText={errors.phoneNumber?.message || "We will trigger the Safaricom PIN prompt on this phone"}
                      InputProps={{ sx: { borderRadius: "12px" } }}
                    />
                  </Box>
                )}

                {selectedPaymentOption?.isManual && selectedPaymentOption.manualOption && (
                  <Stack spacing={2}>
                    <ManualPaymentDetailsCard
                      option={selectedPaymentOption.manualOption}
                      amount={totalAmount}
                      shopName={companyData?.name || shopname}
                    />
                    <Paper
                      variant="outlined"
                      sx={{
                        p: 2,
                        borderRadius: "14px",
                        borderColor: watch("payment_marked_by_customer") ? "#10b981" : "rgba(0,0,0,0.1)",
                        backgroundColor: watch("payment_marked_by_customer") ? "rgba(16,185,129,0.05)" : "#fafafa",
                      }}
                    >
                      <FormControlLabel
                        control={
                          <Checkbox
                            checked={!!watch("payment_marked_by_customer")}
                            onChange={(e) => setValue("payment_marked_by_customer", e.target.checked)}
                            color="success"
                          />
                        }
                        label={
                          <Typography variant="body2" sx={{ fontWeight: 700, color: "#18181b" }}>
                            I have already made this payment (alert shop owner/manager to verify)
                          </Typography>
                        }
                      />
                      {watch("payment_marked_by_customer") ? (
                        <Box sx={{ mt: 1.5, pl: 4 }}>
                          <TextField
                            fullWidth
                            size="small"
                            label="M-Pesa Confirmation Code / Reference (Optional)"
                            placeholder="e.g. SHK4X9P2LM"
                            {...register("customer_payment_reference")}
                            helperText="We will alert the shop owner/manager right when you place your order so they can confirm and mark it as Paid."
                            InputProps={{ sx: { borderRadius: "10px", backgroundColor: "#fff" } }}
                          />
                        </Box>
                      ) : (
                        <Typography variant="caption" sx={{ color: "text.secondary", display: "block", pl: 4 }}>
                          You can pay now and check the box above, or place your order first and mark payment as made on the next screen.
                        </Typography>
                      )}
                    </Paper>
                  </Stack>
                )}
              </>
            )}

            <FormControlLabel
              control={
                <Checkbox
                  checked={!!watch("send_email_updates")}
                  onChange={(e) => setValue("send_email_updates", e.target.checked)}
                  color="primary"
                />
              }
              label={<Typography variant="body2" sx={{ fontWeight: 600 }}>Send me email updates about my order and delivery</Typography>}
            />

            <Box sx={{ display: 'flex', justifyContent: 'space-between', mt: 1 }}>
              <Button variant="outlined" onClick={handleBack} disabled={isStepLoading} sx={{ borderRadius: "12px", textTransform: "none" }}>
                Back
              </Button>
              <Button 
                variant="contained" 
                size="large"
                disabled={isStepLoading || companyDataLoading}
                startIcon={isStepLoading ? <CircularProgress size={18} color="inherit" /> : null}
                onClick={async () => {
                  if (hasMpesaStkCredentials && watch("payment_method") === "mpesa") {
                    const phone = watch("phoneNumber");
                    if (!phone || phone.replace(/\D/g, '').length < 7) {
                      setError("phoneNumber", { type: "manual", message: "Phone number is required for M-Pesa STK push" });
                      toast.error("Please enter a valid phone number for M-Pesa payment.");
                      return;
                    }
                  }
                  setIsStepLoading(true);
                  try {
                    await new Promise((resolve) => setTimeout(resolve, 350));
                    handleNext();
                  } finally {
                    setIsStepLoading(false);
                  }
                }}
                sx={{ borderRadius: "12px", textTransform: "none", fontWeight: 700, px: 4 }}
              >
                {isStepLoading ? "Proceeding..." : "Review & Confirm"}
              </Button>
            </Box>
          </Stack>
        );
      default:
        // Step 3: Review Order and Pay
        return (
          <Stack spacing={4}>
            <Box sx={{ borderBottom: "2px solid #f4f4f5", pb: 2 }}>
              <Typography variant="h5" sx={{ fontWeight: 800, color: "#18181b" }}>
                Review Order & Place
              </Typography>
              <Typography variant="body2" sx={{ color: "#71717a", mt: 0.5 }}>
                Verify your order details below and complete payment.
              </Typography>
            </Box>

            <Paper variant="outlined" sx={{ p: 3, borderRadius: "16px", borderColor: "rgba(0,0,0,0.08)" }}>
              <Stack spacing={2.5} divider={<Divider />}>
                <Box>
                  <Typography variant="subtitle2" sx={{ fontWeight: 800, color: "#71717a", mb: 1, textTransform: "uppercase", fontSize: "0.75rem" }}>
                    Customer Details
                  </Typography>
                  <Typography variant="body1" sx={{ fontWeight: 700 }}>
                    {watch("firstName")} {watch("lastName")}
                  </Typography>
                  <Typography variant="body2" sx={{ color: "text.secondary" }}>
                    Phone: {watch("phoneNumber")}
                  </Typography>
                </Box>

                <Box>
                  <Typography variant="subtitle2" sx={{ fontWeight: 800, color: "#71717a", mb: 1, textTransform: "uppercase", fontSize: "0.75rem" }}>
                    Fulfillment & Destination
                  </Typography>
                  <Typography variant="body1" sx={{ fontWeight: 700 }}>
                    {selectedFulfillmentType === "pickup" ? "Store Pickup" : "Doorstep Delivery"}
                  </Typography>
                  {selectedFulfillmentType === "pickup" ? (
                    <Box sx={{ mt: 0.5 }}>
                      <Typography variant="body2" sx={{ color: "text.secondary" }}>
                        Store: {selectedPickupLocation?.name || "Physical Shop Store"}
                      </Typography>
                      {selectedPickupLocation?.address && (
                        <Typography variant="body2" sx={{ color: "text.secondary" }}>
                          Address: {selectedPickupLocation.address}
                        </Typography>
                      )}
                      <Chip label="Store Pickup" size="small" color="success" variant="outlined" sx={{ mt: 0.5, fontWeight: 700 }} />
                    </Box>
                  ) : (
                    <Box sx={{ mt: 0.5 }}>
                      {selectedDeliveryLocation && (
                        <Typography variant="body2" sx={{ fontWeight: 600, color: "text.secondary" }}>
                          Delivery Area: {selectedDeliveryLocation.location_name} {selectedDeliveryLocation.route ? `(${selectedDeliveryLocation.route})` : ''}
                        </Typography>
                      )}
                      <Typography variant="body2" sx={{ color: "text.secondary" }}>
                        Address: {watch("address")}, {watch("city")}
                      </Typography>
                      {watch("pinnedLocation") && (
                        <Chip 
                          icon={<LocationOnIcon sx={{ fontSize: "1rem !important" }} />}
                          label={`Pinned: ${watch("pinnedLocation")}`}
                          variant="outlined"
                          size="small"
                          sx={{ mt: 1, borderRadius: "6px", fontWeight: 600 }}
                        />
                      )}
                    </Box>
                  )}
                </Box>

                <Box>
                  <Typography variant="subtitle2" sx={{ fontWeight: 800, color: "#71717a", mb: 1, textTransform: "uppercase", fontSize: "0.75rem" }}>
                    Selected Payment Method
                  </Typography>
                  <Stack direction="row" alignItems="center" spacing={1}>
                    <CheckCircleIcon color="success" sx={{ fontSize: "1.15rem" }} />
                    <Typography variant="body1" sx={{ fontWeight: 700 }}>
                      {getPaymentMethodDisplayLabel(watch("payment_method"))}
                    </Typography>
                  </Stack>
                </Box>
              </Stack>
            </Paper>

            {companyDataLoading ? (
              <Typography>Loading shop parameters...</Typography>
            ) : companyData ? (
              <Box>
                {hasMpesaStkCredentials && watch("payment_method") === "mpesa" && (
                  <Paper sx={{ p: 2.5, borderRadius: "12px", borderLeft: "4px solid #4caf50", backgroundColor: "#f8fdf8" }}>
                    <Typography variant="body2" sx={{ fontWeight: 700, color: "#2e7d32" }}>
                      M-Pesa payment STK push will be sent automatically to {watch("phoneNumber")} once you click below.
                    </Typography>
                  </Paper>
                )}

                {selectedPaymentOption?.isManual && selectedPaymentOption.manualOption && (
                  <Stack spacing={2}>
                    <ManualPaymentDetailsCard
                      option={selectedPaymentOption.manualOption}
                      amount={totalAmount}
                      shopName={companyData?.name || shopname}
                    />
                    <Paper
                      variant="outlined"
                      sx={{
                        p: 2,
                        borderRadius: "14px",
                        borderColor: watch("payment_marked_by_customer") ? "#10b981" : "rgba(0,0,0,0.1)",
                        backgroundColor: watch("payment_marked_by_customer") ? "rgba(16,185,129,0.05)" : "#fafafa",
                      }}
                    >
                      <FormControlLabel
                        control={
                          <Checkbox
                            checked={!!watch("payment_marked_by_customer")}
                            onChange={(e) => setValue("payment_marked_by_customer", e.target.checked)}
                            color="success"
                          />
                        }
                        label={
                          <Typography variant="body2" sx={{ fontWeight: 700, color: "#18181b" }}>
                            I have made the payment — alert the shop owner/manager to check &amp; confirm
                          </Typography>
                        }
                      />
                      {watch("payment_marked_by_customer") && (
                        <Box sx={{ mt: 1.5, pl: 4 }}>
                          <TextField
                            fullWidth
                            size="small"
                            label="M-Pesa Confirmation Code / Reference (Optional)"
                            placeholder="e.g. SHK4X9P2LM"
                            {...register("customer_payment_reference")}
                            InputProps={{ sx: { borderRadius: "10px", backgroundColor: "#fff" } }}
                          />
                        </Box>
                      )}
                    </Paper>
                  </Stack>
                )}
              </Box>
            ) : (
              <Typography variant="body2" color="error">Could not retrieve shop checkout parameters.</Typography>
            )}

            <Box sx={{ display: 'flex', justifyContent: 'space-between', mt: 1 }}>
              <Button variant="outlined" onClick={handleBack} sx={{ borderRadius: "12px", textTransform: "none" }}>
                Back to Payment
              </Button>
              <Button
                variant="contained"
                size="large"
                type="submit"
                disabled={isLoading || isProcessingMpesa}
                sx={{
                  borderRadius: "12px",
                  textTransform: "none",
                  fontWeight: 800,
                  px: 4,
                  backgroundColor: theme.palette.primary.main,
                  "&:hover": { backgroundColor: theme.palette.primary.dark },
                }}
              >
                {(isLoading || isProcessingMpesa)
                  ? <CircularProgress size={24} color="inherit" />
                  : (hasMpesaStkCredentials && watch("payment_method") === "mpesa")
                  ? "Place Order & Pay"
                  : watch("payment_marked_by_customer")
                  ? "Place Order & Notify Shop"
                  : "Place Order"}
              </Button>
            </Box>
          </Stack>
        );
    }
  };

  return (
    <Box>
      {localOrders.length > 0 && (
        <RecentLocalOrdersBanner
          orders={localOrders}
          title="Recent Order Placed in This Browser"
          subtitle="You already have a recent order with this shop. Click below to check its live progress."
          onOrdersChanged={setLocalOrders}
        />
      )}
      <Grid container spacing={4} size={{ xs: 12, md: 7 }}>
        <Box sx={{ width: "100%" }}>
          <CheckoutStepCard sx={{ mb: 4, py: 3 }}>
            <Stepper activeStep={activeStep} alternativeLabel>
              {steps.map((label) => (
                <Step key={label}>
                  <StepLabel
                    StepIconProps={{
                      sx: {
                        "&.Mui-active": { color: theme.palette.primary.main },
                        "&.Mui-completed": { color: theme.palette.primary.main },
                      },
                    }}
                  >
                    {label}
                  </StepLabel>
                </Step>
              ))}
            </Stepper>
          </CheckoutStepCard>

          <form onSubmit={handleSubmit(onSubmit, onInvalid)}>{getStepContent(activeStep)}</form>
        </Box>

      {/* Order Summary Sidebar */}
      <Box>
        <SummarySideCard>
          <Typography variant="h5" sx={{ fontWeight: 800, color: "#18181b", mb: 3 }}>
            Order Summary
          </Typography>

          <Stack spacing={2} sx={{ mb: 3 }}>
            <Box sx={{ display: "flex", justifyContent: "space-between" }}>
              <Typography color="text.secondary">Items Subtotal</Typography>
              <Typography sx={{ fontWeight: 700, color: "#18181b" }}>Kes {itemsSubtotal.toLocaleString()}</Typography>
            </Box>

            {returnDiscountAmount > 0 && (
              <Box
                sx={{
                  p: 1.5,
                  borderRadius: "12px",
                  bgcolor: "rgba(16, 185, 129, 0.08)",
                  border: "1px solid rgba(16, 185, 129, 0.25)",
                }}
              >
                <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <Typography variant="body2" sx={{ fontWeight: 700, color: "#047857" }}>
                    {returnDiscount?.label || "Return Client Discount"}
                  </Typography>
                  <Typography variant="body2" sx={{ fontWeight: 800, color: "#047857" }}>
                    - Kes {returnDiscountAmount.toLocaleString()}
                  </Typography>
                </Box>
                <Typography variant="caption" sx={{ color: "#065f46", display: "block", mt: 0.25 }}>
                  Welcome back! Applied automatically to your order.
                </Typography>
              </Box>
            )}

            <Box sx={{ display: "flex", justifyContent: "space-between" }}>
              <Typography color="text.secondary">Delivery / Shipping</Typography>
              <Typography sx={{ fontWeight: 700, color: activeDeliveryFee > 0 ? "#18181b" : "#10b981" }}>
                {activeDeliveryFee > 0 ? `Kes ${activeDeliveryFee.toLocaleString()}` : "FREE"}
              </Typography>
            </Box>

            <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", pt: 1, borderTop: "1px solid rgba(0,0,0,0.06)" }}>
              <Typography variant="h6" sx={{ fontWeight: 800, color: "#18181b" }}>Total</Typography>
              <Typography variant="h4" sx={{ fontWeight: 900, color: theme.palette.primary.main }}>
                Kes {totalAmount.toLocaleString()}
              </Typography>
            </Box>
          </Stack>
        </SummarySideCard>
      </Box>

      {/* M-Pesa Payment Modal */}
      <Dialog open={showMpesaModal} onClose={() => setShowMpesaModal(false)} maxWidth="sm" fullWidth>
        <DialogTitle sx={{ fontWeight: 800 }}>
          Complete M-Pesa Payment
          <IconButton
            aria-label="close"
            onClick={() => setShowMpesaModal(false)}
            sx={{ position: 'absolute', right: 12, top: 12, color: (theme) => theme.palette.grey[500] }}
          >
            <CloseIcon />
          </IconButton>
        </DialogTitle>
        <DialogContent dividers sx={{ textAlign: 'center', p: 4 }}>
          <CircularProgress sx={{ mb: 3 }} size={50} />
          <Typography variant="h6" sx={{ fontWeight: 700 }} gutterBottom>
            Please check your phone for an M-Pesa STK Push notification.
          </Typography>
          <Typography variant="body2" color="textSecondary" sx={{ maxWidth: "80%", mx: "auto", mb: 3 }}>
            Complete the payment prompt by entering your M-Pesa PIN on your phone to finalize your order.
          </Typography>
          <Button
            variant="outlined"
            color="secondary"
            onClick={() => {
              setShowMpesaModal(false);
              setIsMpesaPaymentInitiated(false);
              setMpesaOrderId(null);
              router.push(`/shop/${shopname}`);
            }}
            sx={{ borderRadius: "12px", px: 3, textTransform: "none" }}
          >
            Cancel & Return to Shop
          </Button>
        </DialogContent>
      </Dialog>
      </Grid>
    </Box>
  );
};

// --- Guest Checkout Schema --- //
const guestCheckoutSchema = z.object({
  email: z.string().email("Invalid email address"),
  firstName: z.string().min(2, "First name is required"),
  lastName: z.string().min(2, "Last name is required"),
  phoneNumber: z.string().refine((val) => !val || val.trim().length === 0 || val.replace(/\D/g, '').length >= 7, {
    message: "Phone number must be at least 7 digits",
  }),
  fulfillmentType: z.enum(["delivery", "pickup"]),
  delivery_location: z.number().nullable().optional(),
  pickup_location: z.number().nullable().optional(),
  address: z.string().optional(),
  city: z.string().optional(),
  payment_method: z.string().min(2, "Payment method is required"),
  pinnedLocation: z.string().optional(),
  send_email_updates: z.boolean().optional(),
  payment_marked_by_customer: z.boolean().optional(),
  customer_payment_reference: z.string().optional(),
}).superRefine((data, ctx) => {
  if (data.fulfillmentType === "delivery") {
    if (!data.address || typeof data.address !== "string" || data.address.trim().length < 3) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Delivery address must be at least 3 characters",
        path: ["address"],
      });
    }
    if (!data.city || typeof data.city !== "string" || data.city.trim().length < 2) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "City is required",
        path: ["city"],
      });
    }
  } else if (data.fulfillmentType === "pickup") {
    if (!data.pickup_location) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Please select a pickup store location",
        path: ["pickup_location"],
      });
    }
  }
});

type GuestCheckoutFormData = z.infer<typeof guestCheckoutSchema>;

const GuestCheckout = () => {
  const theme = useTheme();
  const router = useRouter();
  const { sessionId, refetch, data: cart_data, isLoading: cartLoading } = useCart();
  const [placeOrderGuest, { isLoading }] = usePlaceOrderGuestMutation();
  const [lipaNaMpesaFx] = useLipaNaMpesaMutation();
  const [checkReturnDiscount] = useCheckReturnClientDiscountMutation();
  const [returnDiscount, setReturnDiscount] = useState<any | null>(null);
  const [orderResponse, setOrderResponse] = useState<GuestOrderResponse | null>(null);
  const [shopname, setShopName] = useState(Cookies.get("shopname") || "techend");
  const [localOrders, setLocalOrders] = useState<LocalSavedOrder[]>([]);

  const [activeStep, setActiveStep] = useState(0);
  const [isStepLoading, setIsStepLoading] = useState(false);
  const steps = ['Your Details', 'Fulfillment & Address', 'Payment Method', 'Review & Pay'];

  // M-Pesa states
  const [isMpesaPaymentInitiated, setIsMpesaPaymentInitiated] = useState(false);
  const [mpesaOrderId, setMpesaOrderId] = useState<string | null>(null);
  const [showMpesaModal, setShowMpesaModal] = useState(false);
  const pollCountRef = useRef(0);
  const pollIntervalRef = useRef<NodeJS.Timeout | null>(null);
  const [isProcessingMpesa, setIsProcessingMpesa] = useState(false);

  // Success screen states
  const [lastSubmittedFormData, setLastSubmittedFormData] = useState<any>(null);
  const [lastCartData, setLastCartData] = useState<any>(null);

  useEffect(() => {
    const queryShop = typeof router.query.shop === "string" ? router.query.shop : (typeof router.query.shopname === "string" ? router.query.shopname : null);
    if (queryShop) {
      setShopName(queryShop);
      Cookies.set("shopname", queryShop, { expires: 7, sameSite: "Lax" });
      return;
    }
    const cookieShop = Cookies.get("shopname");
    if (cookieShop) {
      setShopName(cookieShop);
    }
  }, [router.query]);

  const handleNext = React.useCallback(() => setActiveStep((prev) => prev + 1), []);
  const handleBack = React.useCallback(() => setActiveStep((prev) => prev - 1), []);

  const { data: companyData, isLoading: companyDataLoading } = useGetCompanyBySlugQuery(shopname);

  const { data: pickupLocations, isLoading: pickupLocationsLoading } = useGetPickupLocationsQuery(
    { company_slug: shopname },
    { skip: !shopname }
  );

  const { data: deliveryLocations, isLoading: deliveryLocationsLoading } = useGetDeliveryLocationsQuery(
    { company_slug: shopname },
    { skip: !shopname }
  );

  const { register, handleSubmit, formState: { errors }, setValue, watch, control, setError, clearErrors } = useForm<GuestCheckoutFormData>({
    resolver: safeZodResolver(guestCheckoutSchema),
    defaultValues: {
      email: "",
      firstName: "",
      lastName: "",
      phoneNumber: "",
      payment_method: "mpesa",
      pinnedLocation: "",
      fulfillmentType: "delivery",
      delivery_location: null,
      pickup_location: null,
      send_email_updates: false,
      payment_marked_by_customer: false,
      customer_payment_reference: "",
    },
  });

  const hasMpesaStkCredentials = Boolean(companyData?.has_mpesa_credentials);
  const availablePaymentOptions = useMemo(
    () => buildShopPaymentOptions(companyData),
    [companyData]
  );

  const currentPaymentMethod = watch("payment_method");

  useEffect(() => {
    if (!companyData || availablePaymentOptions.length === 0) return;
    const isCurrentValid = availablePaymentOptions.some((opt) => opt.value === currentPaymentMethod);
    if (!isCurrentValid) {
      setValue("payment_method", availablePaymentOptions[0].value);
    }
  }, [companyData, availablePaymentOptions, currentPaymentMethod, setValue]);

  const selectedPaymentOption = useMemo(
    () => availablePaymentOptions.find((opt) => opt.value === currentPaymentMethod) || availablePaymentOptions[0],
    [availablePaymentOptions, currentPaymentMethod]
  );

  const { data: mpesaOrderDetails, refetch: refetchMpesaOrder } = useGetOrderByIdQuery(
    { order_id: mpesaOrderId!, token: "" },
    { skip: !isMpesaPaymentInitiated || !mpesaOrderId }
  );

  useEffect(() => {
    const syncLocal = () => setLocalOrders(getLocalOrders(shopname));
    syncLocal();
    window.addEventListener("sj-local-orders-updated", syncLocal);
    return () => window.removeEventListener("sj-local-orders-updated", syncLocal);
  }, [shopname]);

  useEffect(() => {
    if (mpesaOrderDetails?.payment_status === "Paid") {
      toast.success("M-Pesa Payment Confirmed!");
      setShowMpesaModal(false);
      setIsMpesaPaymentInitiated(false);
      if (pollIntervalRef.current) {
        clearInterval(pollIntervalRef.current);
        pollIntervalRef.current = null;
      }
      if (mpesaOrderId) {
        updateLocalOrder(mpesaOrderId, {
          paymentStatus: "Paid",
          paidAmount: totalAmount,
          balance: 0,
        });
      }
      setMpesaOrderId(null);
    }
  }, [mpesaOrderDetails, mpesaOrderId]);

  useEffect(() => {
    if (isMpesaPaymentInitiated && mpesaOrderId) {
      if (pollIntervalRef.current) {
        clearInterval(pollIntervalRef.current);
      }
      pollCountRef.current = 0;
      pollIntervalRef.current = setInterval(() => {
        if (pollCountRef.current >= 5) {
          if (pollIntervalRef.current) {
            clearInterval(pollIntervalRef.current);
            pollIntervalRef.current = null;
          }
          toast.error("M-Pesa payment timed out. Please try again.");
          setShowMpesaModal(false);
          setIsMpesaPaymentInitiated(false);
          setMpesaOrderId(null);
          return;
        }
        refetchMpesaOrder();
        pollCountRef.current += 1;
      }, 3000);
    } else {
      if (pollIntervalRef.current) {
        clearInterval(pollIntervalRef.current);
        pollIntervalRef.current = null;
      }
    }
    return () => {
      if (pollIntervalRef.current) {
        clearInterval(pollIntervalRef.current);
      }
    };
  }, [isMpesaPaymentInitiated, mpesaOrderId, refetchMpesaOrder]);

  const selectedFulfillmentType = watch("fulfillmentType") || "delivery";
  const selectedDeliveryLocId = watch("delivery_location");
  const selectedPickupLocId = watch("pickup_location");

  const selectedDeliveryLocation = useMemo(() => {
    return deliveryLocations?.find((d) => d.id === selectedDeliveryLocId) || null;
  }, [deliveryLocations, selectedDeliveryLocId]);

  const selectedPickupLocation = useMemo(() => {
    return pickupLocations?.find((p) => p.id === selectedPickupLocId) || null;
  }, [pickupLocations, selectedPickupLocId]);

  const activeDeliveryFee = useMemo(() => {
    if (selectedFulfillmentType === "pickup") {
      return selectedPickupLocation?.delivery_fee ? parseFloat(selectedPickupLocation.delivery_fee.toString()) : 0;
    }
    if (selectedDeliveryLocation?.delivery_fee) {
      return parseFloat(selectedDeliveryLocation.delivery_fee.toString());
    }
    return 0;
  }, [selectedFulfillmentType, selectedPickupLocation, selectedDeliveryLocation]);

  const itemsSubtotal = useMemo(() => {
    if (!cart_data) return 0;
    let subtotal = 0;
    cart_data.items?.forEach((item: any) => {
      const basePrice = item.product.on_sale
        ? parseFloat(item.product.discounted_price)
        : parseFloat(item.product.price);
      const customFee = item.is_customized
        ? parseFloat(item.effective_customization_price ?? item.customization_price ?? item.product?.customization_price ?? 0)
        : 0;
      subtotal += (basePrice + customFee) * parseInt(item.quantity);
    });
    return subtotal;
  }, [cart_data]);

  const guestWatchedEmail = watch("email");
  const guestWatchedPhone = watch("phoneNumber");

  useEffect(() => {
    const cleanedEmail = (guestWatchedEmail || "").trim();
    const cleanedPhone = (guestWatchedPhone || "").trim();
    if (!shopname || itemsSubtotal <= 0 || (!cleanedEmail && cleanedPhone.replace(/\D/g, "").length < 7)) {
      setReturnDiscount(null);
      return;
    }
    const timer = setTimeout(async () => {
      try {
        const res = await checkReturnDiscount({
          company_slug: shopname,
          email: cleanedEmail || undefined,
          phone: cleanedPhone || undefined,
          subtotal: itemsSubtotal,
        }).unwrap();
        setReturnDiscount(res);
      } catch {
        setReturnDiscount(null);
      }
    }, 350);
    return () => clearTimeout(timer);
  }, [shopname, guestWatchedEmail, guestWatchedPhone, itemsSubtotal, checkReturnDiscount]);

  const returnDiscountAmount = returnDiscount?.eligible ? Number(returnDiscount.discount_amount || 0) : 0;

  const totalAmount = useMemo(() => {
    return Math.max(0, itemsSubtotal - returnDiscountAmount) + activeDeliveryFee;
  }, [itemsSubtotal, returnDiscountAmount, activeDeliveryFee]);

  const onSubmit = async (formData: GuestCheckoutFormData) => {
    if (!sessionId) {
      toast.error("Your session has expired. Please refresh the page.");
      return;
    }

    try {
      const formattedPhoneNumber = formatPhoneNumber(formData.phoneNumber);
      const selectedPickupStore = pickupLocations?.find((p) => p.id === formData.pickup_location);
      const selectedDeliveryLoc = deliveryLocations?.find((d) => d.id === formData.delivery_location);

      const combinedAddress = formData.fulfillmentType === "pickup"
        ? (selectedPickupStore?.address || "Store Pickup")
        : (formData.address || "") + (formData.pinnedLocation ? ` [Map: ${formData.pinnedLocation}]` : "");

      const enrichedFormData = {
        ...formData,
        deliveryFee: activeDeliveryFee,
        pickupLocationName: selectedPickupStore?.name,
        deliveryLocationName: selectedDeliveryLoc?.location_name,
      };

      setLastSubmittedFormData(enrichedFormData);
      setLastCartData(cart_data);

      const isManualSelected = isManualPaymentMethod(formData.payment_method);
      const markedPaid = isManualSelected ? Boolean(formData.payment_marked_by_customer) : false;
      const customerRef = isManualSelected ? (formData.customer_payment_reference || "").trim() || undefined : undefined;

      const response = await placeOrderGuest({
        email: formData.email,
        firstName: formData.firstName,
        lastName: formData.lastName,
        phoneNumber: formattedPhoneNumber,
        address: combinedAddress,
        city: formData.fulfillmentType === "pickup" ? (selectedPickupStore?.city || "Store Pickup") : (formData.city || "Nairobi"),
        state: "Kenya",
        country: "Kenya",
        postal_code: "00100",
        payment_method: formData.payment_method,
        pickup_location: formData.fulfillmentType === "pickup" ? (formData.pickup_location || null) : null,
        delivery_location: formData.fulfillmentType === "delivery" ? (formData.delivery_location || null) : null,
        send_email_updates: !!formData.send_email_updates,
        payment_marked_by_customer: markedPaid,
        customer_payment_reference: customerRef,
        sessionId,
        company_name: shopname,
      }).unwrap();

      const appliedDiscountAmount =
        (response as any)?.discount_amount !== undefined
          ? Number((response as any).discount_amount)
          : returnDiscountAmount;
      const appliedDiscountLabel =
        (response as any)?.discount_label || returnDiscount?.label || "Return Client Discount";

      const fullFormData = {
        ...enrichedFormData,
        discountAmount: appliedDiscountAmount,
        discountLabel: appliedDiscountLabel,
        receiptToken: response?.receipt_token,
      };

      const savedSnapshot = buildLocalSavedOrderSnapshot({
        orderId: response.order_id,
        shopSlug: shopname,
        shopName: companyData?.name || shopname,
        formData: fullFormData,
        cartData: cart_data,
        response,
        itemsSubtotal,
        deliveryFee: activeDeliveryFee,
        discountAmount: appliedDiscountAmount,
        discountLabel: appliedDiscountLabel,
      });
      saveLocalOrder(savedSnapshot);

      setOrderResponse(response);
      setLastSubmittedFormData(fullFormData);
      toast.success(
        markedPaid
          ? "Guest order placed! Shop owner/manager has been alerted to verify your payment."
          : "Guest order placed successfully!"
      );
      localStorage.removeItem("session_id");
      refetch();

      if (formData.payment_method === "mpesa" && hasMpesaStkCredentials) {
        setIsProcessingMpesa(true);
        setMpesaOrderId(response.order_id);
        await lipaNaMpesaFx({ order_id: response.order_id, token: "", session_id: sessionId }).unwrap();
        setIsProcessingMpesa(false);
        setIsMpesaPaymentInitiated(true);
        setShowMpesaModal(true);
        toast.success("STK Push sent to your phone. Please complete the payment.");
      }
    } catch (error: any) {
      setIsProcessingMpesa(false);
      if (error.data?.error === "Email already exists") {
        toast.error("An account with this email already exists. Please log in.");
        router.push("/login");
      } else {
        const msg = extractErrorMessage(error);
        toast.error(msg);
      }
    }
  };

  const onInvalid = (formErrors: any) => {
    const firstKey = Object.keys(formErrors || {})[0];
    const firstMsg = firstKey ? formErrors[firstKey]?.message : null;
    toast.error(firstMsg || "Please complete all required checkout fields.");
  };

  if (orderResponse && !isMpesaPaymentInitiated) {
    return (
      <OrderSuccessScreen 
        orderId={orderResponse.order_id}
        guestEmail={orderResponse.user_email || orderResponse.email || lastSubmittedFormData?.email}
        guestPassword={orderResponse.generated_password || orderResponse.password}
        receiptToken={orderResponse.receipt_token}
        cartData={lastCartData}
        formData={lastSubmittedFormData}
        shopname={shopname}
        paymentStatus={mpesaOrderDetails?.payment_status || orderResponse.payment_status}
        companyData={companyData}
      />
    );
  }

  if (!cartLoading && (!cart_data?.items || cart_data.items.length === 0) && localOrders.length > 0 && !isMpesaPaymentInitiated) {
    return (
      <Box sx={{ maxWidth: 820, mx: "auto", py: 2 }}>
        <Paper
          sx={{
            p: { xs: 3, md: 4 },
            borderRadius: "24px",
            border: "1px solid rgba(16,185,129,0.25)",
            boxShadow: "0 12px 32px rgba(0,0,0,0.04)",
          }}
        >
          <Alert severity="success" sx={{ mb: 3, borderRadius: "14px" }}>
            <Typography variant="subtitle2" sx={{ fontWeight: 800 }}>
              Your order has already been placed!
            </Typography>
            <Typography variant="body2">
              Your shopping bag is now empty because this order has already been submitted. Track its live progress below.
            </Typography>
          </Alert>
          <OrderProgressDetails
            order={localOrders[0]}
            onOrderUpdated={(updated) =>
              setLocalOrders((prev) =>
                prev.map((o) => (String(o.orderId) === String(updated.orderId) ? updated : o))
              )
            }
            onOrderRemoved={(removedId) =>
              setLocalOrders((prev) => prev.filter((o) => String(o.orderId) !== String(removedId)))
            }
          />
          <Box sx={{ mt: 3, display: "flex", gap: 2, flexWrap: "wrap" }}>
            <Button
              variant="contained"
              onClick={() => router.push(`/shop/${shopname}`)}
              sx={{ borderRadius: "12px", textTransform: "none", fontWeight: 800 }}
            >
              Continue Shopping
            </Button>
            <Button
              variant="outlined"
              onClick={() => router.push("/orderhistory")}
              sx={{ borderRadius: "12px", textTransform: "none", fontWeight: 700 }}
            >
              View All Saved Orders
            </Button>
          </Box>
        </Paper>
      </Box>
    );
  }

  const getStepContent = (step: number) => {
    switch (step) {
      case 0:
        return (
          <Stack spacing={3}>
            <Box sx={{ borderBottom: "2px solid #f4f4f5", pb: 2 }}>
              <Typography variant="h5" sx={{ fontWeight: 800, color: "#18181b" }}>
                Your Contact Details
              </Typography>
              <Typography variant="body2" sx={{ color: "#71717a", mt: 0.5 }}>
                Enter your details to create a guest order and automatic account.
              </Typography>
            </Box>

            <TextField
              fullWidth
              label="Email Address"
              variant="outlined"
              {...register("email")}
              error={!!errors.email}
              helperText={errors.email?.message}
              type="email"
              InputProps={{ sx: { borderRadius: "12px" } }}
            />

            <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" }, gap: 2.5 }}>
              <TextField
                fullWidth
                label="First Name"
                variant="outlined"
                {...register("firstName")}
                error={!!errors.firstName}
                helperText={errors.firstName?.message}
                InputProps={{ sx: { borderRadius: "12px" } }}
              />
              <TextField
                fullWidth
                label="Last Name"
                variant="outlined"
                {...register("lastName")}
                error={!!errors.lastName}
                helperText={errors.lastName?.message}
                InputProps={{ sx: { borderRadius: "12px" } }}
              />
            </Box>
            <TextField
              fullWidth
              label="Phone Number (Optional - required for M-Pesa)"
              variant="outlined"
              {...register("phoneNumber")}
              error={!!errors.phoneNumber}
              helperText={errors.phoneNumber?.message || "Optional for card/PayPal, required for M-Pesa prompt"}
              InputProps={{ sx: { borderRadius: "12px" } }}
              placeholder="e.g. 0712345678"
            />

            <Box sx={{ display: 'flex', justifyContent: 'flex-end', mt: 1 }}>
              <Button 
                variant="contained" 
                size="large"
                disabled={isStepLoading}
                startIcon={isStepLoading ? <CircularProgress size={18} color="inherit" /> : null}
                onClick={async () => {
                  setIsStepLoading(true);
                  try {
                    const parseResult = step0GuestSchema.safeParse({
                      email: watch("email"),
                      firstName: watch("firstName"),
                      lastName: watch("lastName"),
                      phoneNumber: watch("phoneNumber"),
                    });
                    await new Promise((resolve) => setTimeout(resolve, 350));
                    if (!parseResult.success) {
                      let firstMsg = "";
                      for (const issue of parseResult.error.issues) {
                        const fieldName = issue.path[0] as keyof GuestCheckoutFormData;
                        if (!firstMsg) firstMsg = issue.message;
                        setError(fieldName, { type: issue.code, message: issue.message });
                      }
                      toast.error(firstMsg || "Please enter a valid email address and your full names.");
                      return;
                    }
                    clearErrors(["email", "firstName", "lastName", "phoneNumber"]);
                    handleNext();
                  } catch (e) {
                    console.error("Step navigation error:", e);
                    toast.error("Validation error. Please verify your details.");
                  } finally {
                    setIsStepLoading(false);
                  }
                }}
                sx={{ borderRadius: "12px", textTransform: "none", fontWeight: 700, px: 4 }}
              >
                {isStepLoading ? "Checking..." : "Next Step"}
              </Button>
            </Box>
          </Stack>
        );
      case 1:
        return (
          <Stack spacing={3}>
            <Box sx={{ borderBottom: "2px solid #f4f4f5", pb: 2 }}>
              <Typography variant="h5" sx={{ fontWeight: 800, color: "#18181b" }}>
                Fulfillment & Address
              </Typography>
              <Typography variant="body2" sx={{ color: "#71717a", mt: 0.5 }}>
                Choose your preferred fulfillment method and specify the delivery or pickup details.
              </Typography>
            </Box>

            {/* Fulfillment Type Toggle (Delivery vs Store Pickup) */}
            <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" }, gap: 2 }}>
              {/* Doorstep Delivery Card */}
              <Box
                onClick={() => {
                  setValue("fulfillmentType", "delivery");
                  setValue("pickup_location", null);
                  clearErrors(["pickup_location"]);
                }}
                sx={{
                  border: "2px solid",
                  borderColor: selectedFulfillmentType === "delivery" ? theme.palette.primary.main : "rgba(0,0,0,0.08)",
                  borderRadius: "16px",
                  p: 2.5,
                  display: "flex",
                  alignItems: "flex-start",
                  gap: 2,
                  backgroundColor: selectedFulfillmentType === "delivery" ? alpha(theme.palette.primary.main, 0.04) : "#ffffff",
                  cursor: "pointer",
                  transition: "all 0.2s",
                  "&:hover": { borderColor: theme.palette.primary.main },
                }}
              >
                <Radio checked={selectedFulfillmentType === "delivery"} sx={{ p: 0.5 }} />
                <Box sx={{ flexGrow: 1 }}>
                  <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                    <LocalShippingIcon sx={{ fontSize: "1.3rem", color: selectedFulfillmentType === "delivery" ? theme.palette.primary.main : "text.secondary" }} />
                    <Typography variant="subtitle1" sx={{ fontWeight: 800, color: "#18181b" }}>Doorstep Delivery</Typography>
                  </Box>
                  <Typography variant="caption" sx={{ color: "text.secondary", mt: 0.5, display: "block" }}>
                    Delivered directly to your home or office address
                  </Typography>
                </Box>
              </Box>

              {/* Store Pickup Card */}
              <Box
                onClick={() => {
                  setValue("fulfillmentType", "pickup");
                  setValue("delivery_location", null);
                  clearErrors(["address", "city"]);
                  if (pickupLocations && pickupLocations.length > 0 && !watch("pickup_location")) {
                    const firstStore = pickupLocations[0];
                    setValue("pickup_location", firstStore.id);
                    setValue("address", firstStore.address || "Store Pickup");
                    setValue("city", firstStore.city || "Store Pickup");
                  }
                }}
                sx={{
                  border: "2px solid",
                  borderColor: selectedFulfillmentType === "pickup" ? theme.palette.primary.main : "rgba(0,0,0,0.08)",
                  borderRadius: "16px",
                  p: 2.5,
                  display: "flex",
                  alignItems: "flex-start",
                  gap: 2,
                  backgroundColor: selectedFulfillmentType === "pickup" ? alpha(theme.palette.primary.main, 0.04) : "#ffffff",
                  cursor: "pointer",
                  transition: "all 0.2s",
                  "&:hover": { borderColor: theme.palette.primary.main },
                }}
              >
                <Radio checked={selectedFulfillmentType === "pickup"} sx={{ p: 0.5 }} />
                <Box sx={{ flexGrow: 1 }}>
                  <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                    <StorefrontIcon sx={{ fontSize: "1.3rem", color: selectedFulfillmentType === "pickup" ? theme.palette.primary.main : "text.secondary" }} />
                    <Typography variant="subtitle1" sx={{ fontWeight: 800, color: "#18181b" }}>Store Pickup</Typography>
                  </Box>
                  <Typography variant="caption" sx={{ color: "text.secondary", mt: 0.5, display: "block" }}>
                    {pickupLocations && pickupLocations.length > 0 ? "Collect directly from a shop store" : "Collect in person from the store"}
                  </Typography>
                </Box>
              </Box>
            </Box>

            {/* When Doorstep Delivery is selected */}
            {selectedFulfillmentType === "delivery" && (
              <Stack spacing={2.5}>
                {deliveryLocationsLoading ? (
                  <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                    <CircularProgress size={18} />
                    <Typography variant="caption">Loading delivery routes...</Typography>
                  </Box>
                ) : deliveryLocations && deliveryLocations.length > 0 ? (
                  <Box>
                    <Typography variant="body2" sx={{ fontWeight: 600, mb: 1, color: "text.secondary" }}>
                      Select Delivery Area / Route (Calculates exact delivery fee)
                    </Typography>
                    <Autocomplete
                      options={deliveryLocations}
                      isOptionEqualToValue={(option, value) => option.id === value.id}
                      getOptionLabel={(option) =>
                        `${option.location_name} — Kes ${parseFloat(option.delivery_fee?.toString() || '0').toLocaleString()}`
                      }
                      filterOptions={(options, state) => {
                        const q = state.inputValue.trim().toLowerCase();
                        if (!q) return options;
                        return options.filter(
                          (o) =>
                            (o.location_name || "").toLowerCase().includes(q) ||
                            (o.route || "").toLowerCase().includes(q)
                        );
                      }}
                      value={deliveryLocations.find((d) => d.id === watch("delivery_location")) || null}
                      onChange={(_, newValue) => {
                        setValue("delivery_location", newValue ? newValue.id : null);
                        if (newValue && !watch("city")) {
                          setValue("city", newValue.location_name);
                        }
                      }}
                      slotProps={{
                        paper: {
                          elevation: 8,
                          sx: {
                            backgroundColor: "#ffffff !important",
                            borderRadius: "14px",
                            border: "1px solid #e4e4e7",
                            mt: 0.75,
                            boxShadow: "0 14px 36px rgba(15, 23, 42, 0.16)",
                          },
                        },
                        popper: {
                          sx: { zIndex: 1500 },
                        },
                      }}
                      ListboxProps={{
                        sx: {
                          backgroundColor: "#ffffff",
                          maxHeight: 280,
                          py: 0.5,
                        },
                      }}
                      renderOption={(props, option) => {
                        const { key, ...optionProps } = props as any;
                        const fee = parseFloat(option.delivery_fee?.toString() || "0");
                        return (
                          <Box
                            component="li"
                            key={option.id ?? key}
                            {...optionProps}
                            sx={{
                              display: "flex !important",
                              alignItems: "center",
                              justifyContent: "space-between",
                              gap: 1.5,
                              py: "10px !important",
                              px: "14px !important",
                              borderBottom: "1px solid #f4f4f5",
                              backgroundColor: "#ffffff",
                              "&:last-of-type": { borderBottom: "none" },
                              "&:hover": { backgroundColor: "#f8fafc !important" },
                            }}
                          >
                            <Box sx={{ minWidth: 0, flex: 1 }}>
                              <Typography
                                variant="body2"
                                sx={{ fontWeight: 700, color: "#18181b", textTransform: "capitalize" }}
                                noWrap
                              >
                                {option.location_name}
                              </Typography>
                              {option.route && (
                                <Typography
                                  variant="caption"
                                  sx={{ color: "#71717a", display: "block" }}
                                  noWrap
                                >
                                  {option.route}
                                </Typography>
                              )}
                            </Box>
                            <Chip
                              label={fee > 0 ? `Kes ${fee.toLocaleString()}` : "FREE"}
                              size="small"
                              sx={{
                                flexShrink: 0,
                                fontWeight: 700,
                                fontSize: "0.75rem",
                                backgroundColor: alpha(theme.palette.primary.main, 0.1),
                                color: theme.palette.primary.main,
                              }}
                            />
                          </Box>
                        );
                      }}
                      renderInput={(params) => (
                        <TextField
                          {...params}
                          placeholder="Search your delivery zone / estate (e.g. Kilimani, Westlands, Nairobi CBD...)"
                          variant="outlined"
                          InputProps={{
                            ...params.InputProps,
                            sx: { borderRadius: "12px", backgroundColor: "#ffffff" },
                          }}
                          helperText={
                            selectedDeliveryLocation
                              ? `Selected: ${selectedDeliveryLocation.location_name} (Delivery Fee: Kes ${parseFloat(selectedDeliveryLocation.delivery_fee?.toString() || '0').toLocaleString()})`
                              : "Choose your area to calculate delivery fee"
                          }
                        />
                      )}
                    />
                  </Box>
                ) : null}

                <TextField
                  fullWidth
                  label="Street / Apartment / Delivery Address"
                  variant="outlined"
                  {...register("address")}
                  error={!!errors.address}
                  helperText={errors.address?.message || "e.g. Apartment 4B, Kilimani Road, Gate 3"}
                  InputProps={{ sx: { borderRadius: "12px" } }}
                />

                <TextField
                  fullWidth
                  label="City"
                  variant="outlined"
                  {...register("city")}
                  error={!!errors.city}
                  helperText={errors.city?.message}
                  InputProps={{ sx: { borderRadius: "12px" } }}
                  placeholder="e.g. Nairobi"
                />

                <Controller
                  name="pinnedLocation"
                  control={control}
                  render={({ field }) => (
                    <MapPinWidget value={field.value || ""} onChange={field.onChange} />
                  )}
                />
              </Stack>
            )}

            {/* When Store Pickup is selected */}
            {selectedFulfillmentType === "pickup" && (
              <Stack spacing={2}>
                <Typography variant="body2" sx={{ fontWeight: 600, color: "text.secondary" }}>
                  Select Pickup Store Location
                </Typography>

                {pickupLocationsLoading ? (
                  <CircularProgress size={24} />
                ) : pickupLocations && pickupLocations.length > 0 ? (
                  <RadioGroup
                    value={watch("pickup_location") || ""}
                    onChange={(e) => {
                      const storeId = parseInt(e.target.value);
                      setValue("pickup_location", storeId);
                      const store = pickupLocations.find((p) => p.id === storeId);
                      if (store) {
                        setValue("address", store.address || "Store Pickup");
                        setValue("city", store.city || "Store Pickup");
                      }
                    }}
                  >
                    <Stack spacing={1.5}>
                      {pickupLocations.map((store) => {
                        const isSelected = watch("pickup_location") === store.id;
                        const fee = store.delivery_fee ? parseFloat(store.delivery_fee.toString()) : 0;
                        return (
                          <Box
                            key={store.id}
                            onClick={() => {
                              setValue("pickup_location", store.id);
                              setValue("address", store.address || "Store Pickup");
                              setValue("city", store.city || "Store Pickup");
                            }}
                            sx={{
                              border: "2px solid",
                              borderColor: isSelected ? theme.palette.primary.main : "rgba(0,0,0,0.08)",
                              borderRadius: "14px",
                              p: 2,
                              display: "flex",
                              alignItems: "center",
                              gap: 2,
                              backgroundColor: isSelected ? alpha(theme.palette.primary.main, 0.04) : "#ffffff",
                              cursor: "pointer",
                            }}
                          >
                            <Radio checked={isSelected} value={store.id} sx={{ p: 0.5 }} />
                            <Box sx={{ flexGrow: 1 }}>
                              <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                                <Typography variant="subtitle2" sx={{ fontWeight: 800 }}>
                                  {store.name}
                                </Typography>
                                <Chip
                                  label={fee > 0 ? `Kes ${fee.toLocaleString()}` : "FREE"}
                                  size="small"
                                  color={fee > 0 ? "default" : "success"}
                                  variant="outlined"
                                  sx={{ fontWeight: 700 }}
                                />
                              </Box>
                              {store.address && (
                                <Typography variant="body2" sx={{ color: "text.secondary", mt: 0.25 }}>
                                  {store.address}{store.city ? `, ${store.city}` : ""}
                                </Typography>
                              )}
                              {store.phone_number && (
                                <Typography variant="caption" sx={{ color: "text.secondary", display: "block", mt: 0.25 }}>
                                  Contact: {store.phone_number}
                                </Typography>
                              )}
                            </Box>
                          </Box>
                        );
                      })}
                    </Stack>
                  </RadioGroup>
                ) : (
                  <Paper sx={{ p: 2.5, borderRadius: "12px", backgroundColor: "#fff8e1", border: "1px solid #ffe082" }}>
                    <Typography variant="body2" sx={{ color: "#b78103", fontWeight: 600 }}>
                      No dedicated store pickup locations configured for this shop. You can pick up directly at the shop's main premises or select Doorstep Delivery above.
                    </Typography>
                  </Paper>
                )}

                {errors.pickup_location && (
                  <Typography variant="caption" color="error">
                    {errors.pickup_location.message}
                  </Typography>
                )}
              </Stack>
            )}

            <Box sx={{ display: 'flex', justifyContent: 'space-between', mt: 1 }}>
              <Button variant="outlined" onClick={handleBack} disabled={isStepLoading} sx={{ borderRadius: "12px", textTransform: "none" }}>
                Back
              </Button>
              <Button 
                variant="contained" 
                size="large"
                disabled={isStepLoading}
                startIcon={isStepLoading ? <CircularProgress size={18} color="inherit" /> : null}
                onClick={async () => {
                  setIsStepLoading(true);
                  try {
                    if (selectedFulfillmentType === "delivery") {
                      const addressVal = watch("address");
                      const cityVal = watch("city");
                      let hasError = false;
                      
                      if (!addressVal || typeof addressVal !== "string" || addressVal.trim().length < 3) {
                        setError("address", { type: "manual", message: "Delivery address must be at least 3 characters" });
                        hasError = true;
                      } else {
                        clearErrors("address");
                      }
                      
                      if (!cityVal || typeof cityVal !== "string" || cityVal.trim().length < 2) {
                        setError("city", { type: "manual", message: "City is required" });
                        hasError = true;
                      } else {
                        clearErrors("city");
                      }

                      await new Promise((resolve) => setTimeout(resolve, 350));
                      if (!hasError) {
                        handleNext();
                      } else {
                        toast.error("Please enter your delivery street and city.");
                      }
                    } else {
                      if (pickupLocations && pickupLocations.length > 0 && !watch("pickup_location")) {
                        setError("pickup_location", { type: "manual", message: "Please select a pickup store" });
                        toast.error("Please select a store pickup location.");
                        return;
                      }
                      clearErrors(["pickup_location", "address", "city"]);
                      await new Promise((resolve) => setTimeout(resolve, 350));
                      handleNext();
                    }
                  } finally {
                    setIsStepLoading(false);
                  }
                }}
                sx={{ borderRadius: "12px", textTransform: "none", fontWeight: 700, px: 4 }}
              >
                {isStepLoading ? "Checking..." : "Next Step"}
              </Button>
            </Box>
          </Stack>
        );
      case 2:
        return (
          <Stack spacing={3}>
            <Box sx={{ borderBottom: "2px solid #f4f4f5", pb: 2 }}>
              <Typography variant="h5" sx={{ fontWeight: 800, color: "#18181b" }}>
                Select Payment Method
              </Typography>
              <Typography variant="body2" sx={{ color: "#71717a", mt: 0.5 }}>
                Choose how you would like to settle this order securely.
              </Typography>
            </Box>

            <FormControl component="fieldset" fullWidth>
              {companyDataLoading ? (
                <Box sx={{ display: "flex", alignItems: "center", gap: 2, py: 3 }}>
                  <CircularProgress size={24} />
                  <Typography variant="body2" color="text.secondary">
                    Loading shop payment options...
                  </Typography>
                </Box>
              ) : (
                <RadioGroup
                  row
                  name="guest_payment_method"
                  value={watch("payment_method")}
                  onChange={(e) => setValue("payment_method", e.target.value)}
                >
                  <Box sx={{ display: "grid", gridTemplateColumns: "1fr", gap: 2, width: "100%" }}>
                    {availablePaymentOptions.map((pm) => {
                      const isSelected = watch("payment_method") === pm.value;
                      const IconComponent = pm.icon;
                      return (
                        <Box
                          key={pm.value}
                          onClick={() => setValue("payment_method", pm.value)}
                          sx={{
                            border: "2px solid",
                            borderColor: isSelected ? theme.palette.primary.main : "rgba(0,0,0,0.08)",
                            borderRadius: "16px",
                            p: 2.5,
                            display: "flex",
                            alignItems: "flex-start",
                            gap: 2,
                            backgroundColor: isSelected ? alpha(theme.palette.primary.main, 0.03) : "#ffffff",
                            cursor: "pointer",
                            transition: "all 0.2s",
                            "&:hover": { borderColor: theme.palette.primary.main },
                          }}
                        >
                          <Radio checked={isSelected} sx={{ p: 0.5 }} />
                          <Box sx={{ flexGrow: 1 }}>
                            <Box sx={{ display: "flex", alignItems: "center", gap: 1, flexWrap: "wrap" }}>
                              <IconComponent sx={{ fontSize: "1.3rem", color: isSelected ? theme.palette.primary.main : "text.secondary" }} />
                              <Typography variant="body1" sx={{ fontWeight: 800, color: "#18181b" }}>{pm.label}</Typography>
                              {pm.isManual && (
                                <Chip
                                  label="Direct to Shop"
                                  size="small"
                                  sx={{ fontWeight: 700, height: 22, fontSize: "0.7rem" }}
                                />
                              )}
                            </Box>
                            <Typography variant="caption" sx={{ color: "text.secondary", mt: 0.5, display: "block" }}>{pm.desc}</Typography>
                          </Box>
                        </Box>
                      );
                    })}
                  </Box>
                </RadioGroup>
              )}
            </FormControl>

            {hasMpesaStkCredentials && watch("payment_method") === "mpesa" && (
              <Box sx={{ mt: 1 }}>
                <Typography variant="body2" sx={{ fontWeight: 600, color: "text.secondary", mb: 0.5 }}>
                  M-Pesa Phone Number (for STK Push prompt)
                </Typography>
                <TextField
                  fullWidth
                  variant="outlined"
                  placeholder="e.g. 0712345678 or 254712345678"
                  {...register("phoneNumber")}
                  error={!!errors.phoneNumber}
                  helperText={errors.phoneNumber?.message || "We will trigger the Safaricom PIN prompt on this phone"}
                  InputProps={{ sx: { borderRadius: "12px" } }}
                />
              </Box>
            )}

            {!companyDataLoading && selectedPaymentOption?.isManual && selectedPaymentOption.manualOption && (
              <Stack spacing={2}>
                <ManualPaymentDetailsCard
                  option={selectedPaymentOption.manualOption}
                  amount={totalAmount}
                  shopName={companyData?.name || shopname}
                />
                <Paper
                  variant="outlined"
                  sx={{
                    p: 2,
                    borderRadius: "14px",
                    borderColor: watch("payment_marked_by_customer") ? "#10b981" : "rgba(0,0,0,0.1)",
                    backgroundColor: watch("payment_marked_by_customer") ? "rgba(16,185,129,0.05)" : "#fafafa",
                  }}
                >
                  <FormControlLabel
                    control={
                      <Checkbox
                        checked={!!watch("payment_marked_by_customer")}
                        onChange={(e) => setValue("payment_marked_by_customer", e.target.checked)}
                        color="success"
                      />
                    }
                    label={
                      <Typography variant="body2" sx={{ fontWeight: 700, color: "#18181b" }}>
                        I have already made this payment (alert shop owner/manager to verify)
                      </Typography>
                    }
                  />
                  {watch("payment_marked_by_customer") ? (
                    <Box sx={{ mt: 1.5, pl: 4 }}>
                      <TextField
                        fullWidth
                        size="small"
                        label="M-Pesa Confirmation Code / Reference (Optional)"
                        placeholder="e.g. SHK4X9P2LM"
                        {...register("customer_payment_reference")}
                        helperText="We will alert the shop owner/manager right when you place your order so they can confirm and mark it as Paid."
                        InputProps={{ sx: { borderRadius: "10px", backgroundColor: "#fff" } }}
                      />
                    </Box>
                  ) : (
                    <Typography variant="caption" sx={{ color: "text.secondary", display: "block", pl: 4 }}>
                      You can pay now and check the box above, or place your order first and mark payment as made on the next screen.
                    </Typography>
                  )}
                </Paper>
              </Stack>
            )}

            <FormControlLabel
              control={
                <Checkbox
                  checked={!!watch("send_email_updates")}
                  onChange={(e) => setValue("send_email_updates", e.target.checked)}
                  color="primary"
                />
              }
              label={<Typography variant="body2" sx={{ fontWeight: 600 }}>Send me email updates about my order and delivery</Typography>}
            />

            <Box sx={{ display: 'flex', justifyContent: 'space-between', mt: 1 }}>
              <Button variant="outlined" onClick={handleBack} disabled={isStepLoading} sx={{ borderRadius: "12px", textTransform: "none" }}>
                Back
              </Button>
              <Button 
                variant="contained" 
                size="large"
                disabled={isStepLoading || companyDataLoading}
                startIcon={isStepLoading ? <CircularProgress size={18} color="inherit" /> : null}
                onClick={async () => {
                  if (hasMpesaStkCredentials && watch("payment_method") === "mpesa") {
                    const phone = watch("phoneNumber");
                    if (!phone || phone.replace(/\D/g, '').length < 7) {
                      setError("phoneNumber", { type: "manual", message: "Phone number is required for M-Pesa STK push" });
                      toast.error("Please enter a valid phone number for M-Pesa payment.");
                      return;
                    }
                  }
                  setIsStepLoading(true);
                  try {
                    await new Promise((resolve) => setTimeout(resolve, 350));
                    handleNext();
                  } finally {
                    setIsStepLoading(false);
                  }
                }}
                sx={{ borderRadius: "12px", textTransform: "none", fontWeight: 700, px: 4 }}
              >
                {isStepLoading ? "Proceeding..." : "Review & Confirm"}
              </Button>
            </Box>
          </Stack>
        );
      default:
        // Step 3: Review Order and Pay (Guest)
        return (
          <Stack spacing={4}>
            <Box sx={{ borderBottom: "2px solid #f4f4f5", pb: 2 }}>
              <Typography variant="h5" sx={{ fontWeight: 800, color: "#18181b" }}>
                Review Order & Place
              </Typography>
              <Typography variant="body2" sx={{ color: "#71717a", mt: 0.5 }}>
                Verify your order details below and complete payment.
              </Typography>
            </Box>

            <Paper variant="outlined" sx={{ p: 3, borderRadius: "16px", borderColor: "rgba(0,0,0,0.08)" }}>
              <Stack spacing={2.5} divider={<Divider />}>
                <Box>
                  <Typography variant="subtitle2" sx={{ fontWeight: 800, color: "#71717a", mb: 1, textTransform: "uppercase", fontSize: "0.75rem" }}>
                    Customer Details
                  </Typography>
                  <Typography variant="body1" sx={{ fontWeight: 700 }}>
                    {watch("firstName")} {watch("lastName")}
                  </Typography>
                  <Typography variant="body2" sx={{ color: "text.secondary" }}>
                    Email: {watch("email")}
                  </Typography>
                  <Typography variant="body2" sx={{ color: "text.secondary" }}>
                    Phone: {watch("phoneNumber")}
                  </Typography>
                </Box>

                <Box>
                  <Typography variant="subtitle2" sx={{ fontWeight: 800, color: "#71717a", mb: 1, textTransform: "uppercase", fontSize: "0.75rem" }}>
                    Fulfillment & Destination
                  </Typography>
                  <Typography variant="body1" sx={{ fontWeight: 700 }}>
                    {selectedFulfillmentType === "pickup" ? "Store Pickup" : "Doorstep Delivery"}
                  </Typography>
                  {selectedFulfillmentType === "pickup" ? (
                    <Box sx={{ mt: 0.5 }}>
                      <Typography variant="body2" sx={{ color: "text.secondary" }}>
                        Store: {selectedPickupLocation?.name || "Physical Shop Store"}
                      </Typography>
                      {selectedPickupLocation?.address && (
                        <Typography variant="body2" sx={{ color: "text.secondary" }}>
                          Address: {selectedPickupLocation.address}
                        </Typography>
                      )}
                      <Chip label="Store Pickup" size="small" color="success" variant="outlined" sx={{ mt: 0.5, fontWeight: 700 }} />
                    </Box>
                  ) : (
                    <Box sx={{ mt: 0.5 }}>
                      {selectedDeliveryLocation && (
                        <Typography variant="body2" sx={{ fontWeight: 600, color: "text.secondary" }}>
                          Delivery Area: {selectedDeliveryLocation.location_name} {selectedDeliveryLocation.route ? `(${selectedDeliveryLocation.route})` : ''}
                        </Typography>
                      )}
                      <Typography variant="body2" sx={{ color: "text.secondary" }}>
                        Address: {watch("address")}, {watch("city")}
                      </Typography>
                      {watch("pinnedLocation") && (
                        <Chip 
                          icon={<LocationOnIcon sx={{ fontSize: "1rem !important" }} />}
                          label={`Pinned: ${watch("pinnedLocation")}`}
                          variant="outlined"
                          size="small"
                          sx={{ mt: 1, borderRadius: "6px", fontWeight: 600 }}
                        />
                      )}
                    </Box>
                  )}
                </Box>

                <Box>
                  <Typography variant="subtitle2" sx={{ fontWeight: 800, color: "#71717a", mb: 1, textTransform: "uppercase", fontSize: "0.75rem" }}>
                    Selected Payment Method
                  </Typography>
                  <Stack direction="row" alignItems="center" spacing={1}>
                    <CheckCircleIcon color="success" sx={{ fontSize: "1.15rem" }} />
                    <Typography variant="body1" sx={{ fontWeight: 700 }}>
                      {getPaymentMethodDisplayLabel(watch("payment_method"))}
                    </Typography>
                  </Stack>
                </Box>
              </Stack>
            </Paper>

            {companyDataLoading ? (
              <Typography>Loading shop parameters...</Typography>
            ) : companyData ? (
              <Box>
                {hasMpesaStkCredentials && watch("payment_method") === "mpesa" && (
                  <Paper sx={{ p: 2.5, borderRadius: "12px", borderLeft: "4px solid #4caf50", backgroundColor: "#f8fdf8" }}>
                    <Typography variant="body2" sx={{ fontWeight: 700, color: "#2e7d32" }}>
                      M-Pesa payment STK push will be sent automatically to {watch("phoneNumber")} once you click below.
                    </Typography>
                  </Paper>
                )}

                {selectedPaymentOption?.isManual && selectedPaymentOption.manualOption && (
                  <Stack spacing={2}>
                    <ManualPaymentDetailsCard
                      option={selectedPaymentOption.manualOption}
                      amount={totalAmount}
                      shopName={companyData?.name || shopname}
                    />
                    <Paper
                      variant="outlined"
                      sx={{
                        p: 2,
                        borderRadius: "14px",
                        borderColor: watch("payment_marked_by_customer") ? "#10b981" : "rgba(0,0,0,0.1)",
                        backgroundColor: watch("payment_marked_by_customer") ? "rgba(16,185,129,0.05)" : "#fafafa",
                      }}
                    >
                      <FormControlLabel
                        control={
                          <Checkbox
                            checked={!!watch("payment_marked_by_customer")}
                            onChange={(e) => setValue("payment_marked_by_customer", e.target.checked)}
                            color="success"
                          />
                        }
                        label={
                          <Typography variant="body2" sx={{ fontWeight: 700, color: "#18181b" }}>
                            I have made the payment — alert the shop owner/manager to check &amp; confirm
                          </Typography>
                        }
                      />
                      {watch("payment_marked_by_customer") && (
                        <Box sx={{ mt: 1.5, pl: 4 }}>
                          <TextField
                            fullWidth
                            size="small"
                            label="M-Pesa Confirmation Code / Reference (Optional)"
                            placeholder="e.g. SHK4X9P2LM"
                            {...register("customer_payment_reference")}
                            InputProps={{ sx: { borderRadius: "10px", backgroundColor: "#fff" } }}
                          />
                        </Box>
                      )}
                    </Paper>
                  </Stack>
                )}
              </Box>
            ) : (
              <Typography variant="body2" color="error">Could not retrieve shop checkout parameters.</Typography>
            )}

            <Box sx={{ display: 'flex', justifyContent: 'space-between', mt: 1 }}>
              <Button variant="outlined" onClick={handleBack} sx={{ borderRadius: "12px", textTransform: "none" }}>
                Back to Payment
              </Button>
              <Button
                variant="contained"
                size="large"
                type="submit"
                disabled={isLoading || isProcessingMpesa}
                sx={{
                  borderRadius: "12px",
                  textTransform: "none",
                  fontWeight: 800,
                  px: 4,
                  backgroundColor: theme.palette.primary.main,
                  "&:hover": { backgroundColor: theme.palette.primary.dark },
                }}
              >
                {(isLoading || isProcessingMpesa)
                  ? <CircularProgress size={24} color="inherit" />
                  : (hasMpesaStkCredentials && watch("payment_method") === "mpesa")
                  ? "Place Order & Pay"
                  : watch("payment_marked_by_customer")
                  ? "Place Order & Notify Shop"
                  : "Place Order"}
              </Button>
            </Box>
          </Stack>
        );
    }
  };

  return (
    <Box>
      {localOrders.length > 0 && (
        <RecentLocalOrdersBanner
          orders={localOrders}
          title="Recent Order Placed in This Browser"
          subtitle="You already have a recent order with this shop. Click below to check its live progress."
          onOrdersChanged={setLocalOrders}
        />
      )}
      <Grid container spacing={4} size={{ xs: 12, md: 7 }}>
        <Box sx={{ width: "100%" }}>
          <CheckoutStepCard sx={{ mb: 4, py: 3 }}>
            <Stepper activeStep={activeStep} alternativeLabel>
              {steps.map((label) => (
                <Step key={label}>
                  <StepLabel
                    StepIconProps={{
                      sx: {
                        "&.Mui-active": { color: theme.palette.primary.main },
                        "&.Mui-completed": { color: theme.palette.primary.main },
                      },
                    }}
                  >
                    {label}
                  </StepLabel>
                </Step>
              ))}
            </Stepper>
          </CheckoutStepCard>

          <form onSubmit={handleSubmit(onSubmit, onInvalid)}>{getStepContent(activeStep)}</form>
        </Box>

      {/* Order Summary Sidebar */}
      <Box>
        <SummarySideCard>
          <Typography variant="h5" sx={{ fontWeight: 800, color: "#18181b", mb: 3 }}>
            Order Summary
          </Typography>

          <Stack spacing={2} sx={{ mb: 3 }}>
            <Box sx={{ display: "flex", justifyContent: "space-between" }}>
              <Typography color="text.secondary">Items Subtotal</Typography>
              <Typography sx={{ fontWeight: 700, color: "#18181b" }}>Kes {itemsSubtotal.toLocaleString()}</Typography>
            </Box>

            {returnDiscountAmount > 0 && (
              <Box
                sx={{
                  p: 1.5,
                  borderRadius: "12px",
                  bgcolor: "rgba(16, 185, 129, 0.08)",
                  border: "1px solid rgba(16, 185, 129, 0.25)",
                }}
              >
                <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <Typography variant="body2" sx={{ fontWeight: 700, color: "#047857" }}>
                    {returnDiscount?.label || "Return Client Discount"}
                  </Typography>
                  <Typography variant="body2" sx={{ fontWeight: 800, color: "#047857" }}>
                    - Kes {returnDiscountAmount.toLocaleString()}
                  </Typography>
                </Box>
                <Typography variant="caption" sx={{ color: "#065f46", display: "block", mt: 0.25 }}>
                  Welcome back! Applied automatically to your order.
                </Typography>
              </Box>
            )}

            <Box sx={{ display: "flex", justifyContent: "space-between" }}>
              <Typography color="text.secondary">Delivery / Shipping</Typography>
              <Typography sx={{ fontWeight: 700, color: activeDeliveryFee > 0 ? "#18181b" : "#10b981" }}>
                {activeDeliveryFee > 0 ? `Kes ${activeDeliveryFee.toLocaleString()}` : "FREE"}
              </Typography>
            </Box>

            <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", pt: 1, borderTop: "1px solid rgba(0,0,0,0.06)" }}>
              <Typography variant="h6" sx={{ fontWeight: 800, color: "#18181b" }}>Total</Typography>
              <Typography variant="h4" sx={{ fontWeight: 900, color: theme.palette.primary.main }}>
                Kes {totalAmount.toLocaleString()}
              </Typography>
            </Box>
          </Stack>
        </SummarySideCard>
      </Box>

      {/* M-Pesa Payment Modal */}
      <Dialog open={showMpesaModal} onClose={() => setShowMpesaModal(false)} maxWidth="sm" fullWidth>
        <DialogTitle sx={{ fontWeight: 800 }}>
          Complete M-Pesa Payment
          <IconButton
            aria-label="close"
            onClick={() => setShowMpesaModal(false)}
            sx={{ position: 'absolute', right: 12, top: 12, color: (theme) => theme.palette.grey[500] }}
          >
            <CloseIcon />
          </IconButton>
        </DialogTitle>
        <DialogContent dividers sx={{ textAlign: 'center', p: 4 }}>
          <CircularProgress sx={{ mb: 3 }} size={50} />
          <Typography variant="h6" sx={{ fontWeight: 700 }} gutterBottom>
            Please check your phone for an M-Pesa STK Push notification.
          </Typography>
          <Typography variant="body2" color="textSecondary" sx={{ maxWidth: "80%", mx: "auto", mb: 3 }}>
            Complete the payment prompt by entering your M-Pesa PIN on your phone to finalize your order.
          </Typography>
          <Button
            variant="outlined"
            color="secondary"
            onClick={() => {
              setShowMpesaModal(false);
              setIsMpesaPaymentInitiated(false);
              setMpesaOrderId(null);
              router.push(`/shop/${shopname}`);
            }}
            sx={{ borderRadius: "12px", px: 3, textTransform: "none" }}
          >
            Cancel & Return to Shop
          </Button>
        </DialogContent>
      </Dialog>
      </Grid>
    </Box>
  );
};

function Checkout() {
  const router = useRouter();
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const theme = useTheme();
  const [shopname, setShopName] = useState("techend");

  useEffect(() => {
    const queryShop = typeof router.query.shop === "string" ? router.query.shop : (typeof router.query.shopname === "string" ? router.query.shopname : null);
    if (queryShop) {
      setShopName(queryShop);
      Cookies.set("shopname", queryShop, { expires: 7, sameSite: "Lax" });
      return;
    }
    const cookieShop = Cookies.get("shopname");
    if (cookieShop) {
      setShopName(cookieShop);
    }
  }, [router.query]);

  useEffect(() => {
    const token = Cookies.get("access");
    if (token) {
      setIsAuthenticated(true);
    }
  }, []);

  return (
    <Box sx={{ minHeight: "100vh", backgroundColor: "#fafafa", pb: 12 }}>
      {/* Header Banner */}
      <Box
        sx={{
          backgroundColor: "#ffffff",
          borderBottom: `1px solid ${alpha(theme.palette.divider, 0.08)}`,
          py: { xs: 3, md: 4 },
          mb: { xs: 4, md: 5 },
        }}
      >
        <Container maxWidth="lg">
          <Breadcrumbs sx={{ mb: 1.5, fontSize: "0.85rem" }}>
            <Link underline="hover" color="text.secondary" href="/">Home</Link>
            <Link underline="hover" color="text.secondary" href={`/shop/${shopname}`}>Storefront</Link>
            <Link underline="hover" color="text.secondary" href="/cart">Cart</Link>
            <Typography color={theme.palette.primary.main} sx={{ fontWeight: 600 }}>Secure Checkout</Typography>
          </Breadcrumbs>

          <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 2 }}>
            <Box>
              <Typography variant="h3" sx={{ fontWeight: 800, color: "#18181b", fontSize: { xs: "1.8rem", md: "2.4rem" }, mb: 0.5 }}>
                Checkout
              </Typography>
              <Typography variant="body2" sx={{ color: "#71717a", fontWeight: 500 }}>
                Complete your order safely with SSL encrypted security
              </Typography>
            </Box>

            <Chip
              icon={<LockOutlinedIcon sx={{ fontSize: "1rem !important", color: `${theme.palette.primary.main} !important` }} />}
              label="256-Bit SSL Encrypted"
              variant="outlined"
              sx={{ borderRadius: "30px", fontWeight: 600, px: 1, py: 2.2, borderColor: alpha(theme.palette.primary.main, 0.3) }}
            />
          </Box>
        </Container>
      </Box>

      <Container maxWidth="lg">
        {isAuthenticated ? <AuthenticatedCheckout /> : <GuestCheckout />}
      </Container>
    </Box>
  );
}

export default Checkout;
