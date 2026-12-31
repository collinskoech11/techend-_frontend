"use client";

import React, { useEffect, useState, useMemo } from "react";
import Cookies from "js-cookie";
import toast from "react-hot-toast";
import {
  Box,
  Paper,
  Typography,
  Button,
  Chip,
  Stack,
  Divider,
  Dialog,
  DialogTitle,
  DialogContent,
  IconButton,
  Stepper,
  Step,
  StepLabel,
  CircularProgress,
  Alert,
  TextField,
  alpha,
  useTheme,
} from "@mui/material";
import CloseIcon from "@mui/icons-material/Close";
import CheckCircleIcon from "@mui/icons-material/CheckCircle";
import RefreshIcon from "@mui/icons-material/Refresh";
import LocalShippingIcon from "@mui/icons-material/LocalShipping";
import StorefrontIcon from "@mui/icons-material/Storefront";
import ReceiptLongIcon from "@mui/icons-material/ReceiptLong";
import NotificationsActiveIcon from "@mui/icons-material/NotificationsActive";
import Inventory2OutlinedIcon from "@mui/icons-material/Inventory2Outlined";
import DeleteOutlineIcon from "@mui/icons-material/DeleteOutline";

import {
  LocalSavedOrder,
  updateLocalOrder,
  removeLocalOrder,
} from "@/utils/localOrders";
import {
  useTrackOrderQuery,
  useMarkOrderPaymentMadeMutation,
  useGetCompanyBySlugQuery,
} from "@/Api/services";
import {
  ManualPaymentDetailsCard,
  getCompanyManualPaymentOptions,
  getPaymentMethodDisplayLabel,
  isManualPaymentMethod,
} from "@/Components/ManualPaymentCard";
import { downloadOrderReceiptPdf } from "@/utils/receiptPdf";

export const getPaymentBadgeColors = (status?: string) => {
  const s = (status || "").toLowerCase();
  if (s === "paid") {
    return { bg: "rgba(16, 185, 129, 0.12)", color: "#059669", border: "rgba(16, 185, 129, 0.3)", label: "Paid" };
  }
  if (s === "awaiting confirmation") {
    return { bg: "rgba(245, 158, 11, 0.14)", color: "#b45309", border: "rgba(245, 158, 11, 0.35)", label: "Awaiting Confirmation" };
  }
  if (s === "partial") {
    return { bg: "rgba(59, 130, 246, 0.12)", color: "#2563eb", border: "rgba(59, 130, 246, 0.3)", label: "Partially Paid" };
  }
  if (s === "cancelled") {
    return { bg: "rgba(239, 68, 68, 0.1)", color: "#dc2626", border: "rgba(239, 68, 68, 0.25)", label: "Cancelled" };
  }
  return { bg: "rgba(113, 113, 122, 0.1)", color: "#52525b", border: "rgba(113, 113, 122, 0.25)", label: status || "Pending" };
};

export const getShippingBadgeColors = (status?: string, fulfillmentType?: string) => {
  const s = (status || "").toLowerCase();
  const isPickup = fulfillmentType === "pickup";
  if (s === "delivered") {
    return {
      bg: "rgba(16, 185, 129, 0.12)",
      color: "#059669",
      border: "rgba(16, 185, 129, 0.3)",
      label: isPickup ? "Collected / Delivered" : "Delivered",
    };
  }
  if (s === "shipping") {
    return {
      bg: "rgba(59, 130, 246, 0.12)",
      color: "#2563eb",
      border: "rgba(59, 130, 246, 0.3)",
      label: isPickup ? "Ready for Pickup" : "Out for Delivery",
    };
  }
  if (s === "cancelled") {
    return {
      bg: "rgba(239, 68, 68, 0.1)",
      color: "#dc2626",
      border: "rgba(239, 68, 68, 0.25)",
      label: "Cancelled",
    };
  }
  return {
    bg: "rgba(245, 158, 11, 0.12)",
    color: "#b45309",
    border: "rgba(245, 158, 11, 0.3)",
    label: "Preparing Order",
  };
};

const computeProgressStep = (paymentStatus?: string, shippingStatus?: string) => {
  const ship = (shippingStatus || "").toLowerCase();
  const pay = (paymentStatus || "").toLowerCase();
  if (ship === "delivered") return 5;
  if (ship === "shipping") return 3;
  if (pay === "paid") return 2;
  if (pay === "awaiting confirmation") return 1;
  return 1;
};

interface OrderProgressDetailsProps {
  order: LocalSavedOrder;
  onOrderUpdated?: (updated: LocalSavedOrder) => void;
  onOrderRemoved?: (orderId: string) => void;
  compact?: boolean;
}

export const OrderProgressDetails: React.FC<OrderProgressDetailsProps> = ({
  order,
  onOrderUpdated,
  onOrderRemoved,
}) => {
  const theme = useTheme();
  const token = Cookies.get("access") || undefined;
  const [paymentRefInput, setPaymentRefInput] = useState(order.customerPaymentReference || "");
  const [isDownloadingPdf, setIsDownloadingPdf] = useState(false);

  const {
    data: liveOrder,
    isFetching: isRefreshing,
    refetch: refetchLiveOrder,
  } = useTrackOrderQuery(
    {
      order_id: order.orderId,
      token,
      receipt_token: order.receiptToken,
      email: order.customerEmail,
    },
    {
      skip: !order?.orderId,
      pollingInterval: 10000,
      refetchOnMountOrArgChange: true,
      refetchOnFocus: true,
      refetchOnReconnect: true,
    }
  );

  const effectiveShopSlug = liveOrder?.company_slug || order.shopSlug;
  const { data: companyData } = useGetCompanyBySlugQuery(effectiveShopSlug, {
    skip: !effectiveShopSlug,
  });

  const [markOrderPaymentMade, { isLoading: isMarkingPaid }] = useMarkOrderPaymentMadeMutation();

  // Merge live backend progress with locally saved snapshot
  const merged: LocalSavedOrder = useMemo(() => {
    if (!liveOrder) return order;
    return {
      ...order,
      shopName: liveOrder.company_name || order.shopName,
      shopSlug: liveOrder.company_slug || order.shopSlug,
      customerName: liveOrder.customer_name || order.customerName,
      customerEmail: liveOrder.customer_email || order.customerEmail,
      customerPhone: liveOrder.customer_phone || order.customerPhone,
      paymentStatus: liveOrder.payment_status || order.paymentStatus,
      shippingStatus: liveOrder.shipping_status || order.shippingStatus,
      paymentMethod: liveOrder.payment_method || order.paymentMethod,
      paymentMarkedByCustomer:
        liveOrder.payment_marked_by_customer !== undefined
          ? Boolean(liveOrder.payment_marked_by_customer)
          : order.paymentMarkedByCustomer,
      customerPaymentReference:
        liveOrder.customer_payment_reference || order.customerPaymentReference,
      totalAmount:
        liveOrder.total_amount !== undefined ? Number(liveOrder.total_amount) : order.totalAmount,
      paidAmount:
        liveOrder.paid_amount !== undefined ? Number(liveOrder.paid_amount) : order.paidAmount,
      balance: liveOrder.balance !== undefined ? Number(liveOrder.balance) : order.balance,
      deliveryFee:
        liveOrder.delivery_fee !== undefined ? Number(liveOrder.delivery_fee) : order.deliveryFee,
      discountAmount:
        liveOrder.discount_amount !== undefined
          ? Number(liveOrder.discount_amount)
          : order.discountAmount,
      discountLabel: liveOrder.discount_label || order.discountLabel,
      fulfillmentType: liveOrder.fulfillment_type || order.fulfillmentType,
      pickupLocationName: liveOrder.pickup_location_name || order.pickupLocationName,
      deliveryLocationName: liveOrder.delivery_location_name || order.deliveryLocationName,
      address: liveOrder.address || order.address,
      city: liveOrder.city || order.city,
      riderName: liveOrder.rider_name ?? order.riderName,
      riderPhone: liveOrder.rider_phone ?? order.riderPhone,
      items:
        Array.isArray(liveOrder.items) && liveOrder.items.length > 0
          ? liveOrder.items.map((it: any) => ({
              id: it.id,
              productId: it.product_id,
              title: it.title,
              image: it.image,
              quantity: it.quantity,
              unitPrice: Number(it.unit_price || 0),
              lineTotal: Number(it.line_total || 0),
              isCustomized: Boolean(it.is_customized),
              customizationFee: Number(it.customization_fee || 0),
              customizationNotes: it.customization_notes || "",
            }))
          : order.items,
    };
  }, [liveOrder, order]);

  // Persist refreshed backend status back to localStorage
  useEffect(() => {
    if (!liveOrder) return;
    if (
      liveOrder.payment_status !== order.paymentStatus ||
      liveOrder.shipping_status !== order.shippingStatus ||
      Number(liveOrder.paid_amount ?? order.paidAmount) !== order.paidAmount ||
      (liveOrder.rider_name ?? null) !== (order.riderName ?? null)
    ) {
      const updated = updateLocalOrder(order.orderId, {
        paymentStatus: merged.paymentStatus,
        shippingStatus: merged.shippingStatus,
        paidAmount: merged.paidAmount,
        balance: merged.balance,
        paymentMarkedByCustomer: merged.paymentMarkedByCustomer,
        customerPaymentReference: merged.customerPaymentReference,
        riderName: merged.riderName,
        riderPhone: merged.riderPhone,
        items: merged.items,
      });
      if (updated && onOrderUpdated) {
        onOrderUpdated(updated);
      }
    }
  }, [liveOrder]);

  const payBadge = getPaymentBadgeColors(merged.paymentStatus);
  const shipBadge = getShippingBadgeColors(merged.shippingStatus, merged.fulfillmentType);
  const isPaid = (merged.paymentStatus || "").toLowerCase() === "paid";
  const isAwaiting =
    (merged.paymentStatus || "").toLowerCase() === "awaiting confirmation" ||
    (!isPaid && Boolean(merged.paymentMarkedByCustomer));
  const isCancelled =
    (merged.paymentStatus || "").toLowerCase() === "cancelled" ||
    (merged.shippingStatus || "").toLowerCase() === "cancelled";

  const activeProgressStep = computeProgressStep(merged.paymentStatus, merged.shippingStatus);
  const progressSteps = [
    "Order Placed",
    isPaid ? "Payment Confirmed" : isAwaiting ? "Verifying Payment" : "Awaiting Payment",
    "Preparing Order",
    merged.fulfillmentType === "pickup" ? "Ready for Pickup" : "Out for Delivery",
    merged.fulfillmentType === "pickup" ? "Collected / Delivered" : "Delivered",
  ];

  const manualOptions = useMemo(() => getCompanyManualPaymentOptions(companyData), [companyData]);
  const activeManualOption = useMemo(() => {
    if (!manualOptions.length) return null;
    return manualOptions.find((o) => o.type === merged.paymentMethod) || manualOptions[0];
  }, [manualOptions, merged.paymentMethod]);

  const canMarkManualPayment =
    !isPaid &&
    !isAwaiting &&
    !isCancelled &&
    Boolean(activeManualOption || isManualPaymentMethod(merged.paymentMethod));

  const handleMarkPayment = async () => {
    try {
      const res = await markOrderPaymentMade({
        order_id: merged.orderId,
        token,
        receipt_token: merged.receiptToken,
        email: merged.customerEmail,
        payment_method: merged.paymentMethod || activeManualOption?.type,
        payment_reference: paymentRefInput.trim() || undefined,
      }).unwrap();
      const updated = updateLocalOrder(merged.orderId, {
        paymentStatus: res?.payment_status || "Awaiting Confirmation",
        paymentMarkedByCustomer: true,
        customerPaymentReference: paymentRefInput.trim() || merged.customerPaymentReference,
      });
      if (updated && onOrderUpdated) onOrderUpdated(updated);
      toast.success(res?.detail || "Shop owner/manager has been alerted to verify your payment!");
      refetchLiveOrder();
    } catch (err: any) {
      const msg = err?.data?.detail || err?.data?.error || err?.message || "Could not notify shop.";
      toast.error(typeof msg === "string" ? msg : "Could not notify shop.");
    }
  };

  const handleDownloadReceipt = async () => {
    if (isDownloadingPdf) return;
    setIsDownloadingPdf(true);
    try {
      await downloadOrderReceiptPdf({
        orderId: merged.orderId,
        authToken: token || null,
        receiptToken: merged.receiptToken || null,
        guestEmail: merged.customerEmail || null,
        fallbackData: {
          orderId: merged.orderId,
          shopName: merged.shopName || merged.shopSlug,
          customerName: merged.customerName || "Valued Customer",
          customerPhone: merged.customerPhone || "",
          customerEmail: merged.customerEmail || "",
          paymentMethod: getPaymentMethodDisplayLabel(merged.paymentMethod || ""),
          paymentStatus: merged.paymentStatus || "Pending",
          fulfillmentType: merged.fulfillmentType,
          fulfillmentDetail:
            merged.fulfillmentType === "pickup"
              ? `Pickup Store: ${merged.pickupLocationName || "Shop Location"}`
              : `Delivery Area: ${merged.deliveryLocationName || "Standard Delivery"}`,
          address: [merged.address, merged.city].filter(Boolean).join(", "),
          pinnedLocation: merged.pinnedLocation || "",
          items: merged.items.map((it) => ({
            title: it.title,
            quantity: it.quantity,
            unitPrice: it.unitPrice,
            lineTotal: it.lineTotal,
            customizationNote: it.isCustomized
              ? `Customized (+Kes ${(it.customizationFee || 0).toLocaleString()}/unit)${
                  it.customizationNotes ? ` - ${it.customizationNotes}` : ""
                }`
              : undefined,
          })),
          itemsSubtotal: merged.itemsSubtotal,
          discountAmount: merged.discountAmount,
          discountLabel: merged.discountLabel,
          deliveryFee: merged.deliveryFee,
          orderTotal: merged.totalAmount,
          amountPaid: merged.paidAmount,
          balance: merged.balance,
          isWhitelabeled: Boolean(companyData?.is_whitelabeled),
          primaryColor: companyData?.primary_color || null,
          accentColor: companyData?.secondary_color || companyData?.accent_color || null,
        },
      });
      toast.success("Receipt PDF downloaded!");
    } catch {
      toast.error("Could not download receipt PDF.");
    } finally {
      setIsDownloadingPdf(false);
    }
  };

  return (
    <Stack spacing={3}>
      {/* Header Row */}
      <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 2 }}>
        <Box>
          <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap">
            <Typography variant="h6" sx={{ fontWeight: 900, color: "#18181b" }}>
              Order #{merged.orderId}
            </Typography>
            <Chip
              label={payBadge.label}
              size="small"
              sx={{
                fontWeight: 700,
                backgroundColor: payBadge.bg,
                color: payBadge.color,
                border: `1px solid ${payBadge.border}`,
              }}
            />
            <Chip
              label={shipBadge.label}
              size="small"
              sx={{
                fontWeight: 700,
                backgroundColor: shipBadge.bg,
                color: shipBadge.color,
                border: `1px solid ${shipBadge.border}`,
              }}
            />
          </Stack>
          <Typography variant="caption" sx={{ color: "#71717a", display: "block", mt: 0.5 }}>
            {merged.shopName || merged.shopSlug} • Placed{" "}
            {merged.createdAt ? new Date(merged.createdAt).toLocaleString() : "recently"}
          </Typography>
        </Box>

        <Button
          variant="outlined"
          size="small"
          onClick={() => refetchLiveOrder()}
          disabled={isRefreshing}
          startIcon={isRefreshing ? <CircularProgress size={14} /> : <RefreshIcon />}
          sx={{ borderRadius: "10px", textTransform: "none", fontWeight: 700 }}
        >
          {isRefreshing ? "Updating..." : "Refresh Progress"}
        </Button>
      </Box>

      {/* Progress Stepper */}
      {isCancelled ? (
        <Alert severity="error" sx={{ borderRadius: "14px" }}>
          This order has been cancelled. Contact {merged.shopName || "the shop"} if you have questions.
        </Alert>
      ) : (
        <Paper
          variant="outlined"
          sx={{
            p: { xs: 2, sm: 3 },
            borderRadius: "16px",
            backgroundColor: "#fafafa",
            borderColor: "rgba(0,0,0,0.06)",
          }}
        >
          <Stepper activeStep={activeProgressStep} alternativeLabel>
            {progressSteps.map((label) => (
              <Step key={label}>
                <StepLabel
                  StepIconProps={{
                    sx: {
                      "&.Mui-active": { color: theme.palette.primary.main },
                      "&.Mui-completed": { color: "#10b981" },
                    },
                  }}
                >
                  <Typography variant="caption" sx={{ fontWeight: 700 }}>
                    {label}
                  </Typography>
                </StepLabel>
              </Step>
            ))}
          </Stepper>
        </Paper>
      )}

      {/* Awaiting Confirmation Notice */}
      {isAwaiting && !isPaid && !isCancelled && (
        <Alert
          severity="info"
          icon={<NotificationsActiveIcon />}
          sx={{ borderRadius: "14px" }}
        >
          <Typography variant="subtitle2" sx={{ fontWeight: 800 }}>
            Payment Verification In Progress
          </Typography>
          <Typography variant="body2">
            The shop owner/manager has been notified to verify your payment. Status updates here automatically once confirmed.
          </Typography>
          {merged.customerPaymentReference && (
            <Typography variant="caption" sx={{ display: "block", mt: 0.5, fontWeight: 700 }}>
              Submitted Reference: {merged.customerPaymentReference}
            </Typography>
          )}
        </Alert>
      )}

      {/* Rider Info if assigned */}
      {merged.riderName && (
        <Alert severity="success" icon={<LocalShippingIcon />} sx={{ borderRadius: "14px" }}>
          <Typography variant="body2" sx={{ fontWeight: 700 }}>
            Assigned Rider: {merged.riderName}
            {merged.riderPhone ? ` (${merged.riderPhone})` : ""}
          </Typography>
        </Alert>
      )}

      {/* Manual Payment Notification Action if still unpaid & not yet marked */}
      {canMarkManualPayment && (
        <Paper
          variant="outlined"
          sx={{
            p: 2.5,
            borderRadius: "16px",
            borderColor: alpha(theme.palette.primary.main, 0.35),
          }}
        >
          <Stack spacing={2}>
            {activeManualOption && (
              <ManualPaymentDetailsCard
                option={activeManualOption}
                amount={merged.balance > 0 ? merged.balance : merged.totalAmount}
                orderId={merged.orderId}
                shopName={merged.shopName || merged.shopSlug}
              />
            )}
            <TextField
              fullWidth
              size="small"
              label="M-Pesa Confirmation Code / Reference (Optional)"
              placeholder="e.g. SHK4X9P2LM"
              value={paymentRefInput}
              onChange={(e) => setPaymentRefInput(e.target.value)}
              InputProps={{ sx: { borderRadius: "10px" } }}
            />
            <Button
              variant="contained"
              fullWidth
              disabled={isMarkingPaid}
              onClick={handleMarkPayment}
              startIcon={isMarkingPaid ? <CircularProgress size={16} color="inherit" /> : <CheckCircleIcon />}
              sx={{ borderRadius: "12px", textTransform: "none", fontWeight: 800, py: 1.2 }}
            >
              {isMarkingPaid ? "Notifying Shop..." : "I Have Made the Payment"}
            </Button>
          </Stack>
        </Paper>
      )}

      {/* Fulfillment & Summary */}
      <Paper variant="outlined" sx={{ p: 2.5, borderRadius: "16px", borderColor: "rgba(0,0,0,0.06)" }}>
        <Stack spacing={2} divider={<Divider />}>
          <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr 1fr", sm: "repeat(3, 1fr)" }, gap: 2 }}>
            <Box>
              <Typography variant="caption" sx={{ color: "#71717a", display: "block" }}>
                Total Amount
              </Typography>
              <Typography variant="body1" sx={{ fontWeight: 800 }}>
                Kes {merged.totalAmount.toLocaleString()}
              </Typography>
            </Box>
            <Box>
              <Typography variant="caption" sx={{ color: "#71717a", display: "block" }}>
                Paid
              </Typography>
              <Typography variant="body1" sx={{ fontWeight: 800, color: "#059669" }}>
                Kes {merged.paidAmount.toLocaleString()}
              </Typography>
            </Box>
            <Box>
              <Typography variant="caption" sx={{ color: "#71717a", display: "block" }}>
                Payment Method
              </Typography>
              <Typography variant="body2" sx={{ fontWeight: 700 }}>
                {getPaymentMethodDisplayLabel(merged.paymentMethod)}
              </Typography>
            </Box>
          </Box>

          <Box sx={{ display: "flex", alignItems: "flex-start", gap: 1.5 }}>
            {merged.fulfillmentType === "pickup" ? (
              <StorefrontIcon sx={{ color: theme.palette.primary.main, mt: 0.25 }} />
            ) : (
              <LocalShippingIcon sx={{ color: theme.palette.primary.main, mt: 0.25 }} />
            )}
            <Box>
              <Typography variant="body2" sx={{ fontWeight: 700 }}>
                {merged.fulfillmentType === "pickup"
                  ? `Store Pickup — ${merged.pickupLocationName || "Shop Location"}`
                  : `Delivery${merged.deliveryLocationName ? ` — ${merged.deliveryLocationName}` : ""}`}
              </Typography>
              {(merged.address || merged.city) && (
                <Typography variant="caption" sx={{ color: "#71717a" }}>
                  {[merged.address, merged.city].filter(Boolean).join(", ")}
                </Typography>
              )}
            </Box>
          </Box>

          {merged.items.length > 0 && (
            <Box>
              <Typography variant="caption" sx={{ color: "#71717a", fontWeight: 700, textTransform: "uppercase", display: "block", mb: 1 }}>
                Order Items
              </Typography>
              <Stack spacing={1}>
                {merged.items.map((item) => (
                  <Box key={item.id} sx={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <Box>
                      <Typography variant="body2" sx={{ fontWeight: 700 }}>
                        {item.title} × {item.quantity}
                      </Typography>
                      {item.isCustomized && (
                        <Typography variant="caption" sx={{ color: "#b45309", display: "block" }}>
                          Customized (+Kes {(item.customizationFee || 0).toLocaleString()}/unit)
                          {item.customizationNotes ? ` • ${item.customizationNotes}` : ""}
                        </Typography>
                      )}
                    </Box>
                    <Typography variant="body2" sx={{ fontWeight: 700 }}>
                      Kes {item.lineTotal.toLocaleString()}
                    </Typography>
                  </Box>
                ))}
              </Stack>
            </Box>
          )}
        </Stack>
      </Paper>

      {/* Actions */}
      <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5} justifyContent="space-between">
        <Button
          variant="contained"
          onClick={handleDownloadReceipt}
          disabled={isDownloadingPdf}
          startIcon={isDownloadingPdf ? <CircularProgress size={16} color="inherit" /> : <ReceiptLongIcon />}
          sx={{ borderRadius: "12px", textTransform: "none", fontWeight: 700 }}
        >
          {isDownloadingPdf ? "Preparing PDF..." : "Download Receipt"}
        </Button>

        {onOrderRemoved && (
          <Button
            variant="text"
            color="inherit"
            size="small"
            startIcon={<DeleteOutlineIcon />}
            onClick={() => {
              removeLocalOrder(merged.orderId);
              onOrderRemoved(merged.orderId);
              toast.success("Removed order from this browser.");
            }}
            sx={{ color: "#71717a", textTransform: "none" }}
          >
            Dismiss from Browser
          </Button>
        )}
      </Stack>
    </Stack>
  );
};

interface RecentLocalOrdersBannerProps {
  orders: LocalSavedOrder[];
  title?: string;
  subtitle?: string;
  onOrdersChanged?: (orders: LocalSavedOrder[]) => void;
}

export const RecentLocalOrdersBanner: React.FC<RecentLocalOrdersBannerProps> = ({
  orders,
  title = "Your Order Has Already Been Placed",
  subtitle = "We saved your recent order details in this browser so you can track its live progress anytime.",
  onOrdersChanged,
}) => {
  const theme = useTheme();
  const token = Cookies.get("access") || undefined;
  const [selectedOrder, setSelectedOrder] = useState<LocalSavedOrder | null>(null);

  const rawLatest = orders && orders.length > 0 ? orders[0] : null;
  const { data: liveLatest } = useTrackOrderQuery(
    {
      order_id: rawLatest?.orderId || "",
      token,
      receipt_token: rawLatest?.receiptToken,
      email: rawLatest?.customerEmail,
    },
    {
      skip: !rawLatest?.orderId,
      pollingInterval: 15000,
      refetchOnMountOrArgChange: true,
      refetchOnFocus: true,
      refetchOnReconnect: true,
    }
  );

  useEffect(() => {
    if (!rawLatest || !liveLatest) return;
    if (
      liveLatest.payment_status !== rawLatest.paymentStatus ||
      liveLatest.shipping_status !== rawLatest.shippingStatus ||
      Number(liveLatest.paid_amount ?? rawLatest.paidAmount) !== rawLatest.paidAmount
    ) {
      const updated = updateLocalOrder(rawLatest.orderId, {
        paymentStatus: liveLatest.payment_status || rawLatest.paymentStatus,
        shippingStatus: liveLatest.shipping_status || rawLatest.shippingStatus,
        paidAmount:
          liveLatest.paid_amount !== undefined ? Number(liveLatest.paid_amount) : rawLatest.paidAmount,
        balance: liveLatest.balance !== undefined ? Number(liveLatest.balance) : rawLatest.balance,
        riderName: liveLatest.rider_name ?? rawLatest.riderName,
        riderPhone: liveLatest.rider_phone ?? rawLatest.riderPhone,
      });
      if (updated && onOrdersChanged) {
        onOrdersChanged(
          orders.map((o) => (String(o.orderId) === String(updated.orderId) ? updated : o))
        );
      }
    }
  }, [liveLatest]);

  if (!rawLatest) return null;

  const latest: LocalSavedOrder = liveLatest
    ? {
        ...rawLatest,
        paymentStatus: liveLatest.payment_status || rawLatest.paymentStatus,
        shippingStatus: liveLatest.shipping_status || rawLatest.shippingStatus,
        fulfillmentType: liveLatest.fulfillment_type || rawLatest.fulfillmentType,
      }
    : rawLatest;

  const payBadge = getPaymentBadgeColors(latest.paymentStatus);
  const shipBadge = getShippingBadgeColors(latest.shippingStatus, latest.fulfillmentType);

  return (
    <>
      <Paper
        elevation={0}
        sx={{
          p: { xs: 2.5, sm: 3 },
          mb: 4,
          borderRadius: "20px",
          border: `1.5px solid ${alpha("#10b981", 0.35)}`,
          backgroundColor: "rgba(16, 185, 129, 0.05)",
        }}
      >
        <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 2 }}>
          <Box sx={{ display: "flex", alignItems: "flex-start", gap: 2 }}>
            <Box
              sx={{
                width: 44,
                height: 44,
                borderRadius: "12px",
                backgroundColor: "rgba(16, 185, 129, 0.14)",
                color: "#059669",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0,
              }}
            >
              <Inventory2OutlinedIcon />
            </Box>
            <Box>
              <Typography variant="subtitle1" sx={{ fontWeight: 800, color: "#065f46" }}>
                {title}
              </Typography>
              <Typography variant="body2" sx={{ color: "#3f3f46", mt: 0.25 }}>
                {subtitle}
              </Typography>
              <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" sx={{ mt: 1 }}>
                <Chip
                  label={`Order #${latest.orderId}`}
                  size="small"
                  sx={{ fontWeight: 800, backgroundColor: "#ffffff" }}
                />
                <Chip
                  label={`Kes ${latest.totalAmount.toLocaleString()}`}
                  size="small"
                  sx={{ fontWeight: 700, backgroundColor: "#ffffff" }}
                />
                <Chip
                  label={`Payment: ${payBadge.label}`}
                  size="small"
                  sx={{
                    fontWeight: 700,
                    backgroundColor: payBadge.bg,
                    color: payBadge.color,
                    border: `1px solid ${payBadge.border}`,
                  }}
                />
                <Chip
                  label={`Status: ${shipBadge.label}`}
                  size="small"
                  sx={{
                    fontWeight: 700,
                    backgroundColor: shipBadge.bg,
                    color: shipBadge.color,
                    border: `1px solid ${shipBadge.border}`,
                  }}
                />
              </Stack>
            </Box>
          </Box>

          <Button
            variant="contained"
            onClick={() => setSelectedOrder(latest)}
            sx={{
              borderRadius: "12px",
              textTransform: "none",
              fontWeight: 800,
              px: 3,
              backgroundColor: theme.palette.primary.main,
            }}
          >
            View Order Progress
          </Button>
        </Box>

        {orders.length > 1 && (
          <Box sx={{ mt: 2, pt: 1.5, borderTop: "1px solid rgba(16,185,129,0.2)", display: "flex", gap: 1, flexWrap: "wrap", alignItems: "center" }}>
            <Typography variant="caption" sx={{ color: "#065f46", fontWeight: 700 }}>
              Other saved orders:
            </Typography>
            {orders.slice(1, 5).map((ord) => (
              <Chip
                key={ord.orderId}
                label={`#${ord.orderId} • Kes ${ord.totalAmount.toLocaleString()}`}
                size="small"
                clickable
                onClick={() => setSelectedOrder(ord)}
                sx={{ fontWeight: 700, backgroundColor: "#ffffff" }}
              />
            ))}
          </Box>
        )}
      </Paper>

      <Dialog
        open={Boolean(selectedOrder)}
        onClose={() => setSelectedOrder(null)}
        maxWidth="md"
        fullWidth
        PaperProps={{ sx: { borderRadius: "24px" } }}
      >
        <DialogTitle sx={{ fontWeight: 900, pr: 6 }}>
          Order Progress Tracker
          <IconButton
            aria-label="close"
            onClick={() => setSelectedOrder(null)}
            sx={{ position: "absolute", right: 14, top: 14 }}
          >
            <CloseIcon />
          </IconButton>
        </DialogTitle>
        <DialogContent dividers sx={{ p: { xs: 2.5, sm: 3.5 } }}>
          {selectedOrder && (
            <OrderProgressDetails
              order={selectedOrder}
              onOrderUpdated={(updated) => {
                setSelectedOrder(updated);
                if (onOrdersChanged) {
                  const next = orders.map((o) =>
                    String(o.orderId) === String(updated.orderId) ? updated : o
                  );
                  onOrdersChanged(next);
                }
              }}
              onOrderRemoved={(removedId) => {
                setSelectedOrder(null);
                if (onOrdersChanged) {
                  onOrdersChanged(orders.filter((o) => String(o.orderId) !== String(removedId)));
                }
              }}
            />
          )}
        </DialogContent>
      </Dialog>
    </>
  );
};
