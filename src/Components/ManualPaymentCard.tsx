import React from "react";
import {
  Box,
  Paper,
  Typography,
  Stack,
  IconButton,
  Tooltip,
  Chip,
  alpha,
  useTheme,
} from "@mui/material";
import ContentCopyIcon from "@mui/icons-material/ContentCopy";
import AccountBalanceIcon from "@mui/icons-material/AccountBalance";
import StorefrontIcon from "@mui/icons-material/Storefront";
import PhoneIphoneIcon from "@mui/icons-material/PhoneIphone";
import toast from "react-hot-toast";
import { ManualPaymentOption } from "@/Types";

export const MANUAL_PAYMENT_TYPES = [
  "mpesa_till",
  "mpesa_paybill",
  "mpesa_send_money",
  "pochi_la_biashara",
] as const;

export const isManualPaymentMethod = (method?: string | null): boolean => {
  if (!method) return false;
  return (MANUAL_PAYMENT_TYPES as readonly string[]).includes(method);
};

export const getPaymentMethodDisplayLabel = (method?: string | null): string => {
  switch (method) {
    case "mpesa":
      return "M-Pesa STK Push";
    case "mpesa_till":
      return "M-Pesa Buy Goods (Till)";
    case "mpesa_paybill":
      return "M-Pesa Paybill";
    case "mpesa_send_money":
      return "M-Pesa Send Money";
    case "pochi_la_biashara":
      return "Pochi la Biashara";
    case "pay_on_delivery":
      return "Arrange Payment with Shop";
    default:
      return method || "Payment";
  }
};

export const getCompanyManualPaymentOptions = (companyData: any): ManualPaymentOption[] => {
  if (!companyData) return [];

  if (Array.isArray(companyData.manual_payment_options) && companyData.manual_payment_options.length > 0) {
    return companyData.manual_payment_options;
  }

  const options: ManualPaymentOption[] = [];
  const till = (companyData.mpesa_till_number || "").trim();
  const paybill = (companyData.mpesa_paybill_number || "").trim();
  const account = (companyData.mpesa_account_number || "").trim();
  const phone = (companyData.mpesa_phone_number || "").trim();
  const selected = (companyData.payment_method || "").trim();

  if (selected === "mpesa_till" && till) {
    options.push({ type: "mpesa_till", label: "M-Pesa Buy Goods (Till)", till_number: till });
  } else if (selected === "mpesa_paybill" && paybill) {
    options.push({
      type: "mpesa_paybill",
      label: "M-Pesa Paybill",
      paybill_number: paybill,
      account_number: account || null,
    });
  } else if (selected === "mpesa_send_money" && phone) {
    options.push({ type: "mpesa_send_money", label: "M-Pesa Send Money", phone_number: phone });
  } else if (selected === "pochi_la_biashara" && phone) {
    options.push({ type: "pochi_la_biashara", label: "Pochi la Biashara", phone_number: phone });
  }

  if (options.length === 0) {
    if (till) {
      options.push({ type: "mpesa_till", label: "M-Pesa Buy Goods (Till)", till_number: till });
    }
    if (paybill) {
      options.push({
        type: "mpesa_paybill",
        label: "M-Pesa Paybill",
        paybill_number: paybill,
        account_number: account || null,
      });
    }
    if (phone) {
      options.push({ type: "mpesa_send_money", label: "M-Pesa Send Money", phone_number: phone });
    }
  }

  return options;
};

const copyToClipboard = (value: string, label: string) => {
  if (!value) return;
  if (typeof navigator !== "undefined" && navigator.clipboard) {
    navigator.clipboard.writeText(value).then(
      () => toast.success(`${label} copied!`),
      () => toast.error("Could not copy to clipboard.")
    );
  }
};

interface DetailRowProps {
  label: string;
  value: string;
  copyable?: boolean;
}

const DetailRow: React.FC<DetailRowProps> = ({ label, value, copyable = true }) => (
  <Box
    sx={{
      display: "flex",
      alignItems: "center",
      justifyContent: "space-between",
      px: 2,
      py: 1.25,
      borderRadius: "10px",
      backgroundColor: "#ffffff",
      border: "1px solid rgba(0,0,0,0.08)",
    }}
  >
    <Box>
      <Typography variant="caption" sx={{ color: "text.secondary", display: "block", fontWeight: 600 }}>
        {label}
      </Typography>
      <Typography variant="subtitle1" sx={{ fontWeight: 800, color: "#18181b", letterSpacing: "0.02em" }}>
        {value}
      </Typography>
    </Box>
    {copyable && (
      <Tooltip title={`Copy ${label}`}>
        <IconButton
          size="small"
          onClick={(e) => {
            e.stopPropagation();
            copyToClipboard(value, label);
          }}
          sx={{
            backgroundColor: "rgba(0,0,0,0.04)",
            "&:hover": { backgroundColor: "rgba(0,0,0,0.09)" },
          }}
        >
          <ContentCopyIcon fontSize="small" />
        </IconButton>
      </Tooltip>
    )}
  </Box>
);

interface ManualPaymentDetailsCardProps {
  option: ManualPaymentOption;
  amount: number;
  orderId?: string | number;
  shopName?: string;
}

export const ManualPaymentDetailsCard: React.FC<ManualPaymentDetailsCardProps> = ({
  option,
  amount,
  orderId,
  shopName,
}) => {
  const theme = useTheme();
  const formattedAmount = `Kes ${Math.round(amount).toLocaleString()}`;
  const fallbackAccount = orderId ? `Order #${orderId}` : shopName || "Your Name";

  const renderIcon = () => {
    if (option.type === "mpesa_paybill") {
      return <AccountBalanceIcon sx={{ color: theme.palette.primary.main }} />;
    }
    if (option.type === "mpesa_till") {
      return <StorefrontIcon sx={{ color: theme.palette.primary.main }} />;
    }
    return <PhoneIphoneIcon sx={{ color: theme.palette.primary.main }} />;
  };

  return (
    <Paper
      variant="outlined"
      sx={{
        p: 2.5,
        borderRadius: "16px",
        borderColor: alpha(theme.palette.primary.main, 0.3),
        backgroundColor: alpha(theme.palette.primary.main, 0.03),
      }}
    >
      <Stack spacing={2}>
        <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 1 }}>
          <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
            {renderIcon()}
            <Typography variant="subtitle1" sx={{ fontWeight: 800, color: "#18181b" }}>
              {option.label} Instructions
            </Typography>
          </Box>
          <Chip
            label="Manual Payment"
            size="small"
            sx={{
              fontWeight: 700,
              backgroundColor: alpha(theme.palette.primary.main, 0.12),
              color: theme.palette.primary.main,
            }}
          />
        </Box>

        <Typography variant="body2" sx={{ color: "text.secondary" }}>
          {option.type === "mpesa_till" &&
            "Open M-Pesa on your phone → Lipa na M-Pesa → Buy Goods and Services, then enter the Till Number and exact amount below."}
          {option.type === "mpesa_paybill" &&
            "Open M-Pesa on your phone → Lipa na M-Pesa → Paybill, then enter the Business Number, Account Number, and exact amount below."}
          {option.type === "mpesa_send_money" &&
            "Open M-Pesa on your phone → Send Money, then send the exact amount below to the shop's phone number."}
          {option.type === "pochi_la_biashara" &&
            "Open M-Pesa on your phone → Lipa na M-Pesa → Pochi la Biashara, then enter the shop's phone number and exact amount below."}
        </Typography>

        <Stack spacing={1.25}>
          {option.type === "mpesa_till" && option.till_number && (
            <DetailRow label="M-Pesa Till Number" value={option.till_number} />
          )}

          {option.type === "mpesa_paybill" && option.paybill_number && (
            <>
              <DetailRow label="Paybill Business Number" value={option.paybill_number} />
              <DetailRow
                label="Account Number"
                value={option.account_number || fallbackAccount}
              />
            </>
          )}

          {(option.type === "mpesa_send_money" || option.type === "pochi_la_biashara") &&
            option.phone_number && (
              <DetailRow
                label={
                  option.type === "pochi_la_biashara"
                    ? "Pochi la Biashara Number"
                    : "M-Pesa Phone Number"
                }
                value={option.phone_number}
              />
            )}

          <DetailRow label="Amount to Pay" value={formattedAmount} copyable={false} />
        </Stack>
      </Stack>
    </Paper>
  );
};
