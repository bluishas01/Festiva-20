import React, { useState } from 'react';
import { CalendarDays, Home, MailCheck, MapPin, User } from 'lucide-react';
import { FestivaLogo } from '../ui/FestivaLogo';
import { FestivaButton } from '../ui/FestivaUI';
import { OfflineIndicator, PWAInstallButton } from '../ui/PWAControls';
import { AuthModal } from '../AuthModal';
import { MarketplaceView } from '../MarketplaceView';
import type { AccountType, MarketplaceCategory, ProviderProfile } from '../../types/festiva';

interface EmailVerificationGateProps {
  email: string | null | undefined;
  onRefreshVerification: () => Promise<boolean>;
  onResendVerification: () => Promise<void>;
  onLogout: () => Promise<void>;
}

export const EmailVerificationGate: React.FC<EmailVerificationGateProps> = ({
  email,
  onRefreshVerification,
  onResendVerification,
  onLogout,
}) => {
  const [verifyMsg, setVerifyMsg] = useState<string | null>(null);
  const [checkingVerification, setCheckingVerification] = useState(false);
  const [resendingEmail, setResendingEmail] = useState(false);

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#FAF7F5] p-6">
      <div className="festiva-card w-full max-w-md overflow-hidden rounded-3xl">
        <div className="h-2 w-full festiva-leaf-ribbon" aria-hidden="true" />
        <div className="p-6 sm:p-7 space-y-5">
          <div className="flex items-center justify-between border-b border-[#E5D7D3] pb-4">
            <FestivaLogo size="md" />
            <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[#FDF1F2] text-[#C81E2B]">
              <MailCheck className="h-5 w-5" />
            </span>
          </div>
          <div>
            <h1 className="font-display text-2xl font-extrabold text-[#1F1112]">Confirma tu correo</h1>
            <p className="mt-2 text-sm text-[#6E5A58] leading-relaxed">
              Te mandamos un enlace a <strong className="text-[#1F1112]">{email}</strong>. Confírmalo para cuidar tu cuenta y tus planes privados.
            </p>
          </div>
          {verifyMsg && (
            <p className="rounded-xl border border-[#C81E2B]/25 bg-[#FDF1F2] p-3 text-xs font-medium text-[#1F1112]">
              {verifyMsg}
            </p>
          )}
          <div className="space-y-2.5">
            <FestivaButton
              variant="primary"
              size="lg"
              disabled={checkingVerification || resendingEmail}
              onClick={async () => {
                if (checkingVerification) return;
                setCheckingVerification(true);
                try {
                  const ok = await onRefreshVerification();
                  if (!ok) setVerifyMsg('Todavía no vemos la confirmación. Checa tu bandeja o correo no deseado.');
                } finally {
                  setCheckingVerification(false);
                }
              }}
              className="w-full"
            >
              {checkingVerification ? 'Verificando...' : 'Ya lo confirmé'}
            </FestivaButton>
            <FestivaButton
              variant="secondary"
              disabled={checkingVerification || resendingEmail}
              onClick={async () => {
                if (resendingEmail) return;
                setResendingEmail(true);
                try {
                  await onResendVerification();
                  setVerifyMsg('Te lo volvimos a enviar.');
                } catch {
                  setVerifyMsg('Espera un momento antes de solicitar otro correo de verificación.');
                } finally {
                  setResendingEmail(false);
                }
              }}
              className="w-full"
            >
              {resendingEmail ? 'Reenviando...' : 'Enviar de nuevo'}
            </FestivaButton>
            <button
              type="button"
              onClick={onLogout}
              className="w-full min-h-[40px] text-xs font-semibold text-[#6E5A58] hover:text-[#C81E2B] transition-colors"
            >
              Cerrar sesión
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

interface GuestMarketplaceLayoutProps {
  providers: ProviderProfile[];
  categories: MarketplaceCategory[];
  initialSearchTerm: string;
  initialCategorySlug: string;
  authModalOpen: boolean;
  authModalMode: 'login' | 'register';
  authModalAccountType: AccountType;
  onExitBrowse: () => void;
  onOpenAuth: (mode: 'login' | 'register', accountType?: AccountType) => void;
  onCloseAuth: () => void;
}

export const GuestMarketplaceLayout: React.FC<GuestMarketplaceLayoutProps> = ({
  providers,
  categories,
  initialSearchTerm,
  initialCategorySlug,
  authModalOpen,
  authModalMode,
  authModalAccountType,
  onExitBrowse,
  onOpenAuth,
  onCloseAuth,
}) => {
  return (
    <div className="relative min-h-screen bg-[#FAF7F5] text-[#1F1112] overflow-x-hidden pb-24 lg:pb-12">
      <header className="sticky top-0 z-30 border-t-4 border-[#2E7D32] border-b border-[#E5D7D3] bg-white/95 backdrop-blur-md pt-safe">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 py-3.5">
          <button type="button" onClick={onExitBrowse} className="text-left shrink-0">
            <FestivaLogo size="md" />
          </button>
          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-[#6E5A58]">
            <button
              type="button"
              onClick={onExitBrowse}
              className="hover:text-[#1F1112] transition-colors whitespace-nowrap shrink-0"
            >
              Inicio
            </button>
            <span className="text-[#C81E2B] font-bold whitespace-nowrap shrink-0">Explorar</span>
            <button
              type="button"
              onClick={() => onOpenAuth('login', 'client')}
              className="hover:text-[#1F1112] transition-colors whitespace-nowrap shrink-0"
            >
              Mis fiestas
            </button>
          </nav>
          <div className="flex items-center gap-2.5 shrink-0">
            <PWAInstallButton variant="compact" />
            <FestivaButton
              variant="primary"
              size="sm"
              onClick={() => onOpenAuth('login', 'client')}
            >
              Entrar
            </FestivaButton>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 sm:px-6 py-6 sm:py-8">
        <MarketplaceView
          providers={providers}
          categories={categories}
          events={[]}
          initialSearchTerm={initialSearchTerm}
          initialCategorySlug={initialCategorySlug}
          onOpenAuth={() => onOpenAuth('register', 'client')}
          onQuoteCreated={() => {}}
        />
      </main>

      <nav
        aria-label="Navegación móvil"
        className="no-print fixed bottom-0 left-0 right-0 z-40 grid grid-cols-4 border-t border-[#E5D7D3] bg-white/95 backdrop-blur-md pb-safe lg:hidden"
      >
        <button
          type="button"
          onClick={onExitBrowse}
          className="flex min-h-[60px] flex-col items-center justify-center gap-1 px-1 text-[11px] font-medium text-[#6E5A58] hover:text-[#1F1112]"
        >
          <Home className="h-5 w-5" />
          <span>Inicio</span>
        </button>
        <button
          type="button"
          onClick={() => {}}
          className="flex min-h-[60px] flex-col items-center justify-center gap-1 px-1 text-[11px] font-bold text-[#C81E2B]"
        >
          <MapPin className="h-5 w-5" />
          <span>Explorar</span>
        </button>
        <button
          type="button"
          onClick={() => onOpenAuth('login', 'client')}
          className="flex min-h-[60px] flex-col items-center justify-center gap-1 px-1 text-[11px] font-medium text-[#6E5A58] hover:text-[#1F1112]"
        >
          <CalendarDays className="h-5 w-5" />
          <span>Mis fiestas</span>
        </button>
        <button
          type="button"
          onClick={() => onOpenAuth('login', 'client')}
          className="flex min-h-[60px] flex-col items-center justify-center gap-1 px-1 text-[11px] font-medium text-[#6E5A58] hover:text-[#1F1112]"
        >
          <User className="h-5 w-5" />
          <span>Perfil</span>
        </button>
      </nav>

      <AuthModal
        isOpen={authModalOpen}
        onClose={onCloseAuth}
        initialMode={authModalMode}
        initialAccountType={authModalAccountType}
      />
      <OfflineIndicator />
    </div>
  );
};
