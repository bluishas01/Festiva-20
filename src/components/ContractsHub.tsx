import React, { useEffect, useMemo, useState } from 'react';
import {
  collection,
  doc,
  getDoc,
  limit,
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
import { db } from '../lib/firebase';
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
  repairMissingContractVersion,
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
import { EmptyState, ErrorBanner } from './ui/UIStates';
import { FestivaMarkSVG } from './ui/FestivaLogo';
import {
  FestivaButton,
  FestivaCard,
  FestivaSectionHeader,
  festivaInputClass,
} from './ui/FestivaUI';
import {
  AmendContractModal,
  CancelContractModal,
  DisputeContractModal,
} from './contracts/ContractModals';

interface ContractsHubProps {
  contracts: ContractRecord[];
  quotes: Quote[];
  events: FestivaEvent[];
  providers: ProviderProfile[];
  initialContractId?: string | null;
  seededVersions?: ContractVersion[];
  initialNotice?: string | null;
  onDismissInitialNotice?: () => void;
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
  seededVersions = [],
  initialNotice = null,
  onDismissInitialNotice,
  onNavigateQuotes,
}) => {
  const { user, profile } = useAuth();
  const [selectedContractId, setSelectedContractId] = useState<string | null>(initialContractId);
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'formalized' | 'closed'>('all');
  const [searchTerm, setSearchTerm] = useState('');

  // Selected contract related immutable records
  const [versions, setVersions] = useState<ContractVersion[]>([]);
  const [versionsLoading, setVersionsLoading] = useState(false);
  const [repairingVersion, setRepairingVersion] = useState(false);
  const [fetchedDeepLinkContract, setFetchedDeepLinkContract] = useState<ContractRecord | null>(null);
  const [loadingDeepLink, setLoadingDeepLink] = useState(false);
  const [acceptances, setAcceptances] = useState<ContractAcceptance[]>([]);
  const [auditEvents, setAuditEvents] = useState<ContractEvent[]>([]);
  const [viewingVersionNum, setViewingVersionNum] = useState<number | null>(null);
  const [activePanelTab, setActivePanelTab] = useState<'document' | 'history'>('document');
  const [showCanonicalRaw, setShowCanonicalRaw] = useState(false);

  // Electronic acceptance checkbox (MUST start false / NEVER preselected)
  const [checkboxAck, setCheckboxAck] = useState(false);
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
  const [lifecycleBusy, setLifecycleBusy] = useState(false);

  useEffect(() => {
    if (initialContractId) {
      setSelectedContractId(initialContractId);
      setStatusFilter('all');
      setSearchTerm('');
      setActivePanelTab('document');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, [initialContractId]);

  useEffect(() => {
    if (initialNotice) {
      setNotice(initialNotice);
    }
  }, [initialNotice]);

  const sortedContracts = useMemo(() => {
    const map = new Map<string, ContractRecord>();
    if (fetchedDeepLinkContract) {
      map.set(fetchedDeepLinkContract.id, fetchedDeepLinkContract);
    }
    for (const c of contracts) {
      map.set(c.id, c);
    }
    return Array.from(map.values()).sort((a, b) => (b.generatedAtIso || '').localeCompare(a.generatedAtIso || ''));
  }, [contracts, fetchedDeepLinkContract]);

  // Direct Firestore fallback if navigating immediately to a contract before snapshot arrives
  useEffect(() => {
    if (!user || !selectedContractId) {
      setLoadingDeepLink(false);
      return;
    }
    const alreadyInList = contracts.some((c) => c.id === selectedContractId);
    if (alreadyInList) {
      setLoadingDeepLink(false);
      return;
    }
    let active = true;
    setLoadingDeepLink(true);
    getDoc(doc(db, 'contracts', selectedContractId))
      .then((snap) => {
        if (!active) return;
        if (snap.exists()) {
          setFetchedDeepLinkContract({ id: snap.id, ...(snap.data() as Omit<ContractRecord, 'id'>) });
        }
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoadingDeepLink(false);
      });
    return () => {
      active = false;
    };
  }, [user, selectedContractId, contracts]);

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
      if (loadingDeepLink) return null;
    }
    return filteredContracts[0] || sortedContracts[0] || null;
  }, [sortedContracts, filteredContracts, selectedContractId, loadingDeepLink]);

  // Hired quotes that do not yet have a generated contract (for seamless back-compat generation)
  const hiredQuotesWithoutContract = useMemo(() => {
    const existingQuoteIds = new Set(contracts.map((c) => c.quoteId));
    return quotes.filter((q) => q.status === 'hired' && !existingQuoteIds.has(q.id));
  }, [quotes, contracts]);

  // Reset acceptance checkbox whenever selected contract or version changes (never preselected)
  useEffect(() => {
    setCheckboxAck(false);
    setIntegrityResult(null);
    setViewingVersionNum(selectedContract?.currentVersion ?? null);
  }, [selectedContract?.id, selectedContract?.currentVersion]);

  // Subscribe to versions, acceptances & audit events for the selected contract
  useEffect(() => {
    if (!user || !selectedContract) {
      setVersions([]);
      setVersionsLoading(false);
      setAcceptances([]);
      setAuditEvents([]);
      return;
    }

    const cid = selectedContract.id;
    const partyField = selectedContract.clientId === user.uid ? 'clientId' : 'providerOwnerId';
    setVersionsLoading(true);

    const unsubVer = onSnapshot(
      query(
        collection(db, 'contractVersions'),
        where(partyField, '==', user.uid),
        where('contractId', '==', cid),
        limit(50)
      ),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<ContractVersion, 'id'>) }))
          .sort((a, b) => b.versionNumber - a.versionNumber);
        setVersions(list);
        setVersionsLoading(false);
      },
      () => {
        setVersionsLoading(false);
        setErrorMsg('No pudimos cargar las versiones del contrato.');
      }
    );

    const unsubAcc = onSnapshot(
      query(
        collection(db, 'contractAcceptances'),
        where(partyField, '==', user.uid),
        where('contractId', '==', cid),
        limit(50)
      ),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<ContractAcceptance, 'id'>) }))
          .sort((a, b) => (b.acceptedAtIso || '').localeCompare(a.acceptedAtIso || ''));
        setAcceptances(list);
      },
      () => setErrorMsg('No pudimos cargar las constancias de aceptación.')
    );

    const unsubEv = onSnapshot(
      query(
        collection(db, 'contractEvents'),
        where(partyField, '==', user.uid),
        where('contractId', '==', cid),
        limit(50)
      ),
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
      () => setErrorMsg('No pudimos cargar la bitácora de auditoría del contrato.')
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

  const effectiveVersions = useMemo(() => {
    if (!selectedContract) return versions;
    const seededForContract = seededVersions.filter((v) => v.contractId === selectedContract.id);
    if (seededForContract.length === 0) return versions;
    const map = new Map<number, ContractVersion>();
    for (const v of seededForContract) map.set(v.versionNumber, v);
    for (const v of versions) map.set(v.versionNumber, v);
    return Array.from(map.values()).sort((a, b) => b.versionNumber - a.versionNumber);
  }, [versions, seededVersions, selectedContract]);

  const activeVersionObj = useMemo(() => {
    if (!selectedContract) return null;
    const targetVer = viewingVersionNum ?? selectedContract.currentVersion;
    return effectiveVersions.find((v) => v.versionNumber === targetVer) || effectiveVersions[0] || null;
  }, [effectiveVersions, selectedContract, viewingVersionNum]);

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
      selectedContract.status !== 'completed' &&
      selectedContract.status !== 'disputed'
  );

  const canAmendCurrent = Boolean(
    selectedContract &&
      userPartyRole &&
      selectedContract.status !== 'formalized' &&
      selectedContract.status !== 'cancelled' &&
      selectedContract.status !== 'completed' &&
      !hasFirstAcceptanceOnCurrent &&
      (selectedContract.paidAmount ?? 0) <= 0 &&
      !selectedContract.financialIncident &&
      !selectedContract.activePaymentId
  );

  const canCancelCurrent = Boolean(
    selectedContract &&
      userPartyRole &&
      selectedContract.status !== 'cancelled' &&
      selectedContract.status !== 'completed'
  );

  const actorDisplayName = profile?.displayName || user?.displayName || user?.email || 'Usuario FESTIVA';

  async function handleGenerateFromExistingQuote(q: Quote) {
    if (!user || generatingMissingId === q.id) return;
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
      setFetchedDeepLinkContract(created.contract);
      setSelectedContractId(created.contractId);
      setStatusFilter('all');
      setSearchTerm('');
      setActivePanelTab('document');
      setNotice(`Contrato ${created.folio} generado automáticamente con términos, condiciones y huella SHA-256.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No pudimos generar el contrato.');
    } finally {
      setGeneratingMissingId(null);
    }
  }

  async function handleRepairVersion() {
    if (!user || !selectedContract || repairingVersion) return;
    setRepairingVersion(true);
    setErrorMsg(null);
    try {
      const repaired = await repairMissingContractVersion({
        contract: selectedContract,
        actorUid: user.uid,
        actorName: actorDisplayName,
        actorRole: userPartyRole || 'client',
      });
      setVersions((prev) => [repaired, ...prev.filter((v) => v.versionNumber !== repaired.versionNumber)]);
      setNotice(`Versión v${repaired.versionNumber} del contrato restaurada y lista para aceptar.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo cargar la versión del contrato.');
    } finally {
      setRepairingVersion(false);
    }
  }

  async function handleSubmitAcceptance(e: React.FormEvent) {
    e.preventDefault();
    if (!user || !selectedContract || !activeVersionObj || !userPartyRole || submittingAcceptance) return;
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
    if (!canAmendCurrent) {
      setErrorMsg(
        'No es posible modificar las condiciones de este contrato porque ya cuenta con aceptación, pagos verificados, una sesión de pago activa o una incidencia financiera.'
      );
      return;
    }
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
    if (!user || !selectedContract || !userPartyRole || submittingAmend) return;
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
    setCancelCoveredAmount(Math.max(0, Number(selectedContract.paidAmount) || 0));
    setCancelForceMajeure(false);
    setShowCancelModal(true);
  }

  async function handleConfirmCancel(e: React.FormEvent) {
    e.preventDefault();
    if (!user || !selectedContract || !userPartyRole || submittingCancel) return;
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
        `Contrato cancelado. Liquidación autoritativa — Cliente: ${formatMoneyMXN(split.splitClientRefund)} · Proveedor: ${formatMoneyMXN(split.splitProviderPayout)} · Plataforma FESTIVA: ${formatMoneyMXN(split.splitPlatformFee)}.`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo cancelar el contrato.');
    } finally {
      setSubmittingCancel(false);
    }
  }

  async function handleDownloadPdf() {
    if (!selectedContract || downloadingPdf) return;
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
    if (!selectedContract || !activeVersionObj || verifyingIntegrity) return;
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
    <div className="space-y-6 pb-24 lg:pb-8">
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
        <div className="flex items-center justify-between gap-2.5 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-900">
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="h-4 w-4 text-emerald-700 shrink-0" />
            <span>{notice}</span>
          </div>
          <button
            type="button"
            onClick={() => {
              setNotice(null);
              onDismissInitialNotice?.();
            }}
            className="font-bold text-emerald-800 hover:underline shrink-0"
          >
            Cerrar
          </button>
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

      {loadingDeepLink && !selectedContract ? (
        <FestivaCard className="p-8 text-center text-sm text-[#6E5A58] flex flex-col items-center gap-3">
          <RefreshCw className="h-6 w-6 animate-spin text-[#C81E2B]" />
          <span>Cargando tu contrato generado y sus términos y condiciones...</span>
        </FestivaCard>
      ) : sortedContracts.length === 0 ? (
        <EmptyState
          icon={FileText}
          title="Todavía no tienes contratos digitales"
          description="Cuando confirmes una contratación en Explorar o Cotizaciones, aquí aparecerá automáticamente el contrato individual listo para revisar, aceptar y descargar en PDF."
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
                    <FestivaMarkSVG className="h-9 w-9 hidden sm:block shrink-0 mt-0.5" />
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
                        disabled={lifecycleBusy}
                        onClick={async () => {
                          if (!user || lifecycleBusy) return;
                          setLifecycleBusy(true);
                          setErrorMsg(null);
                          try {
                            await promoteDraftToPending({
                              contract: selectedContract,
                              actorUid: user.uid,
                              actorName: actorDisplayName,
                              actorRole: userPartyRole,
                            });
                            setNotice('Contrato enviado para revisión y aceptación electrónica.');
                          } catch (err) {
                            setErrorMsg(err instanceof Error ? err.message : 'No se pudo enviar el contrato.');
                          } finally {
                            setLifecycleBusy(false);
                          }
                        }}
                      >
                        Enviar para firmas
                      </FestivaButton>
                    )}

                    {/* Secondary Lifecycle Actions: Amend only before acceptances/payments; Cancel available for any non-closed contract */}
                    {(canAmendCurrent || canCancelCurrent) && (
                      <div className="flex flex-wrap items-center gap-2">
                        {canAmendCurrent && (
                          <FestivaButton
                            type="button"
                            variant="secondary"
                            size="sm"
                            onClick={openAmendModal}
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                            Modificar condiciones
                          </FestivaButton>
                        )}
                        {canCancelCurrent && (
                          <FestivaButton
                            type="button"
                            variant="danger"
                            size="sm"
                            onClick={openCancelModal}
                          >
                            <XCircle className="h-3.5 w-3.5" />
                            Cancelar contrato
                          </FestivaButton>
                        )}
                      </div>
                    )}

                    {selectedContract.status === 'formalized' && userPartyRole && !selectedContract.financialIncident && (
                      <button
                        type="button"
                        disabled={lifecycleBusy}
                        onClick={async () => {
                          if (!user || lifecycleBusy) return;
                          setLifecycleBusy(true);
                          setErrorMsg(null);
                          try {
                            await updateContractLifecycleState({
                              contract: selectedContract,
                              nextStatus: 'completed',
                              actorUid: user.uid,
                              actorName: actorDisplayName,
                              actorRole: userPartyRole,
                            });
                            setNotice('Contrato marcado como finalizado.');
                          } catch (err) {
                            setErrorMsg(err instanceof Error ? err.message : 'No se pudo finalizar el contrato.');
                          } finally {
                            setLifecycleBusy(false);
                          }
                        }}
                        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-emerald-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-60 transition-colors"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        {lifecycleBusy ? 'Guardando...' : 'Finalizar servicio'}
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
                    Historial y auditoría ({effectiveVersions.length} ver · {acceptances.length} firmas)
                  </button>
                </div>

                {effectiveVersions.length > 1 && (
                  <div className="flex items-center gap-2 text-xs">
                    <span className="text-[#6E5A58]">Versión visible:</span>
                    <select
                      value={viewingVersionNum ?? selectedContract.currentVersion}
                      onChange={(e) => setViewingVersionNum(Number(e.target.value))}
                      className="min-h-[38px] rounded-xl border border-[#E5D7D3] bg-white px-3 font-mono font-semibold text-[#1F1112] focus:border-[#C81E2B] focus:outline-none"
                    >
                      {effectiveVersions.map((v) => (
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

                    {/* Server-Verified Payment Progress */}
                    {((selectedContract.paidAmount ?? 0) > 0 ||
                      Boolean(selectedContract.paymentStatus) ||
                      selectedContract.status === 'formalized') && (
                      <div className="rounded-2xl border border-[#E5D7D3] bg-[#FAF7F5] p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
                        <div className="flex flex-wrap items-center gap-4">
                          <div>
                            <span className="text-[#6E5A58]">Pagado verificado: </span>
                            <strong className="font-mono text-emerald-800 tabular-nums">
                              {formatMoneyMXN(selectedContract.paidAmount ?? 0)}
                            </strong>
                          </div>
                          <div>
                            <span className="text-[#6E5A58]">Saldo pendiente real: </span>
                            <strong className="font-mono text-[#C81E2B] tabular-nums">
                              {formatMoneyMXN(
                                selectedContract.pendingBalance ??
                                  Math.max(0, selectedContract.totalAmount - (selectedContract.paidAmount ?? 0))
                              )}
                            </strong>
                          </div>
                        </div>
                        <span className="rounded-full border border-[#E5D7D3] bg-white px-2.5 py-0.5 text-[11px] font-semibold text-[#1F1112]">
                          {selectedContract.paymentStatus === 'paid'
                            ? 'Pago liquidado'
                            : selectedContract.paymentStatus === 'partial'
                              ? 'Pago parcial verificado'
                              : selectedContract.paymentStatus === 'under_review'
                                ? 'Pago en revisión'
                                : selectedContract.paymentStatus === 'refunded'
                                  ? 'Reembolsado'
                                  : selectedContract.paymentStatus === 'partially_refunded'
                                    ? 'Reembolso parcial'
                                    : 'Pendiente de cobro en línea'}
                        </span>
                      </div>
                    )}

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
                      className="sticky bottom-20 lg:bottom-6 z-30 overflow-hidden rounded-3xl border-2 border-[#2E7D32] bg-white/95 backdrop-blur-md p-5 sm:p-6 shadow-2xl space-y-4"
                    >
                      <div className="h-1.5 w-full -mt-5 sm:-mt-6 -mx-5 sm:-mx-6 mb-3 bg-[#2E7D32]" aria-hidden="true" />
                      <div>
                        <div className="flex items-center justify-between gap-2 flex-wrap">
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
                            onChange={(e) => setCheckboxAck(e.target.checked)}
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
                  ) : canUserAcceptCurrent && versionsLoading ? (
                    <div className="rounded-3xl border border-[#E5D7D3] bg-white p-5 flex items-center gap-3 text-xs text-[#6E5A58]">
                      <RefreshCw className="h-4 w-4 animate-spin text-[#2E7D32] shrink-0" />
                      <span>Cargando versión vigente y términos para habilitar la aceptación...</span>
                    </div>
                  ) : canUserAcceptCurrent && !activeVersionObj ? (
                    <div className="rounded-3xl border border-amber-200 bg-amber-50 p-5 flex flex-wrap items-center justify-between gap-3 text-xs text-amber-900">
                      <span>
                        Falta sincronizar la versión v{selectedContract.currentVersion} de este contrato para registrar tu aceptación.
                      </span>
                      <FestivaButton
                        type="button"
                        variant="primary"
                        size="sm"
                        disabled={repairingVersion}
                        onClick={handleRepairVersion}
                      >
                        <RefreshCw className={`h-3.5 w-3.5 ${repairingVersion ? 'animate-spin' : ''}`} />
                        {repairingVersion ? 'Sincronizando...' : 'Habilitar aceptación del contrato'}
                      </FestivaButton>
                    </div>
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
                      Versiones históricas inmutables ({effectiveVersions.length})
                    </h3>
                    <div className="divide-y divide-[#E5D7D3] text-xs">
                      {effectiveVersions.map((v) => (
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

      <AmendContractModal
        isOpen={showAmendModal}
        contract={selectedContract}
        amendSummary={amendSummary}
        amendDate={amendDate}
        amendTime={amendTime}
        amendLocation={amendLocation}
        amendTotal={amendTotal}
        amendDeposit={amendDeposit}
        amendDesc={amendDesc}
        amendTerms={amendTerms}
        amendPolicy={amendPolicy}
        amendAdvSig={amendAdvSig}
        submittingAmend={submittingAmend}
        onChangeSummary={setAmendSummary}
        onChangeDate={setAmendDate}
        onChangeTime={setAmendTime}
        onChangeLocation={setAmendLocation}
        onChangeTotal={setAmendTotal}
        onChangeDeposit={setAmendDeposit}
        onChangeDesc={setAmendDesc}
        onChangeTerms={setAmendTerms}
        onChangePolicy={setAmendPolicy}
        onChangeAdvSig={setAmendAdvSig}
        onSubmit={handleSubmitAmendment}
        onClose={() => setShowAmendModal(false)}
      />

      <CancelContractModal
        isOpen={showCancelModal}
        contract={selectedContract}
        cancelCoveredAmount={cancelCoveredAmount}
        cancelForceMajeure={cancelForceMajeure}
        cancelReason={cancelReason}
        cancelPreview={cancelPreview}
        calculatingSplit={calculatingSplit}
        submittingCancel={submittingCancel}
        onChangeForceMajeure={setCancelForceMajeure}
        onChangeReason={setCancelReason}
        onSubmit={handleConfirmCancel}
        onClose={() => setShowCancelModal(false)}
      />

      <DisputeContractModal
        isOpen={showDisputeModal}
        contract={selectedContract}
        userPartyRole={userPartyRole}
        disputeReason={disputeReason}
        lifecycleBusy={lifecycleBusy}
        onChangeReason={setDisputeReason}
        onClose={() => setShowDisputeModal(false)}
        onConfirmDispute={async () => {
          if (!selectedContract || !user || !userPartyRole || lifecycleBusy) return;
          setLifecycleBusy(true);
          setErrorMsg(null);
          try {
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
          } catch (err) {
            setErrorMsg(err instanceof Error ? err.message : 'No se pudo registrar la disputa.');
          } finally {
            setLifecycleBusy(false);
          }
        }}
      />
    </div>
  );
};
