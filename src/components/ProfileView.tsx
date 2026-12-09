import React, { useEffect, useRef, useState } from 'react';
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
  Briefcase,
  Camera,
  Loader2,
  Trash2,
  AlertCircle,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { uploadUserPhoto } from '../lib/marketplaceService';
import { FestivaMarkSVG, FestivaMonogram } from './ui/FestivaLogo';
import {
  FestivaButton,
  FestivaCard,
  FestivaHighlightSection,
  festivaInputClass,
  festivaSelectClass,
} from './ui/FestivaUI';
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
  const [city, setCity] = useState(profile?.city || '');
  const [stateName, setStateName] = useState(profile?.state || '');
  const [accountType, setAccountType] = useState<AccountType>(profile?.accountType || 'client');
  const [saving, setSaving] = useState(false);
  const [sendingReset, setSendingReset] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [switchingProvider, setSwitchingProvider] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [openSection, setOpenSection] = useState<'datos' | 'pagos' | 'notifs' | 'ayuda' | null>(null);
  const avatarInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setDisplayName(profile?.displayName || user?.displayName || '');
    setPhone(profile?.phone || '');
    setCity(profile?.city || '');
    setStateName(profile?.state || '');
    setAccountType(profile?.accountType || 'client');
  }, [profile, user]);

  const activeRole = profile?.accountType || accountType;
  const isHostOnly = activeRole === 'client';
  const unreadCount = notifications.filter((n) => !n.read).length;
  const currentPhotoUrl = profile?.photoURL || user?.photoURL || '';

  const handleAvatarSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !user || uploadingPhoto) return;
    setPhotoError(null);
    setMessage(null);
    setUploadingPhoto(true);
    try {
      const uploaded = await uploadUserPhoto({
        file,
        userId: user.uid,
        scope: 'profile',
      });
      await updateUserProfile({ photoURL: uploaded.imageUrl });
      setMessage('¡Listo! Tu foto de perfil se actualizó.');
    } catch (err) {
      setPhotoError(err instanceof Error ? err.message : 'No pudimos subir tu foto.');
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleRemoveAvatar = async () => {
    if (uploadingPhoto) return;
    setPhotoError(null);
    setMessage(null);
    setUploadingPhoto(true);
    try {
      await updateUserProfile({ photoURL: '' });
      setMessage('Foto de perfil eliminada.');
    } catch {
      setPhotoError('No pudimos quitar la foto en este momento.');
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving || uploadingPhoto) return;
    setSaving(true);
    setMessage(null);
    setSaveError(null);
    try {
      await updateUserProfile({
        displayName,
        phone,
        city,
        state: stateName,
        accountType,
      });
      setMessage('¡Listo! Guardamos tus cambios.');
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'No pudimos guardar tus cambios.');
    } finally {
      setSaving(false);
    }
  };

  const handleResetPassword = async () => {
    if (!user?.email || sendingReset) return;
    setSendingReset(true);
    setSaveError(null);
    setMessage(null);
    try {
      await sendPasswordReset(user.email);
      setMessage(`Te mandamos un correo a ${user.email} para cambiar tu contraseña.`);
    } catch (err) {
      setSaveError(
        err instanceof Error ? err.message : 'No pudimos enviar el correo para cambiar tu contraseña.'
      );
    } finally {
      setSendingReset(false);
    }
  };

  const handleSwitchToProvider = async () => {
    setSwitchingProvider(true);
    try {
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
      <div className="flex items-center justify-between gap-4">
        <h1 className="font-display text-3xl font-extrabold text-[#1F1112]">Perfil</h1>
        <FestivaMarkSVG className="h-9 w-9 shrink-0" />
      </div>

      {/* User Header with Custom Photo Upload */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4 min-w-0">
          {currentPhotoUrl ? (
            <img
              src={currentPhotoUrl}
              alt={profile?.displayName || user?.displayName || 'Foto de perfil'}
              referrerPolicy="no-referrer"
              className="h-16 w-16 rounded-full object-cover border-2 border-[#2E7D32] shrink-0 shadow-xs"
            />
          ) : (
            <FestivaMonogram size="lg" shape="circle" />
          )}
          <div className="min-w-0">
            <h2 className="font-display text-xl font-extrabold text-[#1F1112] truncate">
              {profile?.displayName || user?.displayName || 'Tu nombre'}
            </h2>
            <p className="text-sm text-[#6E5A58] flex flex-wrap items-center gap-2">
              <span>{ROLE_LABELS[activeRole]}</span>
              {isAdminServerVerified && (
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#C81E2B]">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  Administración
                </span>
              )}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <input
            ref={avatarInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={handleAvatarSelected}
            className="hidden"
          />
          <FestivaButton
            type="button"
            variant="secondary"
            size="sm"
            disabled={uploadingPhoto}
            onClick={() => avatarInputRef.current?.click()}
          >
            {uploadingPhoto ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin text-[#C81E2B]" />
            ) : (
              <Camera className="h-3.5 w-3.5 text-[#C81E2B]" />
            )}
            <span>{uploadingPhoto ? 'Subiendo...' : currentPhotoUrl ? 'Cambiar foto' : 'Subir foto'}</span>
          </FestivaButton>
          {currentPhotoUrl && (
            <button
              type="button"
              disabled={uploadingPhoto}
              onClick={handleRemoveAvatar}
              title="Quitar foto"
              aria-label="Quitar foto"
              className="inline-flex min-h-[38px] min-w-[38px] items-center justify-center rounded-xl border border-[#E5D7D3] bg-white text-[#6E5A58] hover:text-red-700 hover:bg-red-50 transition-colors"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {(photoError || saveError) && (
        <div className="flex items-center gap-2.5 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-xs sm:text-sm text-red-900">
          <AlertCircle className="h-4 w-4 text-red-600 shrink-0" />
          <span>{photoError || saveError}</span>
        </div>
      )}

      {message && (
        <div className="flex items-center gap-2.5 rounded-2xl border border-[#B9DFBC] bg-[#EDF7EE] px-4 py-3 text-xs sm:text-sm text-[#1B5E20]">
          <CheckCircle2 className="h-4 w-4 text-[#2E7D32] shrink-0" />
          <span>{message}</span>
        </div>
      )}

      {/* Grouped White List Card with top leaf crown */}
      <FestivaCard padding="none" className="overflow-hidden border-t-4 border-t-[#2E7D32] divide-y divide-[#E5D7D3]">
        {/* Row 1: Mis datos */}
        <div>
          <button
            type="button"
            onClick={() => toggleSection('datos')}
            className="flex min-h-[58px] w-full items-center justify-between px-5 py-4 text-left hover:bg-[#FAF7F5] transition-colors"
          >
            <span className="text-sm sm:text-base font-bold text-[#1F1112]">Mis datos</span>
            <ChevronRight
              className={`h-5 w-5 text-[#6E5A58] transition-transform ${
                openSection === 'datos' ? 'rotate-90 text-[#C81E2B]' : ''
              }`}
            />
          </button>

          {openSection === 'datos' && (
            <form onSubmit={handleSave} className="border-t border-[#E5D7D3] bg-[#FAF7F5] p-5 space-y-4">
              <div className="text-xs text-[#6E5A58]">
                Correo de cuenta: <strong className="text-[#1F1112]">{user?.email}</strong>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-bold text-[#1F1112] mb-1.5">Tu nombre</label>
                  <input
                    type="text"
                    required
                    maxLength={100}
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="Nombre completo"
                    className={festivaInputClass}
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#1F1112] mb-1.5">Teléfono o WhatsApp</label>
                  <input
                    type="tel"
                    maxLength={30}
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="Número de teléfono"
                    className={festivaInputClass}
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#1F1112] mb-1.5">Ciudad</label>
                  <input
                    type="text"
                    maxLength={80}
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    placeholder="Tu ciudad"
                    className={festivaInputClass}
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#1F1112] mb-1.5">Estado</label>
                  <input
                    type="text"
                    maxLength={80}
                    value={stateName}
                    onChange={(e) => setStateName(e.target.value)}
                    placeholder="Tu estado"
                    className={festivaInputClass}
                  />
                </div>
              </div>

              {!isHostOnly && (
                <div>
                  <label className="block text-xs font-bold text-[#1F1112] mb-1.5">¿Cómo usas FESTIVA?</label>
                  <select
                    value={accountType}
                    onChange={(e) => setAccountType(e.target.value as AccountType)}
                    className={festivaSelectClass}
                  >
                    <option value="client">Organizo mis eventos</option>
                    <option value="provider">Ofrezco servicios para fiestas</option>
                    <option value="both">Las dos cosas</option>
                  </select>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                <FestivaButton type="submit" variant="primary" size="md" disabled={saving}>
                  <Save className="h-4 w-4" />
                  {saving ? 'Guardando...' : 'Guardar'}
                </FestivaButton>
                <FestivaButton type="button" variant="ghost" size="md" disabled={sendingReset} onClick={handleResetPassword}>
                  <KeyRound className="h-3.5 w-3.5 text-[#6E5A58]" />
                  {sendingReset ? 'Enviando correo...' : 'Cambiar contraseña'}
                </FestivaButton>
              </div>
            </form>
          )}
        </div>

        {/* Row 2: Métodos de pago */}
        <div>
          <button
            type="button"
            onClick={() => toggleSection('pagos')}
            className="flex min-h-[58px] w-full items-center justify-between px-5 py-4 text-left hover:bg-[#FAF7F5] transition-colors"
          >
            <span className="text-sm sm:text-base font-bold text-[#1F1112]">Métodos de pago</span>
            <ChevronRight
              className={`h-5 w-5 text-[#6E5A58] transition-transform ${
                openSection === 'pagos' ? 'rotate-90 text-[#C81E2B]' : ''
              }`}
            />
          </button>

          {openSection === 'pagos' && (
            <div className="border-t border-[#E5D7D3] bg-[#FAF7F5] p-5 space-y-3 text-xs text-[#6E5A58]">
              <p className="leading-relaxed">
                Lleva el registro de tus <strong className="text-[#1F1112]">transferencias SPEI</strong> y pagos en <strong className="text-[#1F1112]">efectivo</strong> en MXN dentro de cada fiesta. Los pagos con tarjeta en línea se activarán cuando conectemos la pasarela de cobro.
              </p>
              {onNavigateTab && activeRole !== 'provider' && (
                <FestivaButton variant="secondary" size="sm" onClick={() => onNavigateTab('budget')}>
                  <Wallet className="h-3.5 w-3.5" />
                  Ir a mi presupuesto y pagos
                </FestivaButton>
              )}
            </div>
          )}
        </div>

        {/* Row 3: Notificaciones (Hidden for host users) */}
        {!isHostOnly && (
          <div>
            <button
              type="button"
              onClick={() => toggleSection('notifs')}
              className="flex min-h-[58px] w-full items-center justify-between px-5 py-4 text-left hover:bg-[#FAF7F5] transition-colors"
            >
              <span className="text-sm sm:text-base font-bold text-[#1F1112]">
                Notificaciones{unreadCount > 0 ? ` (${unreadCount})` : ''}
              </span>
              <ChevronRight
                className={`h-5 w-5 text-[#6E5A58] transition-transform ${
                  openSection === 'notifs' ? 'rotate-90 text-[#C81E2B]' : ''
                }`}
              />
            </button>

            {openSection === 'notifs' && (
              <div className="border-t border-[#E5D7D3] bg-[#FAF7F5] p-5 space-y-3 text-xs text-[#6E5A58]">
                <p>
                  {unreadCount > 0
                    ? `Tienes ${unreadCount} avisos sin leer en tu inicio.`
                    : 'Estás al día. Aquí te avisamos cuando tengas nuevas solicitudes o respuestas.'}
                </p>
                {onNavigateTab && (
                  <FestivaButton variant="secondary" size="sm" onClick={() => onNavigateTab('dashboard')}>
                    <Bell className="h-3.5 w-3.5" />
                    Ver avisos en Inicio
                  </FestivaButton>
                )}
              </div>
            )}
          </div>
        )}

        {/* Row 4: Ayuda */}
        <div>
          <button
            type="button"
            onClick={() => toggleSection('ayuda')}
            className="flex min-h-[58px] w-full items-center justify-between px-5 py-4 text-left hover:bg-[#FAF7F5] transition-colors"
          >
            <span className="text-sm sm:text-base font-bold text-[#1F1112]">Ayuda</span>
            <ChevronRight
              className={`h-5 w-5 text-[#6E5A58] transition-transform ${
                openSection === 'ayuda' ? 'rotate-90 text-[#C81E2B]' : ''
              }`}
            />
          </button>

          {openSection === 'ayuda' && (
            <div className="border-t border-[#E5D7D3] bg-[#FAF7F5] p-5 space-y-3">
              <p className="text-xs text-[#6E5A58]">
                {activeRole === 'provider'
                  ? 'Accesos rápidos para tu negocio y cotizaciones recibidas.'
                  : '¿Necesitas calcular comida, repartir tu presupuesto o revisar tus cotizaciones?'}
              </p>
              <div className="flex flex-wrap gap-2.5">
                {onNavigateTab && (
                  <>
                    {activeRole === 'provider' ? (
                      <FestivaButton variant="leaf" size="sm" onClick={() => onNavigateTab('provider')}>
                        <Briefcase className="h-3.5 w-3.5" />
                        Mi portal de proveedor
                      </FestivaButton>
                    ) : (
                      <>
                        <FestivaButton variant="leaf" size="sm" onClick={() => onNavigateTab('ai')}>
                          <Sparkles className="h-3.5 w-3.5" />
                          Tu asistente FESTIVA
                        </FestivaButton>
                        <FestivaButton variant="ghost" size="sm" onClick={() => onNavigateTab('quotes')}>
                          <FileText className="h-3.5 w-3.5" />
                          Ver cotizaciones
                        </FestivaButton>
                      </>
                    )}
                    {isAdminServerVerified && (
                      <button
                        type="button"
                        onClick={() => onNavigateTab('admin')}
                        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[#C81E2B] bg-white px-4 py-1.5 text-xs font-semibold text-[#C81E2B] hover:bg-[#FDF1F2] transition-colors"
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
      </FestivaCard>

      {/* Provider Highlight Card (Hidden for host users) */}
      {!isHostOnly && (
        <FestivaHighlightSection
          title="Tu portal comercial"
          subtitle="Administra tu perfil comercial, paquetes y solicitudes"
        >
          <FestivaButton
            variant="secondary"
            size="lg"
            disabled={switchingProvider}
            onClick={handleSwitchToProvider}
            className="w-full"
          >
            {switchingProvider ? 'Abriendo...' : 'Ir a mi portal de proveedor'}
          </FestivaButton>
        </FestivaHighlightSection>
      )}

      {/* Centered Carmín Cerrar sesión link */}
      <div className="pt-1 pb-4 text-center">
        <button
          type="button"
          onClick={logout}
          className="inline-flex min-h-[44px] items-center justify-center px-6 text-sm font-bold text-[#C81E2B] hover:text-[#A11520] hover:underline"
        >
          Cerrar sesión
        </button>
      </div>
    </div>
  );
};
