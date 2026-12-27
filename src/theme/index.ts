import { alpha, createTheme } from '@mui/material/styles';

export const createAppTheme = (primaryColor: string, secondaryColor: string = "#EF5C2A") => {
  const accent = primaryColor || "#35408F";
  const lightGray = "#f1f5f9";
  const pageBackground = "#f8fafc";
  const borderHairline = "#e2e8f0";
  const darkText = "#0f172a";
  const mediumText = "#475569";
  const lightText = "#64748b";

  return createTheme({
    shape: {
      borderRadius: 12,
    },
    typography: {
      fontFamily: [
        '"Plus Jakarta Sans"',
        '"Inter"',
        'Roboto',
        '"Helvetica Neue"',
        'Arial',
        'sans-serif',
      ].join(','),
      h3: {
        fontSize: 'clamp(2.25rem, 4.5vw, 3.25rem)',
        fontWeight: 800,
        color: darkText,
        lineHeight: 1.2,
        letterSpacing: '-0.02em',
      },
      h6: {
        fontSize: 'clamp(1rem, 2.2vw, 1.22rem)',
        fontWeight: 600,
        color: mediumText,
        lineHeight: 1.55,
      },
      body1: {
        fontSize: '0.98rem',
        lineHeight: 1.6,
        color: mediumText,
      },
      subtitle1: {
        fontSize: '1.08rem',
        fontWeight: 600,
        color: darkText,
      },
      button: {
        fontWeight: 600,
        textTransform: 'none',
      },
    },
    palette: {
      primary: {
        main: accent,
      },
      secondary: {
        main: secondaryColor,
      },
      text: {
        primary: darkText,
        secondary: lightText,
      },
      background: {
        default: pageBackground,
        paper: '#ffffff',
      },
      grey: {
        '50': pageBackground,
        '100': lightGray,
        '200': borderHairline,
      },
    },
    components: {
      MuiCssBaseline: {
        styleOverrides: {
          body: {
            backgroundColor: pageBackground,
            color: darkText,
          },
        },
      },
      MuiCard: {
        defaultProps: {
          elevation: 0,
        },
        styleOverrides: {
          root: {
            backgroundColor: '#ffffff',
            backgroundImage: 'none',
            borderRadius: '16px',
            border: '1px solid rgba(15, 23, 42, 0.08)',
          },
        },
      },
      MuiButton: {
        defaultProps: {
          disableElevation: true,
        },
        styleOverrides: {
          root: {
            borderRadius: '10px',
            fontWeight: 600,
            textTransform: 'none',
          },
        },
      },
      MuiOutlinedInput: {
        styleOverrides: {
          root: {
            borderRadius: '10px',
            backgroundColor: '#ffffff',
            '& .MuiOutlinedInput-notchedOutline': {
              borderColor: borderHairline,
            },
            '&:hover .MuiOutlinedInput-notchedOutline': {
              borderColor: '#cbd5e1',
            },
            '&.Mui-focused': {
              boxShadow: `0 0 0 3px ${alpha(accent, 0.14)}`,
            },
          },
        },
      },
      MuiAccordion: {
        styleOverrides: {
          root: {
            backgroundColor: '#ffffff',
            borderRadius: '12px !important',
            border: `1px solid ${borderHairline}`,
            boxShadow: '0 4px 16px rgba(15, 23, 42, 0.05)',
            '&:not(:last-of-type)': {
              marginBottom: '14px',
            },
            '&.Mui-expanded': {
              margin: '14px 0',
            },
            '&::before': {
              display: 'none',
            },
          },
        },
      },
      MuiAccordionSummary: {
        styleOverrides: {
          root: {
            backgroundColor: pageBackground,
            borderRadius: '12px !important',
            minHeight: '60px',
            padding: '14px 22px',
            transition: 'background-color 0.25s ease',
            '&:hover': {
              backgroundColor: lightGray,
            },
            '&.Mui-expanded': {
              minHeight: '60px',
              borderBottomLeftRadius: 0,
              borderBottomRightRadius: 0,
            },
            '& .MuiAccordionSummary-content': {
              margin: '0 !important',
              display: 'flex',
              alignItems: 'center',
              fontSize: '1.05rem',
              fontWeight: 600,
              color: darkText,
            },
          },
          expandIconWrapper: {
            color: accent,
            transition: 'transform 0.25s ease',
            '&.Mui-expanded': {
              transform: 'rotate(90deg)',
            },
          },
        },
      },
      MuiAccordionDetails: {
        styleOverrides: {
          root: {
            backgroundColor: '#ffffff',
            padding: '20px 22px',
            borderBottomLeftRadius: '12px',
            borderBottomRightRadius: '12px',
            borderTop: `1px solid ${borderHairline}`,
          },
        },
      },
      MuiBackdrop: {
        styleOverrides: {
          root: {
            backdropFilter: 'blur(6px)',
            backgroundColor: 'rgba(15, 23, 42, 0.35)',
          },
        },
      },
      MuiPaper: {
        styleOverrides: {
          root: {
            backgroundColor: '#ffffff',
            backgroundImage: 'none',
          },
        },
      },
      MuiDrawer: {
        styleOverrides: {
          paper: {
            backgroundColor: '#ffffff',
            backgroundImage: 'none',
          },
        },
      },
      MuiAutocomplete: {
        styleOverrides: {
          paper: {
            backgroundColor: '#ffffff !important',
            backgroundImage: 'none !important',
            boxShadow: '0 14px 36px rgba(15, 23, 42, 0.16)',
            border: '1px solid #e4e4e7',
            borderRadius: '14px',
          },
          listbox: {
            backgroundColor: '#ffffff !important',
            padding: '6px',
          },
          noOptions: {
            backgroundColor: '#ffffff !important',
          },
        },
      },
      MuiMenu: {
        styleOverrides: {
          paper: {
            backgroundColor: '#ffffff !important',
            backgroundImage: 'none !important',
            borderRadius: '14px',
            boxShadow: '0 14px 32px -6px rgba(15, 23, 42, 0.14), 0 0 0 1px rgba(15, 23, 42, 0.06)',
          },
          list: {
            backgroundColor: '#ffffff !important',
          },
        },
      },
      MuiMenuItem: {
        styleOverrides: {
          root: {
            borderRadius: '8px',
            fontSize: '0.88rem',
            '&.Mui-selected': {
              backgroundColor: alpha(accent, 0.09),
              color: accent,
              fontWeight: 600,
              '&:hover': {
                backgroundColor: alpha(accent, 0.14),
              },
            },
          },
        },
      },
      MuiSelect: {
        defaultProps: {
          MenuProps: {
            PaperProps: {
              sx: {
                backgroundColor: '#ffffff !important',
                backgroundImage: 'none !important',
              },
            },
          },
        },
        styleOverrides: {
          select: {
            backgroundColor: '#ffffff',
          },
        },
      },
      MuiPopover: {
        styleOverrides: {
          paper: {
            backgroundColor: '#ffffff !important',
            backgroundImage: 'none !important',
            borderRadius: '14px',
          },
        },
      },
      MuiDialog: {
        styleOverrides: {
          paper: {
            backgroundColor: '#ffffff !important',
            backgroundImage: 'none !important',
            borderRadius: '18px',
          },
        },
      },
      MuiTooltip: {
        defaultProps: {
          arrow: true,
        },
        styleOverrides: {
          tooltip: {
            backgroundColor: darkText,
            color: '#ffffff',
            borderRadius: '8px',
            fontSize: '0.75rem',
            fontWeight: 500,
          },
          arrow: {
            color: darkText,
          },
        },
      },
      MuiTabs: {
        defaultProps: {
          scrollButtons: 'auto',
          allowScrollButtonsMobile: true,
        },
        styleOverrides: {
          root: {
            maxWidth: '100%',
          },
          scroller: {
            WebkitOverflowScrolling: 'touch',
          },
          scrollButtons: {
            '&.Mui-disabled': {
              opacity: 0.25,
            },
          },
        },
      },
    },
  });
};
