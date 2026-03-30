declare global {
  interface Window {
    Telegram?: {
      WebApp?: {
        ready: () => void;
        expand: () => void;
        initData: string;
      };
    };
  }
}

export const getTelegramInitData = () => window.Telegram?.WebApp?.initData ?? "";

export const bootTelegramWebApp = () => {
  window.Telegram?.WebApp?.ready();
  window.Telegram?.WebApp?.expand();
};
