import React, { useState, useEffect, useRef } from "react";
import { useRouter } from "next/router";
import Cookies from "js-cookie";
import {
  Box,
  Typography,
  Grid,
  Paper,
  Button,
  useTheme,
  Dialog,
  DialogTitle,
  DialogContent,
  IconButton,
  CircularProgress,
  TextField,
  Alert,
  Stack,
} from "@mui/material";
import CloseIcon from '@mui/icons-material/Close';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import ReceiptLongIcon from '@mui/icons-material/ReceiptLong';
import {
  useGetCheckoutHistoryQuery,
  useMarkOrderPaymentMadeMutation,
  useGetCompanyBySlugQuery,
  useLipaNaMpesaMutation,
  useGetOrderByIdQuery,
} from "@/Api/services";
import { CheckoutResponse, PickupLocation } from "@/Types";
import toast from "react-hot-toast";
import OrderDetailsCard from "@/Components/OrderDetailsCard";
import { downloadOrderReceiptPdf } from "@/utils/receiptPdf";
import {
  ManualPaymentDetailsCard,
  getCompanyManualPaymentOptions,
} from "@/Components/ManualPaymentCard";

function OrderDetailsPage() {
  const router = useRouter();
  const { orderId } = router.query;
  // Prevent SSR / initial render crash
  if (!router.isReady || !orderId) {
    return <Typography>Loading order...</Typography>;
  }
  const theme = useTheme();
  const [shopname, setShopName] = useState(Cookies.get("shopname") || "techend");
  useEffect(() => {
    const cookieShop = Cookies.get("shopname") || "techend";
    setShopName(cookieShop);
  }, []); // Ensure shopname is set on component mount and when cookies change 
  const { data: checkoutHistory, isLoading: historyLoading, refetch } = useGetCheckoutHistoryQuery({
    token: Cookies.get("access"),
  });

  const [order, setOrder] = useState<CheckoutResponse | null>(null);
  const [mapOpen, setMapOpen] = useState(false);
  const [selectedLocationForMap, setSelectedLocationForMap] = useState<PickupLocation | null>(null);
  const [paymentReference, setPaymentReference] = useState("");
  const [isDownloadingReceipt, setIsDownloadingReceipt] = useState(false);

  const [markOrderPaymentMade, { isLoading: isMarkingPaid }] = useMarkOrderPaymentMadeMutation();
  const effectiveShopSlug = (order as any)?.company_slug || shopname;
  const { data: companyData, isLoading: companyDataLoading } = useGetCompanyBySlugQuery(effectiveShopSlug);

  // M-Pesa specific states
  const [isMpesaPaymentInitiated, setIsMpesaPaymentInitiated] = useState(false);
  const [showMpesaModal, setShowMpesaModal] = useState(false);
  const [pollCount, setPollCount] = useState(0);
  console.log("Order ID from query:", pollCount);
  const pollIntervalRef = useRef<NodeJS.Timeout | null>(null);

  const [lipaNaMpesaFx] = useLipaNaMpesaMutation();
  const { data: mpesaOrderDetails, refetch: refetchMpesaOrder } = useGetOrderByIdQuery(
    { order_id: orderId as string, token: Cookies.get("access") || "" },
    { skip: !isMpesaPaymentInitiated || !orderId }
  );

  useEffect(() => {
    if (checkoutHistory && orderId) {
      const foundOrder = checkoutHistory.find((item: CheckoutResponse) => item.id === Number(orderId));
      setOrder(foundOrder || null);
    }
  }, [checkoutHistory, orderId]);

  useEffect(() => {
    if (mpesaOrderDetails?.payment_status === "Paid") {
      toast.success("M-Pesa Payment Confirmed!");
      setIsMpesaPaymentInitiated(false);
      setShowMpesaModal(false);
      if (pollIntervalRef.current) {
        clearInterval(pollIntervalRef.current);
        pollIntervalRef.current = null;
      }
      refetch(); // Refetch the main order history to update the order status on the page
    }
  }, [mpesaOrderDetails, refetch]);

  useEffect(() => {
    if (isMpesaPaymentInitiated && orderId) {
      if (pollIntervalRef.current) {
        clearInterval(pollIntervalRef.current);
      }

      setPollCount(0); // Reset poll count

      pollIntervalRef.current = setInterval(() => {
        setPollCount(prevCount => {
          if (prevCount >= 4) { // 0-indexed, so 4 means 5 runs
            if (pollIntervalRef.current) {
              clearInterval(pollIntervalRef.current);
              pollIntervalRef.current = null;
            }
            toast.error("M-Pesa payment timed out. Please try again.");
            setIsMpesaPaymentInitiated(false);
            setShowMpesaModal(false);
            return prevCount;
          }
          refetchMpesaOrder();
          return prevCount + 1;
        });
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
        pollIntervalRef.current = null;
      }
    };
  }, [isMpesaPaymentInitiated, orderId, refetchMpesaOrder, router, shopname]);

  const handleViewMap = (location: PickupLocation) => {
    setSelectedLocationForMap(location);
    setMapOpen(true);
  };

  const handleMarkPaymentMade = async () => {
    if (!order) return;

    try {
      const res = await markOrderPaymentMade({
        order_id: order.id,
        token: Cookies.get("access"),
        payment_method: order.payment_method,
        payment_reference: paymentReference.trim() || undefined,
      }).unwrap();
      toast.success(res?.detail || "Shop owner/manager has been notified to verify your payment!");
      refetch();
    } catch (error: any) {
      toast.error(error?.data?.detail || "Failed to notify shop about your payment. Please try again.");
    }
  };

  const handlePayWithMpesa = async () => {
    if (!order || !Cookies.get("access")) return;

    try {
      setIsMpesaPaymentInitiated(true);
      setShowMpesaModal(true);
      await lipaNaMpesaFx({ order_id: order.id.toString(), token: Cookies.get("access") || "" }).unwrap();
      toast.success("STK Push sent to your phone. Please complete the payment.");
    } catch (error: any) {
      toast.error(error.data?.detail || "Failed to initiate M-Pesa payment.");
      setIsMpesaPaymentInitiated(false);
      setShowMpesaModal(false);
    }
  };

  const handleDownloadReceipt = async () => {
    if (!order || isDownloadingReceipt) return;
    setIsDownloadingReceipt(true);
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
        authToken: Cookies.get("access") || null,
        guestEmail: (order as any).email || null,
        fallbackData: {
          orderId: order.id,
          shopName: companyData?.name || (order as any).company_name || shopname,
          customerName: `${(order as any).firstName || ""} ${(order as any).lastName || ""}`.trim() || "Valued Customer",
          customerPhone: (order as any).phoneNumber || "",
          customerEmail: (order as any).email || "",
          paymentMethod: order.payment_method || "",
          paymentStatus: order.payment_status || "Pending",
          fulfillmentType: (order as any).pickup_location && !(order as any).delivery_location ? "pickup" : "delivery",
          fulfillmentDetail: (order as any).pickup_location?.name
            ? `Pickup Store: ${(order as any).pickup_location.name}`
            : "Standard Fulfillment",
          address: [(order as any).address, (order as any).city].filter(Boolean).join(", "),
          items,
          itemsSubtotal,
          discountAmount: Number((order as any).discount_amount || 0),
          discountLabel: (order as any).discount_label || undefined,
          deliveryFee: Number((order as any).delivery_fee || 0),
          orderTotal: totalAmount,
          amountPaid: isPaid ? totalAmount : 0,
          balance: isPaid ? 0 : totalAmount,
        },
      });
      toast.success("Receipt PDF downloaded!");
    } catch {
      toast.error("Could not download receipt PDF.");
    } finally {
      setIsDownloadingReceipt(false);
    }
  };

  if (historyLoading) {
    return <Typography>Loading order details...</Typography>;
  }

  if (!order) {
    return <Typography>Order not found or invalid ID.</Typography>;
  }

  return (
    <>
      <Box sx={{ p: { xs: 2, md: 4 } }}>
        <Typography variant="h5" fontWeight="bold" gutterBottom>
          Confirm Payment for Order #{order.id}
        </Typography>

        <Grid container spacing={4}>
          <Grid item xs={12} md={7}>
            <OrderDetailsCard
              item={{
                ...order,
                cart: {
                  ...order.cart,
                  items: order.cart.items.map((item: any) => ({
                    ...item,
                    product: {
                      title: item.product.title ?? "",
                      price: item.product.price ?? 0,
                      main_image: item.product.main_image ?? "",
                      ...item.product,
                    },
                  })),
                },
              }}
              onViewMap={handleViewMap}
            />
          </Grid>

          <Grid item xs={12} md={5}>
            <Typography variant="h5" fontWeight="bold" gutterBottom style={{ color: theme.palette.primary.main }}>
              Payment Confirmation
            </Typography>
            <Paper sx={{ p: 3, borderRadius: 2, boxShadow: 3 }}>
              <Typography variant="h6" gutterBottom>Your Total: Kes {Number(order.total_amount).toLocaleString()}</Typography>
              {Number((order as any).discount_amount || 0) > 0 && (
                <Typography variant="body2" sx={{ color: "#047857", fontWeight: 700, mb: 1 }}>
                  {(order as any).discount_label || "Return Client Discount"}: - Kes {Number((order as any).discount_amount).toLocaleString()}
                </Typography>
              )}
              <Typography variant="h6" gutterBottom sx={{ mt: 2 }}>Shop Payment Details:</Typography>
              {companyDataLoading ? (
                <Typography>Loading payment details...</Typography>
              ) : companyData ? (
                <Box>
                  {(() => {
                    const manualOpts = getCompanyManualPaymentOptions(companyData);
                    const matchedOpt =
                      manualOpts.find((o) => o.type === order.payment_method) || manualOpts[0];
                    if (matchedOpt) {
                      return (
                        <ManualPaymentDetailsCard
                          option={matchedOpt}
                          amount={Number(order.total_amount || 0)}
                          orderId={order.id}
                          shopName={companyData.name}
                        />
                      );
                    }
                    if (companyData.has_mpesa_credentials) {
                      return (
                        <Alert severity="info" sx={{ borderRadius: "10px" }}>
                          Pay instantly via M-Pesa STK Push using the button below.
                        </Alert>
                      );
                    }
                    return (
                      <Typography variant="body2" color="text.secondary">
                        No manual payment details configured for this shop.
                      </Typography>
                    );
                  })()}
                </Box>
              ) : (
                <Typography>Could not load company payment details.</Typography>
              )}

              <Box sx={{ mt: 3 }}>
                <Button
                  variant="outlined"
                  fullWidth
                  disabled={isDownloadingReceipt}
                  startIcon={isDownloadingReceipt ? <CircularProgress size={16} /> : <ReceiptLongIcon />}
                  onClick={handleDownloadReceipt}
                  sx={{ mb: 2, borderRadius: "10px", textTransform: "none", fontWeight: 700 }}
                >
                  {isDownloadingReceipt ? "Preparing PDF..." : "Download Receipt"}
                </Button>
                {order.payment_status === "Paid" ? (
                  <Button
                    variant="contained"
                    color="success"
                    fullWidth
                    disabled
                    startIcon={<CheckCircleIcon />}
                  >
                    Payment Confirmed
                  </Button>
                ) : order.payment_status === "Awaiting Confirmation" || (order as any).payment_marked_by_customer ? (
                  <Alert severity="warning" sx={{ borderRadius: "10px" }}>
                    <strong>Payment Reported — Awaiting Shop Confirmation.</strong>
                    <br />
                    The shop owner/manager has been alerted to verify your payment and mark this order as Paid.
                    {(order as any).customer_payment_reference && (
                      <Box sx={{ mt: 0.75 }}>
                        Reference submitted: <strong>{(order as any).customer_payment_reference}</strong>
                      </Box>
                    )}
                  </Alert>
                ) : companyData?.has_mpesa_credentials && order.payment_method === "mpesa" && order.payment_status === "Pending" ? (
                  <Button
                    variant="contained"
                    sx={{
                      backgroundColor: theme.palette.primary.main,
                      "&:hover": { backgroundColor: theme.palette.primary.dark },
                    }}
                    onClick={handlePayWithMpesa}
                    disabled={isMpesaPaymentInitiated}
                    fullWidth
                  >
                    {isMpesaPaymentInitiated ? "Waiting for Payment..." : "Pay with M-Pesa STK Push"}
                  </Button>
                ) : (
                  <Stack spacing={2}>
                    <TextField
                      fullWidth
                      size="small"
                      label="M-Pesa Confirmation Code (Optional)"
                      placeholder="e.g. SHK4X9P2LM"
                      value={paymentReference}
                      onChange={(e) => setPaymentReference(e.target.value)}
                      helperText="Enter your M-Pesa transaction code to help the shop verify faster"
                    />
                    <Button
                      variant="contained"
                      sx={{
                        backgroundColor: theme.palette.primary.main,
                        "&:hover": { backgroundColor: theme.palette.primary.dark },
                        fontWeight: 700,
                      }}
                      onClick={handleMarkPaymentMade}
                      disabled={isMarkingPaid}
                      fullWidth
                    >
                      {isMarkingPaid ? "Notifying Shop..." : "I Have Made the Payment"}
                    </Button>
                  </Stack>
                )}
              </Box>
            </Paper>
          </Grid>
        </Grid>
      </Box>

      {/* Map Preview Dialog */}
      <Dialog open={mapOpen} onClose={() => setMapOpen(false)} maxWidth="md" fullWidth disablePortal keepMounted>
        <DialogTitle>
          Map Preview: {selectedLocationForMap?.name}
          <IconButton
            aria-label="close"
            onClick={() => setMapOpen(false)}
            sx={{
              position: 'absolute',
              right: 8,
              top: 8,
              color: (theme) => theme.palette.grey[500],
            }}
          >
            <CloseIcon />
          </IconButton>
        </DialogTitle>
        <DialogContent dividers>
          {selectedLocationForMap?.gmaps_link ? (
            <iframe
              src={selectedLocationForMap.gmaps_link}
              width="100%"
              height="400"
              style={{ border: 0 }}
              allowFullScreen={true}
              loading="lazy"
              referrerPolicy="no-referrer-when-downgrade"
              title="Pickup Location Map"
            ></iframe>
          ) : (
            <Box sx={{ height: 400, width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', backgroundColor: '#f0f0f0', border: '1px solid #ddd' }}>
              <Typography variant="h6" color="textSecondary">
                No map link available for this location.
              </Typography>
            </Box>
          )}
        </DialogContent>
      </Dialog>

      {/* M-Pesa Payment Modal */}
      <Dialog open={showMpesaModal} onClose={() => setShowMpesaModal(false)} maxWidth="sm" fullWidth>
        <DialogTitle>
          Complete M-Pesa Payment
          <IconButton
            aria-label="close"
            onClick={() => setShowMpesaModal(false)}
            sx={{
              position: 'absolute',
              right: 8,
              top: 8,
              color: (theme) => theme.palette.grey[500],
            }}
          >
            <CloseIcon />
          </IconButton>
        </DialogTitle>
        <DialogContent dividers sx={{ textAlign: 'center', p: 4 }}>
          <CircularProgress sx={{ mb: 2 }} />
          <Typography variant="h6" gutterBottom>
            Please check your phone for an M-Pesa STK Push notification.
          </Typography>
          <Typography variant="body2" color="textSecondary">
            Complete the payment on your phone to finalize your order.
          </Typography>
          <Button
            variant="outlined"
            color="secondary"
            onClick={() => {
              setShowMpesaModal(false);
              setIsMpesaPaymentInitiated(false);
              if (pollIntervalRef.current) {
                clearInterval(pollIntervalRef.current);
                pollIntervalRef.current = null;
              }
              router.push(`/shop/${shopname}`); // Redirect if user cancels
            }}
            sx={{ mt: 3 }}
          >
            Cancel Payment
          </Button>
        </DialogContent>
      </Dialog>
    </>
  );
}
export const dynamic = "force-dynamic";
export const getServerSideProps = async () => {
  return { props: {} };
};
export default OrderDetailsPage;