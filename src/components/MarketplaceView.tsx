import React, { useEffect, useMemo, useState } from 'react';
import {
  Search,
  MapPin,
  Star,
  Store,
  Phone,
  Mail,
  Flag,
  ChevronLeft,
  Check,
  CheckCircle2,
  Calendar,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  collection,
  doc,
  onSnapshot,
  query,
  setDoc,
  where,
  serverTimestamp,
} from 'firebase/firestore';
import { useAuth } from '../context/AuthContext';
import {
  DEFAULT_MARKETPLACE_CATEGORIES,
  DEMO_PROVIDERS,
  formatDateEs,
  formatMXN,
  getCategoryName,
  type FestivaEvent,
  type MarketplaceCategory,
  type ProviderProfile,
  type ProviderReview,
} from '../types/festiva';
import { FestivaMonogram } from './FestivaLogo';

interface MarketplaceViewProps {
  providers: ProviderProfile[];
  categories: MarketplaceCategory[];
  events: FestivaEvent[];
  initialSearchTerm?: string;
  initialCategorySlug?: string;
  onOpenAuth: () => void;
  onQuoteCreated: () => void;
}

const SHORT_CATEGORY_LABELS: Record<string, string> = {
  'salones-jardines': 'Salones',
  'djs-musica': 'Música',
  'banquetes-catering': 'Banquetes',
  decoracion: 'Decoración',
  'pasteles-reposteria': 'Pasteles',
  'fotografia-video': 'Fotografía',
};

export const MarketplaceView: React.FC<MarketplaceViewProps> = ({
  providers,
  categories,
  events,
  initialSearchTerm = '',
  initialCategorySlug = 'all',
  onOpenAuth,
  onQuoteCreated,
}) => {
  const { user, profile } = useAuth();
  const [searchTerm, setSearchTerm] = useState(initialSearchTerm);
  const [selectedCategory, setSelectedCategory] = useState(initialCategorySlug);
  const [cityFilter, setCityFilter] = useState('all');
  const [showDemoExamples, setShowDemoExamples] = useState(true);

  const [activeProvider, setActiveProvider] = useState<ProviderProfile | null>(null);
  const [reviews, setReviews] = useState<ProviderReview[]>([]);

  // Quote state
  const [quoteEventId, setQuoteEventId] = useState(events[0]?.id || '');
  const [preferredDate, setPreferredDate] = useState('');
  const [quotePackage, setQuotePackage] = useState('');
  const [quoteNotes, setQuoteNotes] = useState('');
  const [sendingQuote, setSendingQuote] = useState(false);
  const [quoteFeedback, setQuoteFeedback] = useState<string | null>(null);

  // Review state
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState('');
  const [sendingReview, setSendingReview] = useState(false);

  // Report state
  const [showReportForm, setShowReportForm] = useState(false);
  const [reportReason, setReportReason] = useState('');
  const [reportFeedback, setReportFeedback] = useState<string | null>(null);

  useEffect(() => {
    setSearchTerm(initialSearchTerm);
  }, [initialSearchTerm]);

  useEffect(() => {
    setSelectedCategory(initialCategorySlug || 'all');
  }, [initialCategorySlug]);

  const activeCategories = useMemo(
    () =>
      (categories.length > 0 ? categories : DEFAULT_MARKETPLACE_CATEGORIES)
        .filter((c) => c.active)
        .sort((a, b) => a.order - b.order),
    [categories]
  );

  // Put Page 3 priority categories first in the horizontal pill filter bar
  const orderedFilterCategories = useMemo(() => {
    const priorityOrder = ['salones-jardines', 'djs-musica', 'banquetes-catering', 'decoracion', 'pasteles-reposteria', 'fotografia-video'];
    return [...activeCategories].sort((a, b) => {
      const idxA = priorityOrder.indexOf(a.slug);
      const idxB = priorityOrder.indexOf(b.slug);
      if (idxA !== -1 && idxB !== -1) return idxA - idxB;
      if (idxA !== -1) return -1;
      if (idxB !== -1) return 1;
      return a.order - b.order;
    });
  }, [activeCategories]);

  const realApproved = useMemo(
    () => providers.filter((p) => p.approvalStatus === 'approved' && !p.isDemo),
    [providers]
  );

  const combinedList = useMemo(() => {
    const dbDemos = providers.filter((p) => p.approvalStatus === 'approved' && p.isDemo);
    const demos = dbDemos.length > 0 ? dbDemos : DEMO_PROVIDERS;
    return showDemoExamples ? [...realApproved, ...demos] : realApproved;
  }, [providers, realApproved, showDemoExamples]);

  const filteredProviders = useMemo(() => {
    return combinedList.filter((p) => {
      if (selectedCategory !== 'all' && p.categoryId !== selectedCategory) return false;
      if (cityFilter !== 'all' && p.city.toLowerCase() !== cityFilter.toLowerCase()) return false;
      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase();
        const match =
          p.businessName.toLowerCase().includes(q) ||
          p.description.toLowerCase().includes(q) ||
          p.city.toLowerCase().includes(q) ||
          (p.addressArea || '').toLowerCase().includes(q) ||
          getCategoryName(p.categoryId, activeCategories).toLowerCase().includes(q);
        if (!match) return false;
      }
      return true;
    });
  }, [combinedList, selectedCategory, cityFilter, searchTerm, activeCategories]);

  useEffect(() => {
    if (events.length > 0 && !quoteEventId) {
      setQuoteEventId(events[0].id);
    }
  }, [events, quoteEventId]);

  useEffect(() => {
    if (!activeProvider || activeProvider.isDemo) {
      setReviews([]);
      return;
    }
    const unsub = onSnapshot(
      query(
        collection(db, 'providers', activeProvider.id, 'reviews'),
        where('moderationStatus', '==', 'visible')
      ),
      (snap) => {
        setReviews(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ProviderReview, 'id'>) })));
      },
      () => setReviews([])
    );
    return () => unsub();
  }, [activeProvider?.id, activeProvider?.isDemo]);

  const openProviderDetail = (prov: ProviderProfile) => {
    setActiveProvider(prov);
    setQuoteFeedback(null);
    setReportFeedback(null);
    setShowReportForm(false);
    setQuotePackage(prov.packages?.[0]?.name || '');
    const selectedEv = events.find((e) => e.id === quoteEventId) || events[0];
    setPreferredDate(selectedEv?.date || '');
  };

  async function handleRequestQuote(e: React.FormEvent) {
    e.preventDefault();
    if (!user) {
      onOpenAuth();
      return;
    }
    if (!activeProvider) return;
    if (activeProvider.isDemo) {
      setQuoteFeedback('Este perfil es un ejemplo ilustrativo. Cuando haya negocios reales en esta categoría podrás mandarles tu solicitud.');
      return;
    }
    const ev = events.find((item) => item.id === quoteEventId);
    if (!ev) {
      setQuoteFeedback('Primero crea tu fiesta en "Mis fiestas" para saber qué fecha y lugar cotizar.');
      return;
    }
    setSendingQuote(true);
    setQuoteFeedback(null);
    const quoteId = `qt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    try {
      await setDoc(doc(db, 'quotes', quoteId), {
        eventId: ev.id,
        eventName: ev.name.slice(0, 140),
        eventDate: (preferredDate || ev.date).slice(0, 30),
        eventLocation: ev.location.slice(0, 180),
        estimatedGuests: ev.estimatedGuests,
        clientId: user.uid,
        clientName: (profile?.displayName || user.displayName || 'Cliente').slice(0, 100),
        providerId: activeProvider.id,
        providerOwnerId: activeProvider.ownerId,
        providerName: activeProvider.businessName.slice(0, 120),
        serviceCategory: getCategoryName(activeProvider.categoryId, activeCategories).slice(0, 60),
        requestedPackage: quotePackage.slice(0, 120),
        requestNotes: (quoteNotes.trim() || `Cotización para ${ev.name} el ${formatDateEs(preferredDate || ev.date)}`).slice(0, 1000),
        status: 'requested',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setQuoteNotes('');
      setQuoteFeedback('¡Listo! Ya enviamos tu solicitud de cotización.');
      onQuoteCreated();
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `quotes/${quoteId}`);
    } finally {
      setSendingQuote(false);
    }
  }

  async function handleSubmitReview(e: React.FormEvent) {
    e.preventDefault();
    if (!user || !activeProvider || activeProvider.isDemo || !reviewComment.trim()) return;
    setSendingReview(true);
    const reviewId = `rev_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    try {
      await setDoc(doc(db, 'providers', activeProvider.id, 'reviews', reviewId), {
        providerId: activeProvider.id,
        authorId: user.uid,
        authorName: (profile?.displayName || user.displayName || 'Usuario').slice(0, 100),
        rating: Math.max(1, Math.min(5, Math.round(reviewRating))),
        comment: reviewComment.trim().slice(0, 600),
        moderationStatus: 'visible',
        createdAt: serverTimestamp(),
      });
      setReviewComment('');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `providers/${activeProvider.id}/reviews/${reviewId}`);
    } finally {
      setSendingReview(false);
    }
  }

  async function handleSubmitReport(e: React.FormEvent) {
    e.preventDefault();
    if (!user || !activeProvider || !reportReason.trim()) return;
    const reportId = `rep_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    try {
      await setDoc(doc(db, 'reports', reportId), {
        reporterId: user.uid,
        targetType: 'provider',
        targetId: activeProvider.id,
        reason: reportReason.trim().slice(0, 500),
        status: 'open',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setReportReason('');
      setShowReportForm(false);
      setReportFeedback('Gracias, ya recibimos tu reporte y lo vamos a revisar.');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `reports/${reportId}`);
    }
  }

  // PAGE 4: Full Provider Detail View (Clean Page 4 Architecture)
  if (activeProvider) {
    return (
      <div className="mx-auto max-w-3xl pb-24">
        {/* Top Dark Header with Back Button + Centered Magenta F Emblem matching Page 4 */}
        <div className="relative overflow-hidden rounded-3xl bg-[#0F0F12] h-52 sm:h-64 flex items-center justify-center shadow-lg">
          {activeProvider.coverImage && (
            <img
              src={activeProvider.coverImage}
              alt={activeProvider.businessName}
              referrerPolicy="no-referrer"
              className="absolute inset-0 h-full w-full object-cover opacity-30"
            />
          )}
          <button
            type="button"
            onClick={() => setActiveProvider(null)}
            className="absolute left-4 top-4 z-10 inline-flex h-10 w-10 items-center justify-center rounded-full bg-white text-[#0F0F12] shadow-md hover:bg-[#F5F5F7] transition-colors"
            aria-label="Volver a Explorar"
          >
            <ChevronLeft className="h-5 w-5" />
          </button>
          <span className="relative z-10 font-display text-6xl font-extrabold text-[#D90479] select-none">
            F
          </span>
        </div>

        {/* Provider Title & Zone */}
        <div className="mt-6 space-y-5">
          <div>
            <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-[#0F0F12]">
              {activeProvider.businessName}
            </h1>
            <p className="mt-1 text-sm text-[#6B7280]">
              {getCategoryName(activeProvider.categoryId, activeCategories)} ·{' '}
              {activeProvider.addressArea ? `${activeProvider.addressArea}, ` : ''}
              {activeProvider.city}, {activeProvider.state}
              {activeProvider.isDemo ? ' · Ejemplo ilustrativo' : ''}
            </p>
            {!activeProvider.isDemo && (
              <p className="mt-1.5 inline-flex items-center gap-1 text-xs font-medium text-[#6B7280] tabular-nums">
                <Star className="h-3.5 w-3.5 text-amber-500" />
                {reviews.length > 0
                  ? `${(reviews.reduce((s, r) => s + r.rating, 0) / reviews.length).toFixed(1)} (${reviews.length} reseñas)`
                  : 'Sin reseñas aún'}
              </p>
            )}
          </div>

          <p className="text-sm leading-relaxed text-[#4B5563]">{activeProvider.description}</p>

          {/* Servicios incluidos Card with Magenta Checkmarks matching Page 4 */}
          <div className="festiva-card rounded-3xl p-5 sm:p-6">
            <h2 className="font-display text-base font-bold text-[#0F0F12]">Servicios incluidos</h2>
            {activeProvider.services && activeProvider.services.length > 0 ? (
              <ul className="mt-3.5 space-y-2.5 text-sm text-[#0F0F12]">
                {activeProvider.services.map((srv, idx) => (
                  <li key={idx} className="flex items-center gap-3">
                    <Check className="h-4 w-4 text-[#D90479] shrink-0 stroke-[2.5]" />
                    <span>{srv}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-2 text-xs text-[#6B7280]">Consulta los detalles del servicio al pedir tu cotización.</p>
            )}
          </div>

          {/* Elige tu fecha Row matching Page 4 */}
          <div className="festiva-card rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Calendar className="h-5 w-5 text-[#0F0F12] shrink-0" />
              <span className="text-sm font-bold text-[#0F0F12]">Elige tu fecha</span>
            </div>
            <input
              type="date"
              value={preferredDate}
              onChange={(e) => setPreferredDate(e.target.value)}
              className="min-h-[42px] rounded-xl border border-[#E5E7EB] bg-[#F5F5F7] px-3 text-sm text-[#0F0F12] focus:border-[#D90479] focus:outline-none"
            />
          </div>

          {activeProvider.blockedDates && activeProvider.blockedDates.length > 0 && (
            <p className="text-xs text-amber-800 px-1">
              Fechas ocupadas: {activeProvider.blockedDates.slice(0, 5).map(formatDateEs).join(', ')}
            </p>
          )}

          {/* Packages */}
          {activeProvider.packages && activeProvider.packages.length > 0 && (
            <div className="festiva-card rounded-3xl p-5 sm:p-6 space-y-3">
              <h2 className="font-display text-base font-bold text-[#0F0F12]">Paquetes y precios</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {activeProvider.packages.map((pkg, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setQuotePackage(pkg.name)}
                    className={`rounded-2xl border p-4 text-left transition-all ${
                      quotePackage === pkg.name
                        ? 'border-2 border-[#D90479] bg-[#FDF2F8]/40'
                        : 'border-[#E5E7EB] bg-[#F5F5F7]/70 hover:border-[#D1D5DB]'
                    }`}
                  >
                    <div className="flex items-baseline justify-between gap-2">
                      <p className="text-sm font-bold text-[#0F0F12]">{pkg.name}</p>
                      <span className="font-mono text-sm font-bold text-[#D90479] tabular-nums">
                        {formatMXN(pkg.price)}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-[#6B7280]">{pkg.description}</p>
                    {pkg.includes && <p className="mt-1.5 text-[11px] text-[#6B7280]">Incluye: {pkg.includes}</p>}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Direct Contact & Quote Details Form */}
          <form id="quote-form" onSubmit={handleRequestQuote} className="festiva-card rounded-3xl p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-base font-bold text-[#0F0F12]">Detalles para tu cotización</h2>
              <div className="flex flex-wrap items-center gap-3 text-xs text-[#6B7280]">
                {activeProvider.contactPhone && (
                  <span className="inline-flex items-center gap-1">
                    <Phone className="h-3.5 w-3.5" />
                    {activeProvider.contactPhone}
                  </span>
                )}
                {activeProvider.contactEmail && (
                  <span className="inline-flex items-center gap-1">
                    <Mail className="h-3.5 w-3.5" />
                    {activeProvider.contactEmail}
                  </span>
                )}
              </div>
            </div>

            {activeProvider.isDemo ? (
              <p className="text-xs text-[#6B7280] leading-relaxed">
                Este perfil es un <strong className="text-[#0F0F12]">ejemplo ilustrativo</strong>. Cuando un negocio real se publique aquí podrás enviarle tu fecha, paquete y notas directamente.
              </p>
            ) : !user ? (
              <div className="space-y-3">
                <p className="text-xs text-[#6B7280]">
                  Inicia sesión o crea tu cuenta gratis para solicitar tu cotización a {activeProvider.businessName}.
                </p>
                <button
                  type="button"
                  onClick={onOpenAuth}
                  className="min-h-[44px] rounded-2xl bg-[#D90479] px-5 py-2 text-xs font-bold text-white hover:bg-[#B80366]"
                >
                  Entrar para solicitar cotización
                </button>
              </div>
            ) : events.length === 0 ? (
              <p className="text-xs text-[#6B7280]">
                Primero crea tu fiesta en "Mis fiestas" para saber qué fecha y lugar cotizar.
              </p>
            ) : (
              <div className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-[#0F0F12] mb-1">Tu fiesta</label>
                    <select
                      value={quoteEventId}
                      onChange={(e) => {
                        setQuoteEventId(e.target.value);
                        const ev = events.find((item) => item.id === e.target.value);
                        if (ev?.date) setPreferredDate(ev.date);
                      }}
                      className="w-full min-h-[44px] rounded-xl border border-[#E5E7EB] bg-white px-3 text-sm text-[#0F0F12] focus:border-[#D90479] focus:outline-none"
                    >
                      {events.map((ev) => (
                        <option key={ev.id} value={ev.id}>
                          {ev.name} ({formatDateEs(ev.date)})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-[#0F0F12] mb-1">Paquete de interés</label>
                    <input
                      type="text"
                      maxLength={120}
                      value={quotePackage}
                      onChange={(e) => setQuotePackage(e.target.value)}
                      placeholder="Opcional o personalizado"
                      className="w-full min-h-[44px] rounded-xl border border-[#E5E7EB] bg-white px-3 text-sm text-[#0F0F12] focus:border-[#D90479] focus:outline-none"
                    />
                  </div>
                </div>
                <textarea
                  rows={2}
                  maxLength={1000}
                  value={quoteNotes}
                  onChange={(e) => setQuoteNotes(e.target.value)}
                  placeholder="Cuéntale horarios, cuántos invitados son y qué necesitas..."
                  className="w-full rounded-xl border border-[#E5E7EB] bg-white p-3 text-sm text-[#0F0F12] focus:border-[#D90479] focus:outline-none"
                />
              </div>
            )}

            {quoteFeedback && (
              <div className="flex items-center gap-2 rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-xs text-emerald-900">
                <CheckCircle2 className="h-4 w-4 text-emerald-700 shrink-0" />
                <span>{quoteFeedback}</span>
              </div>
            )}
          </form>

          {/* Reviews & Moderation */}
          {!activeProvider.isDemo && (
            <div className="festiva-card rounded-3xl p-5 sm:p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-base font-bold text-[#0F0F12]">
                  Reseñas de clientes ({reviews.length})
                </h3>
                {user && (
                  <button
                    type="button"
                    onClick={() => setShowReportForm((v) => !v)}
                    className="inline-flex items-center gap-1 text-xs text-[#6B7280] hover:text-red-700"
                  >
                    <Flag className="h-3.5 w-3.5" />
                    Reportar perfil
                  </button>
                )}
              </div>

              {reportFeedback && (
                <p className="rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-xs text-emerald-900">
                  {reportFeedback}
                </p>
              )}

              {showReportForm && (
                <form onSubmit={handleSubmitReport} className="rounded-2xl border border-red-200 bg-red-50/50 p-4 space-y-2.5">
                  <label className="block text-xs font-bold text-red-900">Motivo del reporte</label>
                  <textarea
                    rows={2}
                    required
                    minLength={4}
                    maxLength={500}
                    value={reportReason}
                    onChange={(e) => setReportReason(e.target.value)}
                    className="w-full rounded-xl border border-red-200 bg-white p-2.5 text-xs"
                  />
                  <button
                    type="submit"
                    className="rounded-xl bg-red-700 px-4 py-2 text-xs font-semibold text-white"
                  >
                    Enviar reporte
                  </button>
                </form>
              )}

              {reviews.length === 0 ? (
                <p className="text-xs text-[#6B7280]">Todavía no hay opiniones sobre este negocio.</p>
              ) : (
                <ul className="divide-y divide-[#E5E7EB]">
                  {reviews.map((r) => (
                    <li key={r.id} className="py-3 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-[#0F0F12]">{r.authorName}</span>
                        <span className="font-mono font-semibold text-amber-700">{r.rating} / 5</span>
                      </div>
                      <p className="mt-1 text-[#6B7280]">{r.comment}</p>
                    </li>
                  ))}
                </ul>
              )}

              {user && (
                <form onSubmit={handleSubmitReview} className="rounded-2xl border border-[#E5E7EB] bg-[#F5F5F7]/60 p-4 space-y-2.5">
                  <p className="text-xs font-bold text-[#0F0F12]">Cuéntanos tu experiencia</p>
                  <div className="flex items-center gap-2">
                    <label className="text-xs text-[#6B7280]">Calificación:</label>
                    <select
                      value={reviewRating}
                      onChange={(e) => setReviewRating(Number(e.target.value))}
                      className="rounded-xl border border-[#E5E7EB] bg-white px-2.5 py-1.5 text-xs"
                    >
                      <option value={5}>5 — Excelente</option>
                      <option value={4}>4 — Muy bueno</option>
                      <option value={3}>3 — Bueno</option>
                      <option value={2}>2 — Regular</option>
                      <option value={1}>1 — Deficiente</option>
                    </select>
                  </div>
                  <textarea
                    rows={2}
                    required
                    minLength={3}
                    maxLength={600}
                    value={reviewComment}
                    onChange={(e) => setReviewComment(e.target.value)}
                    placeholder="Comparte tu experiencia con este proveedor..."
                    className="w-full rounded-xl border border-[#E5E7EB] bg-white p-2.5 text-xs focus:border-[#D90479] focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={sendingReview}
                    className="min-h-[40px] rounded-xl bg-[#0F0F12] px-4 py-2 text-xs font-bold text-white hover:bg-[#27272F]"
                  >
                    {sendingReview ? 'Publicando...' : 'Publicar reseña'}
                  </button>
                </form>
              )}
            </div>
          )}
        </div>

        {/* Sticky Bottom Price + Solicitar cotización CTA Bar matching Page 4 */}
        <div className="no-print sticky bottom-16 lg:bottom-4 z-30 mt-6 rounded-3xl border border-[#E5E7EB] bg-white px-5 py-4 shadow-xl flex items-center justify-between gap-4">
          <div>
            <p className="text-[11px] font-medium text-[#6B7280]">Desde</p>
            <p className="font-mono text-xl sm:text-2xl font-extrabold text-[#0F0F12] tabular-nums">
              {formatMXN(activeProvider.priceFrom)}
            </p>
          </div>
          <button
            type="button"
            disabled={sendingQuote}
            onClick={(e) => {
              if (!user) {
                onOpenAuth();
                return;
              }
              handleRequestQuote(e as unknown as React.FormEvent);
            }}
            className="min-h-[48px] rounded-2xl bg-[#D90479] px-6 py-3 text-sm font-bold text-white hover:bg-[#B80366] transition-colors disabled:opacity-60 whitespace-nowrap"
          >
            {sendingQuote ? 'Enviando...' : 'Solicitar cotización'}
          </button>
        </div>
      </div>
    );
  }

  // PAGE 3: Explorar List View
  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl font-extrabold text-[#0F0F12]">Explorar</h1>
          <p className="mt-1 text-xs sm:text-sm text-[#6B7280]">
            Acámbaro, Guanajuato y México · {realApproved.length} negocios reales verificados
          </p>
        </div>

        <label className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-[#E5E7EB] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#0F0F12] cursor-pointer shadow-xs self-start sm:self-auto">
          <input
            type="checkbox"
            checked={showDemoExamples}
            onChange={(e) => setShowDemoExamples(e.target.checked)}
            className="h-4 w-4 accent-[#D90479]"
          />
          <span>Ver ejemplos de muestra</span>
        </label>
      </div>

      {/* Search & City Filter */}
      <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
        <div className="sm:col-span-8 relative">
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 h-4 w-4 text-[#9CA3AF]" />
          <input
            type="search"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Busca por servicio o zona"
            className="w-full min-h-[48px] rounded-2xl border border-[#E5E7EB] bg-white pl-11 pr-4 text-sm text-[#0F0F12] placeholder:text-[#9CA3AF] shadow-xs focus:border-[#D90479] focus:outline-none"
          />
        </div>
        <div className="sm:col-span-4">
          <select
            value={cityFilter}
            onChange={(e) => setCityFilter(e.target.value)}
            className="w-full min-h-[48px] rounded-2xl border border-[#E5E7EB] bg-white px-3.5 text-sm text-[#0F0F12] shadow-xs focus:border-[#D90479] focus:outline-none"
          >
            <option value="all">Todas las zonas</option>
            <option value="Acámbaro">Acámbaro, Gto.</option>
            <option value="Celaya">Celaya, Gto.</option>
            <option value="León">León, Gto.</option>
            <option value="Guanajuato">Guanajuato, Gto.</option>
            <option value="Irapuato">Irapuato, Gto.</option>
            <option value="Salamanca">Salamanca, Gto.</option>
          </select>
        </div>
      </div>

      {/* Category Chips matching Page 3 (Todos in #0F0F12, white chips for rest) */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        <button
          type="button"
          onClick={() => setSelectedCategory('all')}
          className={`min-h-[40px] rounded-full px-5 py-1.5 text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
            selectedCategory === 'all'
              ? 'bg-[#0F0F12] text-white'
              : 'border border-[#E5E7EB] bg-white text-[#0F0F12] hover:bg-[#EAECEF]'
          }`}
        >
          Todos
        </button>
        {orderedFilterCategories.map((cat) => {
          const shortLabel = SHORT_CATEGORY_LABELS[cat.slug] || cat.name;
          const active = selectedCategory === cat.slug;
          return (
            <button
              key={cat.slug}
              type="button"
              onClick={() => setSelectedCategory(cat.slug)}
              className={`min-h-[40px] rounded-full px-5 py-1.5 text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
                active
                  ? 'bg-[#0F0F12] text-white'
                  : 'border border-[#E5E7EB] bg-white text-[#0F0F12] hover:bg-[#EAECEF]'
              }`}
            >
              {shortLabel}
            </button>
          );
        })}
      </div>

      {/* Provider List / Responsive Grid matching Page 3 Cards */}
      {filteredProviders.length === 0 ? (
        <div className="festiva-card rounded-3xl p-10 text-center">
          <div className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-[#FDF2F8] text-[#D90479]">
            <Store className="h-6 w-6" />
          </div>
          <h3 className="mt-3 text-base font-bold text-[#0F0F12]">No encontramos proveedores aquí</h3>
          <p className="mt-1 text-xs text-[#6B7280]">
            Prueba otra categoría, cambia de zona o suma tu negocio en "Soy proveedor".
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredProviders.map((prov) => (
            <article
              key={prov.id}
              onClick={() => openProviderDetail(prov)}
              className="festiva-card-hover cursor-pointer rounded-3xl p-4 sm:p-5 flex items-center justify-between gap-4"
            >
              <div className="flex items-center gap-4 min-w-0">
                <FestivaMonogram size="md" shape="square" />
                <div className="min-w-0">
                  <h3 className="text-sm sm:text-base font-extrabold text-[#0F0F12] truncate">
                    {prov.businessName}
                  </h3>
                  <p className="mt-0.5 text-xs text-[#6B7280] truncate">
                    {getCategoryName(prov.categoryId, activeCategories)} · {prov.city}
                    {prov.isDemo ? ' · Ejemplo' : ''}
                  </p>
                  <p className="mt-1 font-mono text-xs sm:text-sm font-bold text-[#0F0F12] tabular-nums">
                    Desde {formatMXN(prov.priceFrom)}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  openProviderDetail(prov);
                }}
                className="min-h-[40px] rounded-xl border-[1.5px] border-[#0F0F12] bg-white px-5 py-1.5 text-xs sm:text-sm font-bold text-[#0F0F12] hover:bg-[#0F0F12] hover:text-white transition-colors shrink-0"
              >
                Ver
              </button>
            </article>
          ))}
        </div>
      )}
    </div>
  );
};
