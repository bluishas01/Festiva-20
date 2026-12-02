import React, { useState } from 'react';
import {
  ChevronRight,
  Save,
  KeyRound,
  ShieldCheck,
  CheckCircle2,
  Wallet,
  Bell,
  Sparkles,
  FileText,
  FileCheck2,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { FestivaMonogram } from './FestivaLogo';
import type { AccountType, AppNotification } from '../types/festiva';

interface ProfileViewProps {
  onNavigateTab?: (tab: string) => void;
  notifications?: AppNotification[];
}

const ROLE_LABELS: Record<AccountType, string> = {
  client: 'Organizador',
  provider: 'Proveedor',
  both: 'Organizador y proveedor',
};

export const ProfileView: React.FC<ProfileViewProps> = ({
  onNavigateTab,
  notifications = [],
}) => {
  const { user, profile, isAdminServerVerified, updateUserProfile, sendPasswordReset, logout } = useAuth();
  const [displayName, setDisplayName] = useState(profile?.displayName || user?.displayName || '');
  const [phone, setPhone] = useState(profile?.phone || '');
  const [city, setCity] = useState(profile?.city || 'Acámbaro');
  const [stateName, setStateName] = useState(profile?.state || 'Guanajuato');
  const [accountType, setAccountType] = useState<AccountType>(profile?.accountType || 'client');
  const [saving, setSaving] = useState(false);
  const [switchingProvider, setSwitchingProvider] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [openSection, setOpenSection] = useState<'datos' | 'pagos' | 'notifs' | 'ayuda' | null>(null);

  const activeRole = profile?.accountType || accountType;
  const unreadCount = notifications.filter((n) => !n.read).length;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMessage(null);
    try {
      await updateUserProfile({
        displayName,
        phone,
        city,
        state: stateName,
        accountType,
      });
      setMessage('¡Listo! Guardamos tus cambios.');
    } finally {
      setSaving(false);
    }
  };

  const handleResetPassword = async () => {
    if (!user?.email) return;
    await sendPasswordReset(user.email);
    setMessage(`Te mandamos un correo a ${user.email} para cambiar tu contraseña.`);
  };

  const handleSwitchToProvider = async () => {
    setSwitchingProvider(true);
    try {
      if (activeRole === 'client') {
        await updateUserProfile({ accountType: 'both' });
        setAccountType('both');
      }
      onNavigateTab?.('provider');
    } finally {
      setSwitchingProvider(false);
    }
  };

  const toggleSection = (key: 'datos' | 'pagos' | 'notifs' | 'ayuda') => {
    setOpenSection((prev) => (prev === key ? null : key));
  };

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <h1 className="font-display text-3xl font-extrabold text-[#0F0F12]">Perfil</h1>
      </div>

      {/* User Header matching Page 6 */}
      <div className="flex items-center gap-4">
        <FestivaMonogram size="lg" shape="circle" />
        <div className="min-w-0">
          <h2 className="font-display text-xl font-extrabold text-[#0F0F12] truncate">
            {profile?.displayName || user?.displayName || 'Tu nombre'}
          </h2>
          <p className="text-sm text-[#6B7280] flex flex-wrap items-center gap-2">
            <span>{ROLE_LABELS[activeRole]}</span>
            {isAdminServerVerified && (
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#D90479]">
                <ShieldCheck className="h-3.5 w-3.5" />
                Administración
              </span>
            )}
          </p>
        </div>
      </div>

      {message && (
        <div className="flex items-center gap-2.5 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs sm:text-sm text-emerald-900">
          <CheckCircle2 className="h-4 w-4 text-emerald-700 shrink-0" />
          <span>{message}</span>
        </div>
      )}

      {/* Grouped White List Card matching Page 6 */}
      <div className="festiva-card overflow-hidden rounded-3xl divide-y divide-[#E5E7EB]">
        {/* Row 1: Mis datos */}
        <div>
          <button
            type="button"
            onClick={() => toggleSection('datos')}
            className="flex min-h-[58px] w-full items-center justify-between px-5 py-4 text-left hover:bg-[#F5F5F7]/70 transition-colors"
          >
            <span className="text-sm sm:text-base font-bold text-[#0F0F12]">Mis datos</span>
            <ChevronRight
              className={`h-5 w-5 text-[#6B7280] transition-transform ${
                openSection === 'datos' ? 'rotate-90 text-[#D90479]' : ''
              }`}
            />
          </button>

          {openSection === 'datos' && (
            <form onSubmit={handleSave} className="border-t border-[#E5E7EB] bg-[#F5F5F7]/60 p-5 space-y-4">
              <div className="text-xs text-[#6B7280]">
                Correo de cuenta: <strong className="text-[#0F0F12]">{user?.email}</strong>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-bold text-[#0F0F12] mb-1.5">Tu nombre</label>
                  <input
                    type="text"
                    required
                    maxLength={100}
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    className="w-full min-h-[44px] rounded-xl border border-[#E5E7EB] bg-white px-3.5 text-sm text-[#0F0F12] focus:border-[#D90479] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#0F0F12] mb-1.5">Teléfono o WhatsApp</label>
                  <input
                    type="tel"
                    maxLength={30}
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="Ej. 417 123 4567"
                    className="w-full min-h-[44px] rounded-xl border border-[#E5E7EB] bg-white px-3.5 text-sm text-[#0F0F12] focus:border-[#D90479] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#0F0F12] mb-1.5">Ciudad</label>
                  <input
                    type="text"
                    maxLength={80}
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className="w-full min-h-[44px] rounded-xl border border-[#E5E7EB] bg-white px-3.5 text-sm text-[#0F0F12] focus:border-[#D90479] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#0F0F12] mb-1.5">Estado</label>
                  <input
                    type="text"
                    maxLength={80}
                    value={stateName}
                    onChange={(e) => setStateName(e.target.value)}
                    className="w-full min-h-[44px] rounded-xl border border-[#E5E7EB] bg-white px-3.5 text-sm text-[#0F0F12] focus:border-[#D90479] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#0F0F12] mb-1.5">¿Cómo usas FESTIVA?</label>
                <select
                  value={accountType}
                  onChange={(e) => setAccountType(e.target.value as AccountType)}
                  className="w-full min-h-[44px] rounded-xl border border-[#E5E7EB] bg-white px-3.5 text-sm text-[#0F0F12] focus:border-[#D90479] focus:outline-none"
                >
                  <option value="client">Organizo mis eventos</option>
                  <option value="provider">Ofrezco servicios para fiestas</option>
                  <option value="both">Las dos cosas</option>
                </select>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-2xl bg-[#D90479] px-5 py-2 text-xs font-bold text-white hover:bg-[#B80366] disabled:opacity-60 transition-colors"
                >
                  <Save className="h-4 w-4" />
                  {saving ? 'Guardando...' : 'Guardar'}
                </button>
                <button
                  type="button"
                  onClick={handleResetPassword}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-2xl border border-[#E5E7EB] bg-white px-4 py-2 text-xs font-semibold text-[#0F0F12] hover:bg-[#EAECEF] transition-colors"
                >
                  <KeyRound className="h-3.5 w-3.5 text-[#6B7280]" />
                  Cambiar contraseña
                </button>
              </div>
            </form>
          )}
        </div>

        {/* Row 2: Métodos de pago */}
        <div>
          <button
            type="button"
            onClick={() => toggleSection('pagos')}
            className="flex min-h-[58px] w-full items-center justify-between px-5 py-4 text-left hover:bg-[#F5F5F7]/70 transition-colors"
          >
            <span className="text-sm sm:text-base font-bold text-[#0F0F12]">Métodos de pago</span>
            <ChevronRight
              className={`h-5 w-5 text-[#6B7280] transition-transform ${
                openSection === 'pagos' ? 'rotate-90 text-[#D90479]' : ''
              }`}
            />
          </button>

          {openSection === 'pagos' && (
            <div className="border-t border-[#E5E7EB] bg-[#F5F5F7]/60 p-5 space-y-3 text-xs text-[#6B7280]">
              <p className="leading-relaxed">
                Lleva el registro de tus <strong className="text-[#0F0F12]">transferencias SPEI</strong> y pagos en <strong className="text-[#0F0F12]">efectivo</strong> en MXN dentro de cada fiesta. Los pagos con tarjeta en línea se activarán cuando conectemos la pasarela de cobro.
              </p>
              {onNavigateTab && (
                <button
                  type="button"
                  onClick={() => onNavigateTab('budget')}
                  className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border-[1.5px] border-[#0F0F12] bg-white px-4 py-1.5 text-xs font-bold text-[#0F0F12] hover:bg-[#0F0F12] hover:text-white transition-colors"
                >
                  <Wallet className="h-3.5 w-3.5" />
                  Ir a mi presupuesto y pagos
                </button>
              )}
            </div>
          )}
        </div>

        {/* Row 3: Notificaciones */}
        <div>
          <button
            type="button"
            onClick={() => toggleSection('notifs')}
            className="flex min-h-[58px] w-full items-center justify-between px-5 py-4 text-left hover:bg-[#F5F5F7]/70 transition-colors"
          >
            <span className="text-sm sm:text-base font-bold text-[#0F0F12]">
              Notificaciones{unreadCount > 0 ? ` (${unreadCount})` : ''}
            </span>
            <ChevronRight
              className={`h-5 w-5 text-[#6B7280] transition-transform ${
                openSection === 'notifs' ? 'rotate-90 text-[#D90479]' : ''
              }`}
            />
          </button>

          {openSection === 'notifs' && (
            <div className="border-t border-[#E5E7EB] bg-[#F5F5F7]/60 p-5 space-y-3 text-xs text-[#6B7280]">
              <p>
                {unreadCount > 0
                  ? `Tienes ${unreadCount} avisos sin leer en tu inicio.`
                  : 'Estás al día. Aquí te avisamos cuando un proveedor te responda o un invitado confirme.'}
              </p>
              {onNavigateTab && (
                <button
                  type="button"
                  onClick={() => onNavigateTab('dashboard')}
                  className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border-[1.5px] border-[#0F0F12] bg-white px-4 py-1.5 text-xs font-bold text-[#0F0F12] hover:bg-[#0F0F12] hover:text-white transition-colors"
                >
                  <Bell className="h-3.5 w-3.5" />
                  Ver avisos en Inicio
                </button>
              )}
            </div>
          )}
        </div>

        {/* Row 4: Ayuda */}
        <div>
          <button
            type="button"
            onClick={() => toggleSection('ayuda')}
            className="flex min-h-[58px] w-full items-center justify-between px-5 py-4 text-left hover:bg-[#F5F5F7]/70 transition-colors"
          >
            <span className="text-sm sm:text-base font-bold text-[#0F0F12]">Ayuda</span>
            <ChevronRight
              className={`h-5 w-5 text-[#6B7280] transition-transform ${
                openSection === 'ayuda' ? 'rotate-90 text-[#D90479]' : ''
              }`}
            />
          </button>

          {openSection === 'ayuda' && (
            <div className="border-t border-[#E5E7EB] bg-[#F5F5F7]/60 p-5 space-y-3">
              <p className="text-xs text-[#6B7280]">
                ¿Necesitas calcular comida, repartir tu presupuesto o revisar tus cotizaciones?
              </p>
              <div className="flex flex-wrap gap-2.5">
                {onNavigateTab && (
                  <>
                    <button
                      type="button"
                      onClick={() => onNavigateTab('ai')}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#0F0F12] px-4 py-2 text-xs font-semibold text-white hover:bg-[#27272F]"
                    >
                      <Sparkles className="h-3.5 w-3.5 text-[#D90479]" />
                      Tu asistente FESTIVA
                    </button>
                    <button
                      type="button"
                      onClick={() => onNavigateTab('quotes')}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#E5E7EB] bg-white px-4 py-2 text-xs font-semibold text-[#0F0F12] hover:bg-[#EAECEF]"
                    >
                      <FileText className="h-3.5 w-3.5" />
                      Ver cotizaciones
                    </button>
                    <button
                      type="button"
                      onClick={() => onNavigateTab('contracts')}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#E5E7EB] bg-white px-4 py-2 text-xs font-semibold text-[#0F0F12] hover:bg-[#EAECEF]"
                    >
                      <FileCheck2 className="h-3.5 w-3.5 text-[#D90479]" />
                      Contratos PDF
                    </button>
                    {isAdminServerVerified && (
                      <button
                        type="button"
                        onClick={() => onNavigateTab('admin')}
                        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#D90479] bg-white px-4 py-2 text-xs font-semibold text-[#D90479]"
                      >
                        <ShieldCheck className="h-3.5 w-3.5" />
                        Panel de administración
                      </button>
                    )}
                  </>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Dark Promo Card matching Page 6 */}
      <div className="rounded-3xl bg-[#0F0F12] p-6 text-white shadow-lg">
        <h3 className="font-display text-lg font-extrabold text-white">¿Ofreces servicios?</h3>
        <p className="mt-1 text-sm text-[#A1A1AA]">
          {activeRole === 'client'
            ? 'Cambia a modo proveedor y recibe clientes'
            : 'Administra tu perfil comercial, paquetes y solicitudes'}
        </p>
        <button
          type="button"
          disabled={switchingProvider}
          onClick={handleSwitchToProvider}
          className="mt-5 w-full min-h-[50px] rounded-2xl bg-[#D90479] px-5 py-3 text-sm font-bold text-white hover:bg-[#B80366] transition-colors disabled:opacity-60"
        >
          {switchingProvider
            ? 'Abriendo...'
            : activeRole === 'client'
              ? 'Cambiar a proveedor'
              : 'Ir a mi portal de proveedor'}
        </button>
      </div>

      {/* Centered Magenta Cerrar sesión link matching Page 6 */}
      <div className="pt-1 pb-4 text-center">
        <button
          type="button"
          onClick={logout}
          className="inline-flex min-h-[44px] items-center justify-center px-6 text-sm font-bold text-[#D90479] hover:underline"
        >
          Cerrar sesión
        </button>
      </div>
    </div>
  );
};
