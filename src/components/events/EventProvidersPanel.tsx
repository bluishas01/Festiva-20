import React from 'react';
import { FileCheck2 } from 'lucide-react';
import { CONTRACT_STATUS_LABELS } from '../../lib/contractEngine';
import {
  formatMXN,
  type ContractRecord,
  type FestivaEvent,
  type Quote,
} from '../../types/festiva';
import { FestivaButton, FestivaCard } from '../ui/FestivaUI';

interface EventProvidersPanelProps {
  selectedEvent: FestivaEvent;
  eventQuotes: Quote[];
  contracts: ContractRecord[];
  onNavigateMarketplace: (categorySlug?: string) => void;
  onOpenContracts?: (contractId?: string) => void;
}

export const EventProvidersPanel: React.FC<EventProvidersPanelProps> = ({
  selectedEvent,
  eventQuotes,
  contracts,
  onNavigateMarketplace,
  onOpenContracts,
}) => {
  return (
    <FestivaCard padding="lg" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-display text-lg font-extrabold text-[#1F1112]">Proveedores de este evento</h3>
          <p className="text-xs text-[#6E5A58]">Precios que pediste y servicios contratados</p>
        </div>
        <FestivaButton type="button" variant="primary" size="sm" onClick={() => onNavigateMarketplace()}>
          Encuentra todo para tu evento
        </FestivaButton>
      </div>

      {eventQuotes.length === 0 ? (
        <p className="text-sm text-[#6E5A58]">
          Todavía no has pedido precios para {selectedEvent.name}. Entra a Encuentra todo para tu evento y pide precios reales.
        </p>
      ) : (
        <div className="divide-y divide-[#E5D7D3]">
          {eventQuotes.map((q) => {
            const linkedContract = contracts.find((c) => c.quoteId === q.id);
            return (
              <div key={q.id} className="py-3.5 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-bold text-[#1F1112]">{q.providerName}</p>
                  <p className="text-xs text-[#6E5A58]">
                    {q.serviceCategory || 'Servicio'} · Estado: <strong className="text-[#1F1112]">{q.status}</strong>
                    {linkedContract ? ` · Contrato ${linkedContract.folio} (${CONTRACT_STATUS_LABELS[linkedContract.status]})` : ''}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2.5">
                  {typeof q.proposedAmount === 'number' && (
                    <span className="font-mono text-sm font-bold text-[#C81E2B] tabular-nums">
                      {formatMXN(q.proposedAmount)}
                    </span>
                  )}
                  {linkedContract && onOpenContracts && (
                    <FestivaButton
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => onOpenContracts(linkedContract.id)}
                    >
                      <FileCheck2 className="h-3.5 w-3.5 text-[#2E7D32]" />
                      Ver contrato
                    </FestivaButton>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </FestivaCard>
  );
};
