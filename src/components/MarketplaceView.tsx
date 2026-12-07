import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Search,
  Star,
  Store,
  Phone,
  Mail,
  Flag,
  ChevronLeft,
  ChevronRight,
  Check,
  CheckCircle2,
  Calendar,
  MapPin,
  Package,
  X,
  SlidersHorizontal,
  BadgeCheck,
  MessageCircle,
  FileText,
  ShieldCheck,
  RotateCcw,
  Briefcase,
  FileCheck2,
  Plus,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { generateContractFromQuote } from '../lib/contractService';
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
  AVAILABILITY_LABELS,
  fetchPublishedListingsPage,
  filterAndSortListings,
  formatListingPrice,
  PRICING_TYPE_LABELS,
  subscribePublishedListings,
  type MarketplaceSearchFilters,
  type MarketplaceSortOption,
} from '../lib/marketplaceService';
import {
  DEMO_PROVIDERS,
  EVENT_CATEGORIES,
  formatDateEs,
  formatMXN,
  getCategoryName,
  mergeMarketplaceCategories,
  type FestivaEvent,
  type MarketplaceCategory,
  type ProviderListing,
  type ProviderPhoto,
  type ProviderProfile,
  type ProviderReview,
} from '../types/festiva';
import { FestivaMonogram } from './FestivaLogo';
import { AppleDrawing, AppleMiniPair } from './AppleIllustrations';
import {
  FestivaButton,
  FestivaCard,
  FestivaStatusBadge,
  festivaInputClass,
  festivaSelectClass,
  festivaTextareaClass,
} from './FestivaUI';
import { EmptyState, ErrorBanner, LoadingSkeleton } from './UIStates';

interface MarketplaceViewProps {
  providers: ProviderProfile[];
  categories: MarketplaceCategory[];
  events: FestivaEvent[];
  initialSearchTerm?: string;
  initialCategorySlug?: string;
  onOpenAuth: () => void;
  onQuoteCreated: () => void;
  onOpenContracts?: (contractId?: string) => void;
  onEventCreated?: (eventId: string) => void;
}

const SHORT_CATEGORY_LABELS: Record<string, string> = {
  'salones-jardines': 'Salones',
  'djs-musica': 'Música',
  'banquetes-catering': 'Banquetes',
  decoracion: 'Decoración',
  'pasteles-reposteria': 'Pasteles',
  'fotografia-video': 'Fotografía',
};

const PAGE_STEP = 12;

export const MarketplaceView: React.FC<MarketplaceViewProps> = ({
  providers,
  categories,
  events,
  initialSearchTerm = '',
  initialCategorySlug = 'all',
  onOpenAuth,
  onQuoteCreated,
  onOpenContracts,
  onEventCreated,
}) => {
  const { user, profile } = useAuth();

  // Search & Filter states
  const [searchTerm, setSearchTerm] = useState(initialSearchTerm);
  const [selectedCategory, setSelectedCategory] = useState(initialCategorySlug);
  const [cityFilter, setCityFilter] = useState('all');
  const [eventTypeFilter, setEventTypeFilter] = useState('all');
  const [availabilityFilter, setAvailabilityFilter] = useState('all');
  const [pricingTypeFilter, setPricingTypeFilter] = useState('all');
  const [minPriceFilter, setMinPriceFilter] = useState('');
  const [maxPriceFilter, setMaxPriceFilter] = useState('');
  const [sortBy, setSortBy] = useState<MarketplaceSortOption>('relevance');

  const [showFiltersPanel, setShowFiltersPanel] = useState(false);
  const [showAllCategories, setShowAllCategories] = useState(false);
  const [visibleCount, setVisibleCount] = useState(PAGE_STEP);


  // Dynamic Firestore Catalog state
  const [publishedListings, setPublishedListings] = useState<ProviderListing[]>([]);
  const [listingsLoading, setListingsLoading] = useState(true);
  const [listingsError, setListingsError] = useState<string | null>(null);
  const [retryNonce, setRetryNonce] = useState(0);

  // Active detail views
  const [activeListing, setActiveListing] = useState<ProviderListing | null>(null);
  const [activeImageIdx, setActiveImageIdx] = useState(0);
  const [lightboxOpen, setLightboxOpen] = useState(false);

  const [activeProvider, setActiveProvider] = useState<ProviderProfile | null>(null);
  const [reviews, setReviews] = useState<ProviderReview[]>([]);
  const [legacyPhotos, setLegacyPhotos] = useState<ProviderPhoto[]>([]);

  // Quote & Fast Hiring state (shared cleanly between listing detail and provider detail)
  const [quoteEventId, setQuoteEventId] = useState(events[0]?.id || '');
  const [preferredDate, setPreferredDate] = useState('');
  const [quotePackage, setQuotePackage] = useState('');
  const [quoteNotes, setQuoteNotes] = useState('');
  const [sendingQuote, setSendingQuote] = useState(false);
  const [quoteFeedback, setQuoteFeedback] = useState<string | null>(null);
  const [hiredContractInfo, setHiredContractInfo] = useState<{
    contractId?: string;
    folio?: string;
  } | null>(null);
  const quoteFormSectionRef = useRef<HTMLFormElement | null>(null);

  // Quick inline event creation (for organizers who don't have an event yet)
  const [quickEvName, setQuickEvName] = useState('');
  const [quickEvCategory, setQuickEvCategory] = useState<string>(EVENT_CATEGORIES[0]);
  const [quickEvDate, setQuickEvDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 30);
    return d.toISOString().slice(0, 10);
  });
  const [quickEvLocation, setQuickEvLocation] = useState('Acámbaro, Guanajuato');
  const [quickEvGuests, setQuickEvGuests] = useState(80);
  const [creatingQuickEv, setCreatingQuickEv] = useState(false);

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

  useEffect(() => {
    if (events.length > 0 && !quoteEventId) {
      setQuoteEventId(events[0].id);
    }
  }, [events, quoteEventId]);

  // Reset pagination whenever filters change
  useEffect(() => {
    setVisibleCount(PAGE_STEP);
  }, [
    searchTerm,
    selectedCategory,
    cityFilter,
    eventTypeFilter,
    availabilityFilter,
    pricingTypeFilter,
    minPriceFilter,
    maxPriceFilter,
    sortBy,
  ]);

  // Subscribe in real-time to published listings + verify paginated query
  useEffect(() => {
    let active = true;
    setListingsLoading(true);
    setListingsError(null);

    fetchPublishedListingsPage({ pageSize: 24 })
      .then((res) => {
        if (!active) return;
        setPublishedListings((prev) => (prev.length === 0 ? res.items : prev));
      })
      .catch(() => {
        // Real-time subscription below handles surface error reporting cleanly
      });

    const unsub = subscribePublishedListings(
      (list) => {
        if (!active) return;
        setPublishedListings(list);
        setListingsLoading(false);
        setListingsError(null);
      },
      (msg) => {
        if (!active) return;
        setListingsError(msg);
        setListingsLoading(false);
      }
    );

    return () => {
      active = false;
      unsub();
    };
  }, [retryNonce]);

  const activeCategories = useMemo(
    () =>
      mergeMarketplaceCategories(categories)
        .filter((c) => c.active)
        .sort((a, b) => a.order - b.order),
    [categories]
  );

  const orderedFilterCategories = useMemo(() => {
    const priorityOrder = [
      'salones-jardines',
      'djs-musica',
      'banquetes-catering',
      'decoracion',
      'pasteles-reposteria',
      'fotografia-video',
    ];
    return [...activeCategories].sort((a, b) => {
      const idxA = priorityOrder.indexOf(a.slug);
      const idxB = priorityOrder.indexOf(b.slug);
      if (idxA !== -1 && idxB !== -1) return idxA - idxB;
      if (idxA !== -1) return -1;
      if (idxB !== -1) return 1;
      return a.order - b.order;
    });
  }, [activeCategories]);

  // Real approved providers map
  const realApproved = useMemo(
    () => providers.filter((p) => p.approvalStatus === 'approved' && !p.isDemo),
    [providers]
  );

  const realApprovedMap = useMemo(() => {
    const map = new Map<string, ProviderProfile>();
    for (const p of realApproved) {
      map.set(p.id, p);
    }
    return map;
  }, [realApproved]);

  const approvedProviderIds = useMemo(
    () => new Set(realApproved.map((p) => p.id)),
    [realApproved]
  );

  // Sync currently viewed listing if updated or paused/deleted in real time
  useEffect(() => {
    if (!activeListing) return;
    const fresh = publishedListings.find((item) => item.id === activeListing.id);
    if (!fresh || fresh.status !== 'published' || !fresh.providerApproved) {
      setActiveListing(null);
      setLightboxOpen(false);
    } else if (fresh !== activeListing) {
      setActiveListing(fresh);
    }
  }, [publishedListings, activeListing]);

  // All valid publicly visible listings
  const validPublishedListings = useMemo(() => {
    return publishedListings.filter(
      (item) =>
        item.status === 'published' &&
        item.providerApproved === true &&
        (approvedProviderIds.size === 0 || approvedProviderIds.has(item.providerId))
    );
  }, [publishedListings, approvedProviderIds]);

  // Category counts for real listings
  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const item of validPublishedListings) {
      counts[item.category] = (counts[item.category] || 0) + 1;
    }
    return counts;
  }, [validPublishedListings]);

  // Municipality options dynamically built from real listings + Guanajuato defaults
  const municipalityOptions = useMemo(() => {
    const defaults = ['Acámbaro', 'Celaya', 'León', 'Guanajuato', 'Irapuato', 'Salamanca', 'Salvatierra'];
    const map = new Map<string, string>();
    for (const d of defaults) {
      map.set(d.toLowerCase(), d);
    }
    for (const item of validPublishedListings) {
      const candidates = [item.location, ...(item.serviceAreas || [])];
      for (const area of candidates) {
        const clean = (area || '').trim();
        if (clean.length >= 2 && !map.has(clean.toLowerCase())) {
          map.set(clean.toLowerCase(), clean);
        }
      }
    }
    return Array.from(map.values());
  }, [validPublishedListings]);

  const searchFilters: MarketplaceSearchFilters = useMemo(
    () => ({
      query: searchTerm,
      category: selectedCategory,
      municipality: cityFilter,
      minPrice: minPriceFilter,
      maxPrice: maxPriceFilter,
      eventType: eventTypeFilter,
      availability: availabilityFilter,
      pricingType: pricingTypeFilter,
      sortBy,
    }),
    [
      searchTerm,
      selectedCategory,
      cityFilter,
      minPriceFilter,
      maxPriceFilter,
      eventTypeFilter,
      availabilityFilter,
      pricingTypeFilter,
      sortBy,
    ]
  );

  const filteredListings = useMemo(
    () => filterAndSortListings(validPublishedListings, searchFilters, approvedProviderIds, activeCategories),
    [validPublishedListings, searchFilters, approvedProviderIds, activeCategories]
  );

  const paginatedListings = useMemo(
    () => filteredListings.slice(0, visibleCount),
    [filteredListings, visibleCount]
  );

  const activeFiltersCount = useMemo(() => {
    let count = 0;
    if (cityFilter !== 'all') count++;
    if (eventTypeFilter !== 'all') count++;
    if (availabilityFilter !== 'all') count++;
    if (pricingTypeFilter !== 'all') count++;
    if (minPriceFilter.trim()) count++;
    if (maxPriceFilter.trim()) count++;
    if (sortBy !== 'relevance') count++;
    return count;
  }, [
    cityFilter,
    eventTypeFilter,
    availabilityFilter,
    pricingTypeFilter,
    minPriceFilter,
    maxPriceFilter,
    sortBy,
  ]);


  // Load reviews & legacy photos when viewing a business profile
  useEffect(() => {
    if (!activeProvider || activeProvider.isDemo) {
      setReviews([]);
      setLegacyPhotos([]);
      return;
    }
    const unsubReviews = onSnapshot(
      query(
        collection(db, 'providers', activeProvider.id, 'reviews'),
        where('moderationStatus', '==', 'visible')
      ),
      (snap) => {
        setReviews(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ProviderReview, 'id'>) })));
      },
      () => setReviews([])
    );

    const unsubPhotos = onSnapshot(
      query(
        collection(db, 'providers', activeProvider.id, 'photos'),
        where('moderationStatus', '==', 'visible')
      ),
      (snap) => {
        setLegacyPhotos(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ProviderPhoto, 'id'>) })));
      },
      () => setLegacyPhotos([])
    );

    return () => {
      unsubReviews();
      unsubPhotos();
    };
  }, [activeProvider?.id, activeProvider?.isDemo]);

  function clearAllFilters() {
    setSearchTerm('');
    setSelectedCategory('all');
    setCityFilter('all');
    setEventTypeFilter('all');
    setAvailabilityFilter('all');
    setPricingTypeFilter('all');
    setMinPriceFilter('');
    setMaxPriceFilter('');
    setSortBy('relevance');
  }

  function openListingDetail(item: ProviderListing) {
    setActiveProvider(null);
    setActiveListing(item);
    setActiveImageIdx(0);
    setLightboxOpen(false);
    setQuoteFeedback(null);
    setHiredContractInfo(null);
    setQuotePackage(item.title);
    const selectedEv = events.find((e) => e.id === quoteEventId) || events[0];
    setPreferredDate(selectedEv?.date || '');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function openProviderDetail(prov: ProviderProfile, prefillPackage?: string) {
    setActiveListing(null);
    setLightboxOpen(false);
    setActiveProvider(prov);
    setQuoteFeedback(null);
    setHiredContractInfo(null);
    setReportFeedback(null);
    setShowReportForm(false);
    setQuotePackage(prefillPackage || prov.packages?.[0]?.name || '');
    const selectedEv = events.find((e) => e.id === quoteEventId) || events[0];
    setPreferredDate(selectedEv?.date || '');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function handleQuickCreateEvent() {
    if (!user || !quickEvDate) return;
    if (quickEvName.trim().length < 2) {
      setQuoteFeedback('Escribe al menos 2 caracteres para el nombre de tu fiesta.');
      return;
    }
    setCreatingQuickEv(true);
    setQuoteFeedback(null);
    const eventId = `ev_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const cleanLocation = quickEvLocation.trim().length >= 2 ? quickEvLocation.trim() : 'Acámbaro, Guanajuato';
    try {
      await setDoc(doc(db, 'events', eventId), {
        ownerId: user.uid,
        name: quickEvName.trim().slice(0, 140),
        category: quickEvCategory.slice(0, 60),
        date: quickEvDate.slice(0, 30),
        location: cleanLocation.slice(0, 180),
        city: 'Acámbaro',
        estimatedGuests: Math.max(1, Math.min(50000, Math.round(Number(quickEvGuests) || 80))),
        budget: 0,
        status: 'planning',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setQuoteEventId(eventId);
      setPreferredDate(quickEvDate);
      setQuickEvName('');
      onEventCreated?.(eventId);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `events/${eventId}`);
    } finally {
      setCreatingQuickEv(false);
    }
  }

  async function submitQuoteRequest({
    providerId,
    providerOwnerId,
    providerName,
    serviceCategory,
    packageLabel,
    isDemoProvider,
    mode = 'quote',
    directAmount = 0,
    directDetails = '',
  }: {
    providerId: string;
    providerOwnerId: string;
    providerName: string;
    serviceCategory: string;
    packageLabel: string;
    isDemoProvider?: boolean;
    mode?: 'quote' | 'direct_hire';
    directAmount?: number;
    directDetails?: string;
  }) {
    if (!user) {
      onOpenAuth();
      return;
    }
    if (isDemoProvider) {
      setQuoteFeedback(
        'Este perfil es un ejemplo ilustrativo. Elige una publicación real en Explorar para solicitar cotización.'
      );
      return;
    }
    const ev = events.find((item) => item.id === quoteEventId) || events[0];
    if (!ev) {
      setQuoteFeedback('Primero crea tu fiesta aquí abajo para saber qué fecha y lugar contratar.');
      return;
    }
    if (mode === 'direct_hire' && (!directAmount || directAmount <= 0)) {
      setQuoteFeedback('Este servicio requiere cotización personalizada para definir el monto final.');
      return;
    }

    setSendingQuote(true);
    setQuoteFeedback(null);
    setHiredContractInfo(null);
    const quoteId = `qt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const clientName = (profile?.displayName || user.displayName || 'Cliente').slice(0, 100);
    const chosenDate = (preferredDate || ev.date).slice(0, 30);
    const cleanPackage = (packageLabel || serviceCategory).slice(0, 120);
    const fallbackNotes = `${mode === 'direct_hire' ? 'Contratación directa' : 'Cotización'} para ${cleanPackage} en ${ev.name} (${formatDateEs(chosenDate)})`;
    const trimmedNotes = quoteNotes.trim();
    const cleanNotes = (trimmedNotes.length >= 3 ? trimmedNotes : fallbackNotes).slice(0, 1000);
    const safeGuests = Math.max(1, Math.min(50000, Math.round(Number(ev.estimatedGuests) || 1)));

    try {
      const isDirectHire = mode === 'direct_hire';
      const suggestedDeposit = isDirectHire ? Math.round(directAmount * 0.3) : 0;

      const quotePayload: Record<string, unknown> = {
        eventId: ev.id,
        eventName: ev.name.slice(0, 140),
        eventDate: chosenDate,
        eventLocation: (ev.location || '').slice(0, 180),
        estimatedGuests: safeGuests,
        clientId: user.uid,
        clientName,
        providerId,
        providerOwnerId,
        providerName: providerName.slice(0, 120),
        serviceCategory: serviceCategory.slice(0, 60),
        requestedPackage: cleanPackage,
        requestNotes: cleanNotes,
        status: isDirectHire ? 'hired' : 'requested',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      if (isDirectHire) {
        quotePayload.proposedAmount = Number(directAmount);
        quotePayload.depositRequired = suggestedDeposit;
        quotePayload.proposalDetails = (
          directDetails ||
          `Contratación directa de "${cleanPackage}" conforme al precio publicado en FESTIVA.`
        ).slice(0, 1200);
      }

      // 1. Write quote first so Firestore notification rules can verify quotes/{quoteId}
      await setDoc(doc(db, 'quotes', quoteId), quotePayload);

      if (isDirectHire) {
        // 2. Register automatic event expense
        const expId = `exp_qt_${quoteId}`;
        await setDoc(doc(db, 'events', ev.id, 'expenses', expId), {
          ownerId: user.uid,
          eventId: ev.id,
          concept: `${cleanPackage} — ${providerName}`.slice(0, 140),
          category: (serviceCategory || 'Proveedor').slice(0, 80),
          providerName: providerName.slice(0, 120),
          totalAmount: Number(directAmount),
          paidAmount: 0,
          status: 'pending',
          dueDate: chosenDate,
          paymentMethod: 'bank_transfer',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        // 3. Notify provider about direct hire
        const hireNotifId = `notif_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
        await setDoc(doc(db, 'notifications', hireNotifId), {
          userId: providerOwnerId,
          title: `¡Nueva contratación directa!: ${cleanPackage}`.slice(0, 120),
          body: `${clientName} contrató "${cleanPackage}" por ${formatMXN(Number(directAmount))} para "${ev.name}".`.slice(0, 300),
          type: 'quote',
          quoteId,
          read: false,
          linkTab: 'provider',
          createdAt: serverTimestamp(),
        });

        // 4. Generate contract with terms and conditions
        let contractRes: { contractId: string; folio: string } | null = null;
        try {
          const matchedProvider = realApprovedMap.get(providerId) || null;
          contractRes = await generateContractFromQuote({
            quote: {
              id: quoteId,
              eventId: ev.id,
              eventName: ev.name,
              eventDate: chosenDate,
              eventLocation: ev.location,
              estimatedGuests: ev.estimatedGuests,
              clientId: user.uid,
              clientName,
              providerId,
              providerOwnerId,
              providerName,
              serviceCategory,
              requestedPackage: cleanPackage,
              requestNotes: cleanNotes,
              proposedAmount: Number(directAmount),
              depositRequired: suggestedDeposit,
              proposalDetails: String(quotePayload.proposalDetails || ''),
              status: 'hired',
            },
            actorUid: user.uid,
            actorName: clientName,
            actorRole: 'client',
            clientProfile: profile,
            clientEmailFallback: user.email || '',
            eventRecord: ev,
            providerRecord: matchedProvider,
            initialStatus: 'pending_provider',
          });
        } catch {
          contractRes = null;
        }

        setQuoteNotes('');
        if (contractRes) {
          setHiredContractInfo({ contractId: contractRes.contractId, folio: contractRes.folio });
          setQuoteFeedback(
            `¡Contratación confirmada con ${providerName}! Ya registramos el gasto en "${ev.name}" y generamos el contrato ${contractRes.folio} con sus términos y condiciones.`
          );
        } else {
          setQuoteFeedback(
            `¡Contratación confirmada con ${providerName}! Ya registramos el gasto en "${ev.name}" y puedes ver el seguimiento en Cotizaciones.`
          );
        }
      } else {
        // Notify provider about new quote request
        const reqNotifId = `notif_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
        await setDoc(doc(db, 'notifications', reqNotifId), {
          userId: providerOwnerId,
          title: `Nueva solicitud: ${cleanPackage}`.slice(0, 120),
          body: `${clientName} pide cotización para "${ev.name}" (${formatDateEs(chosenDate)}).`.slice(0, 300),
          type: 'quote',
          quoteId,
          read: false,
          linkTab: 'provider',
          createdAt: serverTimestamp(),
        });
        setQuoteNotes('');
        setQuoteFeedback(
          `¡Solicitud enviada a ${providerName}! Recibirás una notificación aquí cuando responda con su precio.`
        );
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `quotes/${quoteId}`);
    } finally {
      setSendingQuote(false);
    }
  }

  async function handleSubmitReview(e: React.FormEvent) {
    e.preventDefault();
    if (!user || !activeProvider || activeProvider.isDemo || reviewComment.trim().length < 3) return;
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
    if (!user || !activeProvider || reportReason.trim().length < 4) return;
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

  // DETAIL VIEW 1: Product / Service Listing Detail
  if (activeListing) {
    const linkedProvider = realApprovedMap.get(activeListing.providerId) || null;
    const galleryImages = activeListing.images || [];
    const currentImage = galleryImages[activeImageIdx] || galleryImages[0] || '';
    const otherProviderListings = validPublishedListings.filter(
      (item) => item.providerId === activeListing.providerId && item.id !== activeListing.id
    );
    const cleanWhatsappDigits = (linkedProvider?.whatsapp || linkedProvider?.contactPhone || '').replace(
      /\D+/g,
      ''
    );

    return (
      <div className="mx-auto max-w-4xl pb-24 space-y-6">
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setActiveListing(null)}
            className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-[#E5D7D3] bg-white px-3.5 text-xs font-bold text-[#1F1112] hover:bg-[#F2EAE7] transition-colors"
          >
            <ChevronLeft className="h-4 w-4" />
            <span>Volver a Explorar</span>
          </button>

          <FestivaStatusBadge
            tone={
              activeListing.availability === 'available'
                ? 'success'
                : activeListing.availability === 'limited'
                  ? 'warning'
                  : 'neutral'
            }
          >
            {AVAILABILITY_LABELS[activeListing.availability]}
          </FestivaStatusBadge>
        </div>

        {/* Photo Gallery */}
        <FestivaCard padding="none" className="overflow-hidden">
          <div className="relative aspect-[16/9] max-h-[420px] w-full bg-[#1F1112] flex items-center justify-center overflow-hidden">
            {currentImage ? (
              <button
                type="button"
                onClick={() => setLightboxOpen(true)}
                className="h-full w-full cursor-zoom-in"
                aria-label="Ampliar fotografía"
              >
                <img
                  src={currentImage}
                  alt={activeListing.title}
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover"
                />
              </button>
            ) : (
              <div className="flex flex-col items-center gap-2 text-[#6E5A58]">
                <Package className="h-10 w-10" />
                <span className="text-xs">Sin fotografía cargada</span>
              </div>
            )}

            {galleryImages.length > 1 && (
              <>
                <button
                  type="button"
                  onClick={() =>
                    setActiveImageIdx((prev) => (prev === 0 ? galleryImages.length - 1 : prev - 1))
                  }
                  aria-label="Foto anterior"
                  className="absolute left-3 top-1/2 -translate-y-1/2 inline-flex h-10 w-10 items-center justify-center rounded-full bg-white/90 text-[#1F1112] shadow-md hover:bg-white"
                >
                  <ChevronLeft className="h-5 w-5" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setActiveImageIdx((prev) => (prev === galleryImages.length - 1 ? 0 : prev + 1))
                  }
                  aria-label="Siguiente foto"
                  className="absolute right-3 top-1/2 -translate-y-1/2 inline-flex h-10 w-10 items-center justify-center rounded-full bg-white/90 text-[#1F1112] shadow-md hover:bg-white"
                >
                  <ChevronRight className="h-5 w-5" />
                </button>
              </>
            )}
          </div>

          {galleryImages.length > 1 && (
            <div className="flex items-center gap-2.5 overflow-x-auto border-t border-[#E5D7D3] bg-white p-3">
              {galleryImages.map((imgUrl, idx) => (
                <button
                  key={`${idx}_${imgUrl.slice(0, 20)}`}
                  type="button"
                  onClick={() => setActiveImageIdx(idx)}
                  className={`h-16 w-22 rounded-xl overflow-hidden border-2 shrink-0 transition-all ${
                    activeImageIdx === idx
                      ? 'border-[#C81E2B]'
                      : 'border-transparent opacity-75 hover:opacity-100'
                  }`}
                >
                  <img
                    src={imgUrl}
                    alt={`${activeListing.title} ${idx + 1}`}
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover"
                  />
                </button>
              ))}
            </div>
          )}
        </FestivaCard>

        {/* Main Header + Price + Location */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7 space-y-5">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.06em] text-[#C81E2B]">
                <span>
                  {getCategoryName(activeListing.category, activeCategories)}
                  {activeListing.subcategory ? ` · ${activeListing.subcategory}` : ''}
                </span>
              </p>
              <h1 className="mt-1 font-display text-2xl sm:text-3xl font-extrabold text-[#1F1112]">
                {activeListing.title}
              </h1>
              <p className="mt-2 font-mono text-xl sm:text-2xl font-extrabold text-[#1F1112] tabular-nums">
                {formatListingPrice(activeListing)}
              </p>
              <p className="mt-1 text-xs text-[#6E5A58]">
                Modalidad: {PRICING_TYPE_LABELS[activeListing.pricingType]} · Moneda MXN
              </p>
            </div>

            <FestivaCard padding="md" className="space-y-3">
              <h2 className="font-display text-base font-bold text-[#1F1112]">Descripción del servicio</h2>
              <p className="text-sm leading-relaxed text-[#4A3537] whitespace-pre-line">
                {activeListing.description}
              </p>
            </FestivaCard>

            <FestivaCard padding="md" className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                <div>
                  <p className="font-bold text-[#1F1112]">Ubicación y cobertura</p>
                  <p className="mt-1 flex items-start gap-1.5 text-[#6E5A58]">
                    <MapPin className="h-3.5 w-3.5 text-[#C81E2B] shrink-0 mt-0.5" />
                    <span>
                      Base en {activeListing.location}, {activeListing.state}. Cobertura:{' '}
                      {(activeListing.serviceAreas || [activeListing.location]).join(', ')}.
                    </span>
                  </p>
                </div>

                <div>
                  <p className="font-bold text-[#1F1112]">Tipos de eventos compatibles</p>
                  <p className="mt-1 text-[#6E5A58]">
                    {(activeListing.eventTypes || ['Eventos sociales']).join(' · ')}
                  </p>
                </div>
              </div>

              {(activeListing.availabilityNotes || linkedProvider?.blockedDates?.length) && (
                <div className="border-t border-[#E5D7D3] pt-3 text-xs space-y-1">
                  <p className="font-bold text-[#1F1112]">Notas de agenda y disponibilidad</p>
                  {activeListing.availabilityNotes && (
                    <p className="text-[#6E5A58]">{activeListing.availabilityNotes}</p>
                  )}
                  {linkedProvider?.blockedDates && linkedProvider.blockedDates.length > 0 && (
                    <p className="text-amber-800">
                      Fechas bloqueadas: {linkedProvider.blockedDates.slice(0, 6).map(formatDateEs).join(', ')}
                    </p>
                  )}
                </div>
              )}

              {activeListing.contractConditions && (
                <div className="border-t border-[#E5D7D3] pt-3 text-xs space-y-1">
                  <p className="font-bold text-[#1F1112] flex items-center gap-1.5">
                    <ShieldCheck className="h-3.5 w-3.5 text-[#C81E2B]" />
                    <span>Condiciones de contratación</span>
                  </p>
                  <p className="text-[#4A3537] leading-relaxed whitespace-pre-line">
                    {activeListing.contractConditions}
                  </p>
                </div>
              )}
            </FestivaCard>
          </div>

          {/* Right Column: Provider Card & Direct Quote / Contact Flow */}
          <div className="lg:col-span-5 space-y-5">
            <FestivaCard padding="md" className="space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  {linkedProvider?.coverImage ? (
                    <img
                      src={linkedProvider.coverImage}
                      alt={activeListing.providerName}
                      referrerPolicy="no-referrer"
                      className="h-12 w-12 rounded-xl border border-[#E5D7D3] object-cover shrink-0"
                    />
                  ) : (
                    <FestivaMonogram size="md" shape="square" />
                  )}
                  <div className="min-w-0">
                    <p className="text-sm font-extrabold text-[#1F1112] truncate">
                      {activeListing.providerName}
                    </p>
                    <p className="mt-0.5 flex items-center gap-1 text-xs font-semibold text-emerald-700">
                      <BadgeCheck className="h-3.5 w-3.5 shrink-0" />
                      <span>Proveedor verificado</span>
                    </p>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap gap-2 text-xs text-[#6E5A58]">
                {linkedProvider?.contactPhone && (
                  <a
                    href={`tel:${linkedProvider.contactPhone}`}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-[#E5D7D3] bg-[#FAF7F5] px-3 font-semibold text-[#1F1112] hover:border-[#1F1112]"
                  >
                    <Phone className="h-3.5 w-3.5 text-[#C81E2B]" />
                    <span>{linkedProvider.contactPhone}</span>
                  </a>
                )}
                {cleanWhatsappDigits.length >= 10 && (
                  <a
                    href={`https://wa.me/${cleanWhatsappDigits.startsWith('52') ? cleanWhatsappDigits : `52${cleanWhatsappDigits}`}?text=${encodeURIComponent(
                      `Hola ${activeListing.providerName}, vi "${activeListing.title}" en FESTIVA y me interesa cotizar.`
                    )}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 font-semibold text-emerald-800 hover:bg-emerald-100"
                  >
                    <MessageCircle className="h-3.5 w-3.5" />
                    <span>WhatsApp</span>
                  </a>
                )}
              </div>

              {linkedProvider && (
                <FestivaButton
                  type="button"
                  variant="secondary"
                  size="sm"
                  className="w-full"
                  onClick={() => openProviderDetail(linkedProvider, activeListing.title)}
                >
                  <Store className="h-3.5 w-3.5 text-[#C81E2B]" />
                  <span>Ver perfil completo del proveedor</span>
                </FestivaButton>
              )}
            </FestivaCard>

            {/* Connected Quote & Fast Hiring Form */}
            <form
              ref={quoteFormSectionRef}
              onSubmit={(e) => {
                e.preventDefault();
                submitQuoteRequest({
                  providerId: activeListing.providerId,
                  providerOwnerId: activeListing.ownerId,
                  providerName: activeListing.providerName,
                  serviceCategory: getCategoryName(activeListing.category, activeCategories),
                  packageLabel: quotePackage || activeListing.title,
                  isDemoProvider: false,
                  mode: 'quote',
                });
              }}
              className="festiva-card rounded-3xl p-5 space-y-4"
            >
              <div>
                <h2 className="font-display text-base font-bold text-[#1F1112]">
                  Contratación rápida o cotización
                </h2>
                <p className="mt-0.5 text-xs text-[#6E5A58]">
                  Contrata directo en 1 clic con contrato automático o pide precio personalizado. Ambas partes reciben notificaciones y seguimiento continuo.
                </p>
              </div>

              {!user ? (
                <div className="space-y-3">
                  <p className="text-xs text-[#6E5A58]">
                    Inicia sesión o crea tu cuenta gratis para contratar o pedir precio a {activeListing.providerName}.
                  </p>
                  <FestivaButton variant="primary" size="md" className="w-full" onClick={onOpenAuth}>
                    <span>Entrar para contratar</span>
                  </FestivaButton>
                </div>
              ) : events.length === 0 ? (
                <div className="rounded-2xl border border-[#E5D7D3] bg-[#FAF7F5] p-3.5 space-y-2.5">
                  <p className="text-xs font-bold text-[#1F1112]">
                    Paso 1 rápido: indica los datos de tu evento para contratar
                  </p>
                  <input
                    type="text"
                    value={quickEvName}
                    onChange={(e) => setQuickEvName(e.target.value)}
                    placeholder="Ej. Boda de Ana y Luis / XV de Sofía"
                    maxLength={140}
                    className={festivaInputClass}
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <select
                      value={quickEvCategory}
                      onChange={(e) => setQuickEvCategory(e.target.value)}
                      className={festivaSelectClass}
                    >
                      {EVENT_CATEGORIES.map((c) => (
                        <option key={c} value={c}>{c}</option>
                      ))}
                    </select>
                    <input
                      type="date"
                      value={quickEvDate}
                      onChange={(e) => setQuickEvDate(e.target.value)}
                      className={festivaInputClass}
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={quickEvLocation}
                      onChange={(e) => setQuickEvLocation(e.target.value)}
                      placeholder="Lugar en Acámbaro"
                      maxLength={180}
                      className={festivaInputClass}
                    />
                    <input
                      type="number"
                      min={1}
                      max={50000}
                      value={quickEvGuests}
                      onChange={(e) => setQuickEvGuests(Number(e.target.value))}
                      placeholder="Invitados"
                      className={festivaInputClass}
                    />
                  </div>
                  <FestivaButton
                    type="button"
                    variant="leaf"
                    size="md"
                    className="w-full"
                    disabled={creatingQuickEv || !quickEvName.trim() || !quickEvDate}
                    onClick={handleQuickCreateEvent}
                  >
                    <Plus className="h-4 w-4" />
                    <span>{creatingQuickEv ? 'Guardando evento...' : 'Crear evento y continuar'}</span>
                  </FestivaButton>
                </div>
              ) : (
                <div className="space-y-3">
                  <div>
                    <label className="block text-xs font-bold text-[#1F1112] mb-1">Tu fiesta</label>
                    <select
                      value={quoteEventId}
                      onChange={(e) => {
                        setQuoteEventId(e.target.value);
                        const ev = events.find((item) => item.id === e.target.value);
                        if (ev?.date) setPreferredDate(ev.date);
                      }}
                      className={festivaSelectClass}
                    >
                      {events.map((ev) => (
                        <option key={ev.id} value={ev.id}>
                          {ev.name} ({formatDateEs(ev.date)})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-[#1F1112] mb-1">Fecha preferida</label>
                    <input
                      type="date"
                      value={preferredDate}
                      onChange={(e) => setPreferredDate(e.target.value)}
                      className={festivaInputClass}
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-[#1F1112] mb-1">Servicio solicitado</label>
                    <input
                      type="text"
                      maxLength={120}
                      value={quotePackage}
                      onChange={(e) => setQuotePackage(e.target.value)}
                      className={festivaInputClass}
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-[#1F1112] mb-1">
                      Detalles adicionales (invitados, horarios, requerimientos)
                    </label>
                    <textarea
                      rows={2}
                      maxLength={1000}
                      value={quoteNotes}
                      onChange={(e) => setQuoteNotes(e.target.value)}
                      placeholder="Ej. Montaje a las 15:00 hrs para 160 personas..."
                      className={festivaTextareaClass}
                    />
                  </div>

                  {activeListing.price > 0 && activeListing.pricingType !== 'custom_quote' && (
                    <div className="rounded-2xl border border-[#B9DFBC] bg-[#EDF7EE]/70 p-3.5 space-y-2.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-bold text-[#1B5E20]">Contratación inmediata</span>
                        <span className="font-mono text-sm font-extrabold text-[#1F1112]">
                          {formatMXN(activeListing.price)}
                        </span>
                      </div>
                      <p className="text-[11px] text-[#4A3537] leading-snug">
                        Reserva tu fecha de inmediato, registra el gasto en tu evento y genera automáticamente el contrato con términos y condiciones.
                      </p>
                      <FestivaButton
                        type="button"
                        variant="primary"
                        size="lg"
                        className="w-full"
                        disabled={sendingQuote}
                        onClick={() =>
                          submitQuoteRequest({
                            providerId: activeListing.providerId,
                            providerOwnerId: activeListing.ownerId,
                            providerName: activeListing.providerName,
                            serviceCategory: getCategoryName(activeListing.category, activeCategories),
                            packageLabel: quotePackage || activeListing.title,
                            isDemoProvider: false,
                            mode: 'direct_hire',
                            directAmount: activeListing.price,
                            directDetails: [
                              activeListing.description,
                              activeListing.contractConditions ? `Condiciones: ${activeListing.contractConditions}` : '',
                            ]
                              .filter(Boolean)
                              .join('\n'),
                          })
                        }
                      >
                        <Briefcase className="h-4 w-4" />
                        <span>
                          {sendingQuote ? 'Procesando contratación...' : `Contratar ahora · ${formatMXN(activeListing.price)}`}
                        </span>
                      </FestivaButton>
                    </div>
                  )}

                  <FestivaButton
                    type="submit"
                    variant={activeListing.price > 0 && activeListing.pricingType !== 'custom_quote' ? 'secondary' : 'primary'}
                    size="md"
                    className="w-full"
                    disabled={sendingQuote}
                  >
                    <FileText className="h-4 w-4" />
                    <span>{sendingQuote ? 'Enviando...' : 'Solicitar cotización personalizada'}</span>
                  </FestivaButton>
                </div>
              )}

              {quoteFeedback && (
                <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3.5 text-xs text-emerald-900 space-y-2.5">
                  <div className="flex items-start gap-2">
                    <CheckCircle2 className="h-4 w-4 text-emerald-700 shrink-0 mt-0.5" />
                    <span>{quoteFeedback}</span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {hiredContractInfo?.contractId && onOpenContracts && (
                      <FestivaButton
                        type="button"
                        variant="dark"
                        size="sm"
                        onClick={() => onOpenContracts(hiredContractInfo.contractId)}
                      >
                        <FileCheck2 className="h-3.5 w-3.5 text-[#B9DFBC]" />
                        <span>Abrir contrato ({hiredContractInfo.folio})</span>
                      </FestivaButton>
                    )}
                    <FestivaButton
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={onQuoteCreated}
                    >
                      <span>Ver seguimiento continuo</span>
                    </FestivaButton>
                  </div>
                </div>
              )}
            </form>
          </div>
        </div>

        {/* Other Services from the Same Provider */}
        {otherProviderListings.length > 0 && (
          <section className="space-y-3 pt-2">
            <h2 className="font-display text-lg font-extrabold text-[#1F1112]">
              Otros servicios de {activeListing.providerName}
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {otherProviderListings.map((other) => (
                <article
                  key={other.id}
                  onClick={() => openListingDetail(other)}
                  className="festiva-card-hover cursor-pointer overflow-hidden rounded-2xl bg-white flex flex-col"
                >
                  <div className="aspect-[4/3] w-full overflow-hidden bg-[#F2EAE7]">
                    {other.images?.[0] ? (
                      <img
                        src={other.images[0]}
                        alt={other.title}
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="h-full w-full flex items-center justify-center text-[#6E5A58]">
                        <Package className="h-7 w-7" />
                      </div>
                    )}
                  </div>
                  <div className="p-4 flex-1 flex flex-col justify-between gap-2">
                    <div>
                      <p className="text-[11px] font-medium text-[#6E5A58] truncate">
                        <span>{getCategoryName(other.category, activeCategories)}</span>
                      </p>
                      <h3 className="mt-0.5 text-sm font-bold text-[#1F1112] line-clamp-1">{other.title}</h3>
                    </div>
                    <p className="font-mono text-xs font-extrabold text-[#C81E2B] tabular-nums">
                      {formatListingPrice(other)}
                    </p>
                  </div>
                </article>
              ))}
            </div>
          </section>
        )}

        {/* Fullscreen Lightbox */}
        {lightboxOpen && currentImage && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-[#1F1112]/85 p-4 backdrop-blur-xs"
            onClick={() => setLightboxOpen(false)}
          >
            <div
              className="relative w-full max-w-2xl overflow-hidden rounded-3xl bg-[#1F1112] shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                onClick={() => setLightboxOpen(false)}
                aria-label="Cerrar foto"
                className="absolute right-3 top-3 z-10 inline-flex h-9 w-9 items-center justify-center rounded-full bg-white text-[#1F1112] shadow-md hover:bg-[#FAF7F5]"
              >
                <X className="h-4 w-4" />
              </button>
              <img
                src={currentImage}
                alt={activeListing.title}
                referrerPolicy="no-referrer"
                className="max-h-[82vh] w-full object-contain"
              />
            </div>
          </div>
        )}
      </div>
    );
  }

  // DETAIL VIEW 2: Business Profile View
  if (activeProvider) {
    const providerCatalogListings = validPublishedListings.filter(
      (item) => item.providerId === activeProvider.id
    );

    return (
      <div className="mx-auto max-w-3xl pb-24">
        <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#9E1420] via-[#7E0F18] to-[#560A10] h-52 sm:h-64 flex items-center justify-center shadow-lg">
          <div className="absolute top-0 inset-x-0 z-10 h-2.5 festiva-leaf-ribbon" aria-hidden="true" />
          {activeProvider.coverImage && (
            <img
              src={activeProvider.coverImage}
              alt={activeProvider.businessName}
              referrerPolicy="no-referrer"
              className="absolute inset-0 h-full w-full object-cover opacity-55"
            />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-[#1F1112]/75 via-[#1F1112]/25 to-transparent" />
          <button
            type="button"
            onClick={() => setActiveProvider(null)}
            className="absolute left-4 top-5 z-10 inline-flex h-10 w-10 items-center justify-center rounded-full bg-white text-[#1F1112] shadow-md hover:bg-[#FAF7F5] transition-colors"
            aria-label="Volver a Explorar"
          >
            <ChevronLeft className="h-5 w-5" />
          </button>
          {!activeProvider.coverImage && (
            <AppleDrawing className="relative z-10 h-28 w-28 drop-shadow-md" />
          )}
        </div>

        <div className="mt-6 space-y-5">
          <div>
            <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-[#1F1112]">
              {activeProvider.businessName}
            </h1>
            <p className="mt-1 text-sm text-[#6E5A58]">
              {getCategoryName(activeProvider.categoryId, activeCategories)} ·{' '}
              {activeProvider.addressArea ? `${activeProvider.addressArea}, ` : ''}
              {activeProvider.city}, {activeProvider.state}
              {activeProvider.isDemo ? ' · Ejemplo ilustrativo' : ''}
            </p>
            {!activeProvider.isDemo && (
              <div className="mt-1.5 flex flex-wrap items-center gap-3 text-xs font-medium text-[#6E5A58]">
                <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
                  <BadgeCheck className="h-3.5 w-3.5" />
                  <span>Verificado</span>
                </span>
                <span className="inline-flex items-center gap-1 tabular-nums">
                  <Star className="h-3.5 w-3.5 text-amber-500" />
                  {reviews.length > 0
                    ? `${(reviews.reduce((s, r) => s + r.rating, 0) / reviews.length).toFixed(1)} (${reviews.length} reseñas)`
                    : 'Sin reseñas aún'}
                </span>
              </div>
            )}
          </div>

          <p className="text-sm leading-relaxed text-[#4A3537]">{activeProvider.description}</p>

          {/* Dynamic Catalog Listings from this provider */}
          {providerCatalogListings.length > 0 && (
            <FestivaCard padding="md" className="sm:p-6 space-y-3">
              <h2 className="font-display text-base font-bold text-[#1F1112] flex items-center gap-2">
                <Package className="h-4 w-4 text-[#C81E2B]" />
                <span>Productos y servicios publicados ({providerCatalogListings.length})</span>
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {providerCatalogListings.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => openListingDetail(item)}
                    className="group overflow-hidden rounded-2xl border border-[#E5D7D3] bg-[#FAF7F5]/70 text-left transition-all hover:border-[#C81E2B]/60 hover:bg-white"
                  >
                    <div className="aspect-[4/3] w-full overflow-hidden bg-[#F2EAE7]">
                      {item.images?.[0] ? (
                        <img
                          src={item.images[0]}
                          alt={item.title}
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                        />
                      ) : (
                        <div className="h-full w-full flex items-center justify-center text-[#6E5A58]">
                          <Package className="h-6 w-6" />
                        </div>
                      )}
                    </div>
                    <div className="p-3 space-y-1">
                      <p className="text-xs font-bold text-[#1F1112] truncate">{item.title}</p>
                      <p className="font-mono text-xs font-extrabold text-[#C81E2B] tabular-nums">
                        {formatListingPrice(item)}
                      </p>
                      <p className="text-[11px] text-[#6E5A58] truncate">
                        {item.location} · {AVAILABILITY_LABELS[item.availability]}
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            </FestivaCard>
          )}

          {/* Legacy Gallery Fallback if any unmigrated photos exist */}
          {legacyPhotos.length > 0 && (
            <FestivaCard padding="md" className="sm:p-6 space-y-3">
              <h2 className="font-display text-base font-bold text-[#1F1112]">Galería adicional</h2>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {legacyPhotos.map((ph) => (
                  <div
                    key={ph.id}
                    className="overflow-hidden rounded-2xl border border-[#E5D7D3] bg-[#FAF7F5]/70"
                  >
                    <div className="aspect-[4/3] w-full overflow-hidden bg-[#F2EAE7]">
                      <img src={ph.imageUrl} alt={ph.title} className="h-full w-full object-cover" />
                    </div>
                    <div className="p-2.5">
                      <p className="text-xs font-bold text-[#1F1112] truncate">{ph.title}</p>
                      {typeof ph.price === 'number' && (
                        <p className="font-mono text-[11px] font-bold text-[#C81E2B] tabular-nums">
                          {formatMXN(ph.price)}
                        </p>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </FestivaCard>
          )}

          {/* Servicios incluidos Card */}
          <FestivaCard padding="md" className="sm:p-6">
            <h2 className="font-display text-base font-bold text-[#1F1112]">Servicios incluidos</h2>
            {activeProvider.services && activeProvider.services.length > 0 ? (
              <ul className="mt-3.5 space-y-2.5 text-sm text-[#1F1112]">
                {activeProvider.services.map((srv, idx) => (
                  <li key={idx} className="flex items-center gap-3">
                    <Check className="h-4 w-4 text-[#C81E2B] shrink-0 stroke-[2.5]" />
                    <span>{srv}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-2 text-xs text-[#6E5A58]">Consulta los detalles del servicio al pedir tu cotización.</p>
            )}
          </FestivaCard>

          <FestivaCard padding="sm" className="rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Calendar className="h-5 w-5 text-[#1F1112] shrink-0" />
              <span className="text-sm font-bold text-[#1F1112]">Elige tu fecha</span>
            </div>
            <input
              type="date"
              value={preferredDate}
              onChange={(e) => setPreferredDate(e.target.value)}
              className="min-h-[42px] rounded-xl border border-[#E5D7D3] bg-[#FAF7F5] px-3 text-sm text-[#1F1112] focus:border-[#C81E2B] focus:outline-none"
            />
          </FestivaCard>

          {activeProvider.blockedDates && activeProvider.blockedDates.length > 0 && (
            <p className="text-xs text-amber-800 px-1">
              Fechas ocupadas: {activeProvider.blockedDates.slice(0, 5).map(formatDateEs).join(', ')}
            </p>
          )}

          {activeProvider.packages && activeProvider.packages.length > 0 && (
            <FestivaCard padding="md" className="sm:p-6 space-y-3">
              <h2 className="font-display text-base font-bold text-[#1F1112]">Paquetes comerciales</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {activeProvider.packages.map((pkg, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setQuotePackage(pkg.name)}
                    className={`rounded-2xl border p-4 text-left transition-all ${
                      quotePackage === pkg.name
                        ? 'border-2 border-[#C81E2B] bg-[#FDF1F2]/50'
                        : 'border-[#E5D7D3] bg-[#FAF7F5]/70 hover:border-[#6E5A58]'
                    }`}
                  >
                    <div className="flex items-baseline justify-between gap-2">
                      <p className="text-sm font-bold text-[#1F1112]">{pkg.name}</p>
                      <span className="font-mono text-sm font-bold text-[#C81E2B] tabular-nums">
                        {formatMXN(pkg.price)}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-[#6E5A58]">{pkg.description}</p>
                    {pkg.includes && <p className="mt-1.5 text-[11px] text-[#6E5A58]">Incluye: {pkg.includes}</p>}
                  </button>
                ))}
              </div>
            </FestivaCard>
          )}

          {/* Direct Contact, Fast Hiring & Quote Form */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              submitQuoteRequest({
                providerId: activeProvider.id,
                providerOwnerId: activeProvider.ownerId,
                providerName: activeProvider.businessName,
                serviceCategory: getCategoryName(activeProvider.categoryId, activeCategories),
                packageLabel: quotePackage,
                isDemoProvider: activeProvider.isDemo,
                mode: 'quote',
              });
            }}
            className="festiva-card rounded-3xl p-5 sm:p-6 space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-base font-bold text-[#1F1112]">
                Contratar o pedir cotización
              </h2>
              <div className="flex flex-wrap items-center gap-3 text-xs text-[#6E5A58]">
                {activeProvider.contactPhone && (
                  <span className="inline-flex items-center gap-1">
                    <Phone className="h-3.5 w-3.5" />
                    <span>{activeProvider.contactPhone}</span>
                  </span>
                )}
                {activeProvider.contactEmail && (
                  <span className="inline-flex items-center gap-1">
                    <Mail className="h-3.5 w-3.5" />
                    <span>{activeProvider.contactEmail}</span>
                  </span>
                )}
              </div>
            </div>

            {activeProvider.isDemo ? (
              <p className="text-xs text-[#6E5A58] leading-relaxed">
                Este perfil es un <strong className="text-[#1F1112]">ejemplo ilustrativo</strong>. Elige una publicación real en Explorar para solicitar tu cotización.
              </p>
            ) : !user ? (
              <div className="space-y-3">
                <p className="text-xs text-[#6E5A58]">
                  Inicia sesión o crea tu cuenta gratis para contratar o solicitar cotización a {activeProvider.businessName}.
                </p>
                <FestivaButton variant="primary" size="md" onClick={onOpenAuth}>
                  <span>Entrar para contratar o cotizar</span>
                </FestivaButton>
              </div>
            ) : events.length === 0 ? (
              <div className="rounded-2xl border border-[#E5D7D3] bg-[#FAF7F5] p-3.5 space-y-2.5">
                <p className="text-xs font-bold text-[#1F1112]">
                  Crea tu fiesta rápidamente para asociar fecha e invitados
                </p>
                <input
                  type="text"
                  value={quickEvName}
                  onChange={(e) => setQuickEvName(e.target.value)}
                  placeholder="Ej. Boda de Ana y Luis / Fiesta de cumpleaños"
                  maxLength={140}
                  className={festivaInputClass}
                />
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={quickEvCategory}
                    onChange={(e) => setQuickEvCategory(e.target.value)}
                    className={festivaSelectClass}
                  >
                    {EVENT_CATEGORIES.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                  <input
                    type="date"
                    value={quickEvDate}
                    onChange={(e) => setQuickEvDate(e.target.value)}
                    className={festivaInputClass}
                  />
                </div>
                <FestivaButton
                  type="button"
                  variant="leaf"
                  size="md"
                  disabled={creatingQuickEv || !quickEvName.trim() || !quickEvDate}
                  onClick={handleQuickCreateEvent}
                >
                  <Plus className="h-4 w-4" />
                  <span>{creatingQuickEv ? 'Guardando...' : 'Crear fiesta y continuar'}</span>
                </FestivaButton>
              </div>
            ) : (() => {
              const selectedPkg = (activeProvider.packages || []).find(
                (p) => p.name === quotePackage
              );
              const directPrice = selectedPkg?.price || activeProvider.priceFrom || 0;
              return (
                <div className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-[#1F1112] mb-1">Tu fiesta</label>
                      <select
                        value={quoteEventId}
                        onChange={(e) => {
                          setQuoteEventId(e.target.value);
                          const ev = events.find((item) => item.id === e.target.value);
                          if (ev?.date) setPreferredDate(ev.date);
                        }}
                        className={festivaSelectClass}
                      >
                        {events.map((ev) => (
                          <option key={ev.id} value={ev.id}>
                            {ev.name} ({formatDateEs(ev.date)})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-[#1F1112] mb-1">Paquete o servicio</label>
                      <input
                        type="text"
                        maxLength={120}
                        value={quotePackage}
                        onChange={(e) => setQuotePackage(e.target.value)}
                        placeholder="Opcional o personalizado"
                        className={festivaInputClass}
                      />
                    </div>
                  </div>
                  <textarea
                    rows={2}
                    maxLength={1000}
                    value={quoteNotes}
                    onChange={(e) => setQuoteNotes(e.target.value)}
                    placeholder="Cuéntale horarios, cuántos invitados son y qué necesitas..."
                    className={festivaTextareaClass}
                  />
                  <div className="flex flex-wrap items-center gap-2.5 pt-1">
                    {directPrice > 0 && (
                      <FestivaButton
                        type="button"
                        variant="primary"
                        size="md"
                        disabled={sendingQuote}
                        onClick={() =>
                          submitQuoteRequest({
                            providerId: activeProvider.id,
                            providerOwnerId: activeProvider.ownerId,
                            providerName: activeProvider.businessName,
                            serviceCategory: getCategoryName(activeProvider.categoryId, activeCategories),
                            packageLabel: selectedPkg?.name || quotePackage || activeProvider.businessName,
                            isDemoProvider: activeProvider.isDemo,
                            mode: 'direct_hire',
                            directAmount: directPrice,
                            directDetails: selectedPkg
                              ? `${selectedPkg.description}${selectedPkg.includes ? ` · Incluye: ${selectedPkg.includes}` : ''}`
                              : activeProvider.description,
                          })
                        }
                      >
                        <Briefcase className="h-4 w-4" />
                        <span>
                          {sendingQuote
                            ? 'Contratando...'
                            : `Contratar rápido · ${formatMXN(directPrice)}`}
                        </span>
                      </FestivaButton>
                    )}
                    <FestivaButton
                      type="submit"
                      variant={directPrice > 0 ? 'secondary' : 'primary'}
                      size="md"
                      disabled={sendingQuote}
                    >
                      <FileText className="h-4 w-4" />
                      <span>{sendingQuote ? 'Enviando...' : 'Solicitar cotización'}</span>
                    </FestivaButton>
                  </div>
                </div>
              );
            })()}

            {quoteFeedback && (
              <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3.5 text-xs text-emerald-900 space-y-2.5">
                <div className="flex items-start gap-2">
                  <CheckCircle2 className="h-4 w-4 text-emerald-700 shrink-0 mt-0.5" />
                  <span>{quoteFeedback}</span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {hiredContractInfo?.contractId && onOpenContracts && (
                    <FestivaButton
                      type="button"
                      variant="dark"
                      size="sm"
                      onClick={() => onOpenContracts(hiredContractInfo.contractId)}
                    >
                      <FileCheck2 className="h-3.5 w-3.5 text-[#B9DFBC]" />
                      <span>Abrir contrato ({hiredContractInfo.folio})</span>
                    </FestivaButton>
                  )}
                  <FestivaButton
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={onQuoteCreated}
                  >
                    <span>Ver seguimiento continuo</span>
                  </FestivaButton>
                </div>
              </div>
            )}
          </form>

          {/* Reviews & Moderation */}
          {!activeProvider.isDemo && (
            <FestivaCard padding="md" className="sm:p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-base font-bold text-[#1F1112]">
                  Reseñas de clientes ({reviews.length})
                </h3>
                {user && (
                  <button
                    type="button"
                    onClick={() => setShowReportForm((v) => !v)}
                    className="inline-flex items-center gap-1 text-xs text-[#6E5A58] hover:text-red-700"
                  >
                    <Flag className="h-3.5 w-3.5" />
                    <span>Reportar perfil</span>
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
                <p className="text-xs text-[#6E5A58]">Todavía no hay opiniones sobre este negocio.</p>
              ) : (
                <ul className="divide-y divide-[#E5D7D3]">
                  {reviews.map((r) => (
                    <li key={r.id} className="py-3 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-[#1F1112]">{r.authorName}</span>
                        <span className="font-mono font-semibold text-amber-700">{r.rating} / 5</span>
                      </div>
                      <p className="mt-1 text-[#6E5A58]">{r.comment}</p>
                    </li>
                  ))}
                </ul>
              )}

              {user && (
                <form onSubmit={handleSubmitReview} className="rounded-2xl border border-[#E5D7D3] bg-[#FAF7F5]/70 p-4 space-y-2.5">
                  <p className="text-xs font-bold text-[#1F1112]">Cuéntanos tu experiencia</p>
                  <div className="flex items-center gap-2">
                    <label className="text-xs text-[#6E5A58]">Calificación:</label>
                    <select
                      value={reviewRating}
                      onChange={(e) => setReviewRating(Number(e.target.value))}
                      className="rounded-xl border border-[#E5D7D3] bg-white px-2.5 py-1.5 text-xs"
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
                    className="w-full rounded-xl border border-[#E5D7D3] bg-white p-2.5 text-xs focus:border-[#C81E2B] focus:outline-none"
                  />
                  <FestivaButton type="submit" variant="dark" size="sm" disabled={sendingReview}>
                    <span>{sendingReview ? 'Publicando...' : 'Publicar reseña'}</span>
                  </FestivaButton>
                </form>
              )}
            </FestivaCard>
          )}
        </div>

        {/* Sticky Bottom CTA */}
        <div className="no-print sticky bottom-16 lg:bottom-4 z-30 mt-6 rounded-3xl border border-[#E5D7D3] bg-white px-5 py-4 shadow-xl flex items-center justify-between gap-4">
          <div>
            <p className="text-[11px] font-medium text-[#6E5A58]">Desde</p>
            <p className="font-mono text-xl sm:text-2xl font-extrabold text-[#1F1112] tabular-nums">
              {formatMXN(activeProvider.priceFrom)}
            </p>
          </div>
          <FestivaButton
            variant="primary"
            size="lg"
            disabled={sendingQuote}
            onClick={() =>
              submitQuoteRequest({
                providerId: activeProvider.id,
                providerOwnerId: activeProvider.ownerId,
                providerName: activeProvider.businessName,
                serviceCategory: getCategoryName(activeProvider.categoryId, activeCategories),
                packageLabel: quotePackage,
                isDemoProvider: activeProvider.isDemo,
              })
            }
          >
            <span>{sendingQuote ? 'Enviando...' : 'Solicitar cotización'}</span>
          </FestivaButton>
        </div>
      </div>
    );
  }

  // MAIN EXPLORAR LIST VIEW (Dynamic Firestore Catalog)
  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div className="flex items-center gap-3">
          <AppleMiniPair className="h-10 w-14 shrink-0" />
          <div>
            <h1 className="font-display text-3xl font-extrabold text-[#1F1112]">Explorar</h1>
            <p className="mt-0.5 text-xs sm:text-sm text-[#6E5A58] tabular-nums">
              <span>
                Catálogo en vivo de FESTIVA · {validPublishedListings.length}{' '}
                {validPublishedListings.length === 1 ? 'publicación disponible' : 'publicaciones disponibles'}
              </span>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setShowFiltersPanel((v) => !v)}
            className={`inline-flex min-h-[40px] items-center gap-2 rounded-xl border px-3.5 text-xs font-bold transition-colors ${
              showFiltersPanel || activeFiltersCount > 0
                ? 'border-[#2E7D32] bg-[#EDF7EE] text-[#1B5E20]'
                : 'border-[#E5D7D3] bg-white text-[#1F1112] hover:bg-[#F2EAE7]'
            }`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5 text-[#2E7D32]" />
            <span>
              Filtros{activeFiltersCount > 0 ? ` (${activeFiltersCount})` : ''}
            </span>
          </button>
        </div>
      </div>

      {/* Prominent Search & Quick Municipality / Sort Row */}
      <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
        <div className="sm:col-span-6 relative">
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 h-4 w-4 text-[#6E5A58]" />
          <input
            type="search"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Busca por nombre, servicio, palabra clave, evento o ciudad..."
            className="w-full min-h-[48px] rounded-2xl border border-[#E5D7D3] bg-white pl-11 pr-4 text-sm text-[#1F1112] placeholder:text-[#6E5A58] shadow-xs focus:border-[#C81E2B] focus:outline-none"
          />
        </div>
        <div className="sm:col-span-3">
          <select
            aria-label="Filtrar por municipio o cobertura"
            value={cityFilter}
            onChange={(e) => setCityFilter(e.target.value)}
            className="w-full min-h-[48px] rounded-2xl border border-[#E5D7D3] bg-white px-3.5 text-sm text-[#1F1112] shadow-xs focus:border-[#C81E2B] focus:outline-none"
          >
            <option value="all">Todos los municipios</option>
            {municipalityOptions.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>
        <div className="sm:col-span-3">
          <select
            aria-label="Ordenar resultados"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as MarketplaceSortOption)}
            className="w-full min-h-[48px] rounded-2xl border border-[#E5D7D3] bg-white px-3.5 text-sm text-[#1F1112] shadow-xs focus:border-[#C81E2B] focus:outline-none"
          >
            <option value="relevance">Ordenar: Relevancia</option>
            <option value="price_asc">Precio: Menor a mayor</option>
            <option value="price_desc">Precio: Mayor a menor</option>
            <option value="recent">Más recientes</option>
          </select>
        </div>
      </div>

      {/* Expandable Advanced Filters */}
      {showFiltersPanel && (
        <FestivaCard padding="sm" className="rounded-2xl sm:p-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-[#1F1112] mb-1">Tipo de evento</label>
              <select
                value={eventTypeFilter}
                onChange={(e) => setEventTypeFilter(e.target.value)}
                className={festivaSelectClass}
              >
                <option value="all">Cualquier evento</option>
                {EVENT_CATEGORIES.map((ev) => (
                  <option key={ev} value={ev}>
                    {ev}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-[#1F1112] mb-1">Disponibilidad</label>
              <select
                value={availabilityFilter}
                onChange={(e) => setAvailabilityFilter(e.target.value)}
                className={festivaSelectClass}
              >
                <option value="all">Cualquiera</option>
                {Object.entries(AVAILABILITY_LABELS).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-[#1F1112] mb-1">Modalidad de precio</label>
              <select
                value={pricingTypeFilter}
                onChange={(e) => setPricingTypeFilter(e.target.value)}
                className={festivaSelectClass}
              >
                <option value="all">Todas</option>
                {Object.entries(PRICING_TYPE_LABELS).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-[#1F1112] mb-1">Precio mínimo (MXN)</label>
              <input
                type="number"
                min={0}
                value={minPriceFilter}
                onChange={(e) => setMinPriceFilter(e.target.value)}
                placeholder="Ej. 1000"
                className={`${festivaInputClass} tabular-nums`}
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-[#1F1112] mb-1">Precio máximo (MXN)</label>
              <input
                type="number"
                min={0}
                value={maxPriceFilter}
                onChange={(e) => setMaxPriceFilter(e.target.value)}
                placeholder="Ej. 25000"
                className={`${festivaInputClass} tabular-nums`}
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-[#FAF7F5]">
            <p className="text-xs text-[#6E5A58] tabular-nums">
              <span>{filteredListings.length} resultados coinciden con tus filtros</span>
            </p>
            <FestivaButton type="button" variant="ghost" size="sm" onClick={clearAllFilters}>
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Limpiar filtros</span>
            </FestivaButton>
          </div>
        </FestivaCard>
      )}

      {/* Category Filter Bar */}
      <div className="space-y-2">
        <div
          className={`flex items-center gap-2 ${
            showAllCategories ? 'flex-wrap' : 'overflow-x-auto pb-1'
          }`}
        >
          <button
            type="button"
            onClick={() => setSelectedCategory('all')}
            className={`min-h-[40px] rounded-full px-5 py-1.5 text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
              selectedCategory === 'all'
                ? 'bg-[#2E7D32] text-white shadow-xs'
                : 'border border-[#E5D7D3] bg-white text-[#1F1112] hover:bg-[#FAF7F5]'
            }`}
          >
            <span>Todos ({validPublishedListings.length})</span>
          </button>
          {orderedFilterCategories.map((cat) => {
            const shortLabel = showAllCategories
              ? cat.name
              : SHORT_CATEGORY_LABELS[cat.slug] || cat.name;
            const active = selectedCategory === cat.slug;
            const count = categoryCounts[cat.slug] || 0;
            return (
              <button
                key={cat.slug}
                type="button"
                onClick={() => setSelectedCategory(cat.slug)}
                className={`min-h-[40px] rounded-full px-5 py-1.5 text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-[#2E7D32] text-white shadow-xs'
                    : 'border border-[#E5D7D3] bg-white text-[#1F1112] hover:bg-[#FAF7F5]'
                }`}
              >
                <span>{count > 0 ? `${shortLabel} (${count})` : shortLabel}</span>
              </button>
            );
          })}
        </div>
        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => setShowAllCategories((v) => !v)}
            className="text-[11px] font-bold text-[#C81E2B] hover:underline"
          >
            <span>
              {showAllCategories ? 'Contraer categorías' : `Ver las ${orderedFilterCategories.length} categorías`}
            </span>
          </button>
        </div>
      </div>

      {/* Loading / Error / Empty / Results States */}
      {listingsError && (
        <ErrorBanner
          title="No pudimos cargar el catálogo en vivo"
          message={listingsError}
          onRetry={() => setRetryNonce((n) => n + 1)}
          onDismiss={() => setListingsError(null)}
        />
      )}

      {listingsLoading ? (
        <LoadingSkeleton variant="cards" label="Cargando productos y servicios reales..." />
      ) : filteredListings.length === 0 ? (
        <EmptyState
          icon={Store}
          title={
            validPublishedListings.length === 0
              ? 'Todavía no hay publicaciones activas aquí'
              : 'Sin coincidencias para tu búsqueda'
          }
          description={
            validPublishedListings.length === 0
              ? 'No mostramos productos ficticios como reales. Cuando un proveedor aprobado publique productos o servicios en esta categoría aparecerán aquí automáticamente.'
              : 'Prueba buscando con otro término, cambiando el municipio o limpiando los filtros activos.'
          }
          actionLabel={
            selectedCategory !== 'all' || searchTerm.trim() || activeFiltersCount > 0
              ? 'Limpiar filtros'
              : undefined
          }
          onAction={
            selectedCategory !== 'all' || searchTerm.trim() || activeFiltersCount > 0
              ? clearAllFilters
              : undefined
          }
        />
      ) : (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-lg font-extrabold text-[#1F1112] flex items-center gap-2">
              <Package className="h-5 w-5 text-[#C81E2B]" />
              <span>
                {selectedCategory === 'all'
                  ? `Productos y servicios (${filteredListings.length})`
                  : `${getCategoryName(selectedCategory, activeCategories)} (${filteredListings.length})`}
              </span>
            </h2>
            <p className="text-xs text-[#6E5A58] tabular-nums">
              <span>
                Mostrando {paginatedListings.length} de {filteredListings.length}
              </span>
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {paginatedListings.map((item) => (
              <article
                key={item.id}
                onClick={() => openListingDetail(item)}
                className="festiva-card-hover group cursor-pointer overflow-hidden rounded-2xl bg-white flex flex-col"
              >
                <div className="aspect-[4/3] w-full overflow-hidden bg-[#F2EAE7]">
                  {item.images?.[0] ? (
                    <img
                      src={item.images[0]}
                      alt={item.title}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                    />
                  ) : (
                    <div className="h-full w-full flex flex-col items-center justify-center gap-1.5 text-[#6E5A58]">
                      <Package className="h-8 w-8" />
                      <span className="text-[11px]">Sin fotografía</span>
                    </div>
                  )}
                </div>

                <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                  <div className="space-y-1.5">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[#6E5A58] truncate">
                      <span>
                        {getCategoryName(item.category, activeCategories)}
                        {item.subcategory ? ` · ${item.subcategory}` : ''}
                      </span>
                    </p>

                    <h3 className="text-sm sm:text-base font-extrabold text-[#1F1112] line-clamp-2 leading-snug">
                      {item.title}
                    </h3>

                    <p className="font-mono text-sm font-extrabold text-[#C81E2B] tabular-nums">
                      <span>{formatListingPrice(item)}</span>
                    </p>
                  </div>

                  <div className="border-t border-[#FAF7F5] pt-2.5 flex items-center justify-between gap-2 text-xs text-[#6E5A58]">
                    <div className="min-w-0">
                      <p className="flex items-center gap-1 font-semibold text-[#1F1112] truncate">
                        <span className="truncate">{item.providerName}</span>
                        {item.providerVerified && (
                          <BadgeCheck className="h-3.5 w-3.5 text-[#C81E2B] shrink-0" />
                        )}
                      </p>
                      <p className="mt-0.5 flex items-center gap-1 text-[11px] truncate">
                        <MapPin className="h-3 w-3 shrink-0" />
                        <span>{item.location}</span>
                      </p>
                    </div>
                    <span className="text-xs font-bold text-[#1F1112] shrink-0">Ver →</span>
                  </div>
                </div>
              </article>
            ))}
          </div>

          {filteredListings.length > paginatedListings.length && (
            <div className="flex justify-center pt-2">
              <FestivaButton
                type="button"
                variant="secondary"
                size="md"
                onClick={() => setVisibleCount((c) => c + PAGE_STEP)}
              >
                <span>
                  Cargar más publicaciones ({filteredListings.length - paginatedListings.length} restantes)
                </span>
              </FestivaButton>
            </div>
          )}
        </section>
      )}

      {/* Real Approved Businesses Directory (when providers exist without needing search mixing) */}
      {realApproved.length > 0 && (
        <section className="space-y-3 pt-2">
          <h2 className="font-display text-lg font-extrabold text-[#1F1112] flex items-center gap-2">
            <Store className="h-5 w-5 text-[#1F1112]" />
            <span>Proveedores aprobados en FESTIVA ({realApproved.length})</span>
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {realApproved.map((prov) => {
              const count = validPublishedListings.filter((l) => l.providerId === prov.id).length;
              return (
                <article
                  key={prov.id}
                  onClick={() => openProviderDetail(prov)}
                  className="festiva-card-hover cursor-pointer rounded-3xl p-4 sm:p-5 flex items-center justify-between gap-4"
                >
                  <div className="flex items-center gap-4 min-w-0">
                    {prov.coverImage ? (
                      <img
                        src={prov.coverImage}
                        alt={prov.businessName}
                        referrerPolicy="no-referrer"
                        className="h-14 w-14 rounded-2xl border border-[#E5D7D3] object-cover shrink-0"
                      />
                    ) : (
                      <FestivaMonogram size="md" shape="square" />
                    )}
                    <div className="min-w-0">
                      <h3 className="text-sm sm:text-base font-extrabold text-[#1F1112] truncate">
                        {prov.businessName}
                      </h3>
                      <p className="mt-0.5 text-xs text-[#6E5A58] truncate">
                        <span>
                          {getCategoryName(prov.categoryId, activeCategories)} · {prov.city} · {count}{' '}
                          {count === 1 ? 'publicación' : 'publicaciones'}
                        </span>
                      </p>
                      <p className="mt-1 font-mono text-xs font-bold text-[#1F1112] tabular-nums">
                        <span>Desde {formatMXN(prov.priceFrom)}</span>
                      </p>
                    </div>
                  </div>

                  <FestivaButton
                    variant="secondary"
                    size="sm"
                    onClick={(e) => {
                      e.stopPropagation();
                      openProviderDetail(prov);
                    }}
                    className="shrink-0"
                  >
                    <span>Ver perfil</span>
                  </FestivaButton>
                </article>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
};

