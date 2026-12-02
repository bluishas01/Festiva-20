import React, { useEffect, useState } from 'react';
import {
  collection,
  doc,
  onSnapshot,
  setDoc,
  updateDoc,
  serverTimestamp,
} from 'firebase/firestore';
import { ShieldCheck, CheckCircle2, XCircle, Star, FolderTree, Users, Flag, Activity } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { useAuth } from '../context/AuthContext';
import {
  DEFAULT_MARKETPLACE_CATEGORIES,
  formatMXN,
  type AdminLogEntry,
  type MarketplaceCategory,
  type ModerationReport,
  type ProviderApprovalStatus,
  type ProviderProfile,
  type UserProfile,
} from '../types/festiva';

interface AdminPanelProps {
  providers: ProviderProfile[];
  categories: MarketplaceCategory[];
}

export const AdminPanel: React.FC<AdminPanelProps> = ({ providers, categories }) => {
  const { user, isAdminServerVerified } = useAuth();
  const [adminTab, setAdminTab] = useState<'providers' | 'reports' | 'categories' | 'users' | 'logs'>('providers');

  const [usersList, setUsersList] = useState<UserProfile[]>([]);
  const [reports, setReports] = useState<ModerationReport[]>([]);
  const [logs, setLogs] = useState<AdminLogEntry[]>([]);
  const [newCatName, setNewCatName] = useState('');
  const [newCatSlug, setNewCatSlug] = useState('');

  useEffect(() => {
    if (!isAdminServerVerified) return;

    const unsubUsers = onSnapshot(
      collection(db, 'users'),
      (snap) => setUsersList(snap.docs.map((d) => d.data() as UserProfile)),
      () => setUsersList([])
    );

    const unsubReports = onSnapshot(
      collection(db, 'reports'),
      (snap) => setReports(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ModerationReport, 'id'>) }))),
      () => setReports([])
    );

    const unsubLogs = onSnapshot(
      collection(db, 'adminLogs'),
      (snap) => setLogs(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AdminLogEntry, 'id'>) }))),
      () => setLogs([])
    );

    return () => {
      unsubUsers();
      unsubReports();
      unsubLogs();
    };
  }, [isAdminServerVerified]);

  if (!isAdminServerVerified) {
    return (
      <div className="rounded-2xl border border-red-200 bg-red-50 p-8 text-center">
        <ShieldCheck className="mx-auto h-10 w-10 text-red-700" />
        <h2 className="mt-3 font-display text-xl font-bold text-red-900">Acceso solo para equipo autorizado</h2>
        <p className="mt-1 text-sm text-red-800">
          Esta sección está protegida y solo se habilita para cuentas autorizadas.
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
      handleFirestoreError(err, OperationType.CREATE, `adminLogs/${logId}`);
    }
  }

  async function handleProviderApproval(prov: ProviderProfile, approvalStatus: ProviderApprovalStatus) {
    try {
      await updateDoc(doc(db, 'providers', prov.id), {
        approvalStatus,
        updatedAt: serverTimestamp(),
      });
      await recordAuditLog(
        `Proveedor ${approvalStatus}`,
        `providers/${prov.id}`,
        `${prov.businessName} cambiado a ${approvalStatus}`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `providers/${prov.id}`);
    }
  }

  async function handleToggleFeatured(prov: ProviderProfile) {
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
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `providers/${prov.id}`);
    }
  }

  async function handleSeedDefaultCategories() {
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
  }

  async function handleCreateCategory(e: React.FormEvent) {
    e.preventDefault();
    const slug = newCatSlug
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9_-]+/g, '-');
    if (!slug || !newCatName.trim()) return;
    try {
      await setDoc(doc(db, 'categories', slug), {
        slug,
        name: newCatName.trim().slice(0, 80),
        active: true,
        order: categories.length + 1,
        updatedAt: serverTimestamp(),
      });
      await recordAuditLog('Crear categoría', `categories/${slug}`, newCatName.trim());
      setNewCatName('');
      setNewCatSlug('');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `categories/${slug}`);
    }
  }

  async function handleToggleCategory(cat: MarketplaceCategory) {
    try {
      await updateDoc(doc(db, 'categories', cat.id), {
        slug: cat.slug,
        name: cat.name,
        active: !cat.active,
        order: cat.order,
        updatedAt: serverTimestamp(),
      });
      await recordAuditLog('Cambiar estado categoría', `categories/${cat.id}`, `${cat.name}: ${!cat.active}`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `categories/${cat.id}`);
    }
  }

  async function handleResolveReport(rep: ModerationReport, status: ModerationReport['status']) {
    try {
      await updateDoc(doc(db, 'reports', rep.id), {
        status,
        updatedAt: serverTimestamp(),
      });
      await recordAuditLog(`Reporte ${status}`, `reports/${rep.id}`, rep.reason);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `reports/${rep.id}`);
    }
  }

  const pendingProviders = providers.filter((p) => p.approvalStatus === 'pending');
  const openReports = reports.filter((r) => r.status === 'open');

  return (
    <div className="space-y-6">
      <div className="border-b border-[#E5E7EB] pb-5">
        <p className="text-xs font-semibold uppercase tracking-[0.06em] text-[#D90479]">
          Gestión interna · FESTIVA
        </p>
        <h1 className="mt-1.5 font-display text-2xl sm:text-3xl font-bold text-[#0F0F12]">
          Administración
        </h1>
      </div>

      {/* Admin Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <div className="festiva-card rounded-2xl p-4">
          <p className="text-xs font-medium text-[#6B7280]">Usuarios registrados</p>
          <p className="mt-1.5 font-mono text-2xl font-bold text-[#0F0F12] tabular-nums">{usersList.length}</p>
        </div>
        <div className="festiva-card rounded-2xl p-4">
          <p className="text-xs font-medium text-[#6B7280]">Proveedores totales</p>
          <p className="mt-1.5 font-mono text-2xl font-bold text-[#0F0F12] tabular-nums">{providers.length}</p>
        </div>
        <div className="festiva-card rounded-2xl p-4">
          <p className="text-xs font-medium text-[#6B7280]">Por aprobar</p>
          <p className="mt-1.5 font-mono text-2xl font-bold text-amber-700 tabular-nums">{pendingProviders.length}</p>
        </div>
        <div className="festiva-card rounded-2xl p-4">
          <p className="text-xs font-medium text-[#6B7280]">Reportes abiertos</p>
          <p className="mt-1.5 font-mono text-2xl font-bold text-[#D90479] tabular-nums">{openReports.length}</p>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-1 overflow-x-auto rounded-2xl bg-[#EAECEF] p-1">
        {[
          { id: 'providers', label: `Proveedores (${providers.length})`, icon: CheckCircle2 },
          { id: 'reports', label: `Reportes (${openReports.length})`, icon: Flag },
          { id: 'categories', label: 'Categorías (17)', icon: FolderTree },
          { id: 'users', label: `Usuarios (${usersList.length})`, icon: Users },
          { id: 'logs', label: `Bitácora (${logs.length})`, icon: Activity },
        ].map((t) => {
          const Icon = t.icon;
          const active = adminTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setAdminTab(t.id as typeof adminTab)}
              className={`inline-flex min-h-[40px] items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                active ? 'bg-[#0F0F12] text-white' : 'text-[#6B7280] hover:text-[#0F0F12]'
              }`}
            >
              <Icon className={`h-3.5 w-3.5 ${active ? 'text-[#D90479]' : 'text-[#6B7280]'}`} />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* Providers Moderation */}
      {adminTab === 'providers' && (
        <div className="festiva-card rounded-2xl p-5 space-y-4">
          <h2 className="font-display text-lg font-bold text-[#0F0F12]">Gestión y aprobación de proveedores</h2>
          {providers.length === 0 ? (
            <p className="text-xs text-[#6B7280]">Todavía no hay negocios registrados.</p>
          ) : (
            <div className="divide-y divide-[#E5E7EB]">
              {providers.map((p) => (
                <div key={p.id} className="py-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div>
                    <p className="text-sm font-bold text-[#0F0F12]">{p.businessName}</p>
                    <p className="text-[#6B7280]">
                      {p.city}, {p.state} · Desde {formatMXN(p.priceFrom)} · Estado:{' '}
                      <strong className="text-[#0F0F12]">{p.approvalStatus}</strong>
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleProviderApproval(p, 'approved')}
                      className="inline-flex min-h-[36px] items-center gap-1 rounded-xl bg-emerald-700 px-3 py-1.5 font-semibold text-white"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Aprobar
                    </button>
                    <button
                      type="button"
                      onClick={() => handleProviderApproval(p, 'suspended')}
                      className="inline-flex min-h-[36px] items-center gap-1 rounded-xl border border-red-200 bg-red-50 px-3 py-1.5 font-semibold text-red-800"
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      Suspender
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggleFeatured(p)}
                      className={`inline-flex min-h-[36px] items-center gap-1 rounded-xl border px-3 py-1.5 font-semibold ${
                        p.isFeatured ? 'border-[#D90479]/40 bg-[#FDF2F8] text-[#D90479]' : 'border-[#E5E7EB] text-[#0F0F12]'
                      }`}
                    >
                      <Star className="h-3.5 w-3.5" />
                      {p.isFeatured ? 'Destacado' : 'Destacar'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Reports Moderation */}
      {adminTab === 'reports' && (
        <div className="festiva-card rounded-2xl p-5 space-y-4">
          <h2 className="font-display text-lg font-bold text-[#0F0F12]">Reportes y moderación de contenido</h2>
          {reports.length === 0 ? (
            <p className="text-xs text-[#6B7280]">No hay reportes registrados.</p>
          ) : (
            <div className="divide-y divide-[#E5E7EB]">
              {reports.map((r) => (
                <div key={r.id} className="py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div>
                    <p className="font-bold text-[#0F0F12]">
                      Objetivo: {r.targetType} ({r.targetId}) · Estado: {r.status}
                    </p>
                    <p className="text-[#6B7280]">{r.reason}</p>
                  </div>
                  {r.status === 'open' && (
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => handleResolveReport(r, 'resolved')}
                        className="rounded-xl bg-[#0F0F12] px-3 py-1.5 font-semibold text-white"
                      >
                        Marcar resuelto
                      </button>
                      <button
                        type="button"
                        onClick={() => handleResolveReport(r, 'dismissed')}
                        className="rounded-xl border border-[#E5E7EB] px-3 py-1.5 font-semibold text-[#0F0F12]"
                      >
                        Descartar
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Categories Management */}
      {adminTab === 'categories' && (
        <div className="festiva-card rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-display text-lg font-bold text-[#0F0F12]">Categorías del Marketplace</h2>
            <button
              type="button"
              onClick={handleSeedDefaultCategories}
              className="min-h-[40px] rounded-xl bg-[#0F0F12] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1F1F26]"
            >
              Actualizar las 17 categorías oficiales
            </button>
          </div>

          <form onSubmit={handleCreateCategory} className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <input
              type="text"
              required
              value={newCatName}
              onChange={(e) => setNewCatName(e.target.value)}
              placeholder="Nombre categoría"
              className="min-h-[42px] rounded-xl border border-[#E5E7EB] px-3 text-xs focus:border-[#D90479] focus:outline-none"
            />
            <input
              type="text"
              required
              value={newCatSlug}
              onChange={(e) => setNewCatSlug(e.target.value)}
              placeholder="slug-url (ej. mariachis)"
              className="min-h-[42px] rounded-xl border border-[#E5E7EB] px-3 text-xs focus:border-[#D90479] focus:outline-none"
            />
            <button type="submit" className="min-h-[42px] rounded-xl bg-[#D90479] px-4 text-xs font-semibold text-white hover:bg-[#B80366]">
              Agregar categoría
            </button>
          </form>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs">
            {(categories.length > 0 ? categories : DEFAULT_MARKETPLACE_CATEGORIES).map((c) => (
              <div key={c.slug} className="flex items-center justify-between rounded-xl border border-[#E5E7EB] bg-[#F5F5F7]/60 p-3">
                <span className="font-medium text-[#0F0F12]">
                  {c.order}. {c.name}
                </span>
                {categories.length > 0 && (
                  <button
                    type="button"
                    onClick={() => handleToggleCategory(c)}
                    className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold ${
                      c.active ? 'bg-emerald-100 text-emerald-800' : 'bg-[#E5E7EB] text-[#6B7280]'
                    }`}
                  >
                    {c.active ? 'Activa' : 'Oculta'}
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Users */}
      {adminTab === 'users' && (
        <div className="festiva-card rounded-2xl p-5 space-y-3">
          <h2 className="font-display text-lg font-bold text-[#0F0F12]">Usuarios registrados</h2>
          <div className="divide-y divide-[#E5E7EB] text-xs">
            {usersList.map((u) => (
              <div key={u.uid} className="py-2.5 flex items-center justify-between">
                <div>
                  <p className="font-bold text-[#0F0F12]">{u.displayName}</p>
                  <p className="text-[#6B7280]">{u.email} · {u.city || '—'}</p>
                </div>
                <span className="font-medium text-[#6B7280]">{u.accountType}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Admin Audit Logs */}
      {adminTab === 'logs' && (
        <div className="festiva-card rounded-2xl p-5 space-y-3">
          <h2 className="font-display text-lg font-bold text-[#0F0F12]">Bitácora de operaciones administrativas</h2>
          {logs.length === 0 ? (
            <p className="text-xs text-[#6B7280]">Aún no hay operaciones registradas.</p>
          ) : (
            <ul className="divide-y divide-[#E5E7EB] text-xs">
              {logs.map((l) => (
                <li key={l.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-bold text-[#0F0F12]">{l.action}</p>
                    <p className="text-[#6B7280]">{l.details} · {l.targetPath}</p>
                  </div>
                  <span className="text-[#6B7280]">{l.adminEmail}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
};
