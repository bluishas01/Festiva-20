import React, { useEffect, useState, useMemo } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  onSnapshot,
  query,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  serverTimestamp,
} from 'firebase/firestore';
import {
  ShieldCheck,
  CheckCircle2,
  XCircle,
  Star,
  FolderTree,
  Users,
  Flag,
  Activity,
  Package,
  PauseCircle,
  Search,
  CalendarDays,
  FileText,
  BarChart3,
  Building2,
  Trash2,
  CreditCard,
} from 'lucide-react';

import { db } from '../lib/firebase';
import { useAuth } from '../context/AuthContext';
import { FestivaMarkSVG } from './ui/FestivaLogo';
import { ErrorBanner } from './ui/UIStates';
import { AdminDeleteModal } from './admin/AdminModals';
import {
  AdminPaymentsPanel,
  type PaymentAuditLogRecord,
  type WebhookEventRecord,
} from './admin/AdminPaymentsPanel';
import {
  adminModerateListing,
  deleteListingStorageFile,
  formatListingPrice,
  LISTING_STATUS_LABELS,
  subscribeAllListingsAdmin,
  syncProviderApprovalOnListings,
} from '../lib/marketplaceService';
import {
  DEFAULT_MARKETPLACE_CATEGORIES,
  formatMXN,
  getCategoryName,
  type AdminLogEntry,
  type ContractRecord,
  type FestivaEvent,
  type MarketplaceCategory,
  type ModerationReport,
  type PaymentRecord,
  type ProviderApprovalStatus,
  type ProviderListing,
  type ProviderProfile,
  type Quote,
  type RefundIntentRecord,
  type UserProfile,
} from '../types/festiva';
import {
  FestivaButton,
  FestivaCard,
  FestivaStatCard,
  FestivaStatusBadge,
  festivaInputClass,
} from './ui/FestivaUI';

interface AdminPanelProps {
  providers: ProviderProfile[];
  categories: MarketplaceCategory[];
}

export const AdminPanel: React.FC<AdminPanelProps> = ({ providers, categories }) => {
  const { user, isAdminServerVerified } = useAuth();
  const [adminTab, setAdminTab] = useState<
    | 'dashboard'
    | 'providers'
    | 'listings'
    | 'users'
    | 'events'
    | 'transactions'
    | 'payments'
    | 'categories'
    | 'reports'
    | 'logs'
  >('dashboard');

  const [usersList, setUsersList] = useState<UserProfile[]>([]);
  const [listingsList, setListingsList] = useState<ProviderListing[]>([]);
  const [eventsList, setEventsList] = useState<FestivaEvent[]>([]);
  const [quotesList, setQuotesList] = useState<Quote[]>([]);
  const [contractsList, setContractsList] = useState<ContractRecord[]>([]);
  const [paymentsList, setPaymentsList] = useState<PaymentRecord[]>([]);
  const [refundIntentsList, setRefundIntentsList] = useState<RefundIntentRecord[]>([]);
  const [webhookEventsList, setWebhookEventsList] = useState<WebhookEventRecord[]>([]);
  const [auditLogsList, setAuditLogsList] = useState<PaymentAuditLogRecord[]>([]);
  const [reports, setReports] = useState<ModerationReport[]>([]);
  const [logs, setLogs] = useState<AdminLogEntry[]>([]);

  const [searchTerm, setSearchTerm] = useState('');
  const [rejectingListingId, setRejectingListingId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [newCatName, setNewCatName] = useState('');
  const [newCatSlug, setNewCatSlug] = useState('');
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [deleteConfirm, setDeleteConfirm] = useState<{ type: string; id: string; label: string } | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [busyActionKey, setBusyActionKey] = useState<string | null>(null);


  useEffect(() => {
    if (!isAdminServerVerified) return;

    const unsubUsers = onSnapshot(
      query(collection(db, 'users'), limit(200)),
      (snap) => setUsersList(snap.docs.map((d) => ({ ...(d.data() as UserProfile) }))),
      () => setUsersList([])
    );

    const unsubListings = subscribeAllListingsAdmin(
      (list) => setListingsList(list),
      () => setListingsList([])
    );

    const unsubEvents = onSnapshot(
      query(collection(db, 'events'), limit(200)),
      (snap) => setEventsList(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<FestivaEvent, 'id'>) }))),
      () => setEventsList([])
    );

    const unsubQuotes = onSnapshot(
      query(collection(db, 'quotes'), limit(200)),
      (snap) => setQuotesList(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Quote, 'id'>) }))),
      () => setQuotesList([])
    );

    const unsubContracts = onSnapshot(
      query(collection(db, 'contracts'), limit(200)),
      (snap) => setContractsList(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ContractRecord, 'id'>) }))),
      () => setContractsList([])
    );

    const unsubReports = onSnapshot(
      query(collection(db, 'reports'), limit(150)),
      (snap) => setReports(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ModerationReport, 'id'>) }))),
      () => setReports([])
    );

    const unsubLogs = onSnapshot(
      query(collection(db, 'adminLogs'), limit(200)),
      (snap) => setLogs(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AdminLogEntry, 'id'>) }))),
      () => setLogs([])
    );

    const unsubPayments = onSnapshot(
      query(collection(db, 'payments'), limit(200)),
      (snap) => setPaymentsList(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<PaymentRecord, 'id'>) }))),
      () => setPaymentsList([])
    );

    const unsubRefundIntents = onSnapshot(
      query(collection(db, 'refundIntents'), limit(150)),
      (snap) => setRefundIntentsList(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<RefundIntentRecord, 'id'>) }))),
      () => setRefundIntentsList([])
    );

    const unsubWebhookEvents = onSnapshot(
      query(collection(db, 'webhookEvents'), limit(150)),
      (snap) => setWebhookEventsList(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<WebhookEventRecord, 'id'>) }))),
      () => setWebhookEventsList([])
    );

    const unsubAuditLogs = onSnapshot(
      query(collection(db, 'auditLogs'), limit(150)),
      (snap) => setAuditLogsList(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<PaymentAuditLogRecord, 'id'>) }))),
      () => setAuditLogsList([])
    );

    return () => {
      unsubUsers();
      unsubListings();
      unsubEvents();
      unsubQuotes();
      unsubContracts();
      unsubReports();
      unsubLogs();
      unsubPayments();
      unsubRefundIntents();
      unsubWebhookEvents();
      unsubAuditLogs();
    };
  }, [isAdminServerVerified]);

  if (!isAdminServerVerified) {
    return (
      <div className="rounded-3xl border border-red-200 bg-red-50 p-10 text-center space-y-3">
        <ShieldCheck className="mx-auto h-12 w-12 text-red-700" />
        <h2 className="font-display text-2xl font-bold text-red-900">Acceso restringido al Administrador General</h2>
        <p className="text-sm text-red-800 max-w-md mx-auto">
          Esta ruta está protegida por el servidor y requiere privilegios `super_admin` verificados.
        </p>
      </div>
    );
  }

  async function recordAuditLog(action: string, targetPath: string, details: string) {
    if (!user) return;
    const logId = `log_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    try {
      await setDoc(doc(db, 'adminLogs', logId), {
        adminUid: user.uid,
        adminEmail: user.email || '',
        action: action.slice(0, 120),
        targetPath: targetPath.slice(0, 200),
        details: details.slice(0, 400),
        createdAt: serverTimestamp(),
      });
    } catch (err) {
      console.warn('Audit log write skipped:', err);
    }
  }

  async function deleteDocsChunked(refs: Array<ReturnType<typeof doc>>) {
    const CHUNK_SIZE = 400;
    for (let i = 0; i < refs.length; i += CHUNK_SIZE) {
      const batch = writeBatch(db);
      refs.slice(i, i + CHUNK_SIZE).forEach((ref) => batch.delete(ref));
      await batch.commit();
    }
  }

  async function handleProviderApproval(prov: ProviderProfile, approvalStatus: ProviderApprovalStatus) {
    if (busyActionKey || deleting) return;
    setBusyActionKey(`provider:${prov.id}`);
    setActionError(null);
    setActionMessage(null);
    try {
      await updateDoc(doc(db, 'providers', prov.id), {
        approvalStatus,
        updatedAt: serverTimestamp(),
      });
      await syncProviderApprovalOnListings(prov.id, approvalStatus);
      await recordAuditLog(
        `Proveedor ${approvalStatus}`,
        `providers/${prov.id}`,
        `${prov.businessName} cambiado a ${approvalStatus}`
      );
      setActionMessage(`Proveedor "${prov.businessName}" actualizado a ${approvalStatus}.`);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'No pudimos actualizar el estado del proveedor.');
    } finally {
      setBusyActionKey(null);
    }
  }

  async function handleModerateListing(listing: ProviderListing, status: ProviderListing['status'], reason = '') {
    if (busyActionKey || deleting) return;
    setBusyActionKey(`listing:${listing.id}`);
    setActionError(null);
    setActionMessage(null);
    try {
      const linkedProvider = providers.find((p) => p.id === listing.providerId);
      const providerApproved = linkedProvider ? linkedProvider.approvalStatus === 'approved' : listing.providerApproved;
      await adminModerateListing(listing.id, status, providerApproved, reason);
      await recordAuditLog(
        `Publicación ${status}`,
        `providerListings/${listing.id}`,
        `${listing.title} (${listing.providerName}) -> ${status}`
      );
      if (rejectingListingId === listing.id) {
        setRejectingListingId(null);
        setRejectReason('');
      }
      setActionMessage(`Publicación "${listing.title}" moderada con estado: ${LISTING_STATUS_LABELS[status]}.`);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'No pudimos moderar esta publicación.');
    } finally {
      setBusyActionKey(null);
    }
  }

  async function handleToggleFeatured(prov: ProviderProfile) {
    if (busyActionKey || deleting) return;
    setBusyActionKey(`featured:${prov.id}`);
    setActionError(null);
    setActionMessage(null);
    try {
      await updateDoc(doc(db, 'providers', prov.id), {
        isFeatured: !prov.isFeatured,
        updatedAt: serverTimestamp(),
      });
      await recordAuditLog(
        prov.isFeatured ? 'Quitar destacado' : 'Destacar proveedor',
        `providers/${prov.id}`,
        prov.businessName
      );
      setActionMessage(`Estado destacado actualizado para "${prov.businessName}".`);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'No pudimos actualizar destacado del proveedor.');
    } finally {
      setBusyActionKey(null);
    }
  }

  async function handleSeedDefaultCategories() {
    if (busyActionKey || deleting) return;
    setBusyActionKey('categories:seed');
    setActionError(null);
    setActionMessage(null);
    try {
      for (const cat of DEFAULT_MARKETPLACE_CATEGORIES) {
        await setDoc(doc(db, 'categories', cat.slug), {
          slug: cat.slug,
          name: cat.name,
          active: cat.active,
          order: cat.order,
          updatedAt: serverTimestamp(),
        });
      }
      await recordAuditLog('Inicializar 17 categorías', 'categories', 'Sincronización de catálogo oficial');
      setActionMessage('Las 17 categorías oficiales de FESTIVA fueron sincronizadas.');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'No pudimos sincronizar las categorías.');
    } finally {
      setBusyActionKey(null);
    }
  }

  async function handleCreateCategory(e: React.FormEvent) {
    e.preventDefault();
    if (busyActionKey || deleting) return;
    const slug = newCatSlug.toLowerCase().trim().replace(/[^a-z0-9_-]+/g, '-');
    if (!slug || !newCatName.trim()) return;
    setBusyActionKey('categories:create');
    setActionError(null);
    setActionMessage(null);
    try {
      await setDoc(doc(db, 'categories', slug), {
        slug,
        name: newCatName.trim().slice(0, 80),
        active: true,
        order: categories.length + 1,
        updatedAt: serverTimestamp(),
      });
      await recordAuditLog('Crear categoría', `categories/${slug}`, newCatName.trim());
      setActionMessage(`Categoría "${newCatName}" creada con éxito.`);
      setNewCatName('');
      setNewCatSlug('');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'No pudimos crear la categoría.');
    } finally {
      setBusyActionKey(null);
    }
  }

  async function handleToggleCategory(cat: MarketplaceCategory) {
    if (busyActionKey || deleting) return;
    setBusyActionKey(`category:${cat.id}`);
    setActionError(null);
    setActionMessage(null);
    try {
      await updateDoc(doc(db, 'categories', cat.id), {
        active: !cat.active,
        updatedAt: serverTimestamp(),
      });
      await recordAuditLog('Cambiar estado categoría', `categories/${cat.id}`, `${cat.name}: ${!cat.active}`);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'No pudimos cambiar el estado de la categoría.');
    } finally {
      setBusyActionKey(null);
    }
  }

  async function handleResolveReport(rep: ModerationReport, status: ModerationReport['status']) {
    if (busyActionKey || deleting) return;
    setBusyActionKey(`report:${rep.id}`);
    setActionError(null);
    setActionMessage(null);
    try {
      await updateDoc(doc(db, 'reports', rep.id), {
        status,
        updatedAt: serverTimestamp(),
      });
      await recordAuditLog(`Reporte ${status}`, `reports/${rep.id}`, rep.reason);
      setActionMessage(`Reporte marcado como ${status}.`);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'No pudimos resolver el reporte.');
    } finally {
      setBusyActionKey(null);
    }
  }

  async function handleExecuteDelete() {
    if (!deleteConfirm || deleting) return;
    setDeleting(true);
    setActionError(null);
    setActionMessage(null);
    const { type, id, label } = deleteConfirm;
    try {
      if (type === 'provider') {
        const [listingsSnap, photosSnap, reviewsSnap] = await Promise.all([
          getDocs(query(collection(db, 'providerListings'), where('providerId', '==', id))),
          getDocs(collection(db, 'providers', id, 'photos')),
          getDocs(collection(db, 'providers', id, 'reviews')),
        ]);
        const storagePaths: string[] = [];
        const refsToDelete: Array<ReturnType<typeof doc>> = [];
        listingsSnap.docs.forEach((d) => {
          const data = d.data() as Partial<ProviderListing>;
          if (Array.isArray(data.storagePaths)) {
            data.storagePaths.forEach((p) => {
              if (typeof p === 'string' && p) storagePaths.push(p);
            });
          }
          refsToDelete.push(d.ref);
        });
        photosSnap.docs.forEach((d) => refsToDelete.push(d.ref));
        reviewsSnap.docs.forEach((d) => refsToDelete.push(d.ref));
        refsToDelete.push(doc(db, 'providers', id));

        await deleteDocsChunked(refsToDelete);
        if (storagePaths.length > 0) {
          await Promise.allSettled(storagePaths.map((path) => deleteListingStorageFile(path)));
        }
        await recordAuditLog(
          'Eliminar proveedor',
          `providers/${id}`,
          `${label} (cascada: ${listingsSnap.size} publicaciones, ${photosSnap.size} fotos, ${reviewsSnap.size} reseñas)`
        );
        setActionMessage(`Proveedor "${label}" y sus publicaciones/registros asociados fueron eliminados.`);
      } else if (type === 'listing') {
        const targetListing = listingsList.find((l) => l.id === id);
        await deleteDoc(doc(db, 'providerListings', id));
        if (targetListing?.storagePaths?.length) {
          await Promise.allSettled(targetListing.storagePaths.map((path) => deleteListingStorageFile(path)));
        }
        await recordAuditLog('Eliminar publicación', `providerListings/${id}`, label);
        setActionMessage(`Publicación "${label}" eliminada exitosamente.`);
      } else if (type === 'user') {
        await deleteDoc(doc(db, 'users', id));
        await recordAuditLog('Eliminar usuario', `users/${id}`, label);
        setActionMessage(`Usuario "${label}" eliminado del sistema.`);
      } else if (type === 'event') {
        const [tasksSnap, expensesSnap, guestsSnap, tablesSnap, rsvpsSnap] = await Promise.all([
          getDocs(collection(db, 'events', id, 'tasks')),
          getDocs(collection(db, 'events', id, 'expenses')),
          getDocs(collection(db, 'events', id, 'guests')),
          getDocs(collection(db, 'events', id, 'tables')),
          getDocs(collection(db, 'invitations', id, 'rsvps')),
        ]);
        const refsToDelete: Array<ReturnType<typeof doc>> = [
          ...tasksSnap.docs.map((d) => d.ref),
          ...expensesSnap.docs.map((d) => d.ref),
          ...guestsSnap.docs.map((d) => d.ref),
          ...tablesSnap.docs.map((d) => d.ref),
          ...rsvpsSnap.docs.map((d) => d.ref),
          doc(db, 'invitations', id),
          doc(db, 'events', id),
        ];
        await deleteDocsChunked(refsToDelete);
        await recordAuditLog(
          'Eliminar evento',
          `events/${id}`,
          `${label} (cascada: ${tasksSnap.size} tareas, ${expensesSnap.size} gastos, ${guestsSnap.size} invitados, ${tablesSnap.size} mesas, ${rsvpsSnap.size} RSVPs)`
        );
        setActionMessage(`Evento "${label}" y sus subcolecciones fueron eliminados.`);
      } else if (type === 'quote') {
        await deleteDoc(doc(db, 'quotes', id));
        await recordAuditLog('Eliminar cotización', `quotes/${id}`, label);
        setActionMessage(`Cotización "${label}" eliminada.`);
      } else if (type === 'contract') {
        await deleteDoc(doc(db, 'contracts', id));
        await recordAuditLog('Eliminar contrato', `contracts/${id}`, label);
        setActionMessage(`Contrato "${label}" eliminado.`);
      } else if (type === 'category') {
        await deleteDoc(doc(db, 'categories', id));
        await recordAuditLog('Eliminar categoría', `categories/${id}`, label);
        setActionMessage(`Categoría "${label}" eliminada del catálogo.`);
      } else if (type === 'report') {
        await deleteDoc(doc(db, 'reports', id));
        await recordAuditLog('Eliminar reporte', `reports/${id}`, label);
        setActionMessage('Reporte eliminado.');
      } else if (type === 'log') {
        await deleteDoc(doc(db, 'adminLogs', id));
        setActionMessage('Registro de bitácora eliminado.');
      }
      setDeleteConfirm(null);
    } catch (err) {
      setActionError(
        err instanceof Error
          ? err.message
          : 'No se pudo eliminar el registro. Verifica permisos de administrador.'
      );
    } finally {
      setDeleting(false);
    }
  }


  const pendingProviders = providers.filter((p) => p.approvalStatus === 'pending');
  const publishedListings = listingsList.filter((l) => l.status === 'published' && l.providerApproved);
  const pendingListings = listingsList.filter((l) => l.status === 'pending');
  const openReports = reports.filter((r) => r.status === 'open');

  const filteredUsers = useMemo(() => {
    if (!searchTerm.trim()) return usersList;
    const term = searchTerm.toLowerCase();
    return usersList.filter(
      (u) =>
        (u.displayName || '').toLowerCase().includes(term) ||
        (u.email || '').toLowerCase().includes(term) ||
        (u.city || '').toLowerCase().includes(term)
    );
  }, [usersList, searchTerm]);

  return (
    <div className="space-y-6">
      <div className="festiva-hero-card overflow-hidden rounded-3xl text-white shadow-xl">
        <div className="h-2.5 w-full festiva-leaf-ribbon" aria-hidden="true" />
        <div className="p-6 sm:p-8 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 rounded-xl border border-[#43A047]/45 bg-[#EDF7EE]/15 px-3 py-1 text-xs font-bold text-[#B9DFBC] mb-2">
              <ShieldCheck className="h-4 w-4" />
              <span>FESTIVA ADMIN · Super Admin Autorizado</span>
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight">
              Panel General de Administración
            </h1>
            <p className="mt-1 text-xs sm:text-sm text-[#FADADD]">
              Control centralizado de usuarios, proveedores, catálogo dinámico, eventos, contratos y auditoría en tiempo real.
            </p>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <span className="text-xs text-[#FADADD]">{user?.email}</span>
            <FestivaMarkSVG className="h-11 w-11 shrink-0" />
          </div>
        </div>
      </div>

      {actionError && (
        <ErrorBanner
          title="No pudimos completar la acción"
          message={actionError}
          onDismiss={() => setActionError(null)}
        />
      )}

      {actionMessage && (
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-[#B9DFBC] bg-[#EDF7EE] px-4 py-3 text-xs sm:text-sm text-[#1B5E20]">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-[#2E7D32] shrink-0" />
            <span>{actionMessage}</span>
          </div>
          <button
            type="button"
            onClick={() => setActionMessage(null)}
            className="text-xs font-bold text-[#1B5E20] hover:underline"
          >
            Cerrar
          </button>
        </div>
      )}

      {/* Global Indicators */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <FestivaStatCard label="Usuarios registrados" value={usersList.length} />
        <FestivaStatCard label="Proveedores aprobados" value={providers.filter((p) => p.approvalStatus === 'approved').length} valueTone="success" />
        <FestivaStatCard label="Proveedores pendientes" value={pendingProviders.length} valueTone="warning" />
        <FestivaStatCard label="Publicaciones publicadas" value={publishedListings.length} valueTone="magenta" />
      </div>

      {/* Admin Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto rounded-2xl border border-[#E5D7D3] bg-[#F2EAE7] p-1.5">
        {[
          { id: 'dashboard', label: 'Resumen', icon: BarChart3 },
          { id: 'providers', label: `Proveedores (${providers.length})`, icon: Building2 },
          { id: 'listings', label: `Publicaciones (${listingsList.length})`, icon: Package },
          { id: 'users', label: `Usuarios (${usersList.length})`, icon: Users },
          { id: 'events', label: `Eventos (${eventsList.length})`, icon: CalendarDays },
          { id: 'transactions', label: `Cotizaciones y Contratos (${quotesList.length}/${contractsList.length})`, icon: FileText },
          { id: 'payments', label: `Pagos y Reembolsos (${paymentsList.length})`, icon: CreditCard },
          { id: 'categories', label: `Categorías (${categories.length})`, icon: FolderTree },
          { id: 'reports', label: `Reportes (${openReports.length})`, icon: Flag },
          { id: 'logs', label: `Bitácora (${logs.length})`, icon: Activity },
        ].map((t) => {
          const Icon = t.icon;
          const active = adminTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setAdminTab(t.id as typeof adminTab)}
              className={`inline-flex min-h-[42px] items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold whitespace-nowrap shrink-0 transition-colors ${
                active ? 'bg-[#2E7D32] text-white shadow-xs' : 'text-[#6E5A58] hover:text-[#1F1112]'
              }`}
            >
              <Icon className={`h-4 w-4 ${active ? 'text-white' : 'text-[#6E5A58]'}`} />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* Tab 1: Dashboard Resumen */}
      {adminTab === 'dashboard' && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <FestivaCard className="md:col-span-2 space-y-4 border-t-4 border-t-[#2E7D32]">
            <h2 className="font-display text-lg font-bold text-[#1F1112]">Indicadores clave de la plataforma</h2>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              <div className="rounded-2xl border border-[#E5D7D3] bg-[#FAF7F5] p-3.5">
                <p className="text-xs text-[#6E5A58]">Eventos registrados</p>
                <p className="mt-1 font-display text-2xl font-extrabold text-[#1F1112] tabular-nums">{eventsList.length}</p>
              </div>
              <div className="rounded-2xl border border-[#E5D7D3] bg-[#FAF7F5] p-3.5">
                <p className="text-xs text-[#6E5A58]">Cotizaciones enviadas</p>
                <p className="mt-1 font-display text-2xl font-extrabold text-[#1F1112] tabular-nums">{quotesList.length}</p>
              </div>
              <div className="rounded-2xl border border-[#E5D7D3] bg-[#FAF7F5] p-3.5">
                <p className="text-xs text-[#6E5A58]">Contratos digitales</p>
                <p className="mt-1 font-display text-2xl font-extrabold text-[#1F1112] tabular-nums">{contractsList.length}</p>
              </div>
              <div className="rounded-2xl border border-[#E5D7D3] bg-[#FAF7F5] p-3.5">
                <p className="text-xs text-[#6E5A58]">Publicaciones pendientes</p>
                <p className="mt-1 font-display text-2xl font-extrabold text-[#C81E2B] tabular-nums">{pendingListings.length}</p>
              </div>
              <div className="rounded-2xl border border-[#E5D7D3] bg-[#FAF7F5] p-3.5">
                <p className="text-xs text-[#6E5A58]">Reportes abiertos</p>
                <p className="mt-1 font-display text-2xl font-extrabold text-red-700 tabular-nums">{openReports.length}</p>
              </div>
              <div className="rounded-2xl border border-[#E5D7D3] bg-[#FAF7F5] p-3.5">
                <p className="text-xs text-[#6E5A58]">Operaciones auditadas</p>
                <p className="mt-1 font-display text-2xl font-extrabold text-[#1F1112] tabular-nums">{logs.length}</p>
              </div>
            </div>
          </FestivaCard>

          <FestivaCard className="space-y-4 border-t-4 border-t-[#2E7D32]">
            <h2 className="font-display text-lg font-bold text-[#1F1112]">Acceso Rápido y Seguridad</h2>
            <div className="space-y-2.5 text-xs text-[#6E5A58] leading-relaxed">
              <div className="flex items-center gap-2 text-[#2E7D32] font-semibold">
                <CheckCircle2 className="h-4 w-4" />
                <span>Backend verificado en servidor</span>
              </div>
              <p>
                Todas las operaciones de aprobación y moderación están protegidas por reglas de Firestore y validación de tokens en el servidor.
              </p>
              <div className="pt-2">
                <FestivaButton
                  variant="secondary"
                  size="sm"
                  onClick={() => setAdminTab('providers')}
                  className="w-full"
                >
                  Revisar proveedores pendientes ({pendingProviders.length})
                </FestivaButton>
              </div>
            </div>
          </FestivaCard>
        </div>
      )}

      {/* Tab 2: Providers */}
      {adminTab === 'providers' && (
        <FestivaCard className="space-y-4 border-t-4 border-t-[#2E7D32]">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-lg font-extrabold text-[#1F1112]">Gestión y aprobación de proveedores</h2>
              <p className="text-xs text-[#6E5A58]">Aprueba, suspende o destaca negocios en el marketplace.</p>
            </div>
          </div>

          {providers.length === 0 ? (
            <p className="text-xs text-[#6E5A58]">No hay proveedores registrados.</p>
          ) : (
            <div className="divide-y divide-[#E5D7D3]">
              {providers.map((p) => (
                <div key={p.id} className="py-4 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div>
                    <p className="text-sm font-bold text-[#1F1112]">{p.businessName}</p>
                    <p className="text-[#6E5A58]">
                      {p.city}, {p.state} · Desde {formatMXN(p.priceFrom)} · Estado:{' '}
                      <strong className="text-[#1F1112]">{p.approvalStatus}</strong>
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={busyActionKey !== null || deleting}
                      onClick={() => handleProviderApproval(p, 'approved')}
                      className="inline-flex min-h-[36px] items-center gap-1 rounded-xl bg-[#2E7D32] px-3 py-1.5 font-semibold text-white hover:bg-[#1B5E20] disabled:opacity-50 transition-colors"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Aprobar
                    </button>
                    <button
                      type="button"
                      disabled={busyActionKey !== null || deleting}
                      onClick={() => handleProviderApproval(p, 'suspended')}
                      className="inline-flex min-h-[36px] items-center gap-1 rounded-xl border border-red-200 bg-red-50 px-3 py-1.5 font-semibold text-red-800 hover:bg-red-100 disabled:opacity-50 transition-colors"
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      Suspender
                    </button>
                    <button
                      type="button"
                      disabled={busyActionKey !== null || deleting}
                      onClick={() => handleToggleFeatured(p)}
                      className={`inline-flex min-h-[36px] items-center gap-1 rounded-xl border px-3 py-1.5 font-semibold disabled:opacity-50 transition-colors ${
                        p.isFeatured ? 'border-[#C81E2B]/40 bg-[#FDF1F2] text-[#C81E2B]' : 'border-[#E5D7D3] text-[#1F1112] hover:bg-[#FAF7F5]'
                      }`}
                    >
                      <Star className="h-3.5 w-3.5" />
                      {p.isFeatured ? 'Destacado' : 'Destacar'}
                    </button>
                    <button
                      type="button"
                      disabled={busyActionKey !== null || deleting}
                      onClick={() => setDeleteConfirm({ type: 'provider', id: p.id, label: `Solicitud / Proveedor "${p.businessName}"` })}
                      className="inline-flex min-h-[36px] items-center gap-1 rounded-xl border border-red-300 bg-red-50 px-3 py-1.5 font-semibold text-red-700 hover:bg-red-100 disabled:opacity-50 transition-colors"
                      title="Eliminar solicitud o proveedor"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>Eliminar solicitud</span>
                    </button>
                  </div>
                </div>

              ))}
            </div>
          )}
        </FestivaCard>
      )}

      {/* Tab 3: Listings */}
      {adminTab === 'listings' && (
        <FestivaCard className="space-y-4 border-t-4 border-t-[#2E7D32]">
          <h2 className="font-display text-lg font-extrabold text-[#1F1112]">
            Moderación del catálogo dinámico ({listingsList.length})
          </h2>
          {listingsList.length === 0 ? (
            <p className="text-xs text-[#6E5A58]">No hay publicaciones en providerListings.</p>
          ) : (
            <div className="divide-y divide-[#E5D7D3]">
              {listingsList.map((item) => {
                const linkedProv = providers.find((p) => p.id === item.providerId);
                const provApproved = linkedProv ? linkedProv.approvalStatus === 'approved' : item.providerApproved;
                return (
                  <div key={item.id} className="py-4 space-y-2.5 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        {item.images?.[0] && (
                          <img
                            src={item.images[0]}
                            alt={item.title}
                            className="h-12 w-14 rounded-xl object-cover border border-[#E5D7D3] shrink-0"
                          />
                        )}
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-[#1F1112] truncate">{item.title}</p>
                          <p className="text-[#6E5A58] truncate">
                            {item.providerName} · {getCategoryName(item.category, categories)} · {formatListingPrice(item)} · {item.location}
                          </p>
                          <div className="mt-1 flex flex-wrap items-center gap-2">
                            <FestivaStatusBadge
                              tone={
                                item.status === 'published'
                                  ? 'success'
                                  : item.status === 'pending'
                                    ? 'warning'
                                    : item.status === 'rejected'
                                      ? 'danger'
                                      : 'neutral'
                              }
                            >
                              {LISTING_STATUS_LABELS[item.status]}
                            </FestivaStatusBadge>
                            {!provApproved && (
                              <span className="text-[11px] font-semibold text-amber-800">
                                Negocio aún no aprobado ({linkedProv?.approvalStatus || 'pendiente'})
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={busyActionKey !== null || deleting}
                          onClick={() => handleModerateListing(item, 'published')}
                          className="inline-flex min-h-[36px] items-center gap-1 rounded-xl bg-[#2E7D32] px-3 py-1.5 font-semibold text-white hover:bg-[#1B5E20] disabled:opacity-50 transition-colors"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          <span>Publicar</span>
                        </button>
                        <button
                          type="button"
                          disabled={busyActionKey !== null || deleting}
                          onClick={() => handleModerateListing(item, 'paused')}
                          className="inline-flex min-h-[36px] items-center gap-1 rounded-xl border border-[#E5D7D3] bg-white px-3 py-1.5 font-semibold text-[#1F1112] hover:bg-[#FAF7F5] disabled:opacity-50 transition-colors"
                        >
                          <PauseCircle className="h-3.5 w-3.5" />
                          <span>Pausar</span>
                        </button>
                        <button
                          type="button"
                          disabled={busyActionKey !== null || deleting}
                          onClick={() => {
                            setRejectingListingId(item.id);
                            setRejectReason(item.rejectionReason || '');
                          }}
                          className="inline-flex min-h-[36px] items-center gap-1 rounded-xl border border-red-200 bg-red-50 px-3 py-1.5 font-semibold text-red-800 hover:bg-red-100 disabled:opacity-50 transition-colors"
                        >
                          <XCircle className="h-3.5 w-3.5" />
                          <span>Rechazar</span>
                        </button>
                        <button
                          type="button"
                          disabled={busyActionKey !== null || deleting}
                          onClick={() => setDeleteConfirm({ type: 'listing', id: item.id, label: `Publicación "${item.title}"` })}
                          className="inline-flex min-h-[36px] items-center gap-1 rounded-xl border border-red-300 bg-red-50 px-3 py-1.5 font-semibold text-red-700 hover:bg-red-100 disabled:opacity-50 transition-colors"
                          title="Eliminar publicación"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>Eliminar</span>
                        </button>
                      </div>
                    </div>


                    {rejectingListingId === item.id && (
                      <div className="rounded-xl border border-red-200 bg-red-50/70 p-3 flex flex-col sm:flex-row gap-2">
                        <input
                          type="text"
                          value={rejectReason}
                          onChange={(e) => setRejectReason(e.target.value)}
                          placeholder="Motivo del rechazo..."
                          className="flex-1 min-h-[38px] rounded-xl border border-red-200 bg-white px-3 text-xs focus:outline-none"
                        />
                        <FestivaButton
                          type="button"
                          variant="danger"
                          size="sm"
                          disabled={busyActionKey !== null || deleting}
                          onClick={() => handleModerateListing(item, 'rejected', rejectReason)}
                        >
                          Confirmar rechazo
                        </FestivaButton>
                        <FestivaButton
                          type="button"
                          variant="ghost"
                          size="sm"
                          disabled={busyActionKey !== null || deleting}
                          onClick={() => setRejectingListingId(null)}
                        >
                          Cancelar
                        </FestivaButton>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </FestivaCard>
      )}

      {/* Tab 4: Users */}
      {adminTab === 'users' && (
        <FestivaCard className="space-y-4 border-t-4 border-t-[#2E7D32]">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-display text-lg font-extrabold text-[#1F1112]">Usuarios registrados ({filteredUsers.length})</h2>
            <div className="relative w-full sm:w-64">
              <Search className="absolute left-3.5 top-3.5 h-4 w-4 text-[#6E5A58]" />
              <input
                type="search"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Buscar por nombre o correo..."
                className="w-full min-h-[40px] rounded-xl border border-[#E5D7D3] bg-white pl-10 pr-3 text-xs text-[#1F1112] focus:border-[#2E7D32] focus:outline-none"
              />
            </div>
          </div>
          <div className="divide-y divide-[#E5D7D3] text-xs">
            {filteredUsers.map((u) => (
              <div key={u.uid} className="py-3 flex items-center justify-between gap-3">
                <div>
                  <p className="font-bold text-[#1F1112]">{u.displayName}</p>
                  <p className="text-[#6E5A58]">{u.email} · Ciudad: {u.city || 'Acámbaro'}</p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="rounded-lg bg-[#EDF7EE] border border-[#B9DFBC] px-2.5 py-1 font-semibold text-[#1B5E20]">{u.accountType}</span>
                  <button
                    type="button"
                    onClick={() => setDeleteConfirm({ type: 'user', id: u.uid, label: `Usuario "${u.displayName || u.email}"` })}
                    className="inline-flex min-h-[30px] items-center gap-1 rounded-lg border border-red-300 bg-red-50 px-2.5 py-1 text-xs font-semibold text-red-700 hover:bg-red-100 transition-colors"
                    title="Eliminar usuario"
                  >
                    <Trash2 className="h-3 w-3" />
                    <span>Eliminar</span>
                  </button>
                </div>
              </div>

            ))}
          </div>
        </FestivaCard>
      )}

      {/* Tab 5: Events */}
      {adminTab === 'events' && (
        <FestivaCard className="space-y-4 border-t-4 border-t-[#2E7D32]">
          <h2 className="font-display text-lg font-extrabold text-[#1F1112]">Eventos y fiestas registradas ({eventsList.length})</h2>
          {eventsList.length === 0 ? (
            <p className="text-xs text-[#6E5A58]">No hay eventos registrados en la plataforma.</p>
          ) : (
            <div className="divide-y divide-[#E5D7D3] text-xs">
              {eventsList.map((ev) => (
                <div key={ev.id} className="py-3 flex items-center justify-between gap-3">
                  <div>
                    <p className="font-bold text-[#1F1112]">{ev.name}</p>
                    <p className="text-[#6E5A58]">
                      Categoría: {ev.category} · Fecha: {ev.date} · Invitados: {ev.estimatedGuests} · Presupuesto: {formatMXN(ev.budget)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-[#C81E2B]">{ev.status}</span>
                    <button
                      type="button"
                      onClick={() => setDeleteConfirm({ type: 'event', id: ev.id, label: `Evento "${ev.name}"` })}
                      className="inline-flex min-h-[30px] items-center gap-1 rounded-lg border border-red-300 bg-red-50 px-2.5 py-1 text-xs font-semibold text-red-700 hover:bg-red-100 transition-colors"
                      title="Eliminar evento"
                    >
                      <Trash2 className="h-3 w-3" />
                      <span>Eliminar</span>
                    </button>
                  </div>
                </div>

              ))}
            </div>
          )}
        </FestivaCard>
      )}

      {/* Tab 6: Transactions (Quotes & Contracts) */}
      {adminTab === 'transactions' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <FestivaCard className="space-y-4 border-t-4 border-t-[#2E7D32]">
            <h2 className="font-display text-lg font-extrabold text-[#1F1112]">Cotizaciones ({quotesList.length})</h2>
            <div className="divide-y divide-[#E5D7D3] text-xs max-h-96 overflow-y-auto">
              {quotesList.map((q) => (
                <div key={q.id} className="py-2.5 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-bold text-[#1F1112] truncate">{q.eventName} ({q.serviceCategory || 'Servicio'})</p>
                    <p className="text-[#6E5A58] truncate">Cliente: {q.clientName} · Proveedor: {q.providerName} · Estado: {q.status}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setDeleteConfirm({ type: 'quote', id: q.id, label: `Cotización de "${q.providerName}" para "${q.eventName}"` })}
                    className="inline-flex min-h-[28px] items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2 py-0.5 text-[11px] font-semibold text-red-700 hover:bg-red-100 transition-colors shrink-0"
                    title="Eliminar cotización"
                  >
                    <Trash2 className="h-3 w-3" />
                    <span>Eliminar</span>
                  </button>
                </div>
              ))}
            </div>
          </FestivaCard>

          <FestivaCard className="space-y-4 border-t-4 border-t-[#2E7D32]">
            <h2 className="font-display text-lg font-extrabold text-[#1F1112]">Contratos digitales ({contractsList.length})</h2>
            <div className="divide-y divide-[#E5D7D3] text-xs max-h-96 overflow-y-auto">
              {contractsList.map((c) => (
                <div key={c.id} className="py-2.5 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-bold text-[#1F1112] truncate">Folio: {c.folio} — {c.eventName}</p>
                    <p className="text-[#6E5A58] truncate">
                      {c.clientName} y {c.providerBusinessName} · Total: {formatMXN(c.totalAmount)} · {c.status}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setDeleteConfirm({ type: 'contract', id: c.id, label: `Contrato folio ${c.folio}` })}
                    className="inline-flex min-h-[28px] items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2 py-0.5 text-[11px] font-semibold text-red-700 hover:bg-red-100 transition-colors shrink-0"
                    title="Eliminar contrato"
                  >
                    <Trash2 className="h-3 w-3" />
                    <span>Eliminar</span>
                  </button>
                </div>
              ))}

            </div>
          </FestivaCard>
        </div>
      )}

      {/* Tab 6b: Payments & Refunds */}
      {adminTab === 'payments' && (
        <AdminPaymentsPanel
          contracts={contractsList}
          payments={paymentsList}
          refundIntents={refundIntentsList}
          webhookEvents={webhookEventsList}
          auditLogs={auditLogsList}
          onSuccessMessage={(msg) => {
            setActionError(null);
            setActionMessage(msg);
          }}
          onErrorMessage={(msg) => {
            setActionMessage(null);
            setActionError(msg);
          }}
          onAfterRefund={async (contractId, refundId, amount, reason) => {
            await recordAuditLog(
              'Ejecutar reembolso Mercado Pago',
              `contracts/${contractId}`,
              `Refund MP ${refundId} por $${amount.toFixed(2)} MXN · ${reason}`
            );
          }}
        />
      )}

      {/* Tab 7: Categories */}
      {adminTab === 'categories' && (
        <FestivaCard className="space-y-4 border-t-4 border-t-[#2E7D32]">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-display text-lg font-extrabold text-[#1F1112]">Categorías del Marketplace</h2>
            <FestivaButton
              variant="leaf"
              size="sm"
              disabled={busyActionKey !== null || deleting}
              onClick={handleSeedDefaultCategories}
            >
              Sincronizar 17 categorías oficiales
            </FestivaButton>
          </div>

          <form onSubmit={handleCreateCategory} className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <input
              type="text"
              required
              value={newCatName}
              onChange={(e) => setNewCatName(e.target.value)}
              placeholder="Nombre categoría"
              className={festivaInputClass}
            />
            <input
              type="text"
              required
              value={newCatSlug}
              onChange={(e) => setNewCatSlug(e.target.value)}
              placeholder="slug (ej. mariachis)"
              className={festivaInputClass}
            />
            <FestivaButton type="submit" variant="primary" disabled={busyActionKey !== null || deleting}>
              Agregar categoría
            </FestivaButton>
          </form>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs">
            {(categories.length > 0 ? categories : DEFAULT_MARKETPLACE_CATEGORIES).map((c) => (
              <div key={c.slug} className="flex items-center justify-between rounded-xl border border-[#E5D7D3] bg-[#FAF7F5] p-3">
                <span className="font-medium text-[#1F1112]">
                  {c.order}. {c.name}
                </span>
                <div className="flex items-center gap-1.5">
                  {categories.length > 0 && (
                    <button
                      type="button"
                      disabled={busyActionKey !== null || deleting}
                      onClick={() => handleToggleCategory(c)}
                      className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold disabled:opacity-50 ${
                        c.active ? 'bg-[#EDF7EE] text-[#1B5E20]' : 'bg-[#E5D7D3] text-[#6E5A58]'
                      }`}
                    >
                      {c.active ? 'Activa' : 'Oculta'}
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={busyActionKey !== null || deleting}
                    onClick={() => setDeleteConfirm({ type: 'category', id: c.id || c.slug, label: `Categoría "${c.name}"` })}
                    className="rounded-lg p-1.5 text-red-600 hover:bg-red-50 disabled:opacity-50 transition-colors"
                    title="Eliminar categoría"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}

          </div>
        </FestivaCard>
      )}

      {/* Tab 8: Reports */}
      {adminTab === 'reports' && (
        <FestivaCard className="space-y-4 border-t-4 border-t-[#2E7D32]">
          <h2 className="font-display text-lg font-extrabold text-[#1F1112]">Bandeja de reportes de moderación</h2>
          {reports.length === 0 ? (
            <p className="text-xs text-[#6E5A58]">No hay reportes registrados.</p>
          ) : (
            <div className="divide-y divide-[#E5D7D3]">
              {reports.map((r) => (
                <div key={r.id} className="py-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div>
                    <p className="font-bold text-[#1F1112]">
                      Tipo: {r.targetType} (ID: {r.targetId}) · Estado: {r.status}
                    </p>
                    <p className="text-[#6E5A58]">{r.reason}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    {r.status === 'open' && (
                      <>
                        <FestivaButton
                          variant="leaf"
                          size="sm"
                          disabled={busyActionKey !== null || deleting}
                          onClick={() => handleResolveReport(r, 'resolved')}
                        >
                          Resolver
                        </FestivaButton>
                        <FestivaButton
                          variant="ghost"
                          size="sm"
                          disabled={busyActionKey !== null || deleting}
                          onClick={() => handleResolveReport(r, 'dismissed')}
                        >
                          Descartar
                        </FestivaButton>
                      </>
                    )}
                    <button
                      type="button"
                      disabled={busyActionKey !== null || deleting}
                      onClick={() => setDeleteConfirm({ type: 'report', id: r.id, label: `Reporte ${r.targetType} (${r.targetId})` })}
                      className="inline-flex min-h-[34px] items-center gap-1 rounded-xl border border-red-300 bg-red-50 px-2.5 py-1 text-xs font-semibold text-red-700 hover:bg-red-100 disabled:opacity-50 transition-colors"
                      title="Eliminar reporte"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>Eliminar</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </FestivaCard>
      )}

      {/* Tab 9: Logs */}
      {adminTab === 'logs' && (
        <FestivaCard className="space-y-4 border-t-4 border-t-[#2E7D32]">
          <h2 className="font-display text-lg font-extrabold text-[#1F1112]">Bitácora de auditoría de acciones administrativas</h2>
          {logs.length === 0 ? (
            <p className="text-xs text-[#6E5A58]">Aún no hay operaciones registradas en `adminLogs`.</p>
          ) : (
            <div className="divide-y divide-[#E5D7D3] text-xs">
              {logs.map((l) => (
                <div key={l.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="font-bold text-[#1F1112]">{l.action}</p>
                    <p className="text-[#6E5A58]">{l.details} · <code className="text-[#1F1112]">{l.targetPath}</code></p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-[#6E5A58] font-semibold">{l.adminEmail}</span>
                    <button
                      type="button"
                      onClick={() => setDeleteConfirm({ type: 'log', id: l.id, label: `Registro "${l.action}"` })}
                      className="rounded-lg p-1 text-red-600 hover:bg-red-50 transition-colors"
                      title="Eliminar registro de bitácora"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </FestivaCard>
      )}

      <AdminDeleteModal
        deleteConfirm={deleteConfirm}
        deleting={deleting}
        onConfirm={handleExecuteDelete}
        onClose={() => setDeleteConfirm(null)}
      />
    </div>
  );
};
