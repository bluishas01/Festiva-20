import React, { useEffect, useMemo, useState } from 'react';
import {
  collection,
  onSnapshot,
  query,
  where,
} from 'firebase/firestore';
import {
  FileText,
  ShieldCheck,
  Download,
  Share2,
  CheckCircle2,
  Clock,
  Lock,
  Edit3,
  AlertTriangle,
  History,
  XCircle,
  Check,
  Copy,
  RefreshCw,
  Scale,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { useAuth } from '../context/AuthContext';
import {
  CONTRACT_STATUS_LABELS,
  FESTIVA_COMMISSION_RATE,
  formatMoneyMXN,
} from '../lib/contractEngine';
import {
  cancelContractWithSplit,
  downloadContractPdf,
  emitNewContractVersion,
  generateContractFromQuote,
  previewCancellationSplit,
  promoteDraftToPending,
  submitElectronicAcceptance,
  updateContractLifecycleState,
  verifyContractIntegrityServer,
} from '../lib/contractService';
import {
  formatDateEs,
  type CancellationSplitResult,
  type ContractAcceptance,
  type ContractEvent,
  type ContractPartyRole,
  type ContractRecord,
  type ContractStatus,
  type ContractVersion,
  type FestivaEvent,
  type ProviderProfile,
  type Quote,
} from '../types/festiva';
import { EmptyState, ErrorBanner } from './UIStates';

interface ContractsHubProps {
  contracts: ContractRecord[];
  quotes: Quote[];
  events: FestivaEvent[];
  providers: ProviderProfile[];
  initialContractId?: string | null;
  onNavigateQuotes?: () => void;
}

const STATUS_BADGE_STYLES: Record<ContractStatus, string> = {
  draft: 'bg-zinc-100 text-zinc-700 border-zinc-200',
  pending_provider: 'bg-amber-50 text-amber-800 border-amber-200',
  pending_client: 'bg-amber-50 text-amber-800 border-amber-200',
  formalized: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  modified: 'bg-[#FDF2F8] text-[#D90479] border-[#D90479]/30',
  cancelled: 'bg-red-50 text-red-800 border-red-200',
  completed: 'bg-[#0F0F12] text-white border-[#0F0F12]',
  disputed: 'bg-orange-50 text-orange-800 border-orange-300',
};

export const ContractsHub: React.FC<ContractsHubProps> = ({
  contracts,
  quotes,
  events,
  providers,
  initialContractId = null,
  onNavigateQuotes,
}) => {
  const { user, profile } = useAuth();
  const [selectedContractId, setSelectedContractId] = useState<string | null>(initialContractId);
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'formalized' | 'closed'>('all');
  const [searchTerm, setSearchTerm] = useState('');

  // Selected contract related immutable records
  const [versions, setVersions] = useState<ContractVersion[]>([]);
  const [acceptances, setAcceptances] = useState<ContractAcceptance[]>([]);
  const [auditEvents, setAuditEvents] = useState<ContractEvent[]>([]);
  const [viewingVersionNum, setViewingVersionNum] = useState<number | null>(null);
  const [activePanelTab, setActivePanelTab] = useState<'document' | 'history'>('document');
  const [showCanonicalRaw, setShowCanonicalRaw] = useState(false);

  // Electronic acceptance checkboxes (MUST start false / NEVER preselected)
  const [checkboxAck, setCheckboxAck] = useState(false);
  const [expressConsentAck, setExpressConsentAck] = useState(false);
  const [legalDisclaimerAck, setLegalDisclaimerAck] = useState(false);
  const [advancedSigInput, setAdvancedSigInput] = useState('');
  const [submittingAcceptance, setSubmittingAcceptance] = useState(false);

  // Amendment / new version modal
  const [showAmendModal, setShowAmendModal] = useState(false);
  const [amendSummary, setAmendSummary] = useState('');
  const [amendDesc, setAmendDesc] = useState('');
  const [amendDate, setAmendDate] = useState('');
  const [amendTime, setAmendTime] = useState('');
  const [amendLocation, setAmendLocation] = useState('');
  const [amendTotal, setAmendTotal] = useState(0);
  const [amendDeposit, setAmendDeposit] = useState(0);
  const [amendPolicy, setAmendPolicy] = useState('');
  const [amendTerms, setAmendTerms] = useState('');
  const [amendAdvSig, setAmendAdvSig] = useState('');
  const [submittingAmend, setSubmittingAmend] = useState(false);

  // Cancellation modal
  const [showCancelModal, setShowCancelModal] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelCoveredAmount, setCancelCoveredAmount] = useState(0);
  const [cancelForceMajeure, setCancelForceMajeure] = useState(false);
  const [cancelPreview, setCancelPreview] = useState<CancellationSplitResult | null>(null);
  const [calculatingSplit, setCalculatingSplit] = useState(false);
  const [submittingCancel, setSubmittingCancel] = useState(false);

  // Dispute modal
  const [showDisputeModal, setShowDisputeModal] = useState(false);
  const [disputeReason, setDisputeReason] = useState('');

  // Status feedback
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [shareCopied, setShareCopied] = useState(false);
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [integrityResult, setIntegrityResult] = useState<{
    valid: boolean;
    storedSha256: string;
    computedFromFieldsSha256: string;
    verifiedAtIso: string;
  } | null>(null);
  const [verifyingIntegrity, setVerifyingIntegrity] = useState(false);
  const [generatingMissingId, setGeneratingMissingId] = useState<string | null>(null);

  useEffect(() => {
    if (initialContractId) {
      setSelectedContractId(initialContractId);
    }
  }, [initialContractId]);

  const sortedContracts = useMemo(() => {
    return [...contracts].sort((a, b) => (b.generatedAtIso || '').localeCompare(a.generatedAtIso || ''));
  }, [contracts]);

  const filteredContracts = useMemo(() => {
    return sortedContracts.filter((c) => {
      if (statusFilter === 'pending') {
        if (!['draft', 'pending_provider', 'pending_client', 'modified'].includes(c.status)) return false;
      } else if (statusFilter === 'formalized') {
        if (c.status !== 'formalized') return false;
      } else if (statusFilter === 'closed') {
        if (!['cancelled', 'completed', 'disputed'].includes(c.status)) return false;
      }
      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase();
        const hit =
          c.folio.toLowerCase().includes(q) ||
          c.eventName.toLowerCase().includes(q) ||
          c.providerBusinessName.toLowerCase().includes(q) ||
          c.clientName.toLowerCase().includes(q) ||
          c.serviceCategory.toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [sortedContracts, statusFilter, searchTerm]);

  const selectedContract = useMemo(() => {
    if (selectedContractId) {
      const found = sortedContracts.find((c) => c.id === selectedContractId);
      if (found) return found;
    }
    return filteredContracts[0] || sortedContracts[0] || null;
  }, [sortedContracts, filteredContracts, selectedContractId]);

  // Hired quotes that do not yet have a generated contract (for seamless back-compat generation)
  const hiredQuotesWithoutContract = useMemo(() => {
    const existingQuoteIds = new Set(contracts.map((c) => c.quoteId));
    return quotes.filter((q) => q.status === 'hired' && !existingQuoteIds.has(q.id));
  }, [quotes, contracts]);

  // Reset acceptance checkboxes whenever selected contract or version changes (never preselected)
  useEffect(() => {
    setCheckboxAck(false);
    setExpressConsentAck(false);
    setLegalDisclaimerAck(false);
    setAdvancedSigInput('');
    setIntegrityResult(null);
    setViewingVersionNum(selectedContract?.currentVersion ?? null);
  }, [selectedContract?.id, selectedContract?.currentVersion]);

  // Subscribe to versions, acceptances & audit events for the selected contract
  useEffect(() => {
    if (!user || !selectedContract) {
      setVersions([]);
      setAcceptances([]);
      setAuditEvents([]);
      return;
    }

    const cid = selectedContract.id;
    const partyField = selectedContract.clientId === user.uid ? 'clientId' : 'providerOwnerId';

    const unsubVer = onSnapshot(
      query(collection(db, 'contractVersions'), where(partyField, '==', user.uid), where('contractId', '==', cid)),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<ContractVersion, 'id'>) }))
          .sort((a, b) => b.versionNumber - a.versionNumber);
        setVersions(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'contractVersions')
    );

    const unsubAcc = onSnapshot(
      query(collection(db, 'contractAcceptances'), where(partyField, '==', user.uid), where('contractId', '==', cid)),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<ContractAcceptance, 'id'>) }))
          .sort((a, b) => (b.acceptedAtIso || '').localeCompare(a.acceptedAtIso || ''));
        setAcceptances(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'contractAcceptances')
    );

    const unsubEv = onSnapshot(
      query(collection(db, 'contractEvents'), where(partyField, '==', user.uid), where('contractId', '==', cid)),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<ContractEvent, 'id'>) }))
          .sort((a, b) => {
            const ta = (a.createdAt as { seconds?: number } | undefined)?.seconds || 0;
            const tb = (b.createdAt as { seconds?: number } | undefined)?.seconds || 0;
            return tb - ta;
          });
        setAuditEvents(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'contractEvents')
    );

    return () => {
      unsubVer();
      unsubAcc();
      unsubEv();
    };
  }, [user, selectedContract?.id]);

  // Live preview of split cancellation calculation inside cancellation modal
  useEffect(() => {
    if (!showCancelModal || !selectedContract || !user) return;
    const role: 'client' | 'provider' = selectedContract.clientId === user.uid ? 'client' : 'provider';
    let cancelled = false;
    setCalculatingSplit(true);
    previewCancellationSplit({
      contract: selectedContract,
      amountCovered: cancelCoveredAmount,
      cancelledByRole: role,
      mutualForceMajeure: cancelForceMajeure,
    })
      .then((res) => {
        if (!cancelled) setCancelPreview(res);
      })
      .catch(() => {
        if (!cancelled) setCancelPreview(null);
      })
      .finally(() => {
        if (!cancelled) setCalculatingSplit(false);
      });
    return () => {
      cancelled = true;
    };
  }, [showCancelModal, selectedContract?.id, cancelCoveredAmount, cancelForceMajeure, user]);

  const activeVersionObj = useMemo(() => {
    if (!selectedContract) return null;
    const targetVer = viewingVersionNum ?? selectedContract.currentVersion;
    return versions.find((v) => v.versionNumber === targetVer) || versions[0] || null;
  }, [versions, selectedContract, viewingVersionNum]);

  const userPartyRole: ContractPartyRole | null = useMemo(() => {
    if (!user || !selectedContract) return null;
    if (selectedContract.clientId === user.uid) return 'client';
    if (selectedContract.providerOwnerId === user.uid) return 'provider';
    return null;
  }, [user, selectedContract]);

  const isViewingCurrentVersion =
    Boolean(selectedContract) &&
    (viewingVersionNum === null || viewingVersionNum === selectedContract?.currentVersion);

  const hasFirstAcceptanceOnCurrent = Boolean(
    selectedContract &&
      (selectedContract.clientAcceptedVersion === selectedContract.currentVersion ||
        selectedContract.providerAcceptedVersion === selectedContract.currentVersion)
  );

  const userAlreadyAcceptedCurrent = Boolean(
    selectedContract &&
      userPartyRole &&
      (userPartyRole === 'client'
        ? selectedContract.clientAcceptedVersion === selectedContract.currentVersion
        : selectedContract.providerAcceptedVersion === selectedContract.currentVersion)
  );

  const canUserAcceptCurrent = Boolean(
    selectedContract &&
      userPartyRole &&
      isViewingCurrentVersion &&
      !userAlreadyAcceptedCurrent &&
      selectedContract.status !== 'draft' &&
      selectedContract.status !== 'cancelled' &&
      selectedContract.status !== 'completed'
  );

  const actorDisplayName = profile?.displayName || user?.displayName || user?.email || 'Usuario FESTIVA';

  async function handleGenerateFromExistingQuote(q: Quote) {
    if (!user) return;
    setGeneratingMissingId(q.id);
    setErrorMsg(null);
    setNotice(null);
    try {
      const ev = events.find((e) => e.id === q.eventId) || null;
      const prov = providers.find((p) => p.id === q.providerId) || null;
      const role = q.clientId === user.uid ? 'client' : 'provider';
      const created = await generateContractFromQuote({
        quote: q,
        actorUid: user.uid,
        actorName: actorDisplayName,
        actorRole: role,
        clientProfile: role === 'client' ? profile : null,
        clientEmailFallback: role === 'client' ? user.email || '' : '',
        eventRecord: ev,
        providerRecord: prov,
      });
      setSelectedContractId(created.contractId);
      setNotice(`Contrato ${created.folio} generado automáticamente con huella SHA-256.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No pudimos generar el contrato.');
    } finally {
      setGeneratingMissingId(null);
    }
  }

  async function handleSubmitAcceptance(e: React.FormEvent) {
    e.preventDefault();
    if (!user || !selectedContract || !activeVersionObj || !userPartyRole) return;
    if (!checkboxAck || !expressConsentAck) {
      setErrorMsg('Debes marcar ambas casillas de verificación para confirmar tu consentimiento electrónico.');
      return;
    }

    setSubmittingAcceptance(true);
    setErrorMsg(null);
    setNotice(null);
    try {
      const result = await submitElectronicAcceptance({
        contract: selectedContract,
        version: activeVersionObj,
        partyRole: userPartyRole,
        actorUid: user.uid,
        actorName: actorDisplayName,
        checkboxConfirmed: checkboxAck,
        expressConsentConfirmed: expressConsentAck,
        legalDisclaimerAck,
        advancedSignatureRef: advancedSigInput,
      });
      setNotice(
        result.formalized
          ? `¡Contrato ${selectedContract.folio} v${selectedContract.currentVersion} FORMALIZADO! Ambas partes han aceptado electrónicamente.`
          : `Aceptación electrónica registrada (${result.acceptedAtIso}). Falta la aceptación de la otra parte para formalizar.`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error al registrar tu aceptación electrónica.');
    } finally {
      setSubmittingAcceptance(false);
    }
  }

  function openAmendModal() {
    if (!selectedContract) return;
    setAmendSummary('');
    setAmendDesc(selectedContract.serviceDescription);
    setAmendDate(selectedContract.eventDate);
    setAmendTime(selectedContract.eventTime || '');
    setAmendLocation(selectedContract.eventLocation);
    setAmendTotal(selectedContract.totalAmount);
    setAmendDeposit(selectedContract.depositAmount);
    setAmendPolicy(selectedContract.cancellationPolicySummary);
    setAmendTerms(selectedContract.termsAndObligations);
    setAmendAdvSig(selectedContract.advancedSignatureOption || '');
    setShowAmendModal(true);
  }

  async function handleSubmitAmendment(e: React.FormEvent) {
    e.preventDefault();
    if (!user || !selectedContract || !userPartyRole) return;
    if (amendSummary.trim().length < 3) {
      setErrorMsg('Describe brevemente el motivo del cambio para emitir la nueva versión.');
      return;
    }
    setSubmittingAmend(true);
    setErrorMsg(null);
    try {
      const res = await emitNewContractVersion({
        contract: selectedContract,
        actorUid: user.uid,
        actorName: actorDisplayName,
        actorRole: userPartyRole,
        changeSummary: amendSummary,
        updates: {
          serviceDescription: amendDesc,
          eventDate: amendDate,
          eventTime: amendTime,
          eventLocation: amendLocation,
          totalAmount: amendTotal,
          depositAmount: amendDeposit,
          cancellationPolicySummary: amendPolicy,
          termsAndObligations: amendTerms,
          advancedSignatureOption: amendAdvSig,
        },
      });
      setShowAmendModal(false);
      setNotice(
        `Nueva versión v${res.nextVersion} generada (SHA-256: ${res.documentSha256.slice(0, 12)}...). Se reiniciaron las firmas y se notificó a la otra parte.`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo emitir la nueva versión.');
    } finally {
      setSubmittingAmend(false);
    }
  }

  function openCancelModal() {
    if (!selectedContract) return;
    setCancelReason('');
    setCancelCoveredAmount(selectedContract.depositAmount);
    setCancelForceMajeure(false);
    setShowCancelModal(true);
  }

  async function handleConfirmCancel(e: React.FormEvent) {
    e.preventDefault();
    if (!user || !selectedContract || !userPartyRole) return;
    if (cancelReason.trim().length < 4) {
      setErrorMsg('Indica el motivo de cancelación (mínimo 4 caracteres).');
      return;
    }
    setSubmittingCancel(true);
    setErrorMsg(null);
    try {
      const split = await cancelContractWithSplit({
        contract: selectedContract,
        actorUid: user.uid,
        actorName: actorDisplayName,
        cancelledByRole: userPartyRole,
        cancellationReason: cancelReason,
        amountCovered: cancelCoveredAmount,
        mutualForceMajeure: cancelForceMajeure,
      });
      setShowCancelModal(false);
      setNotice(
        `Contrato cancelado. Desglose registrado — Cliente: ${formatMoneyMXN(split.splitClientRefund)} · Proveedor: ${formatMoneyMXN(split.splitProviderPayout)} · Plataforma FESTIVA: ${formatMoneyMXN(split.splitPlatformFee)}.`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo cancelar el contrato.');
    } finally {
      setSubmittingCancel(false);
    }
  }

  async function handleDownloadPdf() {
    if (!selectedContract) return;
    setDownloadingPdf(true);
    setErrorMsg(null);
    try {
      await downloadContractPdf({
        contract: selectedContract,
        version: activeVersionObj,
        acceptances,
        actorUid: user?.uid,
        actorName: actorDisplayName,
        actorRole: userPartyRole || 'client',
      });
      setNotice(`PDF del contrato ${selectedContract.folio} v${activeVersionObj?.versionNumber ?? selectedContract.currentVersion} descargado.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No pudimos descargar el PDF.');
    } finally {
      setDownloadingPdf(false);
    }
  }

  async function handleVerifyIntegrity() {
    if (!selectedContract || !activeVersionObj) return;
    setVerifyingIntegrity(true);
    setErrorMsg(null);
    try {
      const res = await verifyContractIntegrityServer({
        contract: selectedContract,
        version: activeVersionObj,
      });
      setIntegrityResult(res);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error al verificar la huella SHA-256.');
    } finally {
      setVerifyingIntegrity(false);
    }
  }

  async function handleShareControlledLink() {
    if (!selectedContract) return;
    const shareUrl = `${window.location.origin}/?contrato=${encodeURIComponent(selectedContract.id)}#contratos`;
    const summaryText = `Contrato Digital FESTIVA · Folio ${selectedContract.folio} (v${selectedContract.currentVersion}) · ${selectedContract.eventName} · Acceso privado exclusivo para las partes participantes: ${shareUrl}`;
    try {
      if (navigator.share) {
        await navigator.share({
          title: `Contrato FESTIVA ${selectedContract.folio}`,
          text: `Revisa y firma el contrato digital ${selectedContract.folio} en FESTIVA.`,
          url: shareUrl,
        });
      } else {
        await navigator.clipboard?.writeText(summaryText);
      }
      setShareCopied(true);
      setTimeout(() => setShareCopied(false), 2500);
    } catch {
      await navigator.clipboard?.writeText(shareUrl).catch(() => {});
      setShareCopied(true);
      setTimeout(() => setShareCopied(false), 2500);
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#E5E7EB] pb-5">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.06em] text-[#D90479]">
            Contratos digitales FESTIVA
          </p>
          <h1 className="mt-1.5 font-display text-2xl sm:text-3xl font-bold text-[#0F0F12]">
            Acuerdos, firmas y PDF
          </h1>
          <p className="mt-1 text-sm text-[#6B7280]">
            Cada contratación confirmada genera un contrato individual con huella SHA-256, historial de versiones y aceptación electrónica de ambas partes.
          </p>
        </div>

        <div className="flex items-center gap-2 text-xs text-[#6B7280]">
          <ShieldCheck className="h-4 w-4 text-[#D90479]" />
          <span>Acceso privado exclusivo para cliente y proveedor</span>
        </div>
      </div>

      {errorMsg && (
        <ErrorBanner
          title="No pudimos completar la acción"
          message={errorMsg}
          onDismiss={() => setErrorMsg(null)}
        />
      )}

      {notice && (
        <div className="flex items-center gap-2.5 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-900">
          <CheckCircle2 className="h-4 w-4 text-emerald-700 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {/* Pending generation banner for already-hired quotes */}
      {hiredQuotesWithoutContract.length > 0 && (
        <div className="festiva-card rounded-2xl border-[#D90479]/30 bg-[#FDF2F8]/50 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs font-bold text-[#0F0F12]">
                Contrataciones confirmadas pendientes de generar contrato ({hiredQuotesWithoutContract.length})
              </p>
              <p className="text-xs text-[#6B7280]">
                Genera su contrato digital individual v1 sin modificar los datos de la contratación original.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {hiredQuotesWithoutContract.map((q) => (
              <button
                key={q.id}
                type="button"
                disabled={generatingMissingId === q.id}
                onClick={() => handleGenerateFromExistingQuote(q)}
                className="inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-[#D90479] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#B80366] disabled:opacity-60 transition-colors"
              >
                <FileText className="h-3.5 w-3.5" />
                {generatingMissingId === q.id
                  ? 'Generando...'
                  : `Generar contrato · ${q.providerName} (${q.eventName})`}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Filter & Search Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-center gap-1 rounded-2xl bg-[#EAECEF] p-1 w-fit overflow-x-auto max-w-full">
          {[
            { id: 'all', label: `Todos (${sortedContracts.length})` },
            { id: 'pending', label: 'Por firmar' },
            { id: 'formalized', label: 'Formalizados' },
            { id: 'closed', label: 'Cancelados / Otros' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setStatusFilter(t.id as typeof statusFilter)}
              className={`min-h-[38px] rounded-xl px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                statusFilter === t.id ? 'bg-[#0F0F12] text-white' : 'text-[#6B7280] hover:text-[#0F0F12]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <input
          type="search"
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          placeholder="Buscar por folio FST-, evento o proveedor..."
          className="w-full md:w-72 min-h-[42px] rounded-xl border border-[#E5E7EB] bg-white px-3.5 text-xs text-[#0F0F12] focus:border-[#D90479] focus:outline-none"
        />
      </div>

      {sortedContracts.length === 0 ? (
        <EmptyState
          icon={FileText}
          title="Todavía no tienes contratos digitales"
          description="Cuando confirmes una contratación en Cotizaciones, aquí aparecerá automáticamente el contrato individual listo para revisar, aceptar y descargar en PDF."
          actionLabel={onNavigateQuotes ? 'Ir a Cotizaciones' : undefined}
          onAction={onNavigateQuotes}
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Column: Contract List */}
          <div className="lg:col-span-4 space-y-3">
            {filteredContracts.length === 0 ? (
              <div className="festiva-card rounded-2xl p-6 text-center text-xs text-[#6B7280]">
                No hay contratos que coincidan con este filtro.
              </div>
            ) : (
              filteredContracts.map((c) => {
                const isSelected = selectedContract?.id === c.id;
                const roleLabel = c.clientId === user?.uid ? 'Eres Cliente' : 'Eres Proveedor';
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setSelectedContractId(c.id)}
                    className={`w-full text-left rounded-2xl border p-4 transition-all space-y-2 ${
                      isSelected
                        ? 'border-[#D90479] bg-white ring-2 ring-[#FDF2F8] shadow-sm'
                        : 'border-[#E5E7EB] bg-white hover:border-[#0F0F12]/40'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-bold text-[#0F0F12]">{c.folio}</span>
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                          STATUS_BADGE_STYLES[c.status]
                        }`}
                      >
                        {CONTRACT_STATUS_LABELS[c.status]}
                      </span>
                    </div>
                    <div>
                      <h3 className="text-sm font-bold text-[#0F0F12] truncate">{c.providerBusinessName}</h3>
                      <p className="text-xs text-[#6B7280] truncate">
                        {c.eventName} · {formatDateEs(c.eventDate)}
                      </p>
                    </div>
                    <div className="flex items-center justify-between pt-2 border-t border-[#E5E7EB] text-xs">
                      <span className="text-[#6B7280]">
                        v{c.currentVersion} · {roleLabel}
                      </span>
                      <span className="font-mono font-bold text-[#D90479] tabular-nums">
                        {formatMoneyMXN(c.totalAmount)}
                      </span>
                    </div>
                  </button>
                );
              })
            )}
          </div>

          {/* Right Column: Contract Viewer & Actions */}
          {selectedContract && (
            <div className="lg:col-span-8 space-y-5">
              {/* Contract Summary Header Card */}
              <div className="festiva-card rounded-3xl p-5 sm:p-6 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#E5E7EB] pb-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-bold text-[#D90479]">
                        {selectedContract.folio}
                      </span>
                      <span className="text-xs text-[#6B7280]">·</span>
                      <span className="font-mono text-xs font-semibold text-[#0F0F12]">
                        Versión v{viewingVersionNum ?? selectedContract.currentVersion}
                      </span>
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                          STATUS_BADGE_STYLES[selectedContract.status]
                        }`}
                      >
                        {CONTRACT_STATUS_LABELS[selectedContract.status]}
                      </span>
                    </div>
                    <h2 className="mt-1.5 font-display text-xl sm:text-2xl font-bold text-[#0F0F12]">
                      {selectedContract.providerBusinessName} — {selectedContract.eventName}
                    </h2>
                    <p className="mt-1 text-xs text-[#6B7280]">
                      Cliente: <strong className="text-[#0F0F12]">{selectedContract.clientName}</strong> · Contratación:{' '}
                      <span className="font-mono">{selectedContract.quoteId}</span>
                    </p>
                  </div>

                  {/* Primary Document Actions */}
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleDownloadPdf}
                      disabled={downloadingPdf}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#0F0F12] px-4 py-2 text-xs font-semibold text-white hover:bg-[#27272F] disabled:opacity-60 transition-colors"
                    >
                      <Download className="h-3.5 w-3.5" />
                      {downloadingPdf ? 'Generando PDF...' : 'Descargar PDF'}
                    </button>
                    <button
                      type="button"
                      onClick={handleShareControlledLink}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#E5E7EB] bg-white px-3.5 py-2 text-xs font-semibold text-[#0F0F12] hover:bg-[#F5F5F7] transition-colors"
                    >
                      {shareCopied ? <Check className="h-3.5 w-3.5 text-emerald-700" /> : <Share2 className="h-3.5 w-3.5" />}
                      {shareCopied ? 'Enlace privado copiado' : 'Compartir'}
                    </button>
                    <button
                      type="button"
                      onClick={handleVerifyIntegrity}
                      disabled={verifyingIntegrity || !activeVersionObj}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#E5E7EB] bg-white px-3.5 py-2 text-xs font-semibold text-[#0F0F12] hover:bg-[#F5F5F7] disabled:opacity-60 transition-colors"
                    >
                      <ShieldCheck className="h-3.5 w-3.5 text-[#D90479]" />
                      {verifyingIntegrity ? 'Verificando...' : 'Verificar SHA-256'}
                    </button>
                  </div>
                </div>

                {/* Integrity Verification Result Banner */}
                {integrityResult && (
                  <div
                    className={`rounded-2xl border p-3.5 text-xs space-y-1 ${
                      integrityResult.valid
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                        : 'border-red-300 bg-red-50 text-red-900'
                    }`}
                  >
                    <p className="font-bold flex items-center gap-1.5">
                      {integrityResult.valid ? (
                        <>
                          <CheckCircle2 className="h-4 w-4 text-emerald-700" />
                          Integridad verificada: el documento coincide exactamente con su huella SHA-256.
                        </>
                      ) : (
                        <>
                          <AlertTriangle className="h-4 w-4 text-red-700" />
                          Alerta de integridad: la huella SHA-256 recalculada no coincide con la almacenada.
                        </>
                      )}
                    </p>
                    <p className="font-mono text-[11px] break-all">
                      SHA-256 almacenado: {integrityResult.storedSha256}
                    </p>
                    <p className="font-mono text-[11px] break-all">
                      SHA-256 calculado: {integrityResult.computedFromFieldsSha256}
                    </p>
                  </div>
                )}

                {/* Dual Acceptance Status Strip */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="rounded-2xl border border-[#E5E7EB] bg-[#F5F5F7] p-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-[#0F0F12]">Aceptación del Cliente</span>
                      {selectedContract.clientAcceptedVersion === selectedContract.currentVersion ? (
                        <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Aceptado (v{selectedContract.currentVersion})
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-700">
                          <Clock className="h-3.5 w-3.5" />
                          Pendiente
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-[11px] text-[#6B7280] truncate">
                      {selectedContract.clientName}
                      {selectedContract.clientAcceptedAtIso
                        ? ` · ${selectedContract.clientAcceptedAtIso}`
                        : ''}
                    </p>
                  </div>

                  <div className="rounded-2xl border border-[#E5E7EB] bg-[#F5F5F7] p-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-[#0F0F12]">Aceptación del Proveedor</span>
                      {selectedContract.providerAcceptedVersion === selectedContract.currentVersion ? (
                        <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Aceptado (v{selectedContract.currentVersion})
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-700">
                          <Clock className="h-3.5 w-3.5" />
                          Pendiente
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-[11px] text-[#6B7280] truncate">
                      {selectedContract.providerBusinessName}
                      {selectedContract.providerAcceptedAtIso
                        ? ` · ${selectedContract.providerAcceptedAtIso}`
                        : ''}
                    </p>
                  </div>
                </div>

                {/* Immutability Notice & Secondary Lifecycle Actions */}
                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <div className="flex items-center gap-2 text-xs text-[#6B7280]">
                    <Lock className="h-3.5 w-3.5 text-[#D90479] shrink-0" />
                    <span>
                      {hasFirstAcceptanceOnCurrent
                        ? `Versión v${selectedContract.currentVersion} bloqueada tras aceptación. Toda modificación genera una nueva versión.`
                        : 'Cualquier ajuste comercial generará una nueva versión auditable.'}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {selectedContract.status === 'draft' && userPartyRole && (
                      <button
                        type="button"
                        onClick={() =>
                          promoteDraftToPending({
                            contract: selectedContract,
                            actorUid: user!.uid,
                            actorName: actorDisplayName,
                            actorRole: userPartyRole,
                          })
                        }
                        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#D90479] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#B80366]"
                      >
                        Enviar para firmas
                      </button>
                    )}

                    {!(selectedContract.status === 'cancelled' || selectedContract.status === 'completed') && (
                      <>
                        <button
                          type="button"
                          onClick={openAmendModal}
                          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[#0F0F12] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#0F0F12] hover:bg-[#F5F5F7]"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                          {hasFirstAcceptanceOnCurrent ? 'Generar nueva versión' : 'Modificar condiciones'}
                        </button>
                        <button
                          type="button"
                          onClick={openCancelModal}
                          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-red-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50"
                        >
                          <XCircle className="h-3.5 w-3.5" />
                          Cancelar contrato
                        </button>
                      </>
                    )}

                    {selectedContract.status === 'formalized' && userPartyRole && (
                      <button
                        type="button"
                        onClick={async () => {
                          await updateContractLifecycleState({
                            contract: selectedContract,
                            nextStatus: 'completed',
                            actorUid: user!.uid,
                            actorName: actorDisplayName,
                            actorRole: userPartyRole,
                          });
                          setNotice('Contrato marcado como finalizado.');
                        }}
                        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-emerald-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Finalizar servicio
                      </button>
                    )}

                    {['formalized', 'pending_client', 'pending_provider', 'modified'].includes(selectedContract.status) && (
                      <button
                        type="button"
                        onClick={() => {
                          setDisputeReason('');
                          setShowDisputeModal(true);
                        }}
                        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-orange-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-orange-800 hover:bg-orange-50"
                      >
                        <AlertTriangle className="h-3.5 w-3.5" />
                        Reportar disputa
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* Panel Switcher: Documento completo vs Historial y auditoría */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-1 rounded-2xl bg-[#EAECEF] p-1">
                  <button
                    type="button"
                    onClick={() => setActivePanelTab('document')}
                    className={`min-h-[38px] rounded-xl px-4 py-1.5 text-xs font-semibold transition-colors ${
                      activePanelTab === 'document' ? 'bg-[#0F0F12] text-white' : 'text-[#6B7280] hover:text-[#0F0F12]'
                    }`}
                  >
                    Contrato completo
                  </button>
                  <button
                    type="button"
                    onClick={() => setActivePanelTab('history')}
                    className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl px-4 py-1.5 text-xs font-semibold transition-colors ${
                      activePanelTab === 'history' ? 'bg-[#0F0F12] text-white' : 'text-[#6B7280] hover:text-[#0F0F12]'
                    }`}
                  >
                    <History className="h-3.5 w-3.5" />
                    Historial y auditoría ({versions.length} ver · {acceptances.length} firmas)
                  </button>
                </div>

                {versions.length > 1 && (
                  <div className="flex items-center gap-2 text-xs">
                    <span className="text-[#6B7280]">Versión visible:</span>
                    <select
                      value={viewingVersionNum ?? selectedContract.currentVersion}
                      onChange={(e) => setViewingVersionNum(Number(e.target.value))}
                      className="min-h-[38px] rounded-xl border border-[#E5E7EB] bg-white px-3 font-mono font-semibold text-[#0F0F12]"
                    >
                      {versions.map((v) => (
                        <option key={v.id} value={v.versionNumber}>
                          v{v.versionNumber} {v.versionNumber === selectedContract.currentVersion ? '(Vigente)' : '(Histórica)'}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              {activePanelTab === 'document' ? (
                <div className="space-y-5">
                  {!isViewingCurrentVersion && (
                    <div className="flex items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
                      <span>
                        Estás consultando una copia histórica inmutable (<strong>v{viewingVersionNum}</strong>). La versión vigente es <strong>v{selectedContract.currentVersion}</strong>.
                      </span>
                      <button
                        type="button"
                        onClick={() => setViewingVersionNum(selectedContract.currentVersion)}
                        className="font-bold text-[#0F0F12] underline shrink-0"
                      >
                        Ir a vigente
                      </button>
                    </div>
                  )}

                  {/* Full Contract Document */}
                  <div className="festiva-card rounded-3xl p-5 sm:p-7 space-y-6">
                    {/* Economic Breakdown */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                      <div className="rounded-2xl border border-[#E5E7EB] bg-[#F5F5F7] p-3.5">
                        <p className="text-[11px] font-medium text-[#6B7280]">Precio total</p>
                        <p className="mt-1 font-mono text-base font-bold text-[#0F0F12] tabular-nums">
                          {formatMoneyMXN(activeVersionObj?.totalAmount ?? selectedContract.totalAmount)}
                        </p>
                      </div>
                      <div className="rounded-2xl border border-[#E5E7EB] bg-[#F5F5F7] p-3.5">
                        <p className="text-[11px] font-medium text-[#6B7280]">Anticipo</p>
                        <p className="mt-1 font-mono text-base font-bold text-[#D90479] tabular-nums">
                          {formatMoneyMXN(activeVersionObj?.depositAmount ?? selectedContract.depositAmount)}
                        </p>
                      </div>
                      <div className="rounded-2xl border border-[#E5E7EB] bg-[#F5F5F7] p-3.5">
                        <p className="text-[11px] font-medium text-[#6B7280]">Saldo restante</p>
                        <p className="mt-1 font-mono text-base font-bold text-[#0F0F12] tabular-nums">
                          {formatMoneyMXN(activeVersionObj?.balanceAmount ?? selectedContract.balanceAmount)}
                        </p>
                      </div>
                      <div className="rounded-2xl border border-[#E5E7EB] bg-[#F5F5F7] p-3.5">
                        <p className="text-[11px] font-medium text-[#6B7280]">Comisión FESTIVA (7%)</p>
                        <p className="mt-1 font-mono text-base font-bold text-[#0F0F12] tabular-nums">
                          {formatMoneyMXN(activeVersionObj?.commissionAmount ?? selectedContract.commissionAmount)}
                        </p>
                      </div>
                    </div>

                    {/* Parties & Event Info */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                      <div className="rounded-2xl border border-[#E5E7EB] p-4 space-y-1.5">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-[#D90479]">Cliente</p>
                        <p className="text-sm font-bold text-[#0F0F12]">{selectedContract.clientName}</p>
                        <p className="text-[#6B7280]">Correo: {selectedContract.clientEmail || 'No registrado'}</p>
                        <p className="text-[#6B7280]">Teléfono: {selectedContract.clientPhone || 'No registrado'}</p>
                        <p className="font-mono text-[11px] text-[#6B7280]">UID: {selectedContract.clientId}</p>
                      </div>
                      <div className="rounded-2xl border border-[#E5E7EB] p-4 space-y-1.5">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-[#D90479]">Proveedor</p>
                        <p className="text-sm font-bold text-[#0F0F12]">{selectedContract.providerBusinessName}</p>
                        <p className="text-[#6B7280]">Correo: {selectedContract.providerEmail || 'No registrado'}</p>
                        <p className="text-[#6B7280]">Teléfono: {selectedContract.providerPhone || 'No registrado'} · {selectedContract.providerCity}</p>
                        <p className="font-mono text-[11px] text-[#6B7280]">UID: {selectedContract.providerOwnerId}</p>
                      </div>
                    </div>

                    {/* Event & Service Scope */}
                    <div className="space-y-2 border-t border-[#E5E7EB] pt-4 text-xs">
                      <h3 className="text-sm font-bold text-[#0F0F12]">Descripción del servicio, fecha y ubicación</h3>
                      <p className="text-[#6B7280]">
                        <strong className="text-[#0F0F12]">Evento:</strong> {selectedContract.eventName} ·{' '}
                        <strong className="text-[#0F0F12]">Categoría:</strong> {selectedContract.serviceCategory}
                      </p>
                      <p className="text-[#6B7280]">
                        <strong className="text-[#0F0F12]">Fecha y horario:</strong>{' '}
                        {formatDateEs(activeVersionObj?.eventDate ?? selectedContract.eventDate)}{' '}
                        {(activeVersionObj?.eventTime ?? selectedContract.eventTime)
                          ? `· ${activeVersionObj?.eventTime ?? selectedContract.eventTime} hrs`
                          : '· Horario por confirmar en jornada'}
                      </p>
                      <p className="text-[#6B7280]">
                        <strong className="text-[#0F0F12]">Ubicación:</strong>{' '}
                        {activeVersionObj?.eventLocation ?? selectedContract.eventLocation}
                      </p>
                      <div className="mt-2 rounded-xl border border-[#E5E7EB] bg-[#F5F5F7] p-3.5 text-[#0F0F12] whitespace-pre-wrap leading-relaxed">
                        {activeVersionObj?.serviceDescription ?? selectedContract.serviceDescription}
                      </div>
                    </div>

                    {/* Terms & Obligations */}
                    <div className="space-y-2 border-t border-[#E5E7EB] pt-4 text-xs">
                      <h3 className="text-sm font-bold text-[#0F0F12]">Condiciones de contratación, obligaciones y responsabilidades</h3>
                      <div className="whitespace-pre-wrap leading-relaxed text-[#374151]">
                        {activeVersionObj?.termsAndObligations ?? selectedContract.termsAndObligations}
                      </div>
                    </div>

                    {/* Active Cancellation Policy + Split Result if Cancelled */}
                    <div className="space-y-2 border-t border-[#E5E7EB] pt-4 text-xs">
                      <h3 className="text-sm font-bold text-[#0F0F12]">Política de cancelación vigente (comisión 7% y modelo dividido)</h3>
                      <div className="whitespace-pre-wrap leading-relaxed text-[#374151]">
                        {activeVersionObj?.cancellationPolicySummary ?? selectedContract.cancellationPolicySummary}
                      </div>

                      {selectedContract.status === 'cancelled' && typeof selectedContract.splitClientRefund === 'number' && (
                        <div className="mt-3 rounded-2xl border border-red-200 bg-red-50 p-4 space-y-2">
                          <p className="font-bold text-red-900">Desglose aplicado por cancelación ({selectedContract.splitPolicyTier})</p>
                          <p className="text-red-800">Motivo: {selectedContract.cancellationReason}</p>
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
                            <div className="rounded-xl bg-white p-2.5 border border-red-100">
                              <span className="text-[11px] text-[#6B7280]">Cliente (reembolso)</span>
                              <p className="font-mono font-bold text-[#0F0F12]">{formatMoneyMXN(selectedContract.splitClientRefund || 0)}</p>
                            </div>
                            <div className="rounded-xl bg-white p-2.5 border border-red-100">
                              <span className="text-[11px] text-[#6B7280]">Proveedor</span>
                              <p className="font-mono font-bold text-[#0F0F12]">{formatMoneyMXN(selectedContract.splitProviderPayout || 0)}</p>
                            </div>
                            <div className="rounded-xl bg-white p-2.5 border border-red-100">
                              <span className="text-[11px] text-[#6B7280]">Plataforma FESTIVA (7%)</span>
                              <p className="font-mono font-bold text-[#0F0F12]">{formatMoneyMXN(selectedContract.splitPlatformFee || 0)}</p>
                            </div>
                          </div>
                        </div>
                      )}

                      {selectedContract.status === 'disputed' && selectedContract.disputeReason && (
                        <div className="mt-3 rounded-2xl border border-orange-200 bg-orange-50 p-4 text-orange-900">
                          <p className="font-bold">Disputa abierta</p>
                          <p className="mt-1">{selectedContract.disputeReason}</p>
                        </div>
                      )}
                    </div>

                    {/* Mexican Legal Compliance & Explicit Formality Notice */}
                    <div className="space-y-2 border-t border-[#E5E7EB] pt-4 text-xs">
                      <h3 className="text-sm font-bold text-[#0F0F12] flex items-center gap-1.5">
                        <Scale className="h-4 w-4 text-[#D90479]" />
                        Marco legal mexicano y constancia electrónica
                      </h3>
                      <div className="rounded-2xl border border-[#E5E7EB] bg-[#F5F5F7] p-4 whitespace-pre-wrap leading-relaxed text-[#374151]">
                        {selectedContract.legalNotice}
                      </div>
                    </div>

                    {/* Cryptographic Fingerprint & Canonical Text Toggle */}
                    <div className="space-y-2 border-t border-[#E5E7EB] pt-4 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-bold text-[#0F0F12]">
                          Huella digital SHA-256 (v{activeVersionObj?.versionNumber ?? selectedContract.currentVersion})
                        </span>
                        <div className="flex items-center gap-3">
                          <button
                            type="button"
                            onClick={() => navigator.clipboard?.writeText(activeVersionObj?.documentSha256 || selectedContract.currentSha256)}
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#D90479] hover:underline"
                          >
                            <Copy className="h-3 w-3" />
                            Copiar SHA-256
                          </button>
                          <button
                            type="button"
                            onClick={() => setShowCanonicalRaw((v) => !v)}
                            className="text-[11px] font-semibold text-[#0F0F12] hover:underline"
                          >
                            {showCanonicalRaw ? 'Ocultar texto canónico' : 'Ver texto canónico íntegro'}
                          </button>
                        </div>
                      </div>
                      <p className="font-mono text-[11px] break-all rounded-xl border border-[#E5E7EB] bg-[#F5F5F7] p-3 text-[#0F0F12]">
                        {activeVersionObj?.documentSha256 || selectedContract.currentSha256}
                      </p>
                      {showCanonicalRaw && activeVersionObj?.canonicalText && (
                        <pre className="max-h-72 overflow-y-auto rounded-xl border border-[#E5E7EB] bg-[#0F0F12] p-4 font-mono text-[11px] text-zinc-100 whitespace-pre-wrap">
                          {activeVersionObj.canonicalText}
                        </pre>
                      )}
                    </div>
                  </div>

                  {/* Independent Electronic Acceptance Form (Unchecked-by-default) */}
                  {canUserAcceptCurrent && activeVersionObj && (
                    <form
                      onSubmit={handleSubmitAcceptance}
                      className="festiva-card rounded-3xl border-2 border-[#D90479]/40 bg-white p-5 sm:p-6 space-y-4"
                    >
                      <div>
                        <p className="text-xs font-bold uppercase tracking-wider text-[#D90479]">
                          Aceptación electrónica ({userPartyRole === 'client' ? 'Parte Cliente' : 'Parte Proveedor'})
                        </p>
                        <h3 className="mt-1 font-display text-lg font-bold text-[#0F0F12]">
                          Confirmar consentimiento para versión v{selectedContract.currentVersion}
                        </h3>
                        <p className="mt-1 text-xs text-[#6B7280]">
                          Se registrará tu UID autenticado (<span className="font-mono">{user?.uid}</span>), correo, fecha y hora del servidor y la huella SHA-256 exacta del documento visualizado.
                        </p>
                      </div>

                      <div className="space-y-3 text-xs">
                        <label className="flex items-start gap-3 rounded-xl border border-[#E5E7EB] bg-[#F5F5F7] p-3.5 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={checkboxAck}
                            onChange={(e) => setCheckboxAck(e.target.checked)}
                            className="mt-0.5 h-4 w-4 accent-[#D90479] shrink-0"
                          />
                          <span className="text-[#0F0F12] leading-relaxed">
                            Declaro que he visualizado íntegramente el contrato <strong>{selectedContract.folio} v{selectedContract.currentVersion}</strong>, incluyendo precio en MXN, anticipo, obligaciones, comisión del 7% y política de cancelación dividida.
                          </span>
                        </label>

                        <label className="flex items-start gap-3 rounded-xl border border-[#E5E7EB] bg-[#F5F5F7] p-3.5 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={expressConsentAck}
                            onChange={(e) => setExpressConsentAck(e.target.checked)}
                            className="mt-0.5 h-4 w-4 accent-[#D90479] shrink-0"
                          />
                          <span className="text-[#0F0F12] leading-relaxed">
                            <strong>Confirmo expresamente mi consentimiento electrónico</strong> conforme al Código de Comercio y Art. 1803 del Código Civil Federal. Entiendo que esta casilla no sustituye automáticamente a una firma autógrafa ni a una e.firma/FIEL cuando la ley requiera otra formalidad.
                          </span>
                        </label>

                        <label className="flex items-start gap-3 rounded-xl border border-[#E5E7EB] bg-white p-3 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={legalDisclaimerAck}
                            onChange={(e) => setLegalDisclaimerAck(e.target.checked)}
                            className="mt-0.5 h-4 w-4 accent-[#D90479] shrink-0"
                          />
                          <span className="text-[#6B7280] leading-relaxed">
                            (Opcional / informativo) Autorizo el tratamiento de mis datos de contacto únicamente para ejecutar este contrato conforme a la LFPDPPP.
                          </span>
                        </label>
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-[#0F0F12] mb-1">
                          Firma electrónica avanzada / e.firma / certificado adicional (opcional)
                        </label>
                        <input
                          type="text"
                          maxLength={200}
                          value={advancedSigInput}
                          onChange={(e) => setAdvancedSigInput(e.target.value)}
                          placeholder="Ej. Folio de certificado FIEL / constancia PSC si la operación lo requiere"
                          className="w-full min-h-[42px] rounded-xl border border-[#E5E7EB] bg-white px-3.5 text-xs focus:border-[#D90479] focus:outline-none"
                        />
                      </div>

                      <button
                        type="submit"
                        disabled={submittingAcceptance || !checkboxAck || !expressConsentAck}
                        className="inline-flex min-h-[48px] w-full sm:w-auto items-center justify-center gap-2 rounded-2xl bg-[#D90479] px-6 py-2.5 text-sm font-bold text-white hover:bg-[#B80366] disabled:opacity-50 transition-colors"
                      >
                        <CheckCircle2 className="h-4 w-4" />
                        {submittingAcceptance ? 'Registrando aceptación...' : 'Confirmar aceptación electrónica'}
                      </button>
                    </form>
                  )}
                </div>
              ) : (
                /* History, Versions & Audit Events Tab */
                <div className="space-y-5">
                  <div className="festiva-card rounded-3xl p-5 space-y-3">
                    <h3 className="font-display text-lg font-bold text-[#0F0F12]">
                      Versiones históricas inmutables ({versions.length})
                    </h3>
                    <div className="divide-y divide-[#E5E7EB] text-xs">
                      {versions.map((v) => (
                        <div key={v.id} className="py-3 space-y-1.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-bold text-[#0F0F12]">
                              Versión v{v.versionNumber} · {formatMoneyMXN(v.totalAmount)}
                            </span>
                            <div className="flex items-center gap-2">
                              <span className="font-mono text-[11px] text-[#6B7280]">{v.generatedAtIso}</span>
                              <button
                                type="button"
                                onClick={() => {
                                  setViewingVersionNum(v.versionNumber);
                                  setActivePanelTab('document');
                                }}
                                className="text-[11px] font-bold text-[#D90479] hover:underline"
                              >
                                Ver documento
                              </button>
                            </div>
                          </div>
                          <p className="text-[#6B7280]">{v.changeSummary}</p>
                          <p className="font-mono text-[11px] text-[#374151] break-all">
                            SHA-256: {v.documentSha256}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="festiva-card rounded-3xl p-5 space-y-3">
                    <h3 className="font-display text-lg font-bold text-[#0F0F12]">
                      Constancias de aceptación electrónica ({acceptances.length})
                    </h3>
                    {acceptances.length === 0 ? (
                      <p className="text-xs text-[#6B7280]">Aún no hay aceptaciones electrónicas registradas.</p>
                    ) : (
                      <div className="divide-y divide-[#E5E7EB] text-xs">
                        {acceptances.map((a) => (
                          <div key={a.id} className="py-3 space-y-1">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="font-bold text-[#0F0F12]">
                                {a.partyRole === 'client' ? 'Cliente' : 'Proveedor'}: {a.acceptedByName} (v{a.versionNumber})
                              </span>
                              <span className="font-mono text-[11px] text-emerald-700">{a.acceptedAtIso}</span>
                            </div>
                            <p className="text-[#6B7280]">
                              UID: <span className="font-mono">{a.acceptedByUid}</span> · Correo: {a.acceptedByEmail}
                            </p>
                            <p className="font-mono text-[11px] text-[#374151] break-all">
                              SHA-256 aceptado: {a.documentSha256}
                            </p>
                            {a.advancedSignatureRef && (
                              <p className="text-[#0F0F12]">Firma avanzada ref: {a.advancedSignatureRef}</p>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="festiva-card rounded-3xl p-5 space-y-3">
                    <h3 className="font-display text-lg font-bold text-[#0F0F12]">
                      Bitácora de auditoría ({auditEvents.length})
                    </h3>
                    <div className="divide-y divide-[#E5E7EB] text-xs">
                      {auditEvents.map((ev) => (
                        <div key={ev.id} className="py-2.5 flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <p className="font-semibold text-[#0F0F12]">
                              [v{ev.versionNumber} · {ev.eventType}] {ev.summary}
                            </p>
                            <p className="text-[11px] text-[#6B7280]">
                              Actor: {ev.actorName} ({ev.actorRole}) · UID: <span className="font-mono">{ev.actorUid}</span>
                            </p>
                          </div>
                          <span className="font-mono text-[10px] text-[#6B7280]">
                            SHA {ev.documentSha256.slice(0, 10)}...
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* AMEND / NEW VERSION MODAL */}
      {showAmendModal && selectedContract && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs">
          <div className="w-full max-w-2xl rounded-3xl border border-[#E5E7EB] bg-white p-6 shadow-2xl max-h-[92vh] overflow-y-auto space-y-4">
            <div className="flex items-start justify-between gap-3 border-b border-[#E5E7EB] pb-3">
              <div>
                <h2 className="font-display text-xl font-bold text-[#0F0F12]">
                  Emitir nueva versión (v{selectedContract.currentVersion + 1})
                </h2>
                <p className="mt-1 text-xs text-[#6B7280]">
                  La versión anterior queda guardada sin cambios. Al publicar v{selectedContract.currentVersion + 1}, ambas partes deberán aceptar nuevamente.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowAmendModal(false)}
                className="text-xs font-bold text-[#6B7280] hover:text-[#0F0F12]"
              >
                Cerrar
              </button>
            </div>

            <form onSubmit={handleSubmitAmendment} className="space-y-3.5 text-xs">
              <div>
                <label className="block font-bold text-[#0F0F12] mb-1">Motivo de la modificación *</label>
                <input
                  type="text"
                  required
                  minLength={3}
                  maxLength={400}
                  value={amendSummary}
                  onChange={(e) => setAmendSummary(e.target.value)}
                  placeholder="Ej. Ajuste de horario y ampliación de 2 horas de servicio"
                  className="w-full min-h-[42px] rounded-xl border border-[#E5E7EB] px-3"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-bold text-[#0F0F12] mb-1">Fecha del evento</label>
                  <input
                    type="date"
                    required
                    value={amendDate}
                    onChange={(e) => setAmendDate(e.target.value)}
                    className="w-full min-h-[42px] rounded-xl border border-[#E5E7EB] px-3"
                  />
                </div>
                <div>
                  <label className="block font-bold text-[#0F0F12] mb-1">Horario</label>
                  <input
                    type="time"
                    value={amendTime}
                    onChange={(e) => setAmendTime(e.target.value)}
                    className="w-full min-h-[42px] rounded-xl border border-[#E5E7EB] px-3"
                  />
                </div>
                <div>
                  <label className="block font-bold text-[#0F0F12] mb-1">Ubicación</label>
                  <input
                    type="text"
                    required
                    maxLength={200}
                    value={amendLocation}
                    onChange={(e) => setAmendLocation(e.target.value)}
                    className="w-full min-h-[42px] rounded-xl border border-[#E5E7EB] px-3"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-[#0F0F12] mb-1">Precio total (MXN)</label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    required
                    value={amendTotal}
                    onChange={(e) => setAmendTotal(Number(e.target.value))}
                    className="w-full min-h-[42px] rounded-xl border border-[#E5E7EB] px-3 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-bold text-[#0F0F12] mb-1">Anticipo (MXN)</label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    required
                    value={amendDeposit}
                    onChange={(e) => setAmendDeposit(Number(e.target.value))}
                    className="w-full min-h-[42px] rounded-xl border border-[#E5E7EB] px-3 font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-[#0F0F12] mb-1">Descripción del servicio</label>
                <textarea
                  rows={3}
                  required
                  maxLength={2500}
                  value={amendDesc}
                  onChange={(e) => setAmendDesc(e.target.value)}
                  className="w-full rounded-xl border border-[#E5E7EB] p-3"
                />
              </div>

              <div>
                <label className="block font-bold text-[#0F0F12] mb-1">Obligaciones y condiciones</label>
                <textarea
                  rows={3}
                  required
                  maxLength={4000}
                  value={amendTerms}
                  onChange={(e) => setAmendTerms(e.target.value)}
                  className="w-full rounded-xl border border-[#E5E7EB] p-3"
                />
              </div>

              <div>
                <label className="block font-bold text-[#0F0F12] mb-1">Política de cancelación aplicable</label>
                <textarea
                  rows={3}
                  required
                  maxLength={2500}
                  value={amendPolicy}
                  onChange={(e) => setAmendPolicy(e.target.value)}
                  className="w-full rounded-xl border border-[#E5E7EB] p-3"
                />
              </div>

              <div>
                <label className="block font-bold text-[#0F0F12] mb-1">Referencia firma avanzada / e.firma (opcional)</label>
                <input
                  type="text"
                  maxLength={200}
                  value={amendAdvSig}
                  onChange={(e) => setAmendAdvSig(e.target.value)}
                  className="w-full min-h-[40px] rounded-xl border border-[#E5E7EB] px-3"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAmendModal(false)}
                  className="min-h-[42px] rounded-xl border border-[#E5E7EB] px-4 font-semibold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={submittingAmend}
                  className="min-h-[42px] rounded-xl bg-[#D90479] px-5 font-bold text-white hover:bg-[#B80366] disabled:opacity-60"
                >
                  {submittingAmend ? 'Emitiendo versión...' : `Emitir versión v${selectedContract.currentVersion + 1}`}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* CANCELLATION & 7% SPLIT MODEL MODAL */}
      {showCancelModal && selectedContract && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs">
          <div className="w-full max-w-lg rounded-3xl border border-[#E5E7EB] bg-white p-6 shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-3 border-b border-[#E5E7EB] pb-3">
              <div>
                <h2 className="font-display text-xl font-bold text-[#0F0F12]">Cancelar contrato {selectedContract.folio}</h2>
                <p className="mt-1 text-xs text-[#6B7280]">
                  Se aplicará la política activa aceptada con comisión FESTIVA del {(FESTIVA_COMMISSION_RATE * 100).toFixed(0)}% y registro dividido.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCancelModal(false)}
                className="text-xs font-bold text-[#6B7280] hover:text-[#0F0F12]"
              >
                Cerrar
              </button>
            </div>

            <form onSubmit={handleConfirmCancel} className="space-y-3.5 text-xs">
              <div>
                <label className="block font-bold text-[#0F0F12] mb-1">Monto cubierto / pagado base (MXN)</label>
                <input
                  type="number"
                  min={0}
                  max={selectedContract.totalAmount}
                  step="0.01"
                  value={cancelCoveredAmount}
                  onChange={(e) => setCancelCoveredAmount(Number(e.target.value))}
                  className="w-full min-h-[42px] rounded-xl border border-[#E5E7EB] px-3 font-mono"
                />
              </div>

              <label className="flex items-center gap-2.5 rounded-xl border border-[#E5E7EB] bg-[#F5F5F7] p-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={cancelForceMajeure}
                  onChange={(e) => setCancelForceMajeure(e.target.checked)}
                  className="h-4 w-4 accent-[#D90479]"
                />
                <span>Cancelación por mutuo acuerdo o fuerza mayor acreditada</span>
              </label>

              <div>
                <label className="block font-bold text-[#0F0F12] mb-1">Motivo de cancelación *</label>
                <textarea
                  rows={2}
                  required
                  minLength={4}
                  maxLength={500}
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                  placeholder="Describe el motivo de la cancelación..."
                  className="w-full rounded-xl border border-[#E5E7EB] p-3"
                />
              </div>

              <div className="rounded-2xl border border-[#E5E7EB] bg-[#F5F5F7] p-4 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-[#0F0F12]">Cálculo dividido en tiempo real</span>
                  {calculatingSplit && <RefreshCw className="h-3.5 w-3.5 animate-spin text-[#D90479]" />}
                </div>
                {cancelPreview && (
                  <>
                    <p className="text-[11px] text-[#6B7280]">{cancelPreview.splitPolicyTier}</p>
                    <div className="grid grid-cols-3 gap-2 pt-1">
                      <div className="rounded-xl bg-white p-2 border border-[#E5E7EB]">
                        <p className="text-[10px] text-[#6B7280]">Cliente</p>
                        <p className="font-mono font-bold text-[#0F0F12]">{formatMoneyMXN(cancelPreview.splitClientRefund)}</p>
                      </div>
                      <div className="rounded-xl bg-white p-2 border border-[#E5E7EB]">
                        <p className="text-[10px] text-[#6B7280]">Proveedor</p>
                        <p className="font-mono font-bold text-[#0F0F12]">{formatMoneyMXN(cancelPreview.splitProviderPayout)}</p>
                      </div>
                      <div className="rounded-xl bg-white p-2 border border-[#E5E7EB]">
                        <p className="text-[10px] text-[#6B7280]">FESTIVA (7%)</p>
                        <p className="font-mono font-bold text-[#D90479]">{formatMoneyMXN(cancelPreview.splitPlatformFee)}</p>
                      </div>
                    </div>
                  </>
                )}
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCancelModal(false)}
                  className="min-h-[42px] rounded-xl border border-[#E5E7EB] px-4 font-semibold"
                >
                  Volver
                </button>
                <button
                  type="submit"
                  disabled={submittingCancel}
                  className="min-h-[42px] rounded-xl bg-red-700 px-5 font-bold text-white hover:bg-red-800 disabled:opacity-60"
                >
                  {submittingCancel ? 'Cancelando...' : 'Confirmar cancelación'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* DISPUTE MODAL */}
      {showDisputeModal && selectedContract && user && userPartyRole && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-3xl border border-[#E5E7EB] bg-white p-6 shadow-2xl space-y-4">
            <h2 className="font-display text-lg font-bold text-[#0F0F12]">Reportar disputa en contrato</h2>
            <p className="text-xs text-[#6B7280]">
              El contrato {selectedContract.folio} pasará a estado <strong>En disputa</strong> para su revisión y constancia en auditoría.
            </p>
            <textarea
              rows={3}
              required
              minLength={4}
              maxLength={500}
              value={disputeReason}
              onChange={(e) => setDisputeReason(e.target.value)}
              placeholder="Describe el desacuerdo o incumplimiento..."
              className="w-full rounded-xl border border-[#E5E7EB] p-3 text-xs"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowDisputeModal(false)}
                className="min-h-[40px] rounded-xl border border-[#E5E7EB] px-4 text-xs font-semibold"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={disputeReason.trim().length < 4}
                onClick={async () => {
                  await updateContractLifecycleState({
                    contract: selectedContract,
                    nextStatus: 'disputed',
                    disputeReason,
                    actorUid: user.uid,
                    actorName: actorDisplayName,
                    actorRole: userPartyRole,
                  });
                  setShowDisputeModal(false);
                  setNotice('Contrato marcado en disputa.');
                }}
                className="min-h-[40px] rounded-xl bg-orange-700 px-4 text-xs font-bold text-white hover:bg-orange-800 disabled:opacity-50"
              >
                Registrar disputa
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
