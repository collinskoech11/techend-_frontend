import React, { useState, useEffect } from "react";
import { useRouter } from "next/router";
import Cookies from "js-cookie";
import { useGetCheckoutHistoryQuery, useRateProductMutation } from "@/Api/services";
import {
  Box,
  Button,
  Typography,
  Skeleton,
  Dialog,
  DialogTitle,
  DialogContent,
  IconButton,
  Container,
  alpha,
  useTheme,
  Stack,
  Paper,
  Divider,
  Rating,
  CircularProgress,
  Chip,
  Grid,
  useMediaQuery,
} from "@mui/material";
import OrderDetailsCard from "@/Components/OrderDetailsCard";
import CloseIcon from '@mui/icons-material/Close';
import ShoppingBagOutlinedIcon from "@mui/icons-material/ShoppingBagOutlined";
import HistoryToggleOffOutlinedIcon from "@mui/icons-material/HistoryToggleOffOutlined";
import LockOutlinedIcon from "@mui/icons-material/LockOutlined";
import LocalShippingOutlinedIcon from "@mui/icons-material/LocalShippingOutlined";
import CreditCardOutlinedIcon from "@mui/icons-material/CreditCardOutlined";
import ReceiptLongIcon from "@mui/icons-material/ReceiptLong";
import LocationOnIcon from '@mui/icons-material/LocationOn';
import { ProductImage } from "@/StyledComponents/Products";
import { PickupLocation } from "@/Types";
import Link from "next/link";
import toast from "react-hot-toast";
import { downloadOrderReceiptPdf } from "@/utils/receiptPdf";
import { getLocalOrders, LocalSavedOrder } from "@/utils/localOrders";
import {
  OrderProgressDetails,
  RecentLocalOrdersBanner,
  getPaymentBadgeColors,
  getShippingBadgeColors,
} from "@/Components/LocalOrderProgressModal";

const ProductRatingWidget: React.FC<{ productId: number; initialRating: number | null }> = ({
  productId,
  initialRating,
}) => {
  const [rating, setRating] = useState<number | null>(initialRating);
  const [rateProduct, { isLoading }] = useRateProductMutation();
  const token = Cookies.get("access");

  const handleRatingChange = async (_: any, newValue: number | null) => {
    if (!newValue || !token) return;
    setRating(newValue);
    try {
      await rateProduct({ product_id: productId, rating: newValue, token }).unwrap();
      toast.success("Thank you for rating this product!");
    } catch (err: any) {
      toast.error(err?.data?.error || "Could not submit rating. Make sure you bought this product.");
      setRating(initialRating);
    }
  };

  return (
    <Box sx={{ display: "flex", alignItems: "center", gap: 1, mt: 0.5 }}>
      <Typography variant="caption" sx={{ color: "#71717a", fontWeight: 600 }}>
        {rating ? "Your rating:" : "Rate this item:"}
      </Typography>
      {isLoading ? (
        <CircularProgress size={14} thickness={5} />
      ) : (
        <Rating
          name={`rating-${productId}`}
          value={rating}
          onChange={handleRatingChange}
          size="small"
          disabled={!token}
          sx={{
            "& .MuiRating-iconFilled": {
              color: "#fbbf24",
            },
          }}
        />
      )}
    </Box>
  );
};

function OrderHistory() {
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down("md"));
  const router = useRouter();
  const token = Cookies.get("access");
  const [mounted, setMounted] = useState(false);
  const [selectedOrder, setSelectedOrder] = useState<any>(null);
  const [localOrders, setLocalOrders] = useState<LocalSavedOrder[]>([]);
  const [selectedLocalOrder, setSelectedLocalOrder] = useState<LocalSavedOrder | null>(null);
  const hasAutoSelectedOrderRef = React.useRef(false);
  const hasAutoSelectedLocalRef = React.useRef(false);

  useEffect(() => {
    setMounted(true);
    const syncLocal = () => {
      const saved = getLocalOrders();
      setLocalOrders(saved);
      setSelectedLocalOrder((prev) => {
        if (!saved.length) return null;
        if (prev) {
          const found = saved.find((o) => String(o.orderId) === String(prev.orderId));
          return found || null;
        }
        return null;
      });
    };
    syncLocal();
    window.addEventListener("sj-local-orders-updated", syncLocal);
    return () => window.removeEventListener("sj-local-orders-updated", syncLocal);
  }, []);

  // Auto-select the first locally saved order on desktop only (on mobile, open in a dialog when tapped)
  useEffect(() => {
    if (mounted && !isMobile && localOrders.length > 0 && !selectedLocalOrder && !hasAutoSelectedLocalRef.current) {
      hasAutoSelectedLocalRef.current = true;
      setSelectedLocalOrder(localOrders[0]);
    }
  }, [mounted, isMobile, localOrders, selectedLocalOrder]);

  const {
    data: checkout_data,
    isLoading: checkout_loading,
  } = useGetCheckoutHistoryQuery(
    { token: token || "" },
    {
      skip: !token,
      pollingInterval: 15000,
      refetchOnMountOrArgChange: true,
      refetchOnFocus: true,
      refetchOnReconnect: true,
    }
  );

  const [mapOpen, setMapOpen] = useState(false);
  const [selectedLocationForMap, setSelectedLocationForMap] = useState<PickupLocation | null>(null);
  const [downloadingOrderId, setDownloadingOrderId] = useState<number | null>(null);

  const handleDownloadOrderReceipt = async (order: any) => {
    if (!order || downloadingOrderId === order.id) return;
    setDownloadingOrderId(order.id);
    try {
      const items = (order.cart?.items || []).map((ci: any) => {
        const unitPrice = Number(ci.unit_price ?? (ci.product?.on_sale ? ci.product?.discounted_price : ci.product?.price) ?? 0);
        const qty = Number(ci.quantity || 1);
        return {
          title: ci.product?.title || "Item",
          quantity: qty,
          unitPrice,
          lineTotal: Number(ci.line_total ?? unitPrice * qty),
        };
      });
      const itemsSubtotal = items.reduce((sum: number, i: any) => sum + i.lineTotal, 0);
      const totalAmount = Number(order.total_amount || itemsSubtotal);
      const isPaid = String(order.payment_status || "").toLowerCase() === "paid";
      await downloadOrderReceiptPdf({
        orderId: order.id,
        authToken: token || null,
        guestEmail: order.email || null,
        fallbackData: {
          orderId: order.id,
          shopName: order.company_name || "SokoJunction",
          customerName: `${order.firstName || ""} ${order.lastName || ""}`.trim() || "Valued Customer",
          customerPhone: order.phoneNumber || "",
          customerEmail: order.email || "",
          paymentMethod: order.payment_method || "",
          paymentStatus: order.payment_status || "Pending",
          fulfillmentType: order.pickup_location && !order.delivery_location ? "pickup" : "delivery",
          fulfillmentDetail: order.pickup_location?.name
            ? `Pickup Store: ${order.pickup_location.name}`
            : order.delivery_location?.location_name
            ? `Delivery Area: ${order.delivery_location.location_name}`
            : "Standard Fulfillment",
          address: [order.address, order.city].filter(Boolean).join(", "),
          items,
          itemsSubtotal,
          discountAmount: Number(order.discount_amount || 0),
          discountLabel: order.discount_label || undefined,
          deliveryFee: Number(order.delivery_fee || 0),
          orderTotal: totalAmount,
          amountPaid: isPaid ? totalAmount : 0,
          balance: isPaid ? 0 : totalAmount,
        },
      });
      toast.success("Receipt PDF downloaded!");
    } catch {
      toast.error("Could not download receipt PDF.");
    } finally {
      setDownloadingOrderId(null);
    }
  };

  const handleViewMap = (location: PickupLocation) => {
    setSelectedLocationForMap(location);
    setMapOpen(true);
  };

  const ordersList = Array.isArray(checkout_data)
    ? checkout_data
    : (checkout_data?.results || []);

  // Sync selected order with refetched/updated data if matching ID is found
  useEffect(() => {
    if (selectedOrder && checkout_data) {
      const updated = ordersList.find((o: any) => o.id === selectedOrder.id);
      if (updated) {
        setSelectedOrder(updated);
      }
    }
  }, [checkout_data]);

  // Open the most recent order by default on desktop only (on mobile, tap an order to open it in a dialog)
  useEffect(() => {
    if (mounted && !isMobile && ordersList.length > 0 && !selectedOrder && !hasAutoSelectedOrderRef.current) {
      hasAutoSelectedOrderRef.current = true;
      setSelectedOrder(ordersList[0]);
    }
  }, [mounted, isMobile, checkout_data, selectedOrder]);

  const SkeletonItem = () => (
    <Box
      sx={{
        mb: 2,
        borderRadius: "20px",
        p: 2.5,
        border: `1.5px solid ${alpha(theme.palette.divider, 0.08)}`,
        backgroundColor: "#ffffff",
      }}
    >
      <Box sx={{ display: "flex", gap: 1, mb: 1 }}>
        <Skeleton variant="rectangular" width={70} height={20} sx={{ borderRadius: "4px" }} />
        <Skeleton variant="rectangular" width={60} height={20} sx={{ borderRadius: "4px" }} />
      </Box>
      <Skeleton variant="text" width="50%" sx={{ mb: 1 }} />
      <Skeleton variant="text" width="30%" />
    </Box>
  );

  const getPaymentChipStyle = (status: string) => {
    if (status.toLowerCase() === "paid") {
      return {
        backgroundColor: "rgba(16, 185, 129, 0.08)",
        color: "#059669",
        border: "1px solid rgba(16, 185, 129, 0.2)",
      };
    }
    return {
      backgroundColor: "rgba(245, 158, 11, 0.08)",
      color: "#d97706",
      border: "1px solid rgba(245, 158, 11, 0.2)",
    };
  };

  const getShippingChipStyle = (shippingStatus?: string, cartStatus?: number, isPickup?: boolean) => {
    const normalized = (shippingStatus || "").toLowerCase();
    if (normalized === "delivered" || (!normalized && cartStatus === 2)) {
      return {
        label: isPickup ? "Collected / Delivered" : "Delivered",
        style: {
          backgroundColor: "rgba(16, 185, 129, 0.08)",
          color: "#059669",
          border: "1px solid rgba(16, 185, 129, 0.2)",
        }
      };
    }
    if (normalized === "shipping") {
      return {
        label: isPickup ? "Ready for Pickup" : "Out for Delivery",
        style: {
          backgroundColor: "rgba(59, 130, 246, 0.08)",
          color: "#2563eb",
          border: "1px solid rgba(59, 130, 246, 0.2)",
        }
      };
    }
    if (normalized === "cancelled") {
      return {
        label: "Cancelled",
        style: {
          backgroundColor: "rgba(239, 68, 68, 0.08)",
          color: "#dc2626",
          border: "1px solid rgba(239, 68, 68, 0.2)",
        }
      };
    }
    return {
      label: "Preparing Order",
      style: {
        backgroundColor: "rgba(245, 158, 11, 0.08)",
        color: "#d97706",
        border: "1px solid rgba(245, 158, 11, 0.2)",
      }
    };
  };

  if (!mounted) {
    return (
      <Box sx={{ minHeight: "100vh", backgroundColor: "#fafafa", p: 4 }}>
        <Container maxWidth="lg">
          {Array.from({ length: 3 }).map((_, index) => (
            <SkeletonItem key={index} />
          ))}
        </Container>
      </Box>
    );
  }

  // Guest view: show locally saved browser orders if any exist, otherwise prompt to log in
  if (!token) {
    if (localOrders.length > 0) {
      return (
        <Box sx={{ minHeight: "100vh", backgroundColor: "#fafafa", pb: 12 }}>
          <Box
            sx={{
              backgroundColor: "#ffffff",
              borderBottom: `1px solid ${alpha(theme.palette.divider, 0.08)}`,
              py: { xs: 4, md: 5 },
              mb: { xs: 4, md: 5 },
            }}
          >
            <Container maxWidth="lg">
              <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 2 }}>
                <Box sx={{ display: "flex", alignItems: "center", gap: 2 }}>
                  <HistoryToggleOffOutlinedIcon sx={{ fontSize: "2.5rem", color: theme.palette.primary.main }} />
                  <Box>
                    <Typography variant="h3" sx={{ fontWeight: 800, color: "#18181b", fontSize: { xs: "1.8rem", md: "2.3rem" }, mb: 0.5 }}>
                      Your Placed Orders
                    </Typography>
                    <Typography variant="body2" sx={{ color: "#71717a", fontWeight: 500 }}>
                      Saved locally in this browser — view live payment &amp; delivery progress anytime
                    </Typography>
                  </Box>
                </Box>
                <Button
                  variant="outlined"
                  onClick={() => router.push("/login?redirect=orderhistory")}
                  sx={{ borderRadius: "30px", px: 3, textTransform: "none", fontWeight: 700 }}
                >
                  Log In for Account History
                </Button>
              </Box>
            </Container>
          </Box>

          <Container maxWidth="lg">
            <Box
              sx={{
                display: "grid",
                gridTemplateColumns: { xs: "1fr", md: "360px 1fr" },
                gap: 4,
                alignItems: "start",
              }}
            >
              <Stack spacing={2}>
                {localOrders.map((ord) => {
                  const isActive = selectedLocalOrder && String(selectedLocalOrder.orderId) === String(ord.orderId);
                  const payBadge = getPaymentBadgeColors(ord.paymentStatus);
                  const shipBadge = getShippingBadgeColors(ord.shippingStatus, ord.fulfillmentType);
                  return (
                    <Paper
                      key={ord.orderId}
                      onClick={() => setSelectedLocalOrder(ord)}
                      sx={{
                        p: 2.5,
                        borderRadius: "20px",
                        cursor: "pointer",
                        border: "2px solid",
                        borderColor: isActive ? theme.palette.primary.main : "rgba(0,0,0,0.06)",
                        backgroundColor: isActive ? alpha(theme.palette.primary.main, 0.03) : "#ffffff",
                        transition: "all 0.2s",
                      }}
                    >
                      <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", mb: 1 }}>
                        <Typography variant="subtitle1" sx={{ fontWeight: 800 }}>
                          Order #{ord.orderId}
                        </Typography>
                        <Typography variant="subtitle2" sx={{ fontWeight: 800, color: theme.palette.primary.main }}>
                          Kes {ord.totalAmount.toLocaleString()}
                        </Typography>
                      </Box>
                      <Typography variant="caption" sx={{ color: "#71717a", display: "block", mb: 1.5 }}>
                        {ord.shopName || ord.shopSlug} • {ord.createdAt ? new Date(ord.createdAt).toLocaleDateString() : "Recent"}
                      </Typography>
                      <Stack direction="row" spacing={1} flexWrap="wrap">
                        <Chip
                          label={payBadge.label}
                          size="small"
                          sx={{
                            fontWeight: 700,
                            fontSize: "0.72rem",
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
                            fontSize: "0.72rem",
                            backgroundColor: shipBadge.bg,
                            color: shipBadge.color,
                            border: `1px solid ${shipBadge.border}`,
                          }}
                        />
                      </Stack>
                    </Paper>
                  );
                })}
              </Stack>

              {!isMobile && (
                <Paper
                  sx={{
                    p: { xs: 2.5, md: 4 },
                    borderRadius: "24px",
                    border: "1px solid rgba(0,0,0,0.06)",
                    boxShadow: "0 12px 32px rgba(0,0,0,0.03)",
                  }}
                >
                  {selectedLocalOrder && (
                    <OrderProgressDetails
                      order={selectedLocalOrder}
                      onOrderUpdated={(updated) => {
                        setSelectedLocalOrder(updated);
                        setLocalOrders((prev) =>
                          prev.map((o) => (String(o.orderId) === String(updated.orderId) ? updated : o))
                        );
                      }}
                      onOrderRemoved={(removedId) => {
                        const remaining = localOrders.filter((o) => String(o.orderId) !== String(removedId));
                        setLocalOrders(remaining);
                        setSelectedLocalOrder(remaining[0] || null);
                      }}
                    />
                  )}
                </Paper>
              )}
            </Box>
          </Container>

          {/* Mobile Dialog for Saved Browser Order Details */}
          <Dialog
            open={isMobile && Boolean(selectedLocalOrder)}
            onClose={() => setSelectedLocalOrder(null)}
            fullWidth
            maxWidth="sm"
            scroll="paper"
            PaperProps={{
              sx: { borderRadius: "24px", m: 1.5, maxHeight: "90vh" },
            }}
          >
            <DialogTitle sx={{ fontWeight: 900, pr: 6, pb: 1.5 }}>
              Order #{selectedLocalOrder?.orderId} Progress
              <IconButton
                aria-label="close"
                onClick={() => setSelectedLocalOrder(null)}
                sx={{ position: "absolute", right: 12, top: 12, color: "#71717a", backgroundColor: "#f4f4f5" }}
              >
                <CloseIcon sx={{ fontSize: "1.15rem" }} />
              </IconButton>
            </DialogTitle>
            <DialogContent dividers sx={{ p: 2.5 }}>
              {selectedLocalOrder && (
                <OrderProgressDetails
                  order={selectedLocalOrder}
                  onOrderUpdated={(updated) => {
                    setSelectedLocalOrder(updated);
                    setLocalOrders((prev) =>
                      prev.map((o) => (String(o.orderId) === String(updated.orderId) ? updated : o))
                    );
                  }}
                  onOrderRemoved={(removedId) => {
                    const remaining = localOrders.filter((o) => String(o.orderId) !== String(removedId));
                    setLocalOrders(remaining);
                    setSelectedLocalOrder(null);
                  }}
                />
              )}
            </DialogContent>
          </Dialog>
        </Box>
      );
    }

    return (
      <Box sx={{ minHeight: "100vh", backgroundColor: "#fafafa", display: "flex", alignItems: "center", justifyContent: "center", py: 10 }}>
        <Container maxWidth="sm">
          <Box
            sx={{
              textAlign: "center",
              py: 8,
              px: 4,
              backgroundColor: "#ffffff",
              borderRadius: "32px",
              border: `1px solid ${alpha(theme.palette.divider, 0.08)}`,
              boxShadow: "0 12px 32px rgba(0,0,0,0.02)",
            }}
          >
            <LockOutlinedIcon sx={{ fontSize: "4rem", color: alpha(theme.palette.primary.main, 0.3), mb: 2.5 }} />
            <Typography variant="h4" sx={{ fontWeight: 800, color: "#18181b", mb: 1.5 }}>
              Access Restrained
            </Typography>
            <Typography variant="body1" sx={{ color: "#71717a", mb: 4, lineHeight: 1.6 }}>
              You need to be logged in to view your order history. Access your account to manage and track your past checkouts.
            </Typography>
            <Button
              variant="contained"
              onClick={() => router.push("/login?redirect=orderhistory")}
              sx={{
                borderRadius: "30px",
                px: 5,
                py: 1.5,
                fontSize: "0.95rem",
                fontWeight: 700,
                textTransform: "none",
                backgroundColor: theme.palette.primary.main,
                color: "#ffffff",
                boxShadow: `0 8px 24px ${alpha(theme.palette.primary.main, 0.3)}`,
              }}
            >
              Log In to Continue
            </Button>
          </Box>
        </Container>
      </Box>
    );
  }

  const renderSelectedOrderContent = (order: any) => (
    <>
      {/* Status Console */}
      <Box sx={{ display: "flex", gap: 1.5, mb: 3.5, flexWrap: "wrap" }}>
        <Chip
          label={`Payment Status: ${order.payment_status}`}
          size="small"
          sx={{ fontWeight: 700, borderRadius: "8px", ...getPaymentChipStyle(order.payment_status) }}
        />
        {(() => {
          const shipChip = getShippingChipStyle(
            order.shipping_status,
            order.cart?.status,
            Boolean(order.pickup_location && !order.delivery_location)
          );
          return (
            <Chip
              label={`Shipping: ${shipChip.label}`}
              size="small"
              sx={{ fontWeight: 700, borderRadius: "8px", ...shipChip.style }}
            />
          );
        })()}
      </Box>

      {/* Items & Ratings Table */}
      <Typography variant="subtitle2" sx={{ fontWeight: 800, color: "#18181b", mb: 2, textTransform: "uppercase", letterSpacing: "0.04em" }}>
        Items Purchased ({order.cart?.items?.length || 0})
      </Typography>
      <Stack spacing={2} sx={{ mb: 4 }}>
        {(order.cart?.items || []).map((cartItem: any, idx: number) => {
          const prod = cartItem.product;
          const imgUrl = prod.main_image
            ? (prod.main_image.startsWith("http") ? prod.main_image : `https://res.cloudinary.com/dqokryv6u/${prod.main_image}`)
            : "/assets/techendbanner.png";

          return (
            <Box
              key={idx}
              sx={{
                display: "flex",
                alignItems: "center",
                gap: 2,
                p: 2,
                borderRadius: "16px",
                border: `1px solid ${alpha(theme.palette.divider, 0.05)}`,
                backgroundColor: "#fafafa",
              }}
            >
              <Box sx={{ width: 60, height: 60, borderRadius: "12px", overflow: "hidden", position: "relative", flexShrink: 0, backgroundColor: "#f4f4f5" }}>
                <ProductImage src={imgUrl} alt={prod.title} width={60} height={60} style={{ objectFit: "cover" }} />
              </Box>
              <Box sx={{ flex: 1 }}>
                {prod.slug ? (
                  <Link href={`/product/${prod.slug}`} passHref>
                    <Typography
                      variant="subtitle2"
                      sx={{
                        fontWeight: 700,
                        color: "#18181b",
                        cursor: "pointer",
                        "&:hover": { color: theme.palette.primary.main },
                      }}
                    >
                      {prod.title}
                    </Typography>
                  </Link>
                ) : (
                  <Typography variant="subtitle2" sx={{ fontWeight: 700, color: "#18181b" }}>
                    {prod.title}
                  </Typography>
                )}
                <Typography variant="body2" sx={{ color: "#71717a", fontSize: "0.82rem" }}>
                  Qty: {cartItem.quantity} &bull; Price: Kes {Number(prod.price).toLocaleString()}
                </Typography>
                {/* Rating Console */}
                <ProductRatingWidget productId={prod.id} initialRating={cartItem.user_rating} />
              </Box>
            </Box>
          );
        })}
      </Stack>

      <Divider sx={{ my: 3.5, opacity: 0.5 }} />

      {/* Delivery and Payment breakdown */}
      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" },
          gap: 3,
          mb: 1,
        }}
      >
        <Box sx={{ display: "flex", gap: 1.5 }}>
          <LocalShippingOutlinedIcon sx={{ color: theme.palette.primary.main, mt: 0.2 }} />
          <Box>
            <Typography variant="subtitle2" sx={{ fontWeight: 800, color: "#18181b" }}>
              Delivery Method
            </Typography>
            {order.pickup_location ? (
              <Box sx={{ mt: 0.5 }}>
                <Typography variant="body2" sx={{ fontWeight: 600, color: "#27272a" }}>
                  {order.pickup_location.name} (Store Pickup)
                </Typography>
                <Typography variant="caption" color="textSecondary" display="block" sx={{ mb: 1 }}>
                  {order.pickup_location.address}, {order.pickup_location.city}
                </Typography>
                {order.pickup_location.gmaps_link && (
                  <Button
                    variant="outlined"
                    size="small"
                    startIcon={<LocationOnIcon />}
                    onClick={() => handleViewMap(order.pickup_location as PickupLocation)}
                    sx={{ borderRadius: "8px", textTransform: "none", fontSize: "0.75rem", py: 0.4 }}
                  >
                    View on Map
                  </Button>
                )}
              </Box>
            ) : order.delivery_location ? (
              <Box sx={{ mt: 0.5 }}>
                <Typography variant="body2" sx={{ fontWeight: 600, color: "#27272a" }}>
                  {order.delivery_location.location_name}
                </Typography>
                <Typography variant="caption" color="textSecondary" display="block">
                  Route: {order.delivery_location.route}
                </Typography>
              </Box>
            ) : (
              <Typography variant="body2" color="textSecondary" sx={{ mt: 0.5 }}>
                {order.address}, {order.city}, {order.state}, {order.postal_code}, {order.country}
              </Typography>
            )}
          </Box>
        </Box>

        <Box sx={{ display: "flex", gap: 1.5 }}>
          <CreditCardOutlinedIcon sx={{ color: theme.palette.primary.main, mt: 0.2 }} />
          <Box>
            <Typography variant="subtitle2" sx={{ fontWeight: 800, color: "#18181b" }}>
              Payment Breakdown
            </Typography>
            <Typography variant="body2" color="textSecondary" sx={{ mt: 0.5 }}>
              Method: <b>{order.payment_method || "Not Specified"}</b>
            </Typography>
            <Typography variant="body2" color="textSecondary" sx={{ mt: 0.2 }}>
              Shipping Fee: Kes {Number(order.delivery_fee || 0).toLocaleString()}
            </Typography>
            <Typography variant="body2" sx={{ color: theme.palette.primary.main, fontWeight: 800, mt: 0.5 }}>
              Total: Kes {Number(order.total_amount).toLocaleString()}
            </Typography>

            <Stack direction="row" spacing={1} flexWrap="wrap" sx={{ mt: 2 }}>
              <Button
                variant="outlined"
                size="small"
                disabled={downloadingOrderId === order.id}
                startIcon={
                  downloadingOrderId === order.id ? (
                    <CircularProgress size={14} />
                  ) : (
                    <ReceiptLongIcon />
                  )
                }
                onClick={() => handleDownloadOrderReceipt(order)}
                sx={{
                  borderRadius: "8px",
                  textTransform: "none",
                  fontWeight: 700,
                }}
              >
                {downloadingOrderId === order.id ? "Downloading..." : "Download Receipt"}
              </Button>
              {order.payment_status.toLowerCase() !== "paid" && (
                <Link href={`/orderhistory/${order.id}`} passHref>
                  <Button
                    variant="contained"
                    size="small"
                    sx={{
                      borderRadius: "8px",
                      textTransform: "none",
                      fontWeight: 700,
                    }}
                  >
                    Complete Payment
                  </Button>
                </Link>
              )}
            </Stack>
          </Box>
        </Box>
      </Box>
    </>
  );

  return (
    <Box sx={{ minHeight: "100vh", backgroundColor: "#fafafa", pb: 12 }}>
      {/* Header Banner */}
      <Box
        sx={{
          backgroundColor: "#ffffff",
          borderBottom: `1px solid ${alpha(theme.palette.divider, 0.08)}`,
          py: { xs: 5, md: 6 },
          mb: { xs: 4, md: 6 },
        }}
      >
        <Container maxWidth="lg">
          <Box sx={{ display: "flex", alignItems: "center", gap: 2 }}>
            <HistoryToggleOffOutlinedIcon sx={{ fontSize: "2.5rem", color: theme.palette.primary.main }} />
            <Box>
              <Typography variant="h3" sx={{ fontWeight: 800, color: "#18181b", fontSize: { xs: "1.8rem", md: "2.4rem" }, mb: 0.5 }}>
                Order History
              </Typography>
              <Typography variant="body2" sx={{ color: "#71717a", fontWeight: 500 }}>
                Manage, review, and track all your past order checkouts and purchases
              </Typography>
            </Box>
          </Box>
        </Container>
      </Box>

      {/* Main Split-Screen Container */}
      <Container maxWidth="lg">
        {localOrders.filter(
          (lo) => !ordersList.some((ao: any) => String(ao.id) === String(lo.orderId))
        ).length > 0 && (
          <RecentLocalOrdersBanner
            orders={localOrders.filter(
              (lo) => !ordersList.some((ao: any) => String(ao.id) === String(lo.orderId))
            )}
            title="Recent Guest Orders Saved in This Browser"
            subtitle="Track orders placed before logging in directly from here."
            onOrdersChanged={setLocalOrders}
          />
        )}
        <Grid container spacing={4}>
          {/* Left Master List - Collapses slightly if an order details panel is open on desktop */}
          <Grid item xs={12} md={!isMobile && selectedOrder ? 4.8 : 12} sx={{ transition: "all 0.3s cubic-bezier(0.4, 0, 0.2, 1)" }}>
            {checkout_loading ? (
              <Stack spacing={1}>
                {Array.from({ length: 3 }).map((_, index) => (
                  <SkeletonItem key={index} />
                ))}
              </Stack>
            ) : ordersList && ordersList.length > 0 ? (
              <Stack spacing={0.5}>
                {ordersList.map((item: any) => (
                  <OrderDetailsCard
                    key={item.id}
                    item={item}
                    onViewDetails={(selectedItem) => {
                      if (!isMobile && selectedOrder && selectedOrder.id === selectedItem.id) {
                        setSelectedOrder(null);
                      } else {
                        setSelectedOrder(selectedItem);
                      }
                    }}
                    isActive={selectedOrder ? selectedOrder.id === item.id : false}
                  />
                ))}
              </Stack>
            ) : (
              <Box
                sx={{
                  textAlign: "center",
                  py: 10,
                  px: 3,
                  backgroundColor: "#ffffff",
                  borderRadius: "32px",
                  border: `1px solid ${alpha(theme.palette.divider, 0.08)}`,
                  boxShadow: "0 10px 30px rgba(0,0,0,0.02)",
                }}
              >
                <ShoppingBagOutlinedIcon sx={{ fontSize: "4.5rem", color: alpha(theme.palette.primary.main, 0.35), mb: 2.5 }} />
                <Typography variant="h4" sx={{ fontWeight: 800, color: "#18181b", mb: 1.5 }}>
                  No Orders Found
                </Typography>
                <Typography variant="body1" sx={{ color: "#71717a", mb: 4, lineHeight: 1.6 }}>
                  It looks like you haven't made any purchases yet. Start exploring our shops to discover products you love.
                </Typography>
                <Button
                  variant="contained"
                  onClick={() => router.push("/shops")}
                  sx={{
                    borderRadius: "30px",
                    px: 5,
                    py: 1.5,
                    fontSize: "0.95rem",
                    fontWeight: 700,
                    textTransform: "none",
                    backgroundColor: theme.palette.primary.main,
                    color: "#ffffff",
                    boxShadow: `0 8px 24px ${alpha(theme.palette.primary.main, 0.3)}`,
                  }}
                >
                  Start Shopping
                </Button>
              </Box>
            )}
          </Grid>

          {/* Right Details Panel - Desktop Sticky Order Details */}
          {!isMobile && selectedOrder && (
            <Grid item xs={12} md={7.2}>
              <Paper
                sx={{
                  p: 3.5,
                  borderRadius: "24px",
                  border: `1px solid ${alpha(theme.palette.divider, 0.08)}`,
                  boxShadow: "0 12px 40px rgba(0,0,0,0.04)",
                  position: "sticky",
                  top: 90,
                  backgroundColor: "#ffffff",
                  maxHeight: "calc(100vh - 120px)",
                  overflowY: "auto",
                }}
              >
                {/* Panel Header */}
                <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", mb: 3.5 }}>
                  <Box>
                    <Typography variant="h5" sx={{ fontWeight: 900, color: "#18181b", mb: 0.5 }}>
                      Order #{selectedOrder.id} Details
                    </Typography>
                    <Typography variant="body2" sx={{ color: "#71717a", fontWeight: 500 }}>
                      Store: <b>{selectedOrder.company_name || "SokoJunction"}</b>
                    </Typography>
                  </Box>
                  <IconButton onClick={() => setSelectedOrder(null)} sx={{ color: "#71717a", backgroundColor: "#f4f4f5", "&:hover": { backgroundColor: "#e4e4e7" } }}>
                    <CloseIcon sx={{ fontSize: "1.2rem" }} />
                  </IconButton>
                </Box>

                {renderSelectedOrderContent(selectedOrder)}
              </Paper>
            </Grid>
          )}
        </Grid>
      </Container>

      {/* Mobile Full Order Details Dialog */}
      <Dialog
        open={isMobile && Boolean(selectedOrder)}
        onClose={() => setSelectedOrder(null)}
        fullWidth
        maxWidth="sm"
        scroll="paper"
        PaperProps={{
          sx: { borderRadius: "24px", m: 1.5, maxHeight: "90vh" },
        }}
      >
        {selectedOrder && (
          <>
            <DialogTitle sx={{ pb: 1.5, pr: 6 }}>
              <Typography variant="h6" sx={{ fontWeight: 900, color: "#18181b" }}>
                Order #{selectedOrder.id} Details
              </Typography>
              <Typography variant="body2" sx={{ color: "#71717a", fontWeight: 500 }}>
                Store: <b>{selectedOrder.company_name || "SokoJunction"}</b>
              </Typography>
              <IconButton
                aria-label="close"
                onClick={() => setSelectedOrder(null)}
                sx={{
                  position: "absolute",
                  right: 12,
                  top: 12,
                  color: "#71717a",
                  backgroundColor: "#f4f4f5",
                  "&:hover": { backgroundColor: "#e4e4e7" },
                }}
              >
                <CloseIcon sx={{ fontSize: "1.15rem" }} />
              </IconButton>
            </DialogTitle>
            <DialogContent dividers sx={{ p: 2.5 }}>
              {renderSelectedOrderContent(selectedOrder)}
            </DialogContent>
          </>
        )}
      </Dialog>

      {/* Map Dialog */}
      <Dialog
        open={mapOpen}
        onClose={() => setMapOpen(false)}
        maxWidth="md"
        fullWidth
        PaperProps={{
          sx: { borderRadius: "24px", overflow: "hidden" },
        }}
      >
        <DialogTitle sx={{ m: 0, p: 2, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <Typography variant="h6" fontWeight="bold">
            Pickup Store Location
          </Typography>
          <IconButton onClick={() => setMapOpen(false)} sx={{ color: "#71717a" }}>
            <CloseIcon />
          </IconButton>
        </DialogTitle>
        <DialogContent dividers sx={{ p: 0, height: "450px" }}>
          {selectedLocationForMap && selectedLocationForMap.gmaps_link && (
            <iframe
              src={selectedLocationForMap.gmaps_link}
              width="100%"
              height="100%"
              style={{ border: 0 }}
              allowFullScreen={false}
              loading="lazy"
              referrerPolicy="no-referrer-when-downgrade"
            ></iframe>
          )}
        </DialogContent>
      </Dialog>
    </Box>
  );
}

export default OrderHistory;