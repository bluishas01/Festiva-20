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
import { AppleMiniPair } from './AppleIllustrations';
import {
  FestivaButton,
  FestivaCard,
  FestivaSectionHeader,
  festivaInputClass,
  festivaTextareaClass,
} from './FestivaUI';

interface ContractsHubProps {
  contracts: ContractRecord[];
  quotes: Quote[];
  events: FestivaEvent[];
  providers: ProviderProfile[];
  initialContractId?: string | null;
  onNavigateQuotes?: () => void;
}

const STATUS_BADGE_STYLES: Record<ContractStatus, string> = {
  draft: 'bg-[#F2EAE7] text-[#6E5A58] border-[#E5D7D3]',
  pending_provider: 'bg-amber-50 text-amber-800 border-amber-200',
  pending_client: 'bg-amber-50 text-amber-800 border-amber-200',
  formalized: 'bg-[#EDF7EE] text-[#1B5E20] border-[#B9DFBC]',
  modified: 'bg-[#FDF1F2] text-[#C81E2B] border-[#C81E2B]/30',
  cancelled: 'bg-red-50 text-red-700 border-red-200',
  completed: 'bg-[#2E7D32] text-white border-[#2E7D32]',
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
    sealMatchesCurrentKey?: boolean;
    sealMatchesAnyValidKey?: boolean;
    sealValidatedByRotatedKey?: boolean;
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
    if (!checkboxAck) {
      setErrorMsg('Debes aceptar los términos y condiciones de contratación para continuar.');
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
        checkboxConfirmed: true,
        expressConsentConfirmed: true,
        legalDisclaimerAck: true,
        advancedSignatureRef: '',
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
      <FestivaSectionHeader
        kicker="Contratos digitales FESTIVA"
        title="Acuerdos, firmas y PDF"
        subtitle="Cada contratación confirmada genera un contrato individual con huella SHA-256, historial de versiones y aceptación electrónica de ambas partes."
        action={
          <div className="flex items-center gap-2 text-xs text-[#6E5A58]">
            <ShieldCheck className="h-4 w-4 text-[#C81E2B]" />
            <span>Acceso privado exclusivo para cliente y proveedor</span>
          </div>
        }
      />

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
        <FestivaCard padding="sm" className="border-[#C81E2B]/30 bg-[#FDF1F2] space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs font-bold text-[#1F1112]">
                Contrataciones confirmadas pendientes de generar contrato ({hiredQuotesWithoutContract.length})
              </p>
              <p className="text-xs text-[#6E5A58]">
                Genera su contrato digital individual v1 sin modificar los datos de la contratación original.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {hiredQuotesWithoutContract.map((q) => (
              <FestivaButton
                key={q.id}
                type="button"
                variant="primary"
                size="sm"
                disabled={generatingMissingId === q.id}
                onClick={() => handleGenerateFromExistingQuote(q)}
              >
                <FileText className="h-3.5 w-3.5" />
                {generatingMissingId === q.id
                  ? 'Generando...'
                  : `Generar contrato · ${q.providerName} (${q.eventName})`}
              </FestivaButton>
            ))}
          </div>
        </FestivaCard>
      )}

      {/* Filter & Search Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-center gap-1 rounded-2xl border border-[#E5D7D3] bg-[#F2EAE7] p-1 w-fit overflow-x-auto max-w-full">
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
                statusFilter === t.id ? 'bg-[#2E7D32] text-white shadow-xs' : 'text-[#6E5A58] hover:text-[#1F1112]'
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
          className={`${festivaInputClass} md:w-72 text-xs`}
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
              <FestivaCard className="text-center text-xs text-[#6E5A58]">
                No hay contratos que coincidan con este filtro.
              </FestivaCard>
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
                        ? 'border-[#C81E2B] bg-white ring-2 ring-[#FDF1F2] shadow-sm'
                        : 'border-[#E5D7D3] bg-white hover:border-[#1F1112]/40'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-bold text-[#1F1112]">{c.folio}</span>
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                          STATUS_BADGE_STYLES[c.status]
                        }`}
                      >
                        {CONTRACT_STATUS_LABELS[c.status]}
                      </span>
                    </div>
                    <div>
                      <h3 className="text-sm font-bold text-[#1F1112] truncate">{c.providerBusinessName}</h3>
                      <p className="text-xs text-[#6E5A58] truncate">
                        {c.eventName} · {formatDateEs(c.eventDate)}
                      </p>
                    </div>
                    <div className="flex items-center justify-between pt-2 border-t border-[#E5D7D3] text-xs">
                      <span className="text-[#6E5A58]">
                        v{c.currentVersion} · {roleLabel}
                      </span>
                      <span className="font-mono font-bold text-[#C81E2B] tabular-nums">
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
              <FestivaCard padding="lg" className="space-y-4 border-t-4 border-t-[#2E7D32]">
                <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#E5D7D3] pb-4">
                  <div className="flex items-start gap-3">
                    <AppleMiniPair className="h-9 w-12 hidden sm:block shrink-0 mt-0.5" />
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-bold text-[#C81E2B]">
                          {selectedContract.folio}
                        </span>
                        <span className="text-xs text-[#6E5A58]">·</span>
                        <span className="font-mono text-xs font-semibold text-[#1F1112]">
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
                      <h2 className="mt-1.5 font-display text-xl sm:text-2xl font-extrabold text-[#1F1112]">
                        {selectedContract.providerBusinessName} — {selectedContract.eventName}
                      </h2>
                      <p className="mt-1 text-xs text-[#6E5A58]">
                        Cliente: <strong className="text-[#1F1112]">{selectedContract.clientName}</strong> · Contratación:{' '}
                        <span className="font-mono">{selectedContract.quoteId}</span>
                      </p>
                    </div>
                  </div>

                  {/* Primary Document Actions */}
                  <div className="flex flex-wrap items-center gap-2">
                    <FestivaButton
                      type="button"
                      variant="dark"
                      size="sm"
                      onClick={handleDownloadPdf}
                      disabled={downloadingPdf}
                    >
                      <Download className="h-3.5 w-3.5" />
                      {downloadingPdf ? 'Generando PDF...' : 'Descargar PDF'}
                    </FestivaButton>
                    <FestivaButton
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={handleShareControlledLink}
                    >
                      {shareCopied ? <Check className="h-3.5 w-3.5 text-emerald-700" /> : <Share2 className="h-3.5 w-3.5" />}
                      {shareCopied ? 'Enlace privado copiado' : 'Compartir'}
                    </FestivaButton>
                    <FestivaButton
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={handleVerifyIntegrity}
                      disabled={verifyingIntegrity || !activeVersionObj}
                    >
                      <ShieldCheck className="h-3.5 w-3.5 text-[#C81E2B]" />
                      {verifyingIntegrity ? 'Verificando...' : 'Verificar SHA-256'}
                    </FestivaButton>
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
                    {typeof integrityResult.sealMatchesAnyValidKey === 'boolean' && (
                      <p className="text-[11px]">
                        Sello HMAC:{' '}
                        {integrityResult.sealMatchesCurrentKey
                          ? 'válido con la clave activa.'
                          : integrityResult.sealValidatedByRotatedKey
                            ? 'válido con clave histórica rotada (política de rotación activa).'
                            : 'no coincide con las claves vigentes ni rotadas.'}
                      </p>
                    )}
                  </div>
                )}

                {/* Dual Acceptance Status Strip */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="rounded-2xl border border-[#E5D7D3] bg-[#FAF7F5] p-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-[#1F1112]">Aceptación del Cliente</span>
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
                    <p className="mt-1 text-[11px] text-[#6E5A58] truncate">
                      {selectedContract.clientName}
                      {selectedContract.clientAcceptedAtIso
                        ? ` · ${selectedContract.clientAcceptedAtIso}`
                        : ''}
                    </p>
                  </div>

                  <div className="rounded-2xl border border-[#E5D7D3] bg-[#FAF7F5] p-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-[#1F1112]">Aceptación del Proveedor</span>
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
                    <p className="mt-1 text-[11px] text-[#6E5A58] truncate">
                      {selectedContract.providerBusinessName}
                      {selectedContract.providerAcceptedAtIso
                        ? ` · ${selectedContract.providerAcceptedAtIso}`
                        : ''}
                    </p>
                  </div>
                </div>

                {/* Immutability Notice & Secondary Lifecycle Actions */}
                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <div className="flex items-center gap-2 text-xs text-[#6E5A58]">
                    <Lock className="h-3.5 w-3.5 text-[#C81E2B] shrink-0" />
                    <span>
                      {hasFirstAcceptanceOnCurrent
                        ? `Versión v${selectedContract.currentVersion} bloqueada tras aceptación. Toda modificación genera una nueva versión.`
                        : 'Cualquier ajuste comercial generará una nueva versión auditable.'}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {selectedContract.status === 'draft' && userPartyRole && (
                      <FestivaButton
                        type="button"
                        variant="primary"
                        size="sm"
                        onClick={() =>
                          promoteDraftToPending({
                            contract: selectedContract,
                            actorUid: user!.uid,
                            actorName: actorDisplayName,
                            actorRole: userPartyRole,
                          })
                        }
                      >
                        Enviar para firmas
                      </FestivaButton>
                    )}

                    {/* Secondary Lifecycle Actions: Only visible if contract is not yet finalized, cancelled or completed, and no acceptance has locked it */}
                    {!(
                      selectedContract.status === 'formalized' ||
                      selectedContract.status === 'cancelled' ||
                      selectedContract.status === 'completed' ||
                      hasFirstAcceptanceOnCurrent
                    ) && (
                      <div className="flex flex-wrap items-center gap-2">
                        <FestivaButton
                          type="button"
                          variant="secondary"
                          size="sm"
                          onClick={openAmendModal}
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                          Modificar condiciones
                        </FestivaButton>
                        <FestivaButton
                          type="button"
                          variant="danger"
                          size="sm"
                          onClick={openCancelModal}
                        >
                          <XCircle className="h-3.5 w-3.5" />
                          Cancelar contrato
                        </FestivaButton>
                      </div>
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
                        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-emerald-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 transition-colors"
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
                        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-orange-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-orange-800 hover:bg-orange-50 transition-colors"
                      >
                        <AlertTriangle className="h-3.5 w-3.5" />
                        Reportar disputa
                      </button>
                    )}
                  </div>
                </div>
              </FestivaCard>

              {/* Panel Switcher: Documento completo vs Historial y auditoría */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-1 rounded-2xl border border-[#E5D7D3] bg-[#F2EAE7] p-1">
                  <button
                    type="button"
                    onClick={() => setActivePanelTab('document')}
                    className={`min-h-[38px] rounded-xl px-4 py-1.5 text-xs font-semibold transition-colors ${
                      activePanelTab === 'document' ? 'bg-[#2E7D32] text-white shadow-xs' : 'text-[#6E5A58] hover:text-[#1F1112]'
                    }`}
                  >
                    Contrato completo
                  </button>
                  <button
                    type="button"
                    onClick={() => setActivePanelTab('history')}
                    className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl px-4 py-1.5 text-xs font-semibold transition-colors ${
                      activePanelTab === 'history' ? 'bg-[#2E7D32] text-white shadow-xs' : 'text-[#6E5A58] hover:text-[#1F1112]'
                    }`}
                  >
                    <History className="h-3.5 w-3.5" />
                    Historial y auditoría ({versions.length} ver · {acceptances.length} firmas)
                  </button>
                </div>

                {versions.length > 1 && (
                  <div className="flex items-center gap-2 text-xs">
                    <span className="text-[#6E5A58]">Versión visible:</span>
                    <select
                      value={viewingVersionNum ?? selectedContract.currentVersion}
                      onChange={(e) => setViewingVersionNum(Number(e.target.value))}
                      className="min-h-[38px] rounded-xl border border-[#E5D7D3] bg-white px-3 font-mono font-semibold text-[#1F1112] focus:border-[#C81E2B] focus:outline-none"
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
                        className="font-bold text-[#1F1112] underline shrink-0"
                      >
                        Ir a vigente
                      </button>
                    </div>
                  )}

                  {/* Full Contract Document */}
                  <FestivaCard padding="lg" className="space-y-6">
                    {/* Economic Breakdown */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                      <div className="rounded-2xl border border-[#E5D7D3] bg-[#FAF7F5] p-3.5">
                        <p className="text-[11px] font-medium text-[#6E5A58]">Precio total</p>
                        <p className="mt-1 font-mono text-base font-bold text-[#1F1112] tabular-nums">
                          {formatMoneyMXN(activeVersionObj?.totalAmount ?? selectedContract.totalAmount)}
                        </p>
                      </div>
                      <div className="rounded-2xl border border-[#E5D7D3] bg-[#FAF7F5] p-3.5">
                        <p className="text-[11px] font-medium text-[#6E5A58]">Anticipo</p>
                        <p className="mt-1 font-mono text-base font-bold text-[#C81E2B] tabular-nums">
                          {formatMoneyMXN(activeVersionObj?.depositAmount ?? selectedContract.depositAmount)}
                        </p>
                      </div>
                      <div className="rounded-2xl border border-[#E5D7D3] bg-[#FAF7F5] p-3.5">
                        <p className="text-[11px] font-medium text-[#6E5A58]">Saldo restante</p>
                        <p className="mt-1 font-mono text-base font-bold text-[#1F1112] tabular-nums">
                          {formatMoneyMXN(activeVersionObj?.balanceAmount ?? selectedContract.balanceAmount)}
                        </p>
                      </div>
                      <div className="rounded-2xl border border-[#E5D7D3] bg-[#FAF7F5] p-3.5">
                        <p className="text-[11px] font-medium text-[#6E5A58]">Comisión FESTIVA ({(FESTIVA_COMMISSION_RATE * 100).toFixed(0)}%)</p>
                        <p className="mt-1 font-mono text-base font-bold text-[#1F1112] tabular-nums">
                          {formatMoneyMXN(activeVersionObj?.commissionAmount ?? selectedContract.commissionAmount)}
                        </p>
                      </div>
                    </div>

                    {/* Parties & Event Info */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                      <div className="rounded-2xl border border-[#E5D7D3] p-4 space-y-1.5">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-[#C81E2B]">Cliente</p>
                        <p className="text-sm font-bold text-[#1F1112]">{selectedContract.clientName}</p>
                        <p className="text-[#6E5A58]">Correo: {selectedContract.clientEmail || 'No registrado'}</p>
                        <p className="text-[#6E5A58]">Teléfono: {selectedContract.clientPhone || 'No registrado'}</p>
                        <p className="font-mono text-[11px] text-[#6E5A58]">UID: {selectedContract.clientId}</p>
                      </div>
                      <div className="rounded-2xl border border-[#E5D7D3] p-4 space-y-1.5">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-[#C81E2B]">Proveedor</p>
                        <p className="text-sm font-bold text-[#1F1112]">{selectedContract.providerBusinessName}</p>
                        <p className="text-[#6E5A58]">Correo: {selectedContract.providerEmail || 'No registrado'}</p>
                        <p className="text-[#6E5A58]">Teléfono: {selectedContract.providerPhone || 'No registrado'} · {selectedContract.providerCity}</p>
                        <p className="font-mono text-[11px] text-[#6E5A58]">UID: {selectedContract.providerOwnerId}</p>
                      </div>
                    </div>

                    {/* Event & Service Scope */}
                    <div className="space-y-2 border-t border-[#E5D7D3] pt-4 text-xs">
                      <h3 className="text-sm font-bold text-[#1F1112]">Descripción del servicio, fecha y ubicación</h3>
                      <p className="text-[#6E5A58]">
                        <strong className="text-[#1F1112]">Evento:</strong> {selectedContract.eventName} ·{' '}
                        <strong className="text-[#1F1112]">Categoría:</strong> {selectedContract.serviceCategory}
                      </p>
                      <p className="text-[#6E5A58]">
                        <strong className="text-[#1F1112]">Fecha y horario:</strong>{' '}
                        {formatDateEs(activeVersionObj?.eventDate ?? selectedContract.eventDate)}{' '}
                        {(activeVersionObj?.eventTime ?? selectedContract.eventTime)
                          ? `· ${activeVersionObj?.eventTime ?? selectedContract.eventTime} hrs`
                          : '· Horario por confirmar en jornada'}
                      </p>
                      <p className="text-[#6E5A58]">
                        <strong className="text-[#1F1112]">Ubicación:</strong>{' '}
                        {activeVersionObj?.eventLocation ?? selectedContract.eventLocation}
                      </p>
                      <div className="mt-2 rounded-xl border border-[#E5D7D3] bg-[#FAF7F5] p-3.5 text-[#1F1112] whitespace-pre-wrap leading-relaxed">
                        {activeVersionObj?.serviceDescription ?? selectedContract.serviceDescription}
                      </div>
                    </div>

                    {/* Terms & Obligations */}
                    <div className="space-y-2 border-t border-[#E5D7D3] pt-4 text-xs">
                      <h3 className="text-sm font-bold text-[#1F1112]">Condiciones de contratación, obligaciones y responsabilidades</h3>
                      <div className="whitespace-pre-wrap leading-relaxed text-[#4A3537]">
                        {activeVersionObj?.termsAndObligations ?? selectedContract.termsAndObligations}
                      </div>
                    </div>

                    {/* Active Cancellation Policy + Split Result if Cancelled */}
                    <div className="space-y-2 border-t border-[#E5D7D3] pt-4 text-xs">
                      <h3 className="text-sm font-bold text-[#1F1112]">Política de cancelación vigente (comisión {(FESTIVA_COMMISSION_RATE * 100).toFixed(0)}% y modelo dividido)</h3>
                      <div className="whitespace-pre-wrap leading-relaxed text-[#4A3537]">
                        {activeVersionObj?.cancellationPolicySummary ?? selectedContract.cancellationPolicySummary}
                      </div>

                      {selectedContract.status === 'cancelled' && typeof selectedContract.splitClientRefund === 'number' && (
                        <div className="mt-3 rounded-2xl border border-red-200 bg-red-50 p-4 space-y-2">
                          <p className="font-bold text-red-900">Desglose aplicado por cancelación ({selectedContract.splitPolicyTier})</p>
                          <p className="text-red-800">Motivo: {selectedContract.cancellationReason}</p>
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
                            <div className="rounded-xl bg-white p-2.5 border border-red-100">
                              <span className="text-[11px] text-[#6E5A58]">Cliente (reembolso)</span>
                              <p className="font-mono font-bold text-[#1F1112]">{formatMoneyMXN(selectedContract.splitClientRefund || 0)}</p>
                            </div>
                            <div className="rounded-xl bg-white p-2.5 border border-red-100">
                              <span className="text-[11px] text-[#6E5A58]">Proveedor</span>
                              <p className="font-mono font-bold text-[#1F1112]">{formatMoneyMXN(selectedContract.splitProviderPayout || 0)}</p>
                            </div>
                            <div className="rounded-xl bg-white p-2.5 border border-red-100">
                              <span className="text-[11px] text-[#6E5A58]">Plataforma FESTIVA ({(FESTIVA_COMMISSION_RATE * 100).toFixed(0)}%)</span>
                              <p className="font-mono font-bold text-[#1F1112]">{formatMoneyMXN(selectedContract.splitPlatformFee || 0)}</p>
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
                    <div className="space-y-2 border-t border-[#E5D7D3] pt-4 text-xs">
                      <h3 className="text-sm font-bold text-[#1F1112] flex items-center gap-1.5">
                        <Scale className="h-4 w-4 text-[#C81E2B]" />
                        Marco legal mexicano y constancia electrónica
                      </h3>
                      <div className="rounded-2xl border border-[#E5D7D3] bg-[#FAF7F5] p-4 whitespace-pre-wrap leading-relaxed text-[#4A3537]">
                        {selectedContract.legalNotice}
                      </div>
                    </div>

                    {/* Cryptographic Fingerprint & Canonical Text Toggle */}
                    <div className="space-y-2 border-t border-[#E5D7D3] pt-4 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-bold text-[#1F1112]">
                          Huella digital SHA-256 (v{activeVersionObj?.versionNumber ?? selectedContract.currentVersion})
                        </span>
                        <div className="flex items-center gap-3">
                          <button
                            type="button"
                            onClick={() => navigator.clipboard?.writeText(activeVersionObj?.documentSha256 || selectedContract.currentSha256)}
                            className="inline-flex items-center gap-1 text-[11px] font-bold text-[#C81E2B] hover:underline"
                          >
                            <Copy className="h-3 w-3" />
                            Copiar SHA-256
                          </button>
                          <button
                            type="button"
                            onClick={() => setShowCanonicalRaw((v) => !v)}
                            className="text-[11px] font-bold text-[#1F1112] hover:underline"
                          >
                            {showCanonicalRaw ? 'Ocultar texto canónico' : 'Ver texto canónico íntegro'}
                          </button>
                        </div>
                      </div>
                      <p className="font-mono text-[11px] break-all rounded-xl border border-[#E5D7D3] bg-[#FAF7F5] p-3 text-[#1F1112]">
                        {activeVersionObj?.documentSha256 || selectedContract.currentSha256}
                      </p>
                      {showCanonicalRaw && activeVersionObj?.canonicalText && (
                        <pre className="max-h-72 overflow-y-auto rounded-xl border border-[#E5D7D3] bg-[#1F1112] p-4 font-mono text-[11px] text-[#FAF7F5] whitespace-pre-wrap">
                          {activeVersionObj.canonicalText}
                        </pre>
                      )}
                    </div>
                  </FestivaCard>

                  {/* Streamlined Direct Acceptance for both Client and Provider (no digital signature required) */}
                  {canUserAcceptCurrent && activeVersionObj ? (
                    <form
                      onSubmit={handleSubmitAcceptance}
                      className="sticky bottom-6 z-30 overflow-hidden rounded-3xl border-2 border-[#2E7D32] bg-white/95 backdrop-blur-md p-5 sm:p-6 shadow-2xl space-y-4"
                    >
                      <div className="h-1.5 w-full -mt-5 sm:-mt-6 -mx-5 sm:-mx-6 mb-3 bg-[#2E7D32]" aria-hidden="true" />
                      <div>
                        <div className="flex items-center justify-between">
                          <p className="text-xs font-bold uppercase tracking-wider text-[#2E7D32]">
                            Aceptación de contrato · {userPartyRole === 'client' ? 'Organizador' : 'Proveedor'}
                          </p>
                          <span className="rounded-full bg-[#EDF7EE] px-2.5 py-0.5 text-[11px] font-bold text-[#1B5E20]">
                            Aceptación directa sin firma digital
                          </span>
                        </div>
                        <h3 className="mt-1 font-display text-lg font-extrabold text-[#1F1112]">
                          Aceptar contrato ({selectedContract.folio} v{selectedContract.currentVersion})
                        </h3>
                        <p className="mt-0.5 text-xs text-[#6E5A58]">
                          Acepta el acuerdo aceptando los términos y condiciones. Ambas partes quedan vinculadas de forma inmediata sin trámites burocráticos.
                        </p>
                      </div>

                      <div className="space-y-3 text-xs">
                        <label className="flex items-start gap-3 rounded-2xl border-2 border-[#2E7D32]/30 bg-[#EDF7EE]/40 p-4 cursor-pointer hover:border-[#2E7D32] transition-colors">
                          <input
                            type="checkbox"
                            checked={checkboxAck}
                            onChange={(e) => {
                              const checked = e.target.checked;
                              setCheckboxAck(checked);
                              setExpressConsentAck(checked);
                              setLegalDisclaimerAck(checked);
                            }}
                            className="mt-0.5 h-5 w-5 accent-[#2E7D32] rounded shrink-0 cursor-pointer"
                          />
                          <span className="text-[#1F1112] leading-relaxed select-none">
                            <strong>Acepto los términos y condiciones de contratación de FESTIVA</strong> para el contrato <strong>{selectedContract.folio} v{selectedContract.currentVersion}</strong> ({formatDateEs(selectedContract.eventDate)} · total {formatMoneyMXN(activeVersionObj?.totalAmount ?? selectedContract.totalAmount)} MXN), confirmando el servicio, fechas, pagos y política de cancelación pactada.
                          </span>
                        </label>
                      </div>

                      <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-1">
                        <p className="text-[11px] text-[#6E5A58]">
                          Al presionar aceptar, tu confirmación queda registrada y la opción se bloqueará de inmediato.
                        </p>
                        <FestivaButton
                          type="submit"
                          variant="leaf"
                          size="lg"
                          disabled={submittingAcceptance || !checkboxAck}
                          className="w-full sm:w-auto shadow-lg"
                        >
                          <CheckCircle2 className="h-4 w-4" />
                          {submittingAcceptance ? 'Registrando aceptación...' : 'Aceptar contrato'}
                        </FestivaButton>
                      </div>
                    </form>
                  ) : userAlreadyAcceptedCurrent ? (
                    <div className="rounded-3xl border border-emerald-300 bg-[#EDF7EE] p-5 flex items-center justify-between gap-3 text-xs text-[#1B5E20]">
                      <div className="flex items-center gap-3">
                        <CheckCircle2 className="h-5 w-5 text-[#2E7D32] shrink-0" />
                        <div>
                          <p className="font-bold text-sm text-[#1B5E20]">
                            Ya has aceptado este contrato (v{selectedContract.currentVersion})
                          </p>
                          <p className="text-[#2E7D32] text-xs">
                            Tu acuerdo ya fue tomado y confirmado. Las condiciones están bloqueadas y no pueden modificarse.
                          </p>
                        </div>
                      </div>
                      <span className="rounded-full bg-white px-3 py-1 font-mono font-bold text-xs border border-emerald-200">
                        Confirmado
                      </span>
                    </div>
                  ) : null}

                </div>
              ) : (
                /* History, Versions & Audit Events Tab */
                <div className="space-y-5">
                  <FestivaCard className="space-y-3">
                    <h3 className="font-display text-lg font-extrabold text-[#1F1112]">
                      Versiones históricas inmutables ({versions.length})
                    </h3>
                    <div className="divide-y divide-[#E5D7D3] text-xs">
                      {versions.map((v) => (
                        <div key={v.id} className="py-3 space-y-1.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-bold text-[#1F1112]">
                              Versión v{v.versionNumber} · {formatMoneyMXN(v.totalAmount)}
                            </span>
                            <div className="flex items-center gap-2">
                              <span className="font-mono text-[11px] text-[#6E5A58]">{v.generatedAtIso}</span>
                              <button
                                type="button"
                                onClick={() => {
                                  setViewingVersionNum(v.versionNumber);
                                  setActivePanelTab('document');
                                }}
                                className="text-[11px] font-bold text-[#C81E2B] hover:underline"
                              >
                                Ver documento
                              </button>
                            </div>
                          </div>
                          <p className="text-[#6E5A58]">{v.changeSummary}</p>
                          <p className="font-mono text-[11px] text-[#4A3537] break-all">
                            SHA-256: {v.documentSha256}
                          </p>
                        </div>
                      ))}
                    </div>
                  </FestivaCard>

                  <FestivaCard className="space-y-3">
                    <h3 className="font-display text-lg font-extrabold text-[#1F1112]">
                      Constancias de aceptación electrónica ({acceptances.length})
                    </h3>
                    {acceptances.length === 0 ? (
                      <p className="text-xs text-[#6E5A58]">Aún no hay aceptaciones electrónicas registradas.</p>
                    ) : (
                      <div className="divide-y divide-[#E5D7D3] text-xs">
                        {acceptances.map((a) => (
                          <div key={a.id} className="py-3 space-y-1">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="font-bold text-[#1F1112]">
                                {a.partyRole === 'client' ? 'Cliente' : 'Proveedor'}: {a.acceptedByName} (v{a.versionNumber})
                              </span>
                              <span className="font-mono text-[11px] text-emerald-700">{a.acceptedAtIso}</span>
                            </div>
                            <p className="text-[#6E5A58]">
                              UID: <span className="font-mono">{a.acceptedByUid}</span> · Correo: {a.acceptedByEmail}
                            </p>
                            <p className="font-mono text-[11px] text-[#4A3537] break-all">
                              SHA-256 aceptado: {a.documentSha256}
                            </p>
                            {a.advancedSignatureRef && (
                              <p className="text-[#1F1112]">Firma avanzada ref: {a.advancedSignatureRef}</p>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </FestivaCard>

                  <FestivaCard className="space-y-3">
                    <h3 className="font-display text-lg font-extrabold text-[#1F1112]">
                      Bitácora de auditoría ({auditEvents.length})
                    </h3>
                    <div className="divide-y divide-[#E5D7D3] text-xs">
                      {auditEvents.map((ev) => (
                        <div key={ev.id} className="py-2.5 flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <p className="font-semibold text-[#1F1112]">
                              [v{ev.versionNumber} · {ev.eventType}] {ev.summary}
                            </p>
                            <p className="text-[11px] text-[#6E5A58]">
                              Actor: {ev.actorName} ({ev.actorRole}) · UID: <span className="font-mono">{ev.actorUid}</span>
                            </p>
                          </div>
                          <span className="font-mono text-[10px] text-[#6E5A58]">
                            SHA {ev.documentSha256.slice(0, 10)}...
                          </span>
                        </div>
                      ))}
                    </div>
                  </FestivaCard>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* AMEND / NEW VERSION MODAL */}
      {showAmendModal && selectedContract && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs">
          <div className="w-full max-w-2xl rounded-3xl border border-[#E5D7D3] bg-white p-6 shadow-2xl max-h-[92vh] overflow-y-auto space-y-4">
            <div className="flex items-start justify-between gap-3 border-b border-[#E5D7D3] pb-3">
              <div>
                <h2 className="font-display text-xl font-extrabold text-[#1F1112]">
                  Emitir nueva versión (v{selectedContract.currentVersion + 1})
                </h2>
                <p className="mt-1 text-xs text-[#6E5A58]">
                  La versión anterior queda guardada sin cambios. Al publicar v{selectedContract.currentVersion + 1}, ambas partes deberán aceptar nuevamente.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowAmendModal(false)}
                className="text-xs font-bold text-[#6E5A58] hover:text-[#1F1112]"
              >
                Cerrar
              </button>
            </div>

            <form onSubmit={handleSubmitAmendment} className="space-y-3.5 text-xs">
              <div>
                <label className="block font-bold text-[#1F1112] mb-1">Motivo de la modificación *</label>
                <input
                  type="text"
                  required
                  minLength={3}
                  maxLength={400}
                  value={amendSummary}
                  onChange={(e) => setAmendSummary(e.target.value)}
                  placeholder="Ej. Ajuste de horario y ampliación de 2 horas de servicio"
                  className={`${festivaInputClass} text-xs`}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-bold text-[#1F1112] mb-1">Fecha del evento</label>
                  <input
                    type="date"
                    required
                    value={amendDate}
                    onChange={(e) => setAmendDate(e.target.value)}
                    className={`${festivaInputClass} text-xs`}
                  />
                </div>
                <div>
                  <label className="block font-bold text-[#1F1112] mb-1">Horario</label>
                  <input
                    type="time"
                    value={amendTime}
                    onChange={(e) => setAmendTime(e.target.value)}
                    className={`${festivaInputClass} text-xs`}
                  />
                </div>
                <div>
                  <label className="block font-bold text-[#1F1112] mb-1">Ubicación</label>
                  <input
                    type="text"
                    required
                    maxLength={200}
                    value={amendLocation}
                    onChange={(e) => setAmendLocation(e.target.value)}
                    className={`${festivaInputClass} text-xs`}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-[#1F1112] mb-1">Precio total (MXN)</label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    required
                    value={amendTotal}
                    onChange={(e) => setAmendTotal(Number(e.target.value))}
                    className={`${festivaInputClass} font-mono text-xs tabular-nums`}
                  />
                </div>
                <div>
                  <label className="block font-bold text-[#1F1112] mb-1">Anticipo (MXN)</label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    required
                    value={amendDeposit}
                    onChange={(e) => setAmendDeposit(Number(e.target.value))}
                    className={`${festivaInputClass} font-mono text-xs tabular-nums`}
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-[#1F1112] mb-1">Descripción del servicio</label>
                <textarea
                  rows={3}
                  required
                  maxLength={2500}
                  value={amendDesc}
                  onChange={(e) => setAmendDesc(e.target.value)}
                  className={`${festivaTextareaClass} text-xs`}
                />
              </div>

              <div>
                <label className="block font-bold text-[#1F1112] mb-1">Obligaciones y condiciones</label>
                <textarea
                  rows={3}
                  required
                  maxLength={4000}
                  value={amendTerms}
                  onChange={(e) => setAmendTerms(e.target.value)}
                  className={`${festivaTextareaClass} text-xs`}
                />
              </div>

              <div>
                <label className="block font-bold text-[#1F1112] mb-1">Política de cancelación aplicable</label>
                <textarea
                  rows={3}
                  required
                  maxLength={2500}
                  value={amendPolicy}
                  onChange={(e) => setAmendPolicy(e.target.value)}
                  className={`${festivaTextareaClass} text-xs`}
                />
              </div>

              <div>
                <label className="block font-bold text-[#1F1112] mb-1">Referencia firma avanzada / e.firma (opcional)</label>
                <input
                  type="text"
                  maxLength={200}
                  value={amendAdvSig}
                  onChange={(e) => setAmendAdvSig(e.target.value)}
                  className={`${festivaInputClass} text-xs`}
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <FestivaButton
                  type="button"
                  variant="ghost"
                  onClick={() => setShowAmendModal(false)}
                >
                  Cancelar
                </FestivaButton>
                <FestivaButton
                  type="submit"
                  variant="primary"
                  disabled={submittingAmend}
                >
                  {submittingAmend ? 'Emitiendo versión...' : `Emitir versión v${selectedContract.currentVersion + 1}`}
                </FestivaButton>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* CANCELLATION & 10% SPLIT MODEL MODAL */}
      {showCancelModal && selectedContract && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs">
          <div className="w-full max-w-lg rounded-3xl border border-[#E5D7D3] bg-white p-6 shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-3 border-b border-[#E5D7D3] pb-3">
              <div>
                <h2 className="font-display text-xl font-extrabold text-[#1F1112]">Cancelar contrato {selectedContract.folio}</h2>
                <p className="mt-1 text-xs text-[#6E5A58]">
                  Se aplicará la política activa aceptada con comisión FESTIVA del {(FESTIVA_COMMISSION_RATE * 100).toFixed(0)}% y registro dividido.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCancelModal(false)}
                className="text-xs font-bold text-[#6E5A58] hover:text-[#1F1112]"
              >
                Cerrar
              </button>
            </div>

            <form onSubmit={handleConfirmCancel} className="space-y-3.5 text-xs">
              <div>
                <label className="block font-bold text-[#1F1112] mb-1">Monto cubierto / pagado base (MXN)</label>
                <input
                  type="number"
                  min={0}
                  max={selectedContract.totalAmount}
                  step="0.01"
                  value={cancelCoveredAmount}
                  onChange={(e) => setCancelCoveredAmount(Number(e.target.value))}
                  className={`${festivaInputClass} font-mono text-xs tabular-nums`}
                />
              </div>

              <label className="flex items-center gap-2.5 rounded-xl border border-[#E5D7D3] bg-[#FAF7F5] p-3 cursor-pointer text-[#1F1112]">
                <input
                  type="checkbox"
                  checked={cancelForceMajeure}
                  onChange={(e) => setCancelForceMajeure(e.target.checked)}
                  className="h-4 w-4 accent-[#C81E2B]"
                />
                <span>Cancelación por mutuo acuerdo o fuerza mayor acreditada</span>
              </label>

              <div>
                <label className="block font-bold text-[#1F1112] mb-1">Motivo de cancelación *</label>
                <textarea
                  rows={2}
                  required
                  minLength={4}
                  maxLength={500}
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                  placeholder="Describe el motivo de la cancelación..."
                  className={`${festivaTextareaClass} text-xs`}
                />
              </div>

              <div className="rounded-2xl border border-[#E5D7D3] bg-[#FAF7F5] p-4 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-[#1F1112]">Cálculo dividido en tiempo real</span>
                  {calculatingSplit && <RefreshCw className="h-3.5 w-3.5 animate-spin text-[#C81E2B]" />}
                </div>
                {cancelPreview && (
                  <>
                    <p className="text-[11px] text-[#6E5A58]">{cancelPreview.splitPolicyTier}</p>
                    <div className="grid grid-cols-3 gap-2 pt-1">
                      <div className="rounded-xl bg-white p-2 border border-[#E5D7D3]">
                        <p className="text-[10px] text-[#6E5A58]">Cliente</p>
                        <p className="font-mono font-bold text-[#1F1112]">{formatMoneyMXN(cancelPreview.splitClientRefund)}</p>
                      </div>
                      <div className="rounded-xl bg-white p-2 border border-[#E5D7D3]">
                        <p className="text-[10px] text-[#6E5A58]">Proveedor</p>
                        <p className="font-mono font-bold text-[#1F1112]">{formatMoneyMXN(cancelPreview.splitProviderPayout)}</p>
                      </div>
                      <div className="rounded-xl bg-white p-2 border border-[#E5D7D3]">
                        <p className="text-[10px] text-[#6E5A58]">FESTIVA ({(FESTIVA_COMMISSION_RATE * 100).toFixed(0)}%)</p>
                        <p className="font-mono font-bold text-[#C81E2B]">{formatMoneyMXN(cancelPreview.splitPlatformFee)}</p>
                      </div>
                    </div>
                  </>
                )}
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <FestivaButton
                  type="button"
                  variant="ghost"
                  onClick={() => setShowCancelModal(false)}
                >
                  Volver
                </FestivaButton>
                <button
                  type="submit"
                  disabled={submittingCancel}
                  className="min-h-[42px] rounded-2xl bg-red-700 px-5 font-bold text-white hover:bg-red-800 disabled:opacity-60 transition-colors"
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
          <div className="w-full max-w-md rounded-3xl border border-[#E5D7D3] bg-white p-6 shadow-2xl space-y-4">
            <h2 className="font-display text-lg font-extrabold text-[#1F1112]">Reportar disputa en contrato</h2>
            <p className="text-xs text-[#6E5A58]">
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
              className={`${festivaTextareaClass} text-xs`}
            />
            <div className="flex justify-end gap-2">
              <FestivaButton
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setShowDisputeModal(false)}
              >
                Cancelar
              </FestivaButton>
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
                className="min-h-[38px] rounded-xl bg-orange-700 px-4 text-xs font-bold text-white hover:bg-orange-800 disabled:opacity-50 transition-colors"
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
