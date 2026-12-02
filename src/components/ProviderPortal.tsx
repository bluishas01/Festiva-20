import React, { useEffect, useMemo, useState } from 'react';
import { doc, setDoc, updateDoc, serverTimestamp } from 'firebase/firestore';
import { Store, Plus, Trash2, Send, CheckCircle2, Calendar, TrendingUp, FileCheck2 } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { useAuth } from '../context/AuthContext';
import { CONTRACT_STATUS_LABELS } from '../lib/contractEngine';
import { generateContractFromQuote } from '../lib/contractService';
import {
  CURATED_COVERS,
  DEFAULT_MARKETPLACE_CATEGORIES,
  formatDateEs,
  formatMXN,
  type ContractRecord,
  type MarketplaceCategory,
  type ProviderPackage,
  type ProviderProfile,
  type Quote,
} from '../types/festiva';

interface ProviderPortalProps {
  myProvider: ProviderProfile | null;
  categories: MarketplaceCategory[];
  incomingQuotes: Quote[];
  contracts?: ContractRecord[];
  onOpenContracts?: (contractId?: string) => void;
}

export const ProviderPortal: React.FC<ProviderPortalProps> = ({
  myProvider,
  categories,
  incomingQuotes,
  contracts = [],
  onOpenContracts,
}) => {
  const { user, profile } = useAuth();
  const activeCategories = (categories.length > 0 ? categories : DEFAULT_MARKETPLACE_CATEGORIES)
    .filter((c) => c.active)
    .sort((a, b) => a.order - b.order);

  // Commercial Profile Form
  const [businessName, setBusinessName] = useState(myProvider?.businessName || '');
  const [categoryId, setCategoryId] = useState(myProvider?.categoryId || activeCategories[0]?.slug || 'salones-jardines');
  const [description, setDescription] = useState(myProvider?.description || '');
  const [city, setCity] = useState(myProvider?.city || profile?.city || 'Acámbaro');
  const [stateName, setStateName] = useState(myProvider?.state || 'Guanajuato');
  const [addressArea, setAddressArea] = useState(myProvider?.addressArea || '');
  const [priceFrom, setPriceFrom] = useState(myProvider?.priceFrom || 5000);
  const [coverImage, setCoverImage] = useState<string>(myProvider?.coverImage || CURATED_COVERS[1].url);
  const [servicesText, setServicesText] = useState((myProvider?.services || []).join('\n'));
  const [packages, setPackages] = useState<ProviderPackage[]>(myProvider?.packages || []);
  const [blockedDates, setBlockedDates] = useState<string[]>(myProvider?.blockedDates || []);
  const [newBlockedDate, setNewBlockedDate] = useState('');
  const [availabilityNotes, setAvailabilityNotes] = useState(myProvider?.availabilityNotes || '');
  const [contactPhone, setContactPhone] = useState(myProvider?.contactPhone || profile?.phone || '');
  const [contactEmail, setContactEmail] = useState(myProvider?.contactEmail || user?.email || '');
  const [whatsapp, setWhatsapp] = useState(myProvider?.whatsapp || '');

  const [saving, setSaving] = useState(false);
  const [saveMsg, setSaveMsg] = useState<string | null>(null);

  // Package builder temp fields
  const [pkgName, setPkgName] = useState('');
  const [pkgPrice, setPkgPrice] = useState(0);
  const [pkgDesc, setPkgDesc] = useState('');
  const [pkgIncludes, setPkgIncludes] = useState('');

  // Quote reply state
  const [replyQuoteId, setReplyQuoteId] = useState<string | null>(null);
  const [proposedAmount, setProposedAmount] = useState(0);
  const [depositRequired, setDepositRequired] = useState(0);
  const [proposalDetails, setProposalDetails] = useState('');
  const [validUntil, setValidUntil] = useState('');
  const [sendingReply, setSendingReply] = useState(false);
  const [generatingForQuoteId, setGeneratingForQuoteId] = useState<string | null>(null);

  useEffect(() => {
    if (myProvider) {
      setBusinessName(myProvider.businessName);
      setCategoryId(myProvider.categoryId);
      setDescription(myProvider.description);
      setCity(myProvider.city);
      setStateName(myProvider.state);
      setAddressArea(myProvider.addressArea || '');
      setPriceFrom(myProvider.priceFrom);
      setCoverImage(myProvider.coverImage || CURATED_COVERS[1].url);
      setServicesText((myProvider.services || []).join('\n'));
      setPackages(myProvider.packages || []);
      setBlockedDates(myProvider.blockedDates || []);
      setAvailabilityNotes(myProvider.availabilityNotes || '');
      setContactPhone(myProvider.contactPhone || '');
      setContactEmail(myProvider.contactEmail || '');
      setWhatsapp(myProvider.whatsapp || '');
    }
  }, [myProvider?.id]);

  const stats = useMemo(() => {
    const requested = incomingQuotes.filter((q) => q.status === 'requested').length;
    const quoted = incomingQuotes.filter((q) => q.status === 'quoted' || q.status === 'accepted').length;
    const hiredList = incomingQuotes.filter((q) => q.status === 'hired');
    const volume = hiredList.reduce((s, q) => s + (q.proposedAmount || 0), 0);
    return { total: incomingQuotes.length, requested, quoted, hiredCount: hiredList.length, volume };
  }, [incomingQuotes]);

  function handleAddPackage() {
    if (!pkgName.trim() || pkgPrice < 0 || packages.length >= 12) return;
    setPackages((prev) => [
      ...prev,
      {
        name: pkgName.trim().slice(0, 80),
        price: Number(pkgPrice) || 0,
        description: pkgDesc.trim().slice(0, 200),
        includes: pkgIncludes.trim().slice(0, 200),
      },
    ]);
    setPkgName('');
    setPkgPrice(0);
    setPkgDesc('');
    setPkgIncludes('');
  }

  function handleAddBlockedDate() {
    if (!newBlockedDate || blockedDates.includes(newBlockedDate) || blockedDates.length >= 180) return;
    setBlockedDates((prev) => [...prev, newBlockedDate].sort());
    setNewBlockedDate('');
  }

  async function handleSaveProvider(e: React.FormEvent) {
    e.preventDefault();
    if (!user) return;
    setSaving(true);
    setSaveMsg(null);
    const providerId = myProvider ? myProvider.id : `prov_${user.uid}`;
    const servicesList = servicesText
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 20);

    try {
      if (myProvider) {
        await updateDoc(doc(db, 'providers', providerId), {
          businessName: businessName.trim().slice(0, 120),
          categoryId,
          description: description.trim().slice(0, 1500),
          city: city.trim().slice(0, 80),
          state: stateName.trim().slice(0, 80),
          addressArea: addressArea.trim().slice(0, 160),
          priceFrom: Math.max(0, Number(priceFrom) || 0),
          coverImage: coverImage.slice(0, 500),
          services: servicesList,
          packages,
          blockedDates,
          availabilityNotes: availabilityNotes.trim().slice(0, 400),
          contactPhone: contactPhone.trim().slice(0, 30),
          contactEmail: contactEmail.trim().slice(0, 160),
          whatsapp: whatsapp.trim().slice(0, 30),
          updatedAt: serverTimestamp(),
        });
        setSaveMsg('¡Listo! Actualizamos la info de tu negocio.');
      } else {
        await setDoc(doc(db, 'providers', providerId), {
          ownerId: user.uid,
          businessName: businessName.trim().slice(0, 120),
          categoryId,
          description: description.trim().slice(0, 1500),
          city: city.trim().slice(0, 80),
          state: stateName.trim().slice(0, 80),
          addressArea: addressArea.trim().slice(0, 160),
          priceFrom: Math.max(0, Number(priceFrom) || 0),
          currency: 'MXN',
          coverImage: coverImage.slice(0, 500),
          services: servicesList,
          packages,
          blockedDates,
          availabilityNotes: availabilityNotes.trim().slice(0, 400),
          contactPhone: contactPhone.trim().slice(0, 30),
          contactEmail: contactEmail.trim().slice(0, 160),
          whatsapp: whatsapp.trim().slice(0, 30),
          approvalStatus: 'pending',
          isFeatured: false,
          isDemo: false,
          ratingAvg: 0,
          reviewCount: 0,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        setSaveMsg('¡Listo! Tu negocio quedó registrado y ya lo estamos revisando para publicarlo.');
      }
    } catch (err) {
      handleFirestoreError(err, myProvider ? OperationType.UPDATE : OperationType.CREATE, `providers/${providerId}`);
    } finally {
      setSaving(false);
    }
  }

  async function handleSendQuoteReply(e: React.FormEvent) {
    e.preventDefault();
    if (!replyQuoteId || proposedAmount <= 0) return;
    setSendingReply(true);
    try {
      await updateDoc(doc(db, 'quotes', replyQuoteId), {
        proposedAmount: Number(proposedAmount),
        depositRequired: Math.max(0, Number(depositRequired) || 0),
        proposalDetails: proposalDetails.trim().slice(0, 1200),
        validUntil: validUntil.slice(0, 30),
        status: 'quoted',
        updatedAt: serverTimestamp(),
      });
      setReplyQuoteId(null);
      setProposedAmount(0);
      setDepositRequired(0);
      setProposalDetails('');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `quotes/${replyQuoteId}`);
    } finally {
      setSendingReply(false);
    }
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#E5E7EB] pb-5">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.06em] text-[#D90479]">
            Tu espacio de proveedor
          </p>
          <h1 className="mt-1.5 font-display text-2xl sm:text-3xl font-bold text-[#0F0F12]">
            {myProvider ? myProvider.businessName : 'Suma tu negocio a FESTIVA'}
          </h1>
          <p className="mt-1 text-sm text-[#6B7280]">
            {myProvider
              ? `Estado de tu perfil: ${
                  myProvider.approvalStatus === 'approved'
                    ? 'Publicado y visible para clientes'
                    : myProvider.approvalStatus === 'pending'
                      ? 'En revisión para aprobarse'
                      : 'Necesita ajustes'
                }`
              : 'Muestra tus servicios y precios en MXN sin costo inicial.'}
          </p>
        </div>

        {onOpenContracts && (
          <button
            type="button"
            onClick={() => onOpenContracts()}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-2xl bg-[#0F0F12] px-4 py-2 text-xs font-semibold text-white hover:bg-[#27272F] transition-colors whitespace-nowrap shrink-0"
          >
            <FileCheck2 className="h-4 w-4 text-[#D90479]" />
            Contratos digitales ({contracts.filter((c) => user && c.providerOwnerId === user.uid).length})
          </button>
        )}
      </div>

      {/* Provider Statistics */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <div className="festiva-card rounded-2xl p-4">
          <p className="text-xs font-medium text-[#6B7280]">Personas interesadas</p>
          <p className="mt-1.5 font-mono text-2xl font-bold text-[#0F0F12] tabular-nums">{stats.total}</p>
        </div>
        <div className="festiva-card rounded-2xl p-4">
          <p className="text-xs font-medium text-[#6B7280]">Sin responder</p>
          <p className="mt-1.5 font-mono text-2xl font-bold text-amber-700 tabular-nums">{stats.requested}</p>
        </div>
        <div className="festiva-card rounded-2xl p-4">
          <p className="text-xs font-medium text-[#6B7280]">Contratados</p>
          <p className="mt-1.5 font-mono text-2xl font-bold text-emerald-700 tabular-nums">{stats.hiredCount}</p>
        </div>
        <div className="festiva-card rounded-2xl p-4">
          <p className="text-xs font-medium text-[#6B7280]">Total contratado</p>
          <p className="mt-1.5 font-mono text-xl font-bold text-[#D90479] tabular-nums">{formatMXN(stats.volume)}</p>
        </div>
      </div>

      {/* Incoming Quote Requests */}
      <section className="festiva-card rounded-2xl p-5 sm:p-6 space-y-4">
        <h2 className="font-display text-xl font-bold text-[#0F0F12] flex items-center gap-2">
          <TrendingUp className="h-5 w-5 text-[#D90479]" />
          Solicitudes de precio ({incomingQuotes.length})
        </h2>

        {incomingQuotes.length === 0 ? (
          <p className="text-sm text-[#6B7280]">
            Todavía no te han pedido precios. En cuanto aprobemos tu perfil, las personas podrán escribirte desde aquí.
          </p>
        ) : (
          <div className="divide-y divide-[#E5E7EB]">
            {incomingQuotes.map((q) => (
              <div key={q.id} className="py-4 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-xs text-[#6B7280]">
                      Cliente: <strong className="text-[#0F0F12]">{q.clientName}</strong> · {formatDateEs(q.eventDate)} ·{' '}
                      {q.estimatedGuests || '—'} invitados
                    </p>
                    <h3 className="mt-0.5 text-base font-bold text-[#0F0F12]">{q.eventName}</h3>
                    <p className="mt-1 text-xs text-[#6B7280]">Solicitud: {q.requestNotes}</p>
                  </div>
                  <div className="text-right">
                    <span className="text-xs font-bold text-[#D90479]">{q.status.toUpperCase()}</span>
                    {typeof q.proposedAmount === 'number' && (
                      <p className="font-mono text-base font-bold text-[#0F0F12] tabular-nums">
                        {formatMXN(q.proposedAmount)}
                      </p>
                    )}
                  </div>
                </div>

                {(q.status === 'requested' || q.status === 'quoted') && (
                  <div>
                    {replyQuoteId === q.id ? (
                      <form onSubmit={handleSendQuoteReply} className="rounded-xl border border-[#E5E7EB] bg-[#F5F5F7] p-4 space-y-3">
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                          <div>
                            <label className="block text-xs font-semibold text-[#0F0F12] mb-1">Monto total (MXN)</label>
                            <input
                              type="number"
                              min={1}
                              required
                              value={proposedAmount || ''}
                              onChange={(e) => setProposedAmount(Number(e.target.value))}
                              className="w-full min-h-[44px] rounded-xl border border-[#E5E7EB] bg-white px-3 text-sm tabular-nums focus:border-[#D90479] focus:outline-none"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-semibold text-[#0F0F12] mb-1">Anticipo requerido (MXN)</label>
                            <input
                              type="number"
                              min={0}
                              value={depositRequired || ''}
                              onChange={(e) => setDepositRequired(Number(e.target.value))}
                              className="w-full min-h-[44px] rounded-xl border border-[#E5E7EB] bg-white px-3 text-sm tabular-nums focus:border-[#D90479] focus:outline-none"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-semibold text-[#0F0F12] mb-1">Vigencia de oferta</label>
                            <input
                              type="date"
                              value={validUntil}
                              onChange={(e) => setValidUntil(e.target.value)}
                              className="w-full min-h-[44px] rounded-xl border border-[#E5E7EB] bg-white px-3 text-sm focus:border-[#D90479] focus:outline-none"
                            />
                          </div>
                        </div>
                        <textarea
                          rows={2}
                          required
                          maxLength={1200}
                          value={proposalDetails}
                          onChange={(e) => setProposalDetails(e.target.value)}
                          placeholder="Cuéntale qué incluye tu precio, horarios y condiciones..."
                          className="w-full rounded-xl border border-[#E5E7EB] bg-white p-3 text-xs focus:border-[#D90479] focus:outline-none"
                        />
                        <div className="flex items-center gap-2">
                          <button
                            type="submit"
                            disabled={sendingReply}
                            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#D90479] px-4 py-2 text-xs font-semibold text-white hover:bg-[#B80366]"
                          >
                            <Send className="h-3.5 w-3.5" />
                            {sendingReply ? 'Enviando...' : 'Enviar precio'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setReplyQuoteId(null)}
                            className="min-h-[40px] rounded-xl border-[1.5px] border-[#0F0F12] bg-white px-3.5 py-2 text-xs font-semibold text-[#0F0F12]"
                          >
                            Cancelar
                          </button>
                        </div>
                      </form>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setReplyQuoteId(q.id);
                          setProposedAmount(q.proposedAmount || 0);
                          setDepositRequired(q.depositRequired || 0);
                          setProposalDetails(q.proposalDetails || '');
                          setValidUntil(q.validUntil || '');
                        }}
                        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border-[1.5px] border-[#0F0F12] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#0F0F12] hover:bg-[#F5F5F7]"
                      >
                        <Send className="h-3.5 w-3.5 text-[#D90479]" />
                        {q.status === 'requested' ? 'Responder con precio' : 'Cambiar precio'}
                      </button>
                    )}
                  </div>
                )}

                {q.status === 'hired' && (() => {
                  const linkedContract = contracts.find((c) => c.quoteId === q.id);
                  if (linkedContract) {
                    return (
                      <div className="pt-1 flex flex-wrap items-center gap-2.5">
                        <button
                          type="button"
                          onClick={() => onOpenContracts?.(linkedContract.id)}
                          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#0F0F12] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#27272F]"
                        >
                          <FileCheck2 className="h-3.5 w-3.5 text-[#D90479]" />
                          Ver contrato · {linkedContract.folio} ({CONTRACT_STATUS_LABELS[linkedContract.status]})
                        </button>
                      </div>
                    );
                  }
                  return (
                    <div className="pt-1">
                      <button
                        type="button"
                        disabled={generatingForQuoteId === q.id || !user}
                        onClick={async () => {
                          if (!user) return;
                          setGeneratingForQuoteId(q.id);
                          try {
                            const res = await generateContractFromQuote({
                              quote: q,
                              actorUid: user.uid,
                              actorName: myProvider?.businessName || profile?.displayName || 'Proveedor',
                              actorRole: 'provider',
                              providerRecord: myProvider,
                              initialStatus: 'pending_provider',
                            });
                            onOpenContracts?.(res.contractId);
                          } finally {
                            setGeneratingForQuoteId(null);
                          }
                        }}
                        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border-[1.5px] border-[#0F0F12] bg-white px-4 py-1.5 text-xs font-semibold text-[#0F0F12] hover:bg-[#F5F5F7] disabled:opacity-60"
                      >
                        <FileCheck2 className="h-3.5 w-3.5 text-[#D90479]" />
                        {generatingForQuoteId === q.id ? 'Generando contrato...' : 'Generar contrato PDF'}
                      </button>
                    </div>
                  );
                })()}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Commercial Profile Editor */}
      <form onSubmit={handleSaveProvider} className="festiva-card rounded-2xl p-5 sm:p-6 space-y-5">
        <div className="flex items-center gap-2 border-b border-[#E5E7EB] pb-3">
          <Store className="h-5 w-5 text-[#D90479]" />
          <h2 className="font-display text-xl font-bold text-[#0F0F12]">Información de tu negocio</h2>
        </div>

        {saveMsg && (
          <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-900">
            <CheckCircle2 className="h-4 w-4 text-emerald-700 shrink-0" />
            <span>{saveMsg}</span>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-[#0F0F12] mb-1">Nombre comercial</label>
            <input
              type="text"
              required
              minLength={2}
              maxLength={120}
              value={businessName}
              onChange={(e) => setBusinessName(e.target.value)}
              placeholder="Ej. Jardín San Cristóbal"
              className="w-full min-h-[44px] rounded-xl border border-[#E5E7EB] bg-white px-3.5 text-sm focus:border-[#D90479] focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#0F0F12] mb-1">Categoría</label>
            <select
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              className="w-full min-h-[44px] rounded-xl border border-[#E5E7EB] bg-white px-3.5 text-sm focus:border-[#D90479] focus:outline-none"
            >
              {activeCategories.map((c) => (
                <option key={c.slug} value={c.slug}>{c.name}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#0F0F12] mb-1">Ciudad</label>
            <input
              type="text"
              required
              minLength={2}
              maxLength={80}
              value={city}
              onChange={(e) => setCity(e.target.value)}
              className="w-full min-h-[44px] rounded-xl border border-[#E5E7EB] bg-white px-3.5 text-sm focus:border-[#D90479] focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#0F0F12] mb-1">Estado</label>
            <input
              type="text"
              required
              minLength={2}
              maxLength={80}
              value={stateName}
              onChange={(e) => setStateName(e.target.value)}
              className="w-full min-h-[44px] rounded-xl border border-[#E5E7EB] bg-white px-3.5 text-sm focus:border-[#D90479] focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#0F0F12] mb-1">Zona o dirección de referencia</label>
            <input
              type="text"
              maxLength={160}
              value={addressArea}
              onChange={(e) => setAddressArea(e.target.value)}
              placeholder="Ej. Centro / Cobertura en todo Guanajuato"
              className="w-full min-h-[44px] rounded-xl border border-[#E5E7EB] bg-white px-3.5 text-sm focus:border-[#D90479] focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#0F0F12] mb-1">Precio desde (MXN)</label>
            <input
              type="number"
              min={0}
              required
              value={priceFrom}
              onChange={(e) => setPriceFrom(Number(e.target.value))}
              className="w-full min-h-[44px] rounded-xl border border-[#E5E7EB] bg-white px-3.5 text-sm tabular-nums focus:border-[#D90479] focus:outline-none"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-[#0F0F12] mb-1">
            Descripción de tu negocio (mín. 10 caracteres)
          </label>
          <textarea
            rows={3}
            required
            minLength={10}
            maxLength={1500}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Describe tu experiencia, capacidad, estilo y qué te distingue..."
            className="w-full rounded-xl border border-[#E5E7EB] bg-white p-3.5 text-sm focus:border-[#D90479] focus:outline-none"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-[#0F0F12] mb-1.5">Fotografía principal</label>
          <div className="grid grid-cols-5 gap-2.5">
            {CURATED_COVERS.map((cov) => (
              <button
                key={cov.id}
                type="button"
                onClick={() => setCoverImage(cov.url)}
                className={`overflow-hidden rounded-xl border-2 h-14 transition-all ${
                  coverImage === cov.url ? 'border-[#D90479] ring-2 ring-[#FDF2F8]' : 'border-transparent opacity-80 hover:opacity-100'
                }`}
              >
                <img src={cov.url} alt={cov.label} referrerPolicy="no-referrer" className="h-full w-full object-cover" />
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-[#0F0F12] mb-1">Lista de servicios (uno por línea)</label>
            <textarea
              rows={4}
              value={servicesText}
              onChange={(e) => setServicesText(e.target.value)}
              placeholder={'Renta de mobiliario\nCoordinador en sitio\nIluminación cálida'}
              className="w-full rounded-xl border border-[#E5E7EB] bg-white p-3 text-xs focus:border-[#D90479] focus:outline-none"
            />
          </div>
          <div className="space-y-3">
            <div>
              <label className="block text-xs font-semibold text-[#0F0F12] mb-1">Teléfono comercial</label>
              <input
                type="tel"
                maxLength={30}
                value={contactPhone}
                onChange={(e) => setContactPhone(e.target.value)}
                className="w-full min-h-[42px] rounded-xl border border-[#E5E7EB] bg-white px-3 text-xs focus:border-[#D90479] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#0F0F12] mb-1">WhatsApp</label>
              <input
                type="tel"
                maxLength={30}
                value={whatsapp}
                onChange={(e) => setWhatsapp(e.target.value)}
                className="w-full min-h-[42px] rounded-xl border border-[#E5E7EB] bg-white px-3 text-xs focus:border-[#D90479] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#0F0F12] mb-1">Correo de contacto</label>
              <input
                type="email"
                maxLength={160}
                value={contactEmail}
                onChange={(e) => setContactEmail(e.target.value)}
                className="w-full min-h-[42px] rounded-xl border border-[#E5E7EB] bg-white px-3 text-xs focus:border-[#D90479] focus:outline-none"
              />
            </div>
          </div>
        </div>

        {/* Packages Builder */}
        <div className="rounded-xl border border-[#E5E7EB] bg-[#F5F5F7] p-4 space-y-3">
          <h3 className="text-sm font-bold text-[#0F0F12]">Paquetes comerciales ({packages.length}/12)</h3>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
            <input
              type="text"
              value={pkgName}
              onChange={(e) => setPkgName(e.target.value)}
              placeholder="Nombre paquete"
              className="min-h-[42px] rounded-xl border border-[#E5E7EB] bg-white px-3 text-xs"
            />
            <input
              type="number"
              value={pkgPrice || ''}
              onChange={(e) => setPkgPrice(Number(e.target.value))}
              placeholder="Precio MXN"
              className="min-h-[42px] rounded-xl border border-[#E5E7EB] bg-white px-3 text-xs tabular-nums"
            />
            <input
              type="text"
              value={pkgDesc}
              onChange={(e) => setPkgDesc(e.target.value)}
              placeholder="Descripción breve"
              className="min-h-[42px] rounded-xl border border-[#E5E7EB] bg-white px-3 text-xs"
            />
            <button
              type="button"
              onClick={handleAddPackage}
              className="inline-flex min-h-[42px] items-center justify-center gap-1 rounded-xl bg-[#0F0F12] px-3 text-xs font-semibold text-white hover:bg-[#1F1F26]"
            >
              <Plus className="h-3.5 w-3.5" />
              Añadir paquete
            </button>
          </div>
          {packages.length > 0 && (
            <ul className="divide-y divide-[#E5E7EB] bg-white rounded-xl border border-[#E5E7EB] px-3.5">
              {packages.map((p, idx) => (
                <li key={idx} className="py-2.5 flex items-center justify-between text-xs">
                  <span className="text-[#0F0F12]">
                    <strong>{p.name}</strong> · {formatMXN(p.price)}{' '}
                    {p.description ? `— ${p.description}` : ''}
                  </span>
                  <button
                    type="button"
                    onClick={() => setPackages((prev) => prev.filter((_, i) => i !== idx))}
                    className="p-1.5 text-[#6B7280] hover:text-red-700"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Availability Calendar */}
        <div className="rounded-xl border border-[#E5E7EB] bg-[#F5F5F7] p-4 space-y-3">
          <h3 className="text-sm font-bold text-[#0F0F12] flex items-center gap-1.5">
            <Calendar className="h-4 w-4 text-[#D90479]" />
            Disponibilidad y fechas bloqueadas
          </h3>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="date"
              value={newBlockedDate}
              onChange={(e) => setNewBlockedDate(e.target.value)}
              className="min-h-[42px] rounded-xl border border-[#E5E7EB] bg-white px-3 text-xs"
            />
            <button
              type="button"
              onClick={handleAddBlockedDate}
              className="min-h-[42px] rounded-xl border-[1.5px] border-[#0F0F12] bg-white px-3.5 text-xs font-semibold text-[#0F0F12] hover:bg-[#EAECEF]"
            >
              Bloquear fecha
            </button>
            <input
              type="text"
              maxLength={400}
              value={availabilityNotes}
              onChange={(e) => setAvailabilityNotes(e.target.value)}
              placeholder="Notas de horario o anticipación mínima..."
              className="flex-1 min-w-[200px] min-h-[42px] rounded-xl border border-[#E5E7EB] bg-white px-3 text-xs"
            />
          </div>
          {blockedDates.length > 0 && (
            <div className="flex flex-wrap gap-2 text-xs">
              {blockedDates.map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setBlockedDates((prev) => prev.filter((x) => x !== d))}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-white px-2.5 py-1 hover:bg-red-50"
                >
                  <span>{formatDateEs(d)}</span>
                  <span className="text-red-700 font-bold">×</span>
                </button>
              ))}
            </div>
          )}
        </div>

        <button
          type="submit"
          disabled={saving}
          className="min-h-[48px] rounded-2xl bg-[#D90479] px-6 py-2.5 text-sm font-semibold text-white hover:bg-[#B80366] disabled:opacity-60 transition-colors"
        >
          {saving ? 'Guardando...' : myProvider ? 'Guardar cambios' : 'Enviar para publicar'}
        </button>
      </form>
    </div>
  );
};
